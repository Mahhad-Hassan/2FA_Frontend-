# AgroVisions authenticator setup

This project contains one standalone React/Tailwind 2FA setup page and a separate reference Frappe app in `frappe_app\agrovisions_2fa`. It has no login or dashboard UI. The React client now targets the existing live `frappe_2fa_frontend` app's API.

## Native Frappe flow

The live site reports Frappe/ERPNext 16.61.0 in the authenticated Desk boot. During the user's first login after password authentication (not merely when an administrator creates the User record), its native OTP App flow creates and stores the user's TOTP secret, builds the `otpauth://` provisioning URI, caches a random setup key with the user and URI, and emails a native `/qrcode?k=...` link. Native OTP verification alone marks setup complete. The local custom app delegates to those native operations.

The live Desk reports Frappe/ERPNext 16.61.0 and `frappe_2fa_frontend` 0.0.1. The workspace does not contain that app's full source; its API and hook snippets were provided separately. The `agrovisions_2fa` directory is an earlier alternative integration and is not the app currently installed on the live site.

## Cloudflare Pages

The project is configured for the Pages project `agrovisions-2fa` in [wrangler.jsonc](D:/app/wrangler.jsonc). It is a static React/Vite site; use:

- Build command: `npm run build`
- Build output directory: `dist`
- Final setup route: `https://agrovisions-2fa.pages.dev/2fa-setup`

`public/_redirects` internally rewrites direct `/2fa-setup` requests to the site root without dropping the setup token query. `public/_headers` disables caching and referrers on the setup route and HTML entry point.

For Git-connected production builds, set the following under Cloudflare Dashboard > Workers & Pages > `agrovisions-2fa` > Settings > Variables and Secrets > Production:

- `VITE_FRAPPE_API_BASE_URL`: the HTTPS origin of the Frappe API. This is compiled into the public frontend at build time; it is configuration, not a secret.

The React app reads `VITE_FRAPPE_API_BASE_URL`. The provided live app source hardcodes its email destination as `https://agrovisions-2fa.pages.dev/` in `FRONTEND_2FA_URL`; changing that destination requires updating the installed Frappe app source. Do not put credentials, TOTP secrets, API keys, or passwords in Pages variables.

For direct uploads, Vite compiles the API origin into the static JavaScript during the build. Copy `.env.production.example` to `.env.production`, set `VITE_FRAPPE_API_BASE_URL` to the Frappe HTTPS origin, then run `npm run build`; `.env.production` is ignored by Git. The current deployment was built with the supplied Frappe origin as a temporary build environment variable.

For Git-connected Pages builds, connect the repository, name the Pages project `agrovisions-2fa`, set the project root to `/`, and use the build settings above. The project folder is not currently connected to a Git remote. Alternatively, with `.env.production` configured and after explicit approval and Cloudflare authentication, build and publish with:

```powershell
npm run build
npx wrangler pages deploy dist --project-name agrovisions-2fa
```

Do not publish until the production variables are configured and the backend prerequisites below are resolved.

The production frontend calls Frappe cross-origin. A read-only preflight to the live site did not return `Access-Control-Allow-Origin` for `https://agrovisions-2fa.pages.dev`; the site's `allow_cors` must include that exact origin before the React API can work. No backend settings were changed.

Production build:

```powershell
npm run build
```

The production frontend has been published at `https://agrovisions-2fa.pages.dev/2fa-setup` after confirmation. It is a frontend-only deployment; Frappe was not changed.

## Frontend configuration

Copy `.env.example` to `.env.local` and set values for your environment:

```dotenv
FRAPPE_ORIGIN=
VITE_FRAPPE_API_BASE_URL=
```

- Leave `VITE_FRAPPE_API_BASE_URL` empty when `/api` is available through the same origin or the Vite development proxy.
- Set `FRAPPE_ORIGIN` to the backend origin only for local development proxying. No backend host is hardcoded in the source.
- `VITE_2FA_SETUP_URL` is a Frappe custom-app setting, not a React variable. Configure it only on Frappe with the complete public route ending in `/2fa-setup`.

Run the frontend:

```powershell
npm install
npm run dev
```

For production, build the React app and serve it over HTTPS with SPA fallback for `/2fa-setup`. When using separate origins, configure Frappe CORS for the exact React origin. The setup API uses guest-only, one-time bearer tokens and does not rely on an authenticated Frappe browser session.

## Existing Frappe integration

The authenticated Desk reports Frappe 16.61.0 and `frappe_2fa_frontend` 0.0.1. The supplied `__init__.py` replaces Frappe's QR email-link helper and sends the native key to the Pages root as `?k=...`. The supplied API module exposes `validate_setup_token` and `get_setup_qr` under the nested Python module path `frappe_2fa_frontend.frappe_2fa_frontend.api`. React now calls those methods and supports both `k` and `token` query names.

The app's complete source is not in this workspace; only its API, hook, and package-init snippets were provided. The separate `frappe_app\agrovisions_2fa` directory is an older alternative and is not required for this integration. The live CORS preflight did not authorize the Pages origin, so the existing site config still needs the exact origin before browser API requests will work. No backend settings were changed.

SSH to the provided bench host remains unavailable: `vm10` does not resolve in this workspace. After VPN/DNS is restored, use the following read-only checks to verify the installed app and source:

### Connect to the Frappe bench

From a machine that is connected to the server's VPN/network, try:

```shell
ssh mahhad@vm10
cd ~/frappe-bench
pwd
bench version
find sites -mindepth 1 -maxdepth 1 -type d -printf '%f\n'
find apps -mindepth 1 -maxdepth 1 -type d -printf '%f\n'
bench --site <site-name> list-apps
```

Do not send passwords, private keys, or `` contents in chat. `bench version` and `list-apps` verify the backend environment.

If you need to bring an existing custom app source into this workspace, copy only that app directory from the server (not the whole bench), or provide its Git remote:

```powershell
scp -r mahhad@<server-host>:~/frappe-bench/apps/<custom-app> D:\app\frappe_app\<custom-app>
```

Do not install the alternative `agrovisions_2fa` app for this setup. Use the already-installed `frappe_2fa_frontend` app's source and configured API contract.

## Security behavior

1. The setup link keeps Frappe's original random cache key (`k` or `token`); React removes it from the address bar immediately and sends it only in a POST body.
2. The React app calls `frappe_2fa_frontend.frappe_2fa_frontend.api.validate_setup_token` and then `get_setup_qr`, passing the native key as `key`.
3. Frappe's own QR generator renders the cached provisioning URI. The API returns its base64 SVG and user identifier; the TOTP secret/URI are not returned as text.
4. The QR endpoint deletes the native QR cache after retrieval, so the link is one-time-use. The React app does not poll setup status because the supplied integration has no guest status endpoint.
5. Scanning the QR does not finish setup. Enter the authenticator code on Frappe's original login verification page; the React page cannot confirm completion without the login `tmp_id`.
6. Cross-origin calls require Frappe `allow_cors` to include the exact Pages origin `https://agrovisions-2fa.pages.dev`.
7. The supplied API response has no company name, so the header uses a neutral label unless the backend adds that field.

## End-to-end test before production

Use a staging site on the same Frappe release:

1. Enable Two-Factor Authentication with the `OTP App` method.
2. Configure Frappe CORS for the exact Pages origin and ensure the frontend build uses `https://dev04.agrovisions.pk` as its API base.
3. Trigger the normal first-login setup email and confirm the React link preserves Frappe's `k` query parameter.
4. Open it; verify token validation succeeds and the Frappe-generated QR appears.
5. Confirm a second QR retrieval is rejected after the first retrieval removes the native cache keys.
6. Scan the QR and complete verification on the original Frappe login tab.
7. Confirm configured accounts do not receive another QR.

Local checks:

```powershell
npm run build
npm run lint
```
