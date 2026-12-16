import re
import secrets

import frappe
import frappe.defaults
import frappe.twofactor
from frappe.rate_limiter import rate_limit

_SETUP_TOKEN = re.compile(r"^[A-Za-z0-9]{20}$")
_SETUP_SESSION = re.compile(r"^[A-Za-z0-9_-]{43}$")
_SETUP_SESSION_PREFIX = "agrovisions_2fa:setup_session:"
_USED_TOKEN_PREFIX = "agrovisions_2fa:used_token:"


def _invalid_setup_link():
	frappe.throw("This setup link is invalid or has expired.", frappe.PermissionError)


def _setup_lifetime():
	lifetime = int(frappe.db.get_single_value("System Settings", "lifespan_qrcode_image") or 240)
	if lifetime < 1:
		frappe.throw("Frappe's authenticator QR lifetime must be greater than zero.", frappe.ValidationError)
	return lifetime


def _mark_token_used(token, lifetime):
	key = frappe.cache.make_key(f"{_USED_TOKEN_PREFIX}{token}")
	return frappe.cache.set(key, "1", nx=True, ex=lifetime)


def _delete_native_qr_cache(token):
	frappe.cache.delete_value([f"{token}_uri", f"{token}_user"])


def _get_user_company_name(user):
	company_defaults = frappe.defaults.get_user_default_as_list("company", user=user)
	company = (
		company_defaults[0]
		if company_defaults
		else frappe.db.get_single_value("Global Defaults", "default_company")
	)
	if not isinstance(company, str) or not company:
		return None

	company_name = frappe.db.get_value("Company", company, "company_name")
	return company_name.strip() if isinstance(company_name, str) and company_name.strip() else None


@frappe.whitelist(allow_guest=True, methods=["POST"])
@rate_limit(limit=10, seconds=60)
def consume_setup_token(token: str):
	if not isinstance(token, str) or not _SETUP_TOKEN.fullmatch(token):
		_invalid_setup_link()

	totp_uri = frappe.cache.get_value(f"{token}_uri", expires=True)
	user = frappe.cache.get_value(f"{token}_user", expires=True)
	if not isinstance(totp_uri, str) or not isinstance(user, str):
		_invalid_setup_link()

	user_info = frappe.db.get_value("User", user, ["email", "enabled"], as_dict=True)
	if not user_info or not user_info.enabled:
		_invalid_setup_link()

	company_name = _get_user_company_name(user)
	lifetime = _setup_lifetime()
	already_configured = bool(frappe.twofactor.get_default(f"{user}_otplogin"))
	qr_data_uri = None
	setup_session = None

	if not already_configured:
		qr_svg_base64 = frappe.twofactor.get_qr_svg_code(totp_uri).decode("ascii")
		qr_data_uri = f"data:image/svg+xml;base64,{qr_svg_base64}"
		setup_session = secrets.token_urlsafe(32)
		session_key = f"{_SETUP_SESSION_PREFIX}{setup_session}"
		frappe.cache.set_value(session_key, user, expires_in_sec=lifetime)
		if frappe.cache.get_value(session_key, expires=True) != user:
			frappe.cache.delete_value(session_key)
			frappe.throw("Frappe could not create a temporary setup session.", frappe.ValidationError)

	if not _mark_token_used(token, lifetime):
		if setup_session:
			frappe.cache.delete_value(f"{_SETUP_SESSION_PREFIX}{setup_session}")
		_invalid_setup_link()

	_delete_native_qr_cache(token)
	if already_configured:
		return {
			"state": "configured",
			"email": user_info.email or user,
			"company_name": company_name,
		}

	return {
		"state": "pending",
		"email": user_info.email or user,
		"company_name": company_name,
		"qr_data_uri": qr_data_uri,
		"setup_session": setup_session,
	}


@frappe.whitelist(allow_guest=True, methods=["POST"])
@rate_limit(limit=30, seconds=60)
def get_setup_status(setup_session: str):
	if not isinstance(setup_session, str) or not _SETUP_SESSION.fullmatch(setup_session):
		_invalid_setup_link()

	session_key = f"{_SETUP_SESSION_PREFIX}{setup_session}"
	user = frappe.cache.get_value(session_key, expires=True)
	if not isinstance(user, str):
		_invalid_setup_link()

	user_info = frappe.db.get_value("User", user, ["email", "enabled"], as_dict=True)
	if not user_info or not user_info.enabled:
		frappe.cache.delete_value(session_key)
		_invalid_setup_link()

	if frappe.twofactor.get_default(f"{user}_otplogin"):
		frappe.cache.delete_value(session_key)
		return {"state": "configured", "email": user_info.email or user}

	return {"state": "pending", "email": user_info.email or user}
