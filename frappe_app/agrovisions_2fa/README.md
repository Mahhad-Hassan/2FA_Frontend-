# AgroVisions 2FA setup integration

This is a small Frappe custom app. It leaves Frappe's TOTP secret generation, provisioning URI, email delivery, OTP validation, and `_otplogin` completion flag in Frappe. It changes only the destination of Frappe's initial OTP App QR email link and adds token-exchange/status API methods for the React setup page.

The app wraps `frappe.twofactor.get_link_for_qrcode` at request startup because Frappe 16.61.0 calls that helper directly while building the native setup email. The live site's authenticated Desk reports Frappe 16.61.0, and the matching upstream source has the expected `(user, totp_uri)` signature. The wrapper delegates to the original helper first, preserving the existing user-bound TOTP secret and Frappe cache entries. The app does not edit Frappe core files. Because this is an internal helper rather than a public extension hook, run the staging integration checks against the exact deployed release and repeat them after upgrades.

## Configuration

Configure the exact setup URL in the Frappe site config, for example with `bench --site <site> set-config VITE_2FA_SETUP_URL https://agrovisions-2fa.pages.dev/2fa-setup`. The React app does not use this variable; it reads `VITE_FRAPPE_API_BASE_URL` for the backend origin. No host is hardcoded in the custom app.

The backend rejects missing, non-HTTPS, query-bearing, or fragment-bearing production URLs. Plain HTTP is allowed only for localhost development.

## Installation

Copy this app directory into the Frappe bench `apps` directory, then run:

```powershell
bench setup requirements
bench --site <site-name> install-app agrovisions_2fa
bench --site <site-name> set-config VITE_2FA_SETUP_URL <public-app-url>/2fa-setup
bench restart
```

Set `VITE_2FA_SETUP_URL` in the environment of the Frappe web workers as well if site config is not used. The production frontend calls Frappe cross-origin, so configure Frappe's `allow_cors` for the exact origin `https://agrovisions-2fa.pages.dev` (preserving any existing allowed origins; do not use `*`). The current live preflight has no `Access-Control-Allow-Origin` response for this origin. No live setting has been changed.

The setup link carries Frappe's existing random `k` cache key as a `token` query parameter. React removes it from the visible URL immediately and sends it in a no-store POST body. The API atomically redeems it once, deletes Frappe's original QR cache entries, and returns a short-lived in-memory status handle plus Frappe's SVG QR. It also resolves the setup user's effective ERPNext company default (user default first, then Global Defaults) to the Company's `company_name` for the page header; if no valid company is configured, the frontend shows a neutral label. The TOTP provisioning URI/secret is never returned as text or logged. The status endpoint reports success only after Frappe's native OTP login flow sets the user's `_otplogin` flag.

## Verification before deployment

On a non-production site running Frappe 16.61.0:

1. Enable System Settings > Two Factor Authentication and select `OTP App`.
2. Set `VITE_2FA_SETUP_URL` to the reachable React `/2fa-setup` URL.
3. Trigger the native first-login OTP App setup email.
4. Confirm the email points to the configured React URL with a `token` query.
5. Redeem the token once; confirm a second redemption is rejected and an expired link is rejected.
6. Scan the displayed QR and enter the generated code on the original Frappe login tab.
7. Confirm the React status changes to complete only after native verification.
8. Confirm no QR is returned after setup is complete.

Do not install directly on production before the test site passes these checks.
