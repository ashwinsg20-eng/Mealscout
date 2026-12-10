# MealScout: Deployment Guide (prepared, not deployed)

**Status, 10 Dec 2026:** MealScout runs locally only. Nothing has been deployed, and no hosting, database or email account has been created or paid for. Every step below that needs an account or could cost money is marked **(needs owner approval)**.

## 1. What gets deployed

| Part | Folder | Container | Notes |
|---|---|---|---|
| Website (React PWA) | `frontend/` | `frontend/Dockerfile`: build, then nginx | nginx serves the app and **proxies `/api` to the backend** |
| API (Express) | `backend/` | `backend/Dockerfile` (Node 20, non-root, health check) | Needs the secrets in §3 |
| AI service (FastAPI + OCR) | `ai-service/` | `ai-service/Dockerfile` (Python 3.12, non-root) | Includes offline OCR for the Bill Scanner. Uses about 350 MB of RAM |
| Database | n/a | `mongo:7` (compose) or a hosted MongoDB | About 160 MB of data + 46 MB of indexes today |

`docker compose up --build` runs all four on one machine (http://localhost:8080). Docker is not installed on the development laptop, so **the images have not been built here**. Build them once before relying on them.

## 2. Keep one origin (important)

Login uses HTTP-only cookies with `SameSite=Lax` plus a CSRF cookie. Serve the website and the API from the **same site**, for example `https://mealscout.example/` and `https://mealscout.example/api/`. The bundled nginx config does exactly this. If you put the website and the API on two unrelated domains, browsers will not send the login cookies, and sign-in will appear to work and then fail.

On a platform that runs containers separately (not compose), change `proxy_pass http://backend:5000;` in `frontend/nginx.conf` to the API's internal address.

## 3. Production settings (`backend/.env`, never committed)

| Variable | Production value |
|---|---|
| `NODE_ENV` | `production`. Enables secure cookies, production rate limits and mandatory admin 2FA. The API refuses to start with the `change-me` placeholder secrets |
| `JWT_ACCESS_SECRET`, `DATA_ENCRYPTION_KEY` | New random values, at least 48 bytes each: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. Don't reuse the development values |
| `MONGODB_URI` | The hosted database URI (keep it secret) |
| `FRONTEND_ORIGINS`, `APP_URL` | `https://<your domain>` (comma-separate if the browser extension also needs access) |
| `AI_SERVICE_URL` | The AI service's internal address (compose: `http://ai:8000`) |
| `DATA_MODE` | `demo` until real, licensed price data exists. The UI labels demo data either way |
| `SMTP_*`, `EMAIL_FROM` | Needed for email verification and password reset in production **(needs owner approval: email provider)** |
| `GOOGLE_CLIENT_ID`, `YOUTUBE_API_KEY` | Optional; both features have free fallbacks |

The compose file sets `NODE_ENV: development` for the API, so a local `docker compose up` works over plain http. For a real deployment, set `production` and serve over **HTTPS**; secure cookies need HTTPS.

## 4. Must-do before going live

1. **Upgrade the MongoDB driver (mongoose 8 → 9)** before connecting to a hosted cluster with a `mongodb+srv://` URI. The open critical advisory concerns SRV lookups. Retest everything afterwards (`npm test`, `npm run test:live`, the UI suite).
2. **Upgrade nodemailer (6 → 10)** before turning on real email.
3. Plan the remaining major upgrades (zod 4, react-router 7, jspdf 4, vite/vitest). See [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) §4.
4. Create the admin account on the hosted database with `npm run create-admin`, sign in, and turn on **2FA** (Profile → Security). Production requires 2FA for admin routes.
5. Enable automated backups on the hosted database. Locally: `node scripts/dataset/backup_db.mjs`. Backups contain user accounts, so keep them private.
6. Rate limits and caches are in memory: run **one** API instance, or add Redis first.
7. Keep the "simulated data" labels and the disclaimer. No platform offers an open price feed (see the README).

## 5. Moving the current data to a hosted database

```powershell
node scripts/dataset/backup_db.mjs                         # local → backups/<timestamp>/ (git-ignored)
# point backend/.env MONGODB_URI at the hosted database, then:
node scripts/dataset/backup_db.mjs --restore backups/<timestamp>
```
The restore fills empty collections only and never overwrites. Alternatively, seed a fresh database with `npm run seed` plus `node scripts/dataset/seed_india.mjs --mode medium` (README, "India-wide dataset"). Remove local test accounts first if you don't want them online.

## 6. Hosting choices (needs owner approval)

Any host that runs Docker containers works. Free tiers come and go, so check the current terms before choosing. Typical shapes:
- **One small VM** running `docker compose` (simplest, matches local), with a hosted MongoDB or the bundled `mongo` container plus backups. You need at least about 1.5 GB of RAM for all four parts.
- **Managed containers:** website + API + AI service as three services, with a hosted MongoDB. Keep the website and API under one domain (§2).

The AI service alone needs about 350 MB of RAM with OCR. Very small free instances (512 MB) may run out of memory under OCR load.

## 7. Continuous integration

`.github/workflows/ci.yml` already runs the backend, AI, frontend and extension tests and the production build on every push. It starts running as soon as the branch is pushed to GitHub (free for private repositories within GitHub's included minutes).

## 8. Changes made to prepare for deployment (10 Dec 2026)

- `frontend/nginx.conf`: `client_max_body_size 11m`. nginx's default of 1 MB would have rejected most bill screenshots (the app allows 10 MB) with HTTP 413.
- `ai-service/Dockerfile`: also installs `requirements-ocr.txt`, so the Bill Scanner's OCR works in the container (the image previously had no OCR).
- `backend/Dockerfile`, `frontend/Dockerfile`: `npm ci` instead of `npm install`, so images use the exact tested lockfile versions.
