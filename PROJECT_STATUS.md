# PROJECT_STATUS

_Last updated: 23 Dec 2026 (v1.0.0: all five apps in comparisons, nearest-outlet widening, Mumbai-region and local-restaurant data, location and seeding fixes) · 12 Dec 2026 (dataset v2 merged: exports, validation, verified-feed path, refresh, cashback; see [DATASET_VALIDATION_REPORT.md](DATASET_VALIDATION_REPORT.md)) · final functionality: 11 Dec 2026 · Phase: **final functionality and testing complete on the development laptop**. 212 automated checks pass, 0 fail, 0 skipped (the admin tests now run with a temporary admin). See [TEST_REPORT.md](TEST_REPORT.md), [FULL_IMPLEMENTATION_PLAN.md](FULL_IMPLEMENTATION_PLAN.md) and [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md)._

## Test status (23 Dec 2026, v1.0.0)

- Backend unit + API (in-memory MongoDB, `npm test`, one file at a time): **112/112**
- AI service pytest: **17/17** · dataset scripts pytest: **8/8**
- Frontend vitest: **17/17**, and `vite build` succeeds
- **Real Chrome** (`scripts/e2e/ui-smoke.mjs`) against the running app: all page checks (light/dark × phone/tablet/desktop) and the Budget Finder, Smart Cart and Cook Yourself flows pass
- Live workflows (`npm run test:live`) were not rerun for v1.0.0: they write to the running database

## Test status (10 Dec 2026, Windows 11 laptop)

Everything now runs on the real machine with real packages, a real seeded MongoDB, the real Python AI service and local OCR:

- Backend unit + API (in-memory MongoDB): **89/89**
- AI service pytest: **17/17**
- Frontend vitest: **7/7**, and `vite build` succeeds
- Extension: **1/1**
- **Live workflows** on the running stack (`npm run test:live`): **20/20**, including the full admin workflow (11 Dec) and admin access denial
- **Real Chrome** (`scripts/e2e/ui-smoke.mjs`): **72** page checks (12 pages × 3 sizes × light/dark) + **4** click-throughs (Budget Finder, Smart Cart, Cook Yourself, Bill Scanner) + the **admin dashboard** check (8 tabs)
- **PWA** on the production preview: **1/1**

- **Database persistence:** a full stop → start cycle left all 31 collections unchanged, and a real account's saved data (preferences, favourites, locations, expenses) survived
- **Blank-screen fix:** root error boundary, validation of saved browser data, dev service-worker cleanup

(The first build was written in a workspace without package downloads; that limitation no longer applies.)

## Readiness (10 Dec 2026)

| Item | Status |
|---|---|
| Features, UI, pink Cook Yourself banner | Done; unchanged in the final round |
| Automated tests | 212 pass / 0 fail / 0 skipped |
| Admin account and admin tests | **Admin tests: pass (11 Dec 2026)** with a temporary admin created and removed by `scripts/e2e/with-temp-admin.mjs`: live admin workflow (dashboard, users, restaurants, coupons, menu, datasets, import preview) and the admin UI check (all 8 tabs). Cleanup verified: 5 users, 0 admins, no orphaned records. **Owner action:** create your own permanent admin with `npm run create-admin` (private password) when you want to use the dashboard |
| Android PWA install | **Owner action:** DEMO_GUIDE §6 (USB + `adb reverse`, production preview) |
| GitHub | v1.0.0 merged into `main` and tagged (23 Dec 2026) |
| Dependency advisories | 19 → 16: 3 fixed without breaking changes (uuid override). 16 need major upgrades, documented in KNOWN_LIMITATIONS §4 |
| User data persistence | Verified: a real account's preferences, favourites, saved locations and expenses survive a full restart |
| Online deployment | Prepared, **not deployed**. **Option A chosen** (Oracle Cloud Always Free VM, ₹0): ready files and step-by-step guide in `deploy/oracle/` (Caddy HTTPS, production compose, setup and backup scripts). Next: owner creates the DuckDNS and Oracle accounts (DEPLOYMENT.md §9) |
| Daily start/stop | DEMO_GUIDE §5, from `C:\dev\mealscout` |
| Location | **Moved out of OneDrive to `C:\dev\mealscout` (10 Dec 2026).** Git history, branches, `.env` files and the database were verified after the move (TEST_REPORT §8). The OneDrive copy is a backup only; delete it only after you approve |

## Feature status

Legend: **IT** = implemented & tested · **INT** = implemented, not fully tested · **DEMO** = demo-only data · **BLOCKED** = external dependency · **NI** = not implemented

| Area | Feature | Status | Notes |
|---|---|---|---|
| Research | BuyHatke mapping, 5-platform capability matrix, collection strategy | IT | `documentation/research/PHASE1_FEASIBILITY.md` (sources dated 3 Dec 2026) |
| Data | Simulated dataset: 5 platforms plus a "Direct from restaurant" channel, 49 localities (Thane, Kalyan, Dombivali, Mumbai, Navi Mumbai), 508 outlets (137 local restaurants on no app; most app kitchens on 3–5 apps), 63 dishes, 10,681 listings, 15 coupons, 34,255 observations | IT · DEMO | Fictional brands; coupons `DEMO-*` |
| Data | CSV template, cleaner, quality report, admin import (preview/validate/import, formula guard) | IT (cleaner) / INT (import API) | |
| Location | Gazetteer geocode, reverse geocode, PIN, GPS with consent, saved & recent locations, 2dsphere + Haversine, serviceability estimate | INT (Haversine IT) | Coordinates are approximate centroids |
| Adapters | Common interface ×5, parallel fan-out, timeout, retry, partial-failure status, stats | INT | |
| Adapters | Swiggy partner (Builders Club MCP) | BLOCKED | Needs approval; no endpoints assumed |
| Adapters | Zomato / EatClub / EatSure / Toing live data | BLOCKED | No aggregation API available |
| Search | Keyword + fuzzy + semantic, typo tolerance, autocomplete, filters, sorts, pagination, restaurant search | INT (matching IT) | |
| Search | URL compare (parse-only, SSRF-safe) | INT | Never fetches the link |
| Comparison | Final bill engine (paise, tax, small-order, unknown = estimated) | IT | Spec's illustrative ₹279/289/239/269/239 reproduced in tests |
| Comparison | Find Best Coupon (eligibility + recompute) | IT | |
| Comparison | Ranking 0.5/0.25/0.25, modes, personalised weights, badges | IT | |
| Comparison | Exact vs equivalent vs similar classification, alternatives, explanations | IT (logic) / INT (API) | |
| AI | Hybrid matcher (RapidFuzz/difflib + embeddings + attribute rules), evaluation | IT | Hybrid F1 0.932, precision 0.971 on test split (TF-IDF embeddings; rerun with MiniLM) |
| AI | Sentence-Transformers MiniLM | INT | Optional install; auto-detected |
| AI | LLM (OpenAI/Gemini) parsing & grounded rephrasing | INT | Off unless an API key is set; deterministic fallback always works |
| AI | Assistant (NL → validated params → allowlisted functions) | INT (parser IT) | |
| Savings | Price history 7/30/90/all, stats, changes, Deal Intelligence | INT (classifier IT) | |
| Savings | Alerts (in-app/email), cron evaluation, dedupe, pause/delete | INT | |
| Savings | Smart cart (single-platform + exact split optimisation) | IT (algorithm) / INT (API) | |
| Savings | Nearby deals, recommendations (content-based) | INT | |
| Meal Lens | Manual expenses, CSV import/export, analytics, budget warnings | INT | |
| Auth | Register/login, bcrypt, generic responses, lockout, JWT + rotating refresh with reuse detection, CSRF, sessions list/revoke | INT | Covered by `api.test.js` (run locally) |
| Auth | Email verification / reset (single-use, hashed, expiring) | INT | Dev emails go to `backend/dev-mailbox.log` |
| Auth | TOTP 2FA (admin mandatory in production) | INT | |
| Auth | Google sign-in (ID-token verification) | INT | Needs `GOOGLE_CLIENT_ID` |
| Users | Preferences, favorites, history (clear), saved locations, notifications, export, delete account | INT | |
| Admin | Analytics, data status, integrations, coupons CRUD, menu edit, users suspend, audit logs, demo price simulation | INT | |
| Frontend | All pages in spec §19, dark mode, a11y basics, loading/empty/error states | INT | Home, Deals, Compare, Search, Login and Cart rendered in headless Edge; other pages not yet browser-tested |
| Frontend | Smart Discovery home (7 Dec 2026): sunset hero, "Crave more. / Spend less.", rotating search hints, platform text badges, Food Mood Engine, Smart Budget Finder, Explore favourites, Smart Food Tools, mobile bottom nav, dark mode, reduced motion + off-screen animation pausing | IT (browser) | Headless Edge at 360/390/1440 px, light + dark: no console errors, no failed requests, no horizontal overflow |
| Search | Food moods (`/api/deals?mood=hungry|healthy|spicy|sweet|quick`), rule-based on category/name/ingredients | IT | `backend/src/algorithms/moods.js`, `tests/moods.test.js`. No nutrition or spice-level data exists, so the UI makes no health claims |
| Savings | Budget finder: final payable bill (item + fees + tax − best coupon) ≤ budget, with location | IT (browser) | Home → `/deals?budget=`. The home Food Mood section was removed (8 Dec 2026); the `mood` URL/API filter still works on Explore |
| Comparison | Worth It score (0–100) = ranking engine score × 100, with a per-option price/rating/delivery breakdown | IT (browser) | Relative to the options in one comparison; missing rating/ETA scores 0; follows personalised weights |
| Comparison | Bill X-Ray (`?xray=1` opens the top option's bill) and AI Meal Match (`#alternatives` scroll, "₹x less than the cheapest") | IT (browser) | |
| Group | Smart Group Meal Planner (7 Dec 2026). Home card, 4-step `/group-planner`, AI Group Negotiator (constraint optimiser), combo builder, 5-platform full-bill comparison, single vs multi-platform, 3 alternatives, budget ring | IT (unit + API + browser) | See `GROUP_PLANNER.md`. Hard constraints: diet, servings, budget, location, ETA. 16 unit tests, 55 API checks, headless Edge at 320–430 px and 1440 px, light and dark |
| Group | Smart Split Bill: equal (with contribution caps), custom, by item; exact to the paisa; paid/pending marked by hand | IT | No payment processing |
| Group | Group sessions: invite link + join code (hashed), join, preferences, suggestions, voting (max 3, toggle), plan from votes, finalise (server re-priced), paid toggles, remove/leave/close | IT (API + browser) | Non-members get 404; other members' allergies and limits stay private |
| Group | Share: native share / WhatsApp link / copy | IT (browser render) | Never sent automatically |
| Explore | Explore tabs on `/deals` (8 Dec 2026): Discover (budget zones ₹50/100/200/500, craving shortcuts, fastest / top-rated / app-price-gap collections), Best Deals (original filters + sort: price, fastest, rating, value, app price gap), Cook Yourself. Tab kept in `?tab=` and sessionStorage | IT (browser, 320/390/1280, light+dark) | Price gap only when ≥ 2 apps price the same dish at the same restaurant |
| Cook | Cook It Yourself: 71 recipes mapped to the dataset (deduped), search (name/cuisine/ingredient/alias/Hindi name), diet/meal/quick/street filters, video-language chips, whole-card YouTube link, infinite scroll | IT | See COOK_YOURSELF.md |
| Cook | YouTube: backend-only Data API v3 (key optional), weighted ranking 40/20/15/15/10, MongoDB cache, quota cooldown, 37 manually reviewed curated videos with oEmbed checks, search-link fallback | IT (mocked API; no live key) | Live API path untested here |
| Cook | Ingredient cost calculator, checklist (have/purchased), editable prices, energy/extra costs, shopping list copy/share/WhatsApp, Cook vs Order on equal servings, AI Kitchen Assistant, saved recipes (account + guest) | IT | Reference prices are estimates, not live |
| Bill Scanner | AI Smart Bill Scanner on `/cart` (8 Dec 2026): upload / camera / drag-drop, crop, local OCR (RapidOCR PP-OCRv6 on onnxruntime, Python 3.14), parser for 5 platform layouts, editable review with confidence + live reconciliation, confirmation gate, whole-basket 5-platform comparison through the existing bill engine, savings, doughnut breakdown, Bill Health Score, Cook vs Order, opt-in Recent Scans, manual entry | IT (unit + API + browser) · DEMO alternatives | See SMART_BILL_SCANNER.md. Tested on synthetic bills only. Original smart cart moved to `/cart/items` |
| Dataset | India-wide geography from GeoNames (CC BY 4.0): 36 states/UTs, 658 districts, 6,576 cities, 155,543 localities, 19,238 PINs; coordinate quality recorded per locality | IT (pipeline + DB + API) | See INDIA_FOOD_DATASET.md and DATASET_SOURCES.md. Nothing invented; 15,231 PIN-level estimates are labelled |
| Dataset | Dish master: 2,096 unique dishes, 73 cuisines, 51 categories, regional specialties for all 36 states/UTs; vegan/Jain/allergens derived from ingredients; nutrition is a labelled estimate; 5,847 aliases (Hinglish + 11 Indian scripts) | IT | **10k-dish target not met** (not padded). Legacy IDs D001–D063 reused |
| Dataset | Synthetic outlets/listings/offers, reproducible generator (Small 10k / Medium 100k / Large 500k). Seeded: Medium, i.e. 3,954 outlets in 450 cities, 100,024 menu listings, 1,226 simulated offers; since 23 Dec 2026 Toing, EatClub and EatSure are on 1,000–1,400 outlets each, so most dishes compare across all five apps (festival, payment, membership, BOGO, combo) | IT · DEMO | All `dataType: simulated`. **Large mode not run (needs approval)** |
| Dataset | Incremental importer (`seed_india.mjs`: checksums, resume, dry run, prune, remove), DB backup/restore, migrations + indexes | IT | See DATASET_IMPORT_GUIDE.md |
| Dataset | Location: state → city browser, locality/PIN suggestions, radius 3–15 km, coverage notice with nearest covered city (no silent substitution); multilingual search (AI + JS fallback); vegan/Jain/spice/allergen filters; BOGO/combo in the discount engine | IT (unit + API + browser build) | Measured latency: DATASET_QUALITY_REPORT.md |
| Dataset | Admin → Dataset tab: live quality dashboard, integrity checks, dish verify/disable, CSV/JSONL export (audited) | IT | Dashboard aggregates take about 1.6 s on Medium |
| Dataset v2 | Exports (12 Dec 2026): flat 20-column listing record + fees/ETA/estimated final price; 12 collections in verified / reference / synthetic sets as CSV, JSON and MongoDB Extended JSON; coverage report; standalone bundle import | IT | `export_dataset.py`, `import_bundle.mjs`, DATASET_COVERAGE_REPORT.md. 0 verified listings: no legitimate source (DATASET_SOURCES.md) |
| Dataset v2 | Validator (22 issue codes) and verified-feed importer (standardise, validate, de-duplicate, portion split, hybrid dish match, cross-platform outlet identity, offers with expiry) | IT | `validate_dataset.py`, `import_feed.py`; 8 pytest tests incl. a full fixture import |
| Dataset v2 | Refresh: feed load with retire-missing, remove feed, status; daily maintenance job (expire offers, switch off stale real prices) | IT | `refresh_dataset.mjs`, `services/datasetMaintenance.js`, `DATASET_STALE_DAYS`; 3 DB tests |
| Comparison | Wallet cashback shown separately from the payable amount; offers combine only when both are stackable; Card / Wallet payment options | IT (unit + browser) | 5 unit tests; headless Edge check of `/compare` |
| Dataset v2 | Realistic synthetic menus: staples, core items per outlet type, 25 nationwide dishes (generic biryanis, momos, rolls …) | IT | Masala Dosa 83 → 692 listings, Chicken Biryani 104 → 983 |
| PWA | Manifest, icons, service worker (no API/price caching), share target, offline app shell, footer "Install the app" | IT (browser, production preview) | Install prompt itself needs a real user gesture on a device |
| Extension | MV3 popup, on-click page reading, options, minimal permissions | INT (domain test IT) | Load unpacked to test |
| DevOps | Dockerfiles, docker-compose, GitHub Actions CI, Dependabot | INT | |
| Docs | Architecture, DB schema, OpenAPI (95 routes) + Postman, security, deployment, AI evaluation | IT (generated) | |
| Docs | Final report, PPT, viva Q&A, diagrams for report (use case / DFD / activity) | NI | Next phase |
| Testing | Live E2E on the real stack (`backend/tests/live`, 19 workflows) and real-browser UI suite (`scripts/e2e/ui-smoke.mjs`, DevTools protocol, no extra packages) | IT | 10 Dec 2026. Memory and latency measured: SYSTEM_ARCHITECTURE.md §5 |
| Testing | OWASP ZAP scan, load testing | NI | Not run |
| Deploy | Live deployment | NI | Guide ready in `documentation/deployment/` |

## Known bugs / risks

- **Fixed 10 Dec 2026** (details and tests in TEST_REPORT.md §5):
  - Smart Budget Finder showed "Couldn't check right now" because the API was not running and the Vite proxy hid that as a 500. The app now shows the real cause, a Retry button, and recovers automatically.
  - Cook vs Order, Bill Scanner comparison and group sessions returned 400 for every location chosen in the picker (`radiusKm` rejected); Compare ignored the radius.
  - Bill parser lost "x 1" quantities when quantity and price shared a cell.
  - Group Planner ignored the verified `isVegan` / `isJain` flags; its delivery suggestion offered a non-existent option.
  - Jain added as a profile diet.
  - Open redirect via `/login?next=/\evil.example`.
  - Development browsing rate limits raised 5× so a demo laptop cannot lock itself out.
- Rate limiter and cache are in memory, which only works for a single instance.
- `npm audit` advisories need major-version upgrades. Not applied before the demo; exposure is assessed in KNOWN_LIMITATIONS.md §4.
- **Fixed 7 Dec 2026:** `User.googleSub` defaulted to `null`, but a sparse unique index still indexes explicit nulls. Every second local sign-up therefore failed with 409 DUPLICATE, which was also the cause of the authorization and alerts test failures. For an existing database, run `db.users.updateMany({googleSub:null},{$unset:{googleSub:1}})` once.
- Bill Scanner: tested on synthetic bills only, so real platform screenshots may need new label patterns (all fields are editable). OCR takes about 1.5–3 s per bill on CPU and runs one at a time. Baskets are compared against single restaurants only. Alternative prices are simulated.
- **Fixed 8 Dec 2026:** the AI Assistant page crashed on unmount in current Edge, because `useEffect(() => el.scrollIntoView(...))` returned the browser's Promise as the cleanup function. The effect body now uses braces.
- **Fixed 8 Dec 2026:** the `search … typo-tolerant search` API test failed because a category word alone ("biryani") lifted Veg Dum Biryani into the direct matches for "chiken biryani". Category/cuisine-only scores are now capped below the match threshold unless the query is the category itself. Search also demotes dishes whose diet or protein contradicts the query (for example Paneer Biryani for "chicken biryani"; this happened with the AI service too) to alternatives. Backend 87/87, AI 17/17, frontend 3/3.
- India dataset: outlets, prices, ratings, platform presence and offers are synthetic. Only 2,096 unique dishes against the 10k target. Nutrition is a category estimate, and allergen/vegan/Jain flags come from listed key ingredients (Jain `null` = unknown, never shown as Jain). 15,231 localities keep PIN-level estimated coordinates. Medium has 5,595 outlets (the 50k target needs Large mode, which has not been run). Very small towns have no outlets and show the coverage notice.
- Group Planner limits: since 10 Dec 2026 the planner uses the dataset's verified `isVegan` / `isJain` flags (unknown is never assumed), so vegan and Jain members get real plans. Few nearby dishes are verified Jain, so Jain plans are often over budget or slow, and the planner explains this. Allergy filtering only excludes dishes and never certifies one as safe. Serving sizes are estimated, and reusing one coupon across several orders is flagged but not modelled.
- Cook Yourself: no `YOUTUBE_API_KEY` is configured locally, so only curated videos (English, one channel, vegetarian) and search links are live. Ingredient prices and servings per online portion are estimates. Vegan/Jain status comes only from MealScout ingredient lists.
- Tailwind config changes need a Vite dev-server restart. A stale server served the new home without the `ms-*` colour utilities, which left the selected mood chip white.
- Platform badges are styled text, not official logos (no permission to use the logos). The Inter font is not bundled, so the system font is used.
- Demo coordinates are approximate, and delivery fees, ETAs and serviceability are model estimates.

## Decisions log

- `bcryptjs` (pure JS, same bcrypt format) instead of native `bcrypt` to avoid Windows build tools.
- Node's built-in test runner (`node --test`) for the backend, so tests need no extra framework.
- Toing modelled with ₹0 platform and packaging fees, per its public claim. All other fee values are simulated.
- Home animations use CSS keyframes only (no Framer Motion). They animate transform/opacity only and stop under `prefers-reduced-motion`.
- Food moods are transparent keyword/category rules, and each response includes a `basis` string that the UI displays.
- The URL resolver never fetches the link, which removes SSRF risk entirely.
- The Group Planner uses an exact covering-knapsack DP for each restaurant plus bounded two-restaurant pairs, rather than an LLM. Results are deterministic and explainable, and pricing always goes through the existing bill and coupon engine.
- Group invite tokens and codes are stored only as SHA-256 hashes, and non-members get 404 rather than 403.

- Cook Yourself videos resolve on demand (hover/focus/tap) through the backend, so page views spend no YouTube quota. A dish is never linked to an unverified video ID: the fallback is a YouTube search link.
- Bill Scanner OCR runs locally (RapidOCR, offline models in the wheel), not through a cloud OCR API. Screenshots never leave the user's machine and server, and no OCR credentials are needed. Its packages are additive (`ai-service/requirements-ocr.txt`).
- A bill is compared only after the user explicitly confirms it (`confirmed: true` is required by the API). Suggested misread fixes are applied only by the user. Unknown charges stay `null`, never ₹0.
- Bill matching never substitutes a different portion or protein, and compares whole baskets only, never the whole bill against a single dish.
- 8 Dec 2026: the homepage "What's your food mood?" section was removed at the user's request. The Budget Finder now sits 16 px below the hero, and a purple Smart Bill Scanner button next to the hero Compare button links to `/cart` (client-side route).
- 8 Dec 2026, India dataset: real geography only (GeoNames, CC BY 4.0). All commercial data is synthetic and labelled. The dish count is not padded to reach 10k. Imports are upsert-only with a dataset tag, so demo and user data are never overwritten. Search ranks only dishes sold by outlets in range, and an empty area returns a coverage notice rather than another city's outlets.
- Native-script aliases are composed from reviewed word tables (emitted only when every word is known), not machine transliteration.
- Large mode (500k listings) is gated on a resource check and explicit approval.
- The homepage `DealCard` stays as it is. Explore uses its own `ExploreDealCard`.

- 12 Dec 2026, dataset v2: the verified set holds only real data (GeoNames) and is empty for listings, because every platform needs approval and the scraped datasets are not licence-cleared. Synthetic listings stay in their own set, are labelled, and have `source_url` null. Real feeds come in only through `import_feed.py` (source URL and licence required) with `VF-` ids and a `feed:<id>` tag, so they can be refreshed or removed without touching anything else.
- Cashback is never subtracted from the payable amount. It is an alternative to the best instant offer unless both are stackable.
- The Git repository was initialised on 12 Dec 2026 (baseline commit on `main`); dataset work was done on `dataset/nationwide-v2` and merged into `main` on 12 Dec 2026.

## Next tasks

0b. Bill Scanner: collect consented, anonymised real screenshots from each platform to extend the label patterns; consider multi-restaurant splits and a confidence-calibration set.
0a. Cook Yourself: add a YouTube API key and test the live path; get Hindi/Marathi curated videos and non-veg dishes reviewed by a person; consider a licensed grocery price feed.
000. Dataset v2 (merged): ask Swiggy whether price comparison is allowed under Builders Club (its rules exclude benchmarking) before applying; load the first verified feed with `import_feed.py`.
00. India dataset: run Large mode once approved (then re-measure with `benchmark.mjs --label large`); add verified dishes to `catalog/curated.py` towards the 10k target; (done 10 Dec: Group Planner uses the vegan/Jain flags); cache the admin dashboard aggregates at Large scale.
0. Group Planner: real vegan, Jain and allergen data would turn those conflicts into real plans. Also consider splitting one restaurant across platforms, and a shared market cache (Redis) for more than one instance.

1. ~~Run everything locally on Windows and fix runtime issues~~ (done 10 Dec 2026). Create an admin account and run the live admin test (`LIVE_ADMIN_EMAIL` / `LIVE_ADMIN_PASSWORD`).
2. ~~E2E for the demo flow~~ (done: live + real-browser suites). Still open: P95 latency under load; major dependency upgrades after the demo.
3. Install `requirements-ml.txt` and rerun the AI evaluation with MiniLM; get a second person to review the labels.
4. Apply to Swiggy Builders Club if real Swiggy data is wanted.
5. Report, PPT, viva preparation, then deployment.
