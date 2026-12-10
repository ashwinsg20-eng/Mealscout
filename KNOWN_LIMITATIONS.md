# MealScout: Known Limitations

This is an academic project. It uses no paid APIs, no commercial partnerships and no scraping of food-delivery platforms. The limits below are deliberate and documented, not hidden.

## 1. Simulated platform data (the most important limitation)

- **Restaurants, menu prices, delivery and platform fees, packaging, taxes, coupons, ratings, delivery times and price history are simulated.** None of Swiggy, Zomato, EatClub, EatSure or Toing offers a public price API for comparison apps, and scraping them would breach their terms (see `documentation/research/PHASE1_FEASIBILITY.md`).
- Every simulated record carries `dataType: "simulated"`. Every API response carries `dataMode: "demo"` and a disclaimer, and the UI shows a **Demo mode / Simulated data** label on every page.
- **What is real:** the application itself, meaning the bill engine arithmetic, coupon eligibility rules, ranking, search and matching, group optimisation, OCR, auth, privacy and security. Also real: the Indian geography (GeoNames, CC BY 4.0) and the dish names.
- The platform adapters have slots for authorised partner APIs (for example Swiggy Builders Club, which requires approval). None is connected.
- The **"Open Swiggy / Zomato / …"** buttons open each platform's **official website** (for example https://www.swiggy.com/), next to a "Simulated listing … real prices may differ" notice. They do not deep-link to a menu item, because the menu items are simulated.

## 2. Data quality

- **Coordinates:** some localities only have PIN-level centroids from GeoNames, which can be tens of kilometres off. Bengaluru's Koramangala, for example, resolves about 35 km away. These are labelled `approximate` / `estimated` in the API. Fixing them would need a licensed geocoder.
- **Dish master:** 2,098 dishes, not padded to a larger target. Vegan, Jain and allergen flags are **derived from ingredient lists**. Unknown stays unknown and is never shown as vegan or Jain.
- **Nutrition:** no nutrition values are invented or claimed. Food moods ("healthy", "spicy") are transparent keyword rules with the rule shown.
- **Allergens:** filters only **exclude** dishes that mention an allergen. MealScout never certifies a dish as allergen-free, and the UI says "always check labels".
- **Recipe ingredient prices** are reference estimates (typical Indian retail, Dec 2026), not live grocery prices. Users can edit any price.
- **Coverage:** small towns may have no simulated outlets. The app then shows a coverage notice and never silently substitutes another city.

## 3. Feature limits

| Feature | Limit |
|---|---|
| Smart Bill Scanner | Tested on **synthetic** bills that imitate each platform's layout. Real screenshots may need new label patterns; every field is editable, and comparison requires the user to confirm the extracted bill. OCR takes about 4–5 s per bill on a laptop CPU and runs one at a time (12 scans per 10 minutes per client). A bill is compared restaurant-by-restaurant, not split across restaurants. |
| Recipe videos | No YouTube API key is configured, so MealScout shows a manually reviewed curated list (mostly English) and otherwise a labelled **"Find recipe on YouTube"** search link for English, Hindi or Marathi. No video is invented. |
| Recipes | Not every dish has a full ingredient list and steps (`hasRecipe: false`); those show the video link and the "order it" comparison instead. |
| Group Planner | Serving sizes are estimates (the dataset has no portion weights). Reusing one coupon across several orders is flagged but not modelled. Jain plans are often over budget or slow, because few nearby dishes are verified Jain, and the planner says so. |
| Payments | Group bill splitting calculates shares only. No money is collected or transferred. |
| Registration | A duplicate email gets the same generic reply as a new one, to prevent account enumeration. No second account is created, and the existing password is never changed. |
| Google sign-in, Google Places | Off unless an authorised `GOOGLE_CLIENT_ID` is configured. Location uses the offline GeoNames gazetteer and browser GPS (with permission), so no Google Places key is needed. |
| LLM explanations | Off unless an API key is configured. A deterministic template explanation is always available. |
| PWA offline | Offline, the app shell and pages load, but prices and personal data are **never served from cache**. The app shows the offline banner instead, so stale prices can never look live. |
| Admin | No admin account ships with the project (no default passwords). Create one with `npm run create-admin`. |

## 4. Engineering limits

- **Dependency advisories** (`npm audit`, reviewed 2026-12-10). There were 19 at first: backend 9, frontend 10. **3 are fixed** without breaking changes: `uuid`, and through it `gaxios` and `node-cron`, are pinned to `uuid@11.1.1` with an npm `overrides` entry in `backend/package.json`; all tests pass. **16 remain:** backend 6 (4 critical, 2 high), frontend 10 (3 critical, 3 high, 4 moderate). Each remaining fix is a **major-version upgrade**, postponed because it can break working features. None is reachable in the local demo as configured. Assessment:

  | Package (via) | Advisory | Where it runs | Exposure in MealScout | Do before production |
  |---|---|---|---|---|
  | `mongodb` driver (mongoose 8) | SRV validation can redirect DB traffic | API server | Only `mongodb+srv://` URIs. Local demo uses `mongodb://127.0.0.1`. **Not reachable** | Upgrade to mongoose 9 before using Atlas |
  | `mongodb-memory-server` | Same driver | Local DB runner only | Local development only. **Not shipped** | Use a real MongoDB in production |
  | `nodemailer` 6 | Mail to an unintended domain via crafted addresses | API server | SMTP is off by default (mail goes to `dev-mailbox.log`); addresses are validated by Zod first. **Low** | Upgrade to nodemailer 10 before enabling SMTP |
  | `zod` 3 | Memory exhaustion on oversized constrained collections | API server | JSON bodies capped at 100 KB; every array schema has a max size. **Low** | Upgrade to zod 4 with the next schema review |
  | ~~`uuid` (via `node-cron` 3, `gaxios`)~~ | Buffer bounds check | API server | **Fixed 10 Dec 2026** (override to 11.1.1). node-cron scheduling and Google token verification re-checked | none |
  | `react-router` 6 | Open redirect via backslash in `<Link>`/`useNavigate` | Browser | The one user-controlled path (post-login `?next=`) is filtered by `safeNext()`; other navigations use fixed in-app paths. **Mitigated** | Upgrade to react-router 7 |
  | `jspdf` 2 → `dompurify` | ReDoS; XSS in `html()` | Browser | The PDF export only uses `text()` on the user's own comparison; `html()` (the DOMPurify path) is never called. **Not reachable** | Upgrade to jspdf 4 |
  | `vite` 5 / `esbuild` | Dev server: path traversal, cross-site reads | **Development server only** | Only while `npm run dev` runs. Bound to `localhost` by default. **Don't run the dev server with `--host` on untrusted Wi-Fi.** Phone testing uses the production build (see DEMO_GUIDE) | Upgrade to vite 6+ (not 8) when convenient |
  | `vitest` / `tinypool` / `@vitest/mocker` | Vitest UI server file read; prototype pollution | **Test tooling only** | The Vitest UI is never started; not part of the built app. **Not reachable** | Upgrade vitest with vite |
- **Optional MongoDB peer:** after the uuid override, `npm ls` flags `gcp-metadata@6` where the MongoDB driver's *optional* peer asks for `^5`. The driver loads it only for Google Cloud credential authentication, which MealScout does not use (it signs in with a URI and password). The mongoose 9 upgrade removes the mismatch.
- **Docker images not built locally:** Docker is not installed on the development laptop; see [DEPLOYMENT.md](DEPLOYMENT.md).
- **Single instance:** rate limits and caches live in memory, which is fine on one server but needs Redis for more than one.
- **Development file watching:** the dev API (`node --watch`) restarts when a source file changes. The project was moved out of OneDrive to `C:\dev\mealscout` on 10 Dec 2026: inside OneDrive, sync caused extra restarts and restored `node_modules` files that npm had removed. Keep it outside synced folders. Don't edit code during a demo (see DEMO_GUIDE).
- **Services started from another program's session** (for example an automation tool) can stop when that session ends. Start the app yourself with `start-mealscout.ps1`.
- **Rate limits** are production values in production. In development, browsing limits are 5× higher so one demo laptop cannot lock itself out.
