# MealScout: Deployment Guide

**Live (24 Dec 2026): https://mealscout-seven.vercel.app** on Vercel (free Hobby plan, project `mealscout`, connected to this GitHub repository; production branch `main`) with MongoDB Atlas M0 (free, Mumbai). See §0. Sections 1–9 describe the earlier Docker/VM options, kept for reference.

## 0. Vercel (one project, one domain)

| Part | On Vercel | Entry |
|---|---|---|
| Website (React PWA) | Static files from `frontend/dist` | `vercel.json` build settings; every non-API path falls back to `index.html`, so refreshing any page works |
| API (Express) | Node.js Function | `api/index.mjs` (rewrites `/api/*`). Same origin as the website, so the login cookies work |
| AI service (FastAPI: matching + OCR) | Python Function | `api/aiservice.py` (rewrites `/_ai/*`). Packages in the root `requirements.txt`, about 424 MB on Linux, under Vercel's 500 MB Python limit (scikit-learn was replaced by an identical numpy TF-IDF to fit) |
| Scheduled jobs | Vercel Cron | `/api/internal/cron/alerts` daily at 03:30 UTC (09:00 IST), `/api/internal/cron/maintenance` daily at 21:00 UTC (02:30 IST). The free Hobby plan allows only daily cron jobs, so price alerts are checked once a day instead of every 15 minutes |
| Database | MongoDB Atlas M0 (512 MB) | `MONGODB_URI`, as the database user `mealscout-app` (role `readWrite@mealscout` only, scoped to the MealScout cluster). The Atlas admin user is for seeding from your own computer, never for the app. Network access must allow `0.0.0.0/0` (Vercel has no fixed IPs) |

**Environment variables (Vercel → Project → Settings → Environment Variables, Production):**
`NODE_ENV=production`, `DATA_MODE=demo`, `ENABLE_JOBS=false`, `MONGODB_URI`, `JWT_ACCESS_SECRET`, `DATA_ENCRYPTION_KEY` (new random values), `FRONTEND_ORIGINS` and `APP_URL` (`https://<your domain>`), `AI_SERVICE_URL=https://<your domain>/_ai`, `AI_SERVICE_TIMEOUT_MS=8000`, `AI_HEALTH_TIMEOUT_MS=10000`, `AI_SHARED_SECRET` and `CATALOG_URL=https://<your domain>/api/internal/ai-catalog` (the AI function pulls the dish list after a cold start), `CRON_SECRET`, `AI_DOCS=false`, `AI_LLM=off` (the AI service keeps its rule-based parser and template explanations; Gemini stays with the assistant), plus the optional `SMTP_*`, `EMAIL_FROM`, `GOOGLE_CLIENT_ID`, `GEMINI_API_KEY`, `YOUTUBE_API_KEY`. Secrets live only in Vercel and your local `backend/.env`, never in Git.

**Limits to know (Hobby):**
- Request bodies are capped at 4.5 MB, so the browser shrinks bill images to under 4 MB before upload.
- Rate limits and caches are per function instance, which is weaker than on a single server.
- The first request after a quiet period is slower (cold start). The first OCR call loads the model, which takes a few seconds.
- Hobby is for personal, non-commercial use.

**Verified on the live site (24 Dec 2026):** the live API suite (`LIVE_API=https://mealscout-seven.vercel.app/api LIVE_ORIGIN=https://mealscout-seven.vercel.app npm run test:live`, 19 pass, the admin test skipped without admin credentials) and the browser suite (`node scripts/e2e/ui-smoke.mjs --base https://mealscout-seven.vercel.app --bills <dir>`, every page in light/dark on phone, tablet and desktop, the flows, the PWA checks).

**Verified on 25 Dec 2026:** live API suite 20/20, including admin features and access control, with a temporary admin that has 2FA. Browser suite with CSP-violation checks and all 8 admin tabs. Local email flow (`node scripts/e2e/auth-email.mjs`) 62/62.
**Manually verified by the owner (25 Dec 2026):** Google sign-in on the live site (new OAuth client, app "In production"), and real delivery of a MealScout test email to the owner's Gmail inbox. A Gmail-alias test account received and used both the verification link and the password-reset link (checked in Atlas: both tokens used, email verified), and was then deleted. The owner's Google account is the production admin with 2FA enabled (secret stored encrypted); it is the only account in production.
To make another production admin, run `npm --prefix backend run create-admin -- --email <address>` with `MONGODB_URI` set to the Atlas admin URI from `backend/.env.atlas`. On Windows, preload public DNS: `node --import "data:text/javascript,import dns from 'node:dns';dns.setServers(['8.8.8.8','1.1.1.1']);" scripts/seed/create_admin.mjs --email <address>`. The new admin then enables 2FA under Profile → Security before /admin opens.
With email switched on, the live suite creates its two `@example.test` accounts directly in the database named by `MONGODB_URI`: point it at Atlas for a production run, or they land in your local database.

**Known limits on the free plans:** the 4.5 MB request limit (bill images are shrunk in the browser); daily-only cron jobs, so price alerts are checked once a day; per-instance rate limits and caches; cold starts (the first AI/OCR call after a quiet period takes a few seconds); the Atlas cluster accepts connections from anywhere (`0.0.0.0/0`), protected by its user and password; Hobby is for personal, non-commercial use.

**Security headers:** `vercel.json` sends a Content-Security-Policy for the site's pages (scripts only from MealScout and Google Sign-In; the inline theme script in `frontend/index.html` is allowed by its sha256 hash, which `frontend/tests/csp.test.js` keeps in step). If you edit that inline script, update the hash, computed on the file with LF line endings. The API sends its own stricter policy.

**Admin tests on production:** `node scripts/e2e/with-temp-admin.mjs "npm --prefix backend run test:live" "node scripts/e2e/ui-smoke.mjs --base https://<your domain> --admin-only"` with `MONGODB_URI` (Atlas admin), `LIVE_API` and `LIVE_ORIGIN` set. It creates a temporary admin with 2FA, runs the tests, and deletes it.

**Future updates:** push to `main` and Vercel builds and deploys automatically (the project is connected to the GitHub repository). Every other branch gets a preview URL. To change a setting, edit the environment variable in Vercel and redeploy. To reseed the hosted data, run `npm run seed` and `node scripts/dataset/seed_india.mjs --mode medium` with `MONGODB_URI` pointing at Atlas. They update the demo and India dataset records (seed_db also replaces the demo generator's own simulated price history). `--fresh` (seed_db) and `--prune` (seed_india) remove more catalogue data, so leave them off. Neither script touches user accounts.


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

## 9. Plan: run MealScout in the cloud for your phone (11 Dec 2026, not started)

Goal: open MealScout on an Android phone over HTTPS and install it as a PWA, with the laptop switched off. Nothing below has been created, bought or deployed. Each step marked **Approval** waits for you. Free-tier terms were checked on 11 Dec 2026 from public sources. They change often, so re-check them on the provider's own page before signing up.

### Option A (recommended to try first): one free cloud VM, ₹0/month

Run the existing `docker compose` stack (all four parts, including MongoDB) on an **Oracle Cloud Always Free** Arm VM.

- **Why it fits:** the stack needs about 1.5 GB of RAM, and the free Arm allowance is far larger: reported as cut from 4 OCPU / 24 GB to **2 OCPU / 12 GB** in mid-2026. MongoDB stays inside the VM, so there is **no `mongodb+srv://` URI and no mongoose 9 upgrade** (§4.1). It is the same setup that is tested locally.
- **HTTPS for the PWA:** a free DuckDNS subdomain (for example `yourname.duckdns.org`) plus **Caddy** on the VM, which obtains and renews a Let's Encrypt certificate automatically and forwards to the website container (`127.0.0.1:8080`). One origin, as §2 requires.
- **Catches:**
  - Sign-up asks for a credit/debit card for identity checks. Stay on the free tier, with no upgrade to pay-as-you-go.
  - Free Arm capacity is often "out of capacity" in popular regions, so several attempts may be needed.
  - Oracle can reclaim Always Free VMs that sit idle.
  - You maintain the VM (updates, backups).
- **Backups:** a daily `backup_db.mjs` / `mongodump` from cron into the VM's free block storage, plus an occasional copy downloaded to your laptop.

### Option B (fallback, reliable): small paid VPS, about ₹400–1,000/month

Same setup as A on any VPS with **2 GB of RAM**. Reported Oct–Nov 2026 prices: Indian providers from about ₹360/month plus GST, Vultr about $10, DigitalOcean Bangalore about $12 (1 vCPU / 2 GB). Always on, no capacity hunting, no cold starts. Compare **renewal** prices, not introductory multi-year prices.

### Option C (no card, but slow): Render free + MongoDB Atlas free

The website as a free static site, and the API and AI service as two free web services (512 MB RAM, 0.1 CPU), with the data in an **Atlas M0** free cluster (512 MB storage; MealScout uses about 206 MB today).

- **Not recommended for daily use:**
  - Free services **sleep after 15 minutes** and take about a minute to wake. With two services, the first request after a break can take one to two minutes.
  - 750 free hours a month are shared by the workspace.
  - OCR may exceed 512 MB.
  - There is no persistent disk.
  - Atlas M0 has no backups.
- **Needs code work first:** the **mongoose 8 → 9 major upgrade** (§4.1) and a same-origin `/api` rewrite on the static site.

**Chosen: Option A (12 Dec 2026).** The ready-to-use files and the full click-by-click guide are in [`deploy/oracle/`](deploy/oracle/README.md): production compose with Caddy (automatic HTTPS), VM setup script, daily backup script. Not yet run on a real VM.

### Steps for Option A (each "you" step is done by you, privately)

1. **Approval:** choose A (or B/C).
2. You create the cloud account (and the DuckDNS subdomain). Keep all passwords and keys to yourself. I never need them in chat.
3. Create an Ubuntu Arm VM and open ports 80/443 only (not 5000/8000/27017).
4. Install Docker; `git clone` the repository (after `feat/final-functionality` is merged or checked out).
5. Create `backend/.env` on the VM from §3: `NODE_ENV=production`, new random `JWT_SECRET`/cookie secrets, `CLIENT_ORIGIN=https://<your domain>`. It is never committed.
6. `docker compose up -d --build`, then put Caddy in front: `<your domain> { reverse_proxy 127.0.0.1:8080 }`.
7. Data:
   - **Approval:** either copy the current local database with `backup_db.mjs` (keeps today's users, favourites, history), or start fresh with the seed dataset.
8. `npm run create-admin` on the VM with your private password; turn on admin 2FA (required in production).
9. Smoke test from the laptop: `/api/ready`, sign-up/login, Budget Finder, Bill Scanner.
10. On the phone, open `https://<your domain>` in Chrome, then use **Add to Home screen / Install app**.
11. Set up the daily backup cron and test one restore.

### Costs and approvals summary

| Item | A | B | C |
|---|---|---|---|
| Monthly cost | ₹0 | about ₹400–1,000 | ₹0 |
| Card needed | Yes (verification) | Yes | No (Render free), No (Atlas M0) |
| Always on | Yes | Yes | No (sleeps) |
| Code changes before deploy | None | None | mongoose 9 upgrade + rewrite |
| Your approvals | provider, account, data choice | provider, payment, data choice | provider, mongoose 9 upgrade, data choice |

The domain is free with DuckDNS. A custom `.in`/`.com` domain is optional, at about ₹500–1,000 a year.
