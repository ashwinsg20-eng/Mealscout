# Deployment guide (low-cost)

Check current free-tier limits and pricing yourself before deploying; they change often.

| Part | Suggested host | Notes |
|---|---|---|
| Database | MongoDB Atlas M0 | Separate dev/prod clusters or databases; least-privilege DB user; restrict IP access |
| API (`backend/`) | Render or Railway web service | Build `npm install`; start `node src/server.js`; health check `/api/health` |
| AI (`ai-service/`) | Render or Railway | Start `uvicorn main:app --host 0.0.0.0 --port $PORT`; keep it private if your host allows, and set `AI_DOCS=false` |
| Frontend | Vercel or Netlify | Build `npm run build`, output `dist`, set `VITE_API_URL`; SPA fallback to `index.html` |

## Production environment (backend)

```
NODE_ENV=production
MONGODB_URI=<atlas uri for prod db>
JWT_ACCESS_SECRET=<64+ random hex>
DATA_ENCRYPTION_KEY=<64+ random hex>
FRONTEND_ORIGINS=https://<your-frontend-domain>,chrome-extension://<extension-id>
APP_URL=https://<your-frontend-domain>
AI_SERVICE_URL=https://<ai-service-url>
DATA_MODE=demo            # or real once you have curated/licensed data
SMTP_HOST=... SMTP_USER=... SMTP_PASS=...
GOOGLE_CLIENT_ID=...      # optional
```

## Cookies across domains

Auth cookies are `SameSite=Lax`. Two layouts work:

- **Recommended:** serve the frontend and API under one site, e.g. `app.example.com` and `api.example.com`, or put the API behind the frontend host with a `/api` rewrite (Vercel `rewrites`, Netlify `_redirects`: `/api/*  https://api.example.com/api/:splat  200`). Cookies then stay first-party.
- If the two sites are fully separate, you must switch cookies to `SameSite=None; Secure` (one place in `authController.js#cookieBase`). The CSRF token is still required.

## Checklist before going live

- [ ] HTTPS everywhere; HSTS on by default via Helmet
- [ ] Secrets set in the host's dashboard, never in Git
- [ ] `create-admin` run once; admin signs in and **enables 2FA** (required for admin routes in production)
- [ ] Atlas backups enabled; restore tested once
- [ ] `/api/ready` returns 200; uptime monitor configured
- [ ] CORS origins contain only your domains
- [ ] `npm audit` / `pip-audit` reviewed
- [ ] Deployed workflows verified: search, compare, register/login, alert, admin import

## Rollback

Keep the previous deployment on Render, Railway or Vercel. Roll back from the dashboard. Database changes are additive (no destructive migrations), so older builds keep working.
