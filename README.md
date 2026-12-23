# MealScout

**AI-Powered Food Price Comparison & Intelligent Savings Platform**
*One Search. Five Platforms. Smarter Food Savings.*

MealScout compares the **complete bill** for a dish across Swiggy, Zomato, EatClub, EatSure and Toing at your location. The bill covers item, delivery, platform fee, packaging, taxes and small-order fee, minus the best eligible coupon. MealScout ranks the options, explains the recommendation, and adds price history, alerts, a smart cart, Meal Lens spending analytics, an AI assistant, a PWA and a Chrome extension.

> ⚠️ **Data honesty.** None of the five platforms offers an open price feed for comparison apps (see `documentation/research/PHASE1_FEASIBILITY.md`). The project therefore ships with a **clearly labelled simulated dataset** (demo mode), admin CSV import for real curated observations, and adapter slots for authorised partner APIs. Demo prices are never shown as live.

| Folder | What it is |
|---|---|
| `backend/` | Express + MongoDB REST API: auth, location, adapters, bill/coupon/ranking engine, alerts, Meal Lens, admin |
| `ai-service/` | FastAPI: normalisation, RapidFuzz, embeddings, hybrid matcher, query parser, evaluation |
| `frontend/` | React + Vite + Tailwind PWA |
| `extension/` | Chrome/Edge Manifest V3 extension |
| `datasets/` | simulated demo data, CSV template, validation and labelled AI data; `datasets/india/` holds the India-wide dataset (GeoNames geography, dish master, generated listings) |
| `scripts/` | dataset generator, cleaner, DB seed, admin creation, API-doc generator |
| `documentation/` | feasibility study, architecture, DB schema, API (OpenAPI + Postman), security, testing, deployment, viva |

**Project documents:** [SYSTEM_ARCHITECTURE.md](SYSTEM_ARCHITECTURE.md) · [DEMO_GUIDE.md](DEMO_GUIDE.md) · [TEST_REPORT.md](TEST_REPORT.md) · [PROJECT_STATUS.md](PROJECT_STATUS.md) · [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) · [FULL_IMPLEMENTATION_PLAN.md](FULL_IMPLEMENTATION_PLAN.md)

**Technologies:** React 18 + Vite + Tailwind CSS (PWA) · Node.js + Express + Mongoose · MongoDB 7 · Python 3 + FastAPI, RapidFuzz, TF-IDF / optional MiniLM embeddings, RapidOCR (local OCR on onnxruntime) · Chrome MV3 extension. No paid APIs are required.

**Quick start (after the one-time setup in §1–3):** `powershell -ExecutionPolicy Bypass -File .\start-mealscout.ps1` starts MongoDB, the AI service, the API and the website, checks each one and opens http://localhost:5173. Stop everything with `.\start-mealscout.ps1 -Stop`.

---

## 1. Install the tools (Windows, one time)

| Tool | Version | Get it |
|---|---|---|
| Node.js | 20 LTS or 22 | https://nodejs.org |
| Python | 3.11 – 3.13 | https://www.python.org (tick **Add to PATH**) |
| MongoDB | Community 7 **or** a free Atlas M0 cluster | https://www.mongodb.com/try/download/community · https://www.mongodb.com/atlas |
| Git, VS Code | latest | https://git-scm.com · https://code.visualstudio.com |

Check in **PowerShell**:

```powershell
node -v; npm -v; python --version; mongod --version
```

## 2. Configure

```powershell
cd mealscout
Copy-Item backend\.env.example backend\.env
Copy-Item ai-service\.env.example ai-service\.env
Copy-Item frontend\.env.example frontend\.env
# generate two secrets and paste them into backend\.env (JWT_ACCESS_SECRET, DATA_ENCRYPTION_KEY)
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

If you use Atlas, set `MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>/mealscout` in `backend\.env`, and add your IP under Atlas → Network Access.

## 3. Install dependencies & seed the demo data

```powershell
# Backend
cd backend; npm install; npm run seed; cd ..

# AI service (virtual environment recommended)
cd ai-service
python -m venv .venv; .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
# optional, real sentence embeddings (~90 MB model + PyTorch):  pip install -r requirements-ml.txt
cd ..

# Frontend
cd frontend; npm install; cd ..
```

If PowerShell blocks `Activate.ps1`, run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once.

### Optional: India-wide dataset

`npm run seed` loads the demo data: 508 fictional outlets in 49 localities across Mumbai, Thane, Kalyan, Dombivali and
Navi Mumbai, on Swiggy, Zomato, Toing, EatClub and EatSure, plus 137 local restaurants that are on no app ("Direct from
restaurant"). Regenerate it with `python scripts/seed/generate_demo_dataset.py`. To add the India-wide dataset on top of it, run the steps
below. They cover all 36 states/UTs, 6,576 cities, 155k localities and PIN codes from GeoNames, 2,096 dishes in 73
cuisines, and synthetic outlets and offers. User data and the demo data are never overwritten.

```powershell
node scripts/dataset/backup_db.mjs
.\ai-service\.venv\Scripts\python.exe -I -X utf8 scripts/dataset/fetch_sources.py
.\ai-service\.venv\Scripts\python.exe -I -X utf8 scripts/dataset/build_geo.py
.\ai-service\.venv\Scripts\python.exe -I -X utf8 scripts/dataset/build_dishes.py
.\ai-service\.venv\Scripts\python.exe -I -X utf8 scripts/dataset/generate_listings.py --mode medium --seed 20261208
node scripts/dataset/seed_india.mjs --mode medium      # about 5 minutes the first time
```

See [INDIA_FOOD_DATASET.md](INDIA_FOOD_DATASET.md), [DATASET_IMPORT_GUIDE.md](DATASET_IMPORT_GUIDE.md),
[DATASET_ARCHITECTURE.md](DATASET_ARCHITECTURE.md), [DATASET_SCHEMA.md](DATASET_SCHEMA.md),
[DATASET_SOURCES.md](DATASET_SOURCES.md) and [DATASET_QUALITY_REPORT.md](DATASET_QUALITY_REPORT.md).
Places and PIN codes: GeoNames (CC BY 4.0). Outlets, prices and offers remain simulated demo data.

Exports (CSV / JSON / MongoDB JSON), validation, verified-feed import and automated refresh are covered in
[DATASET_IMPORT_GUIDE.md §7–10](DATASET_IMPORT_GUIDE.md#7-export-and-validate-csv-json-mongodb-json). Current counts:
[DATASET_COVERAGE_REPORT.md](DATASET_COVERAGE_REPORT.md). Tests and limitations: [DATASET_VALIDATION_REPORT.md](DATASET_VALIDATION_REPORT.md).

```powershell
.\ai-service\.venv\Scripts\python.exe -I -X utf8 scripts/dataset/export_dataset.py --mode medium
.\ai-service\.venv\Scripts\python.exe -I -X utf8 scripts/dataset/validate_dataset.py --mode medium
node scripts/dataset/refresh_dataset.mjs        # expire offers, switch off stale real prices, show last refresh
```

## 4. Run (three terminals)

```powershell
# Terminal 1 – AI service  (http://localhost:8000/health, docs at /docs)
cd ai-service; .\.venv\Scripts\Activate.ps1; uvicorn main:app --reload --port 8000 --env-file .env

# Terminal 2 – API  (http://localhost:5000/api/health)
cd backend; npm run dev

# Terminal 3 – website  (http://localhost:5173)
cd frontend; npm run dev
```

**Create an admin** (no default passwords exist):

```powershell
cd backend; npm run create-admin -- --email you@example.com --name "Your Name"
```

**Docker alternative:** `docker compose up --build`, then `docker compose exec backend node ../scripts/seed/seed_db.mjs`. The app runs at http://localhost:8080.

**Extension:** open `chrome://extensions` → Developer mode → **Load unpacked** → select the `extension` folder.

## 5. Test

```powershell
cd backend;    npm test            # unit + API integration (downloads an in-memory MongoDB on first run)
cd ai-service; pytest -q           # matching, parser, API
cd ai-service; python -m app.evaluation.evaluate   # regenerates documentation/testing/AI_EVALUATION.md
cd frontend;   npm test; npm run build
node --test extension/tests/adapters.test.mjs
```

With the whole app running (`start-mealscout.ps1`), two more suites test the real thing, not mocks:

```powershell
cd backend; npm run test:live      # 19 workflows on the real DB, AI service and local OCR (creates + deletes its own test users)
node scripts/e2e/ui-smoke.mjs      # real Chrome: 12 pages × phone/tablet/desktop × light/dark + Budget Finder click-through
```

**Admin tests** need an admin account. Either use your own (created with `npm run create-admin`), with the password typed privately:

```powershell
$env:LIVE_ADMIN_EMAIL = "<admin email>"
$s = Read-Host "Admin password" -AsSecureString
$env:LIVE_ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
cd backend; npm run test:live; cd ..                  # 20/20 incl. the admin workflow
node scripts/e2e/ui-smoke.mjs --admin-only            # signs in through the UI and opens all 8 admin tabs
Remove-Item Env:LIVE_ADMIN_PASSWORD
```

or let a throwaway admin run them (random password, never shown; account and test data deleted afterwards; development only):

```powershell
node scripts/e2e/with-temp-admin.mjs "npm --prefix backend run test:live" "node scripts/e2e/ui-smoke.mjs --admin-only"
```

Results and coverage: [TEST_REPORT.md](TEST_REPORT.md).

## 6. Demo script (≈10 min)

Full presenter script with fallbacks: [DEMO_GUIDE.md](DEMO_GUIDE.md).

1. Open the home page as a guest. Note the yellow **Demo mode** banner.
2. Set the location to **Nerul** and search **"chiken biryani"** (typo on purpose).
3. Open a result to see the **Compare** page: summary tiles, explanation, outlet groups. Expand a row to show the bill breakdown and Find Best Coupon.
4. Switch ranking to Cheapest, Fastest and Highest rated, adjust the weights, and set quantity to 2.
5. Scroll to the **Smart alternatives**. Open **Price history** to see the chart and Deal Intelligence.
6. Register, sign in, save a favourite and create a **price alert**.
7. Add two dishes from different restaurants to the **Smart cart** → Compare basket to see the split plan.
8. Open **AI Assistant**: "Dinner for two under ₹500 near Vashi".
9. Open **Meal Lens**, add an expense and set a budget.
10. Admin → Menu → **Simulate drop** on the alerted listing. Show the notification, then CSV import preview.
11. Show the extension popup, install the PWA, then present `AI_EVALUATION.md` and the security tests.

## Deployment

Not deployed. [DEPLOYMENT.md](DEPLOYMENT.md) covers production settings, the upgrades required before going live, data migration and hosting options.

## 7. Common errors

| Symptom | Fix |
|---|---|
| `Invalid environment configuration` | Fill `JWT_ACCESS_SECRET` / `DATA_ENCRYPTION_KEY` (≥ 32 chars) in `backend\.env` |
| `ECONNREFUSED 127.0.0.1:27017` | Start MongoDB (`net start MongoDB`) or use an Atlas URI |
| Red banner "Cannot reach the MealScout server" | The backend isn't running on port 5000 |
| Search says "We don't cover …" | Use a seeded locality (Vashi, Nerul, Kharghar, Andheri, …) or run `npm run seed` |
| `ready` shows aiService down | Start the AI service. Search still works through the JS fallback |
| CSRF 403 in Postman | Call `GET /api/auth/csrf`, then send header `X-CSRF-Token` = `ms_csrf` cookie |

See `PROJECT_STATUS.md` for what is implemented, tested, demo-only or blocked.
