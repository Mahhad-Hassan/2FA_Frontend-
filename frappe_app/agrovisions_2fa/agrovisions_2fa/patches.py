import inspect
import os
import re
from functools import wraps
from urllib.parse import parse_qs, urlencode, urlsplit, urlunsplit

import frappe

_TOKEN_PATTERN = re.compile(r"^[A-Za-z0-9]{20}$")
_API_PREFIX = "/api/method/agrovisions_2fa.api."


def _configured_setup_url():
	url = frappe.conf.get("VITE_2FA_SETUP_URL") or os.getenv("VITE_2FA_SETUP_URL")
	if not isinstance(url, str) or not url.strip():
		frappe.throw(
			"Configure VITE_2FA_SETUP_URL before sending first-time authenticator setup links.",
			frappe.ValidationError,
		)

	url = url.strip()
	try:
		parts = urlsplit(url)
		hostname = parts.hostname
		parts.port
	except ValueError:
		frappe.throw(
			"VITE_2FA_SETUP_URL must be an HTTPS URL without credentials, query, or fragment.",
			frappe.ValidationError,
		)

	is_local_http = parts.scheme == "http" and hostname in {"localhost", "127.0.0.1"}
	path = parts.path.rstrip("/")
	if (
		(parts.scheme != "https" and not is_local_http)
		or not parts.netloc
		or not path
		or parts.username
		or parts.password
		or parts.query
		or parts.fragment
	):
		frappe.throw(
			"VITE_2FA_SETUP_URL must be an HTTPS URL without credentials, query, or fragment.",
			frappe.ValidationError,
		)

	return urlunsplit((parts.scheme, parts.netloc, path, "", ""))


def install_qr_link_override():
	"""Replace only the native QR email destination, preserving its original cache setup."""
	import frappe.twofactor

	original = frappe.twofactor.get_link_for_qrcode
	if getattr(original, "_agrovisions_2fa_override", False):
		return

	if tuple(inspect.signature(original).parameters) != ("user", "totp_uri"):
		raise RuntimeError("Unsupported Frappe two-factor QR link helper signature.")

	@wraps(original)
	def get_standalone_setup_link(user, totp_uri):
		setup_url = _configured_setup_url()
		frappe_url = original(user, totp_uri)
		token_values = parse_qs(urlsplit(frappe_url).query).get("k", [])
		if len(token_values) != 1 or not _TOKEN_PATTERN.fullmatch(token_values[0]):
			raise RuntimeError("Frappe returned an unexpected QR setup link.")

		return urlunsplit((*urlsplit(setup_url)[:3], urlencode({"token": token_values[0]}), ""))

	get_standalone_setup_link._agrovisions_2fa_override = True
	frappe.twofactor.get_link_for_qrcode = get_standalone_setup_link


def set_no_store_headers(response, request):
	if response and request and request.path.startswith(_API_PREFIX):
		response.headers["Cache-Control"] = "no-store, private"
		response.headers["Pragma"] = "no-cache"
		response.headers["Referrer-Policy"] = "no-referrer"
	return response
