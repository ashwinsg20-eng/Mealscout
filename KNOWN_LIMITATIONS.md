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

- **Dependency advisories:** `npm audit` reports advisories whose fixes are **major-version upgrades** (Mongoose 9 / MongoDB driver, Nodemailer 10, Zod 4, node-cron 4, jsPDF 4, React Router 7). They were not applied before the demo because they can break the app. Exposure, as assessed:
  - *React Router open redirect:* the one reachable path (post-login `?next=`) is fixed in app code (`safeNext`).
  - *Zod memory:* bodies are capped at 100 KB and every array schema has a maximum size.
  - *MongoDB driver:* affects `mongodb+srv` DNS lookups and specific timeout cases; the demo uses local `mongodb://127.0.0.1`. Upgrade before any cloud (Atlas) deployment.
  - *Nodemailer:* only sends development email to an already-validated address.
  - *jsPDF:* only exports the user's own comparison, in their own browser.
- **Single instance:** rate limits and caches live in memory, which is fine on one server but needs Redis for more than one.
- **Development file watching:** the dev API (`node --watch`) restarts when a source file changes. Inside a OneDrive folder, OneDrive sync can trigger an extra restart a few seconds after an edit. Don't edit code during a demo (see DEMO_GUIDE).
- **Services started from another program's session** (for example an automation tool) can stop when that session ends. Start the app yourself with `start-mealscout.ps1`.
- **Rate limits** are production values in production. In development, browsing limits are 5× higher so one demo laptop cannot lock itself out.
