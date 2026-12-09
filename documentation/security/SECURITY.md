# Security design & test plan

No system is "100% secure". This document lists the controls that are implemented, how they are tested, and known limitations.

## Controls (OWASP Top 10 / API Top 10 mapping)

| Risk | Control in MealScout | Where |
|---|---|---|
| Broken access control / BOLA | Every user-owned query is filtered by `userId`; admin routes use `requireRole('admin')`; ownership is checked server-side | `controllers/userController.js`, `routes/index.js` |
| Mass assignment / role escalation | Zod schemas whitelist fields; `role` is never accepted from clients; admins are created only by CLI | `validators/schemas.js`, `scripts/seed/create_admin.mjs` |
| Cryptographic failures | bcrypt (cost 12); refresh/verify/reset tokens are random 256–384-bit values stored as SHA-256; 2FA secrets are AES-256-GCM encrypted; HTTPS and `Secure` cookies in production | `security/` |
| Injection (NoSQL) | Keys starting with `$`, keys containing `.` and prototype keys are stripped; Zod type validation; regex input escaped | `utils/sanitize.js`, `middleware/validate.js` |
| XSS | React escapes output; the API serves JSON with a `default-src 'none'` CSP; the extension builds DOM with `textContent` | `app.js`, `extension/popup/popup.js` |
| CSRF | Double-submit token required for cookie-authenticated writes; `SameSite=Lax` cookies | `middleware/security.js` |
| SSRF | The URL resolver parses only and never fetches; host allowlist by exact domain or subdomain | `controllers/foodController.js#resolveUrl` |
| Auth failures | Generic login/register/reset responses; per IP+email login limiter; account lock after 8 failures; short-lived access JWT (15 min); refresh rotation with **reuse detection** (revokes the whole token family); sessions revoked after reset/password change; optional TOTP 2FA, mandatory for admins in production | `controllers/authController.js` |
| Security misconfiguration | Helmet, strict CORS allowlist, 100 kb body limit, `x-powered-by` off, production refuses placeholder secrets | `app.js`, `config/env.js` |
| Vulnerable components | `npm audit`, `pip-audit`, Dependabot | `.github/` |
| Logging/monitoring | Audit log for auth, security, admin and data events; integration stats | `models/admin.js` |
| Upload abuse | 5 MB limit, `.csv`/`.json` only, safe filename regex, schema validation, spreadsheet-formula rejection, admin-only dataset import, safe CSV export | `routes/index.js`, `services/importService.js` |
| AI / prompt injection | User text is data; LLM output is limited to a fixed schema and validated; only allowlisted backend functions run; explanations that contain numbers not in the facts are rejected; rate and cost limits | `ai-service/app/recommendations/`, `services/assistantService.js` |
| Privacy | GPS only on click; no background tracking; data export/delete; personalisation and history can be switched off; MealScout never asks for platform passwords, OTPs or cards | frontend `Profile.jsx`, `LocationContext.jsx` |

## Automated security tests

- `backend/tests/security.test.js`: sanitiser, password policy, JWT type confusion, AES-GCM tamper detection.
- `backend/tests/api.test.js`:
  - user enumeration
  - CSRF rejection
  - mass assignment of `role`
  - refresh-token reuse (family revocation)
  - guest/admin access control
  - cross-user deletion (expects 404)
  - NoSQL operator login payload (expects 400)
  - SSRF attempts against `169.254.169.254` and a look-alike domain
- `extension/tests/adapters.test.mjs`: look-alike domains are not recognised.

## Manual / tool-based testing (run only against your own environment)

1. `npm audit --omit=dev` (backend, frontend) and `pip-audit -r ai-service/requirements.txt`
2. OWASP ZAP baseline scan of `http://localhost:5173` and `http://localhost:5000/api`: `docker run -t ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t http://host.docker.internal:5000/api/health`
3. Record findings, fixes and accepted risks in the table below.

| Date | Tool | Finding | Severity | Fix / decision |
|---|---|---|---|---|
| _to fill_ | | | | |

## Known limitations

- The rate limiter and cache are in memory. Use Redis when running more than one instance.
- Email delivery needs real SMTP. Without it, development emails go to `backend/dev-mailbox.log`.
- Admin 2FA is enforced only when `NODE_ENV=production`.
- Compromised-password checks use a small local list, not a breach API.
