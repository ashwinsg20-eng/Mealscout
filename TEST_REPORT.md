# MealScout: Test Report

**Date:** 10 December 2026 · **Branch:** `feat/final-functionality` · **Machine:** Windows 11, 16 GB RAM, Node 24.16, Python 3.14.5, MongoDB 7.0 (local)

All numbers below come from the final run after all fixes. Nothing has been estimated.

## 1. Summary

| Suite | What it tests | Passed | Failed | Skipped |
|---|---|---|---|---|
| Backend unit + API | Algorithms (bill, coupons, ranking, geo, split, group planner, bill parser, moods, recipes), security, full HTTP API on an in-memory MongoDB | 89 | 0 | 0 |
| AI service (pytest) | Normalisation, fuzzy + semantic matching, query parser, API endpoints, OCR on synthetic bills | 17 | 0 | 0 |
| Frontend (vitest) | Number/price formatting, post-login redirect safety, malformed saved browser data | 7 | 0 | 0 |
| Browser extension | Platform domain adapters | 1 | 0 | 0 |
| **Live workflows** | Real HTTP against the running stack: **real seeded MongoDB, real Python AI service, real local OCR**, incl. admin access control and the full admin workflow | 20 | 0 | 0 |
| **Real-browser UI** | Installed Chrome: 12 pages × phone / tablet / desktop × light / dark (72 checks), plus 4 click-through workflows (Budget Finder, Smart Cart, Cook Yourself ingredients, Bill Scanner), plus the admin dashboard check (8 tabs) | 77 | 0 | 0 |
| PWA | Production build: manifest, icons, service worker, offline reload | 1 | 0 | 0 |
| **Total** | | **212** | **0** | **0** |

The live **admin** workflow, skipped until 10 Dec, now runs: on 11 Dec it passed with a temporary admin that `scripts/e2e/with-temp-admin.mjs` created and then deleted (§9). No permanent admin account exists; the project owner creates one with a private password (`npm run create-admin`, DEMO_GUIDE §1.4). Every admin route also refuses guests (401) and signed-in normal users (403), and a normal user cannot promote themself.

The frontend production build (`vite build`) succeeds.

## 2. How to rerun

```powershell
cd backend;    npm test                                  # 89 tests, in-memory DB
cd ai-service; .\.venv\Scripts\python.exe -m pytest -q   # 17 tests
cd frontend;   npm test; npm run build                   # 5 tests + build
node --test extension/tests/adapters.test.mjs            # 1 test

# with the app running (start-mealscout.ps1):
cd backend; npm run test:live                            # 19 live workflows
node scripts/e2e/ui-smoke.mjs                            # 72 page checks + 3 workflows (add --shots <dir> for screenshots)
.\ai-service\.venv\Scripts\python.exe -I ai-service\tests\fixtures\make_bills.py $env:TEMP\ms-bills
node scripts/e2e/ui-smoke.mjs --flows-only --bills $env:TEMP\ms-bills   # workflows incl. the Bill Scanner
cd frontend; npm run build; npx vite preview --port 4173 # then, in another terminal:
node scripts/e2e/ui-smoke.mjs --base http://localhost:4173 --pwa-only
```

The live suite creates two throwaway accounts (`e2e-…@example.test`) and deletes them at the end. After the run, the user count is back to its original value (verified: 5).

## 3. Live workflow coverage (real data, no mocks)

| Area | Verified behaviour |
|---|---|
| Stack | API ready, MongoDB up, AI service up |
| Search | "chiken biryani" (typo) → Chicken Dum Biryani; Hindi "पनीर बटर मसाला" → Paneer Butter Masala; restaurant-name search; Delhi and Navi Mumbai return different outlets |
| Suggestions | English and Hindi autocomplete; 8+ categories |
| Diet filters | veg / non-veg / vegan / Jain return **only** matching dishes (vegan and Jain use the verified `isVegan` / `isJain` flags) |
| Sorting | Price sort is ascending by final payable amount |
| Bill engine | For every complete option, item + delivery + platform fee + packaging + tax + small-order − discount = final. A coupon never makes the bill dearer |
| Platform links | Every platform URL is on its official domain (swiggy.com, zomato.com, eatclub.in, eatsure.com, toing.in) |
| Radius | The user's 3 km / 15 km choice is honoured (fixed in this round) |
| Budget Finder | At ₹100 / 200 / 400 / 1,000 no meal exceeds the budget, all meals are labelled simulated, a larger budget never returns fewer meals, and the veg filter is respected |
| Group Planner | Plan within budget, veg servings covered, vegan members served (fixed), an impossible budget returns an explained conflict with a suggestion, equal and custom splits add up to the paisa |
| Bill Scanner | Real local OCR of a synthetic Swiggy bill → platform, restaurant, "Chicken Dum Biryani ×2", "Paneer Butter Masala ×1", total ₹901.35. Comparison is refused until the user confirms. A blurry photo is handled. A text file and a fake PNG (wrong magic bytes) are rejected. Phone number and order ID are never echoed back |
| Cook Yourself | Recipe search, ingredient-based recommendations with missing ingredients, allergy note ("always check labels"), recipe detail, YouTube links for English / Hindi / Marathi, cost for 4 servings, Cook vs Order with the app's location |
| Smart Cart | Two-restaurant basket compared across platforms; the split plan never costs more than the best single platform |
| Auth | Register; duplicate email gets the same generic reply and does **not** overwrite the password; weak password rejected; login never returns the hash; refresh keeps the session; logout → 401 on protected routes |
| Privacy | Jain diet preference saved; favourites, saved locations, history. A second user can neither see nor delete the first user's favourite. Guests get 401, normal users get 403 on admin routes |
| Security | NoSQL operator injection → 400; missing CSRF → 403; CORS allows only the app origin; rate-limit headers present |
| Admin access control | All 11 admin read routes → 401 for guests, 403 for a signed-in user; 6 admin write routes (coupons, import, price simulation, restaurants, user status, delete) → 403; a self-registered account has role `user`; sending `role: "admin"` in a profile update is ignored; the `/admin` page sends guests to sign-in |
| Location | 36 states, Maharashtra cities, "vashi" search, GPS reverse geocode (19.033, 73.0297 → Nerul), serviceability |

## 4. Real-browser UI coverage

The script drives the installed Chrome through the DevTools protocol, with no extra npm packages. Each of the 72 page checks fails on any of the following:

- a JavaScript exception or `console.error`
- any failed API call other than 401 (signed-out)
- horizontal overflow
- missing key content
- `undefined` / `NaN` / `[object Object]` text on the page
- the wrong theme
- the bottom navigation missing on phone/tablet, or showing on desktop

Pages: Home, Explore (Discover), Cook Yourself, search results (typo query), Compare, Bill Scanner, Smart Cart, Group Planner, AI Assistant, Login, Register, About.

Click-through workflows (phone size, real clicks and real API calls):

- **Budget Finder:** the live count appears ("60+ meals near Nerul, Navi Mumbai fit, after fees & coupons"). Moving the slider to ₹150 updates the readout, and **Find meals for me** opens `/deals?budget=150` with priced meals.
- **Smart Cart:** **Add to smart cart** from Compare (two outlets) → `/cart/items` → **+** raises and **−** lowers the quantity → **Compare basket across platforms** shows a plan with prices → the cart survives a reload (saved in the browser) → **Remove** deletes a line → **Clear** empties the cart.
- **Cook Yourself:** typing "paneer" adds an ingredient chip, the × removes one, and **Suggest what to cook** returns recipes.
- **Bill Scanner:** choose a file (synthetic Swiggy bill) → preview → **Scan Bill** (real local OCR) → review form contains "Chicken Dum Biryani" → **Compare** stays disabled until "These details match my bill" is ticked → comparison result with simulated label. **Drag & drop** of a second bill shows its preview. A `.txt` file is refused with "Unsupported file. Upload a JPG, JPEG, PNG or WebP screenshot".

**PWA (production preview):** the manifest is `standalone` with 192 / 512 / maskable icons that are all served, the service worker activates, and an offline reload shows the app shell plus the offline banner.

## 5. Bugs found and fixed in this round

| # | Bug (root cause) | Fix | Test |
|---|---|---|---|
| 1 | **Smart Budget Finder: "Couldn't check right now"**. The backend was not running, and the Vite proxy turned that into a bare HTTP 500, so the app's offline detection (which looks for "no response") never fired | The proxy returns a typed `503 API_UNREACHABLE`; `isServerDown()` drives the red banner; the Budget Finder states the real cause, offers **Retry** and re-checks automatically when the API returns | Live + UI |
| 2 | **Cook vs Order, Bill Scanner comparison and group sessions returned 400** for every location chosen in the picker. The picker adds `radiusKm`, which strict request schemas rejected | `radiusKm` is accepted by the shared location schema | Live (`cook-vs-order`, `bills/compare`) |
| 3 | **Compare ignored the user's search radius** (it always used 7 km) | The controller passes `location.radiusKm` through | Live (3 km vs 15 km) |
| 4 | **Bill Scanner lost quantities** such as "Paneer Butter Masala x 1 ₹240": the item label was cut at the first number | The label is cut at the price; struck-through prices are dropped; a trailing 1–20 is read as the quantity; "Chicken 65" stays a dish name | Unit (bills) + live OCR |
| 5 | **Group Planner could never serve vegan or Jain members**: it read `foodType`/`jain` instead of the catalogue's `isVegan`/`isJain` flags | `dietAllows()` reads the verified flags (unknown is never assumed) | Unit + live |
| 6 | Group Planner suggested "Allow 50 minutes", which is not an option (20/30/40/60) | Suggests the next real option | API check: "Allow 60 minutes" for a 42-min fastest plan |
| 7 | Jain was missing from the profile diet preference (API, model, UI) | Added | Live |
| 8 | **Open redirect after login**: `/login?next=/\evil.example` passed the check, and browsers read `/\` as `//` | `safeNext()` allows same-site paths only | Unit (11 attack strings) |
| 9 | Demo lock-out risk: global limit of 600 requests / 15 min per IP, with 6–10 calls per page view on one laptop | Browsing limits are 5× higher outside production; login/register/OCR limits are unchanged | UI suite (73 pages without a 429) |
| 10 | No in-app way to install the PWA | Footer shows "Install the app" when the browser offers installation | **Not automated:** the browser fires the install event only for a real user on a real profile. Installability criteria are verified by the PWA check |
| 11 | Budget Finder error text ended with ".." | Punctuation normalised | Rule checked on three messages |
| 12 | **Blank white screen at localhost:5173.** The app had no error boundary, so any exception thrown while rendering unmounted the whole page. Saved browser data in an unexpected shape could cause one: for example, a saved bill scan without `items` crashed Recent Scans. A service worker left over from a production build on the same origin could also serve stale, cache-first copies of dev modules | Root `AppErrorBoundary` shows the error with **Reload** and **Reset saved data** buttons. Saved cart, location, recent-search and bill-scan data is validated on read. The dev server unregisters any service worker and clears its caches | Reproduced in Chrome with corrupted localStorage (blank page before the fix, renders after); vitest; UI suite |
| 13 | **Smart Budget Finder stuck on "MealScout server is not running"** after the backend stopped and restarted while the page was open. The page re-checked the server only when its *own* start-up health check had failed, or on window focus, which the VS Code Simple Browser may never fire. An outage that began after the page loaded was never followed up, so the promised automatic re-check never happened, and the offline banner did not appear | Any API request that finds the server unreachable fires `ms:server-down`. The layout then shows the banner, re-checks every 5 s, and fires `ms:server-up` on recovery, so the Budget Finder reloads itself. Cancelled requests and the health check itself are excluded (no feedback loop) | Chrome reproduction: stop backend → move slider → restart backend → wait 25 s without touching the page. Before: still "server is not running". After: "60+ meals near Nerul … fit" |
| 14 | **ERR_CONNECTION_REFUSED at localhost:5173.** With host `localhost`, Node bound Vite to IPv6 `::1` only, so any client reaching `localhost` over IPv4 (some embedded browsers, `adb reverse`) was refused. The backend and FabSmart listen on both addresses, which is why only 5173 failed | Vite binds `127.0.0.1` explicitly (still loopback-only); `strictPort` makes a taken port fail clearly instead of silently moving to 5174 | Before: `127.0.0.1:5173` refused, `[::1]:5173` 200. After: `127.0.0.1`, `localhost` and `/api/ready` through the proxy all 200; UI suite passes |

## 6. Not verified (and why)

- **The owner's own admin account:** not created, because it sets a password the owner should choose privately (`npm run create-admin`). Every admin feature was verified live with a temporary admin (§9).
- **Real platform bill screenshots:** OCR was tested on synthetic bills that imitate each platform's layout. No real screenshots were used, for privacy reasons.
- **Camera capture:** the "Take photo" input uses the same handler as the file picker (verified), but opening a real camera needs a physical device.
- **GPS permission prompt in a physical phone browser:** the GPS → locality path was tested through the API (reverse geocode). The browser permission dialog was not driven by automation.
- **Installing the PWA from a real Android Chrome:** installability criteria (manifest, icons, service worker, offline shell) were verified, and the production preview was confirmed to serve the app and proxy the API on port 4173. The install itself needs a user gesture on a device: follow DEMO_GUIDE §6 (USB + `adb reverse`).
- **YouTube Data API:** no API key is configured, so recipe videos are the curated list plus labelled YouTube search links. Both were verified to be valid youtube.com URLs.
- **Dependency upgrades:** `npm audit` reports advisories that need major-version upgrades. See [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) §4 for each one and why it is or is not reachable.

## 7. Final verification round (10 Dec 2026)

| Check | Method | Result |
|---|---|---|
| Blank white screen at :5173 | Reproduced in Chrome with malformed saved browser data → whole app unmounted. Fixed with a root error boundary, validation of saved data, and dev-mode service-worker cleanup (bug #12) | Fixed; vitest + UI suite pass |
| **Database persistence across restart** | Marker document written and counts of all 31 collections recorded → `start-mealscout.ps1 -Stop` (all four ports confirmed down) → start again → compare | Marker survived; **0 differences in 31 collections** (users 5, dishes 2,098, restaurants 5,730, menu listings 102,372, coupons 1,724, localities 155,558). Marker removed afterwards |
| App after restart | UI workflows (Budget Finder, Smart Cart, Cook Yourself, Bill Scanner with OCR) | 4/4 pass |
| Admin access control (live) | New live test, see §3 | Pass |
| PWA production preview | `npm run preview` on :4173 → `/api/ready` through the preview proxy | `ready: true, database: up, aiService: up` |
| FabSmart isolation | Port 8081 checked before and after every stop/start | Untouched, running throughout |
| Dependency advisories | `npm audit`: 19 found (backend 9, frontend 10) | **3 fixed without breaking changes** (uuid override → also clears gaxios, node-cron). Backend unit 89/89 and live 19/19 re-run after the change; a clean `npm ci` from the lockfile resolves every runtime dependency. **16 remain**, all needing major upgrades; each assessed in KNOWN_LIMITATIONS §4 |
| **User data across restart** | Throwaway account created; Jain preference, a favourite, a saved location and a Meal Lens expense saved → all services stopped (ports confirmed down) and started → fresh sign-in | **7/7 pass**: login works, preference, favourite, location and expense all present; account then deleted and its sign-in refused |
| Deployment preparation | Dockerfiles, compose, nginx reviewed (not deployed; Docker is not installed here, so images were not built) | 2 container bugs fixed: nginx 1 MB upload limit (bill screenshots → 413) and OCR missing from the AI image. Builds use `npm ci`. See DEPLOYMENT.md |

## 8. Migration out of OneDrive (10 Dec 2026)

MealScout moved from the OneDrive folder to `C:\dev\mealscout` (FabSmart was copied to `C:\dev\FabSmart`). The OneDrive copies are kept, untouched, as backups.

| Check | Result |
|---|---|
| Backups before copying | Git bundles of both repositories (all branches, verified), full database export (31 files, 194 MB), per-collection counts; in `C:\dev\_migration-backup` |
| Copy | robocopy: MealScout 1,143 files (755 MB), FabSmart 1,117 files; 0 failures. Rebuildable folders (`node_modules`, `.venv`, caches) excluded and reinstalled |
| Git | Same HEAD, branches (`main`, `feat/final-functionality`, `feat/cook-hero-pink-redesign`) and `origin` remote; `git fsck` clean; working tree clean |
| Dependencies | `npm ci` backend/frontend; Python venv recreated from the exact old package list (54 packages, 0 differences). The OneDrive-restored stale packages are gone: node-cron uses uuid 11.1.1, no extraneous packages |
| **Database** | MongoDB `validate()` passes on all 30 collections. **29/30 collections have identical counts.** `auditlogs` has 9 more entries, all created after the migration by the test runs (register/login/account deletion); all 73 earlier entries are present |
| Absolute paths | None in scripts or configuration; `start-mealscout.ps1` finds its own folder. Docs updated to the new location |
| Tests from `C:\dev\mealscout` | Backend 89/89 · AI 17/17 · frontend 7/7 + build · extension 1/1 · live 19/19 (+1 admin skipped) · UI 75/75 + Bill Scanner flow |

## 9. Final stabilization round (10 Dec 2026, from `C:\dev\mealscout`)

| Check | Result |
|---|---|
| Services | Frontend (5173, now `127.0.0.1`), API (5000), AI service (8000), MongoDB (27017) all running from `C:\dev\mealscout`; `/api/ready` → database up, AI service up. FabSmart on 8081 from `C:\dev\FabSmart`, no port conflicts |
| Registration, login, logout, sessions, user data, data isolation, admin access control | Live suite **19/19 pass** (1 skipped: the admin sign-in workflow). User data across a full restart was verified earlier the same day (§7, 7/7) |
| All pages and workflows | UI suite **76/76**: 72 page checks (12 pages × 3 sizes × light/dark) + Budget Finder, Smart Cart, Cook Yourself, Bill Scanner (OCR) |
| **Admin workflows** | **Pass (11 Dec 2026).** Run with `scripts/e2e/with-temp-admin.mjs`, which created a throwaway admin (random password, never shown), ran both checks and then deleted it. Live admin test **pass**: dashboard (all 11 admin read endpoints), dataset search and CSV export, user management (suspend ends the session and blocks sign-in; reactivate restores it; an admin cannot suspend themself), restaurant management (create, list, disable/enable, unconfirmed delete refused, delete), coupon management (create paused/simulated, edit, list, unconfirmed delete refused, delete), menu listings (list; invalid price rejected) and an import preview that wrote no listings. UI admin check **pass**: guest sent to sign-in; sign-in through the real form; analytics, dataset, import, coupons, menu, users, logs and integrations tabs all render; sign-out closes `/admin` |
| Admin test cleanup | Temporary admin deleted with its sessions; its import-preview log and any test coupons/restaurants removed. Checked in MongoDB afterwards: **5 users (unchanged), 0 admins, 0 temporary accounts, 0 orphaned records** in sessions, tokens, favourites, bill scans, expenses, budgets, alerts, notifications, saved locations and search history; 0 E2E coupons/restaurants. Only `auditlogs` grew (the admin actions are audited, as designed) |
| Fixes found by the admin run | Test-only: the admin test read `_id` but the API returns `id` (`toSafeJSON`); the UI check now waits for each tab's content instead of a fixed 800 ms; the wrapper waits for `/api/ready` after creating the admin (the Windows `node --watch` API can restart) and passes the shell environment, not `backend/.env`, to the tests. No application code changed |
| Live suite total | **20/20 pass, 0 skipped.** The two bill-scanner tests briefly returned 429 in the combined run because earlier runs had used up the OCR limit (12 per 10 min, by design); re-run after the window reset: pass |
