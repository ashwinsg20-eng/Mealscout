# MealScout: Demo Guide

A 12–15 minute presentation script, with a checklist for before the demo and a fallback for each step. Every step below was exercised by the automated tests on 10 Dec 2026 (see [TEST_REPORT.md](TEST_REPORT.md)).

## 1. Before the demo (do this 15 minutes early)

1. **Close what you don't need.** MealScout needs about 0.8 GB of RAM. Close FabSmart's Expo server and extra browser tabs if the laptop is short on memory.
2. **Start MealScout yourself** in a PowerShell window in the project folder, and leave the windows it opens running (minimised is fine):
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\start-mealscout.ps1
   ```
   Every line must say `[OK]`. The browser opens http://localhost:5173.
3. **Health check:** open http://localhost:5000/api/ready. It must show `"ready":true,"database":"up","aiService":"up"`.
4. **Admin account (one time):** `cd backend; npm run create-admin -- --email <your email> --name "<your name>"` and choose a strong password.
5. **Bill screenshots:** generate synthetic, invented bills (no real customer data) once into a folder outside the project:
   ```powershell
   .\ai-service\.venv\Scripts\python.exe -I ai-service\tests\fixtures\make_bills.py "$env:USERPROFILE\Desktop\mealscout-demo-bills"
   ```
6. **Warm up:** open the Home page, set the location to **Nerul**, and scan one bill. The OCR model loads on the first scan, which takes a few extra seconds.
7. **Don't edit code during the demo.** The dev server restarts on file changes (OneDrive sync can also trigger this).
8. Optional proof: `cd backend; npm run test:live` (about 1 minute) shows 18 passing live workflows.

## 2. Script

| # | Feature | What to do | What to say / point out |
|---|---|---|---|
| 1 | Honesty first | Open Home. Point at the **DEMO MODE · SIMULATED DATA** pill | "No delivery platform offers a public price API, so prices are simulated and labelled everywhere. The engine, AI and security are real." |
| 2 | Location | Header → location → search **Nerul** (or *Use my current location (GPS)*, which is only used on click). Show radius 3–15 km | Real India geography: 36 states, 6,576 cities, 155k localities (GeoNames) |
| 3 | Smart Budget Finder | Drag the slider to ₹150, then ₹400. Watch the live count. Click **Find meals for me** | "The count uses the **final payable** bill: fees, taxes and the best eligible coupon, not just the menu price." |
| 4 | Search | Type **chiken biryani** (typo), then **पनीर बटर मसाला** (Hindi) | AI service: hybrid fuzzy + semantic matching, multilingual aliases |
| 5 | Filters & sort | On results: Veg / Vegan / Jain, sort by price | Vegan and Jain use verified flags only; unknown is never assumed |
| 6 | Comparison | Open **Chicken Dum Biryani**. Show the four tiles, the explanation and an expanded **bill breakdown**. Switch Cheapest / Fastest / Highest rated, quantity 2, **Personalise weights** | Item + delivery + platform fee + packaging + tax − coupon = final. Coupon eligibility reasons are shown. **Open Swiggy** goes to the official site |
| 7 | Smart Cart | **Add to smart cart** for two dishes from different restaurants → Cart → compare | Single-platform vs split plan; the split never costs more |
| 8 | Group Planner | Home → Smart Group Meal Planner: 4 people, ₹1,500, 2 veg + 2 non-veg → plan. Then **equal** and **custom** split | Exact optimiser (knapsack DP), no LLM. Then set an impossible budget (₹100) and show the **explained conflict** |
| 9 | Bill Scanner | Home → purple scanner button (or `/cart`). Drag in `swiggy_multi_coupon.png`. Review, edit one field, confirm, compare. Then try `zomato_blurry.jpg`, and a `.txt` file to show rejection | OCR runs **locally**; the image is never stored; phone numbers and order IDs are redacted; the user must confirm before comparing; savings are labelled simulated |
| 10 | Cook Yourself | Explore → **Cook Yourself** (pink banner). Add ingredients (paneer, onion), open a recipe: steps, servings, cost, **Cook vs Order**, video chips English / Hindi / Marathi | Missing ingredients are listed; allergy filter says "always check labels"; no invented nutrition |
| 11 | AI Assistant | "Dinner for two under 500 near Vashi" | Natural language → validated parameters → the same engine |
| 12 | Account & privacy | Register, set diet **Jain**, save a favourite, show history, sign out | bcrypt, HTTP-only cookies, CSRF, per-user data isolation |
| 13 | Admin | Sign in as admin → Admin: dataset stats, quality checks, coupons, export CSV | Server-side role check; normal users get 403 |
| 14 | Mobile & PWA | DevTools device mode (or a phone on the same Wi-Fi): bottom navigation, dark mode toggle. Footer → **Install the app** (when Chrome offers it) | Responsive at phone / tablet / desktop, tested in light and dark |
| 15 | Quality | Show [TEST_REPORT.md](TEST_REPORT.md): 207 automated checks passing, plus the bugs found and fixed | Live tests use the real database and real OCR, not mocks |

## 3. If something goes wrong

| Symptom | Fix |
|---|---|
| Red banner **"Cannot reach the MealScout server"** or the Budget Finder says the server is not running | The API stopped. Run `.\start-mealscout.ps1` again (it starts only what is missing). The page recovers by itself within 5 s |
| Search works but `ready` shows `aiService: down` | Start the AI service (launcher). Search still works through the JavaScript fallback |
| Bill scan is slow the first time | The OCR model is loading (about 5 s); later scans are faster |
| "Too many requests" | Wait one minute (scanner: 12 scans per 10 min). Browsing limits are raised in development |
| "We don't cover …" | Choose a covered locality: Nerul, Vashi, Kharghar, Andheri, or a large city |
| Install link not shown | Chrome only offers installation over `localhost`/HTTPS after some interaction; use the install icon in the address bar instead |

## 4. Likely viva questions

See [documentation/VIVA_GUIDE.md](documentation/VIVA_GUIDE.md). Short answers to the most likely ones:

- *Are the prices real?* No, they are simulated and labelled, because no platform offers a public API and scraping breaks their terms. The comparison engine would work unchanged with partner data.
- *Where is the AI?* Dish matching (fuzzy + semantic embeddings, F1 0.93 on the labelled test set), multilingual search, the natural-language assistant, and OCR of bill screenshots.
- *How do you keep user data private?* Per-user query scoping, CSRF, bcrypt, HTTP-only cookies and redaction in the scanner. Bill images are never stored.
