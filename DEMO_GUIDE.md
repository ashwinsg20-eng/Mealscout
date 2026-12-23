# MealScout: Demo Guide

A 12–15 minute presentation script, with a checklist for before the demo and a fallback for each step. Every step below was exercised by the automated tests on 10 Dec 2026 (see [TEST_REPORT.md](TEST_REPORT.md)).

## 1. Before the demo (do this 15 minutes early)

1. **Close what you don't need.** MealScout needs about 0.8 GB of RAM. Close FabSmart's Expo server and extra browser tabs if the laptop is short on memory.
2. **Start MealScout yourself**: double-click `start-mealscout.cmd` in the project folder (or run `.\start-mealscout.cmd` in a terminal). Leave the windows it opens running (minimised is fine):
   Every line must say `[OK]`. The browser opens http://localhost:5173.
3. **Health check:** open http://localhost:5000/api/ready. It must show `"ready":true,"database":"up","aiService":"up"`.
4. **Admin account (one time):** `cd backend; npm run create-admin -- --email <your email> --name "<your name>"` and choose a strong password.
5. **Scout AI key (once):** Scout needs a free Gemini key in `backend\.env` (`GEMINI_API_KEY=...`, see section 5). Without it Scout shows "Scout is unavailable"; skip step 11 of the script. Email and Google sign-in are off by default, so registering signs you in at once.
6. **Bill screenshots:** generate synthetic, invented bills (no real customer data) once into a folder outside the project:
   ```powershell
   .\ai-service\.venv\Scripts\python.exe -I ai-service\tests\fixtures\make_bills.py "$env:USERPROFILE\Desktop\mealscout-demo-bills"
   ```
7. **Warm up:** open the Home page, set the location to **Nerul**, and scan one bill. The OCR model loads on the first scan, which takes a few extra seconds.
8. **Don't edit code during the demo.** The dev server restarts on file changes (a sync tool such as OneDrive can also trigger this; the project now lives outside OneDrive in `C:\dev\mealscout`).
9. Optional proof: `cd backend; npm run test:live` (about 1 minute) shows 19 passing live workflows (20 with admin credentials set).

## 2. Script

| # | Feature | What to do | What to say / point out |
|---|---|---|---|
| 1 | Honesty first | Open Home (dark hero, "Good food. Better prices."). Point at the green banner **"Sample data: restaurant prices and offers shown here are simulated, not real"** | "No delivery platform offers a public price API, so prices are simulated and labelled everywhere. The engine, AI and security are real." |
| 2 | Location | Header → location → search **Nerul** (or *Use my current location (GPS)*, which is only used on click). Show radius 3–15 km | Real India geography: 36 states, 6,576 cities, 155k localities (GeoNames). Densest demo data: Mumbai, Thane, Kalyan, Dombivali, Navi Mumbai |
| 3 | Smart Budget Finder | Drag the slider to ₹150, then ₹400. Watch the live count. Click **Find meals for me** | "The count uses the **final payable** bill: fees, taxes and the best eligible coupon, not just the menu price." |
| 4 | Search | In the hero box ("What are you craving?") type **chiken biryani** (typo), then **पनीर बटर मसाला** (Hindi) | AI service: hybrid fuzzy + semantic matching, multilingual aliases |
| 5 | Filters & sort | On results: Veg / Vegan / Jain, sort by price | Vegan and Jain use verified flags only; unknown is never assumed |
| 6 | Comparison | Open **Chicken Dum Biryani**. Show the four tiles, the explanation and an expanded **bill breakdown**. Switch Cheapest / Fastest / Highest rated, quantity 2, **Personalise weights** | Item + delivery + platform fee + packaging + tax − coupon = final. Coupon eligibility reasons are shown. **Open Swiggy** goes to the official site. Most dishes compare across all five apps; local restaurants appear as **Direct from restaurant** (order by phone or walk-in). If nothing is near, the page says it widened the search to the nearest outlets |
| 7 | Smart Cart | **Add to smart cart** for two dishes from different restaurants → Cart → compare | Single-platform vs split plan; the split never costs more |
| 8 | Group Planner | Home → Smart Group Meal Planner: 4 people, ₹1,500, 2 veg + 2 non-veg → plan. Then **equal** and **custom** split | Exact optimiser (knapsack DP), no LLM. Then set an impossible budget (₹100) and show the **explained conflict** |
| 9 | Bill Scanner | Home → purple scanner button (or `/cart`). Drag in `swiggy_multi_coupon.png`. Review, edit one field, confirm, compare. Then try `zomato_blurry.jpg`, and a `.txt` file to show rejection | OCR runs **locally**; the image is never stored; phone numbers and order IDs are redacted; the user must confirm before comparing; savings are labelled simulated |
| 10 | Cook Yourself | Top menu → **Cook Yourself** (also under More → Eat). Add ingredients (paneer, onion), open a recipe: steps, servings, cost, **Cook vs Order**, video chips English / Hindi / Marathi | Missing ingredients are listed; allergy filter says "always check labels"; no invented nutrition |
| 11 | Scout AI (top menu → **Scout AI**) | Ask "Dinner for two under 500 near Vashi" | Natural language → validated parameters → the same engine |
| 12 | Account & privacy | Register, set diet **Jain**, save a favourite, show history, sign out | bcrypt, HTTP-only cookies, CSRF, per-user data isolation |
| 13 | Admin | Sign in as admin → Admin: dataset stats, quality checks, coupons, export CSV | Server-side role check; normal users get 403 |
| 14 | Mobile & PWA | DevTools device mode (or a phone on the same Wi-Fi): bottom tabs (Home, Discover, Cook, Scout, You), dark mode toggle. Footer → **Install the app** (when Chrome offers it) | Responsive at phone / tablet / desktop, tested in light and dark |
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

## 5. Daily use: start and stop

**Scout AI key:** open https://aistudio.google.com/apikey, create a key (do **not** link billing), add the line `GEMINI_API_KEY=<key>` to `backend\.env`, then stop and start MealScout. Never commit or share `.env`. Free-tier limits apply (about 40 messages per user per day).

Run these in PowerShell, from the project folder `C:\dev\mealscout` (moved out of OneDrive on 10 Dec 2026; the old OneDrive copy is a backup only, so don't run it).

| Task | Command |
|---|---|
| **Start everything** (MongoDB, AI service, API, website) | `powershell -ExecutionPolicy Bypass -File .\start-mealscout.ps1` |
| Start without opening the browser | add `-NoBrowser` |
| **Stop everything** | `powershell -ExecutionPolicy Bypass -File .\start-mealscout.ps1 -Stop` |
| Is it healthy? | open http://localhost:5000/api/ready (expect `"ready":true`) |
| **Start everything (easiest)** | double-click `start-mealscout.cmd` |
| Open the app | http://localhost:5173, or in VS Code: Ctrl+Shift+P → **Simple Browser: Show** → `http://localhost:5173` |

- Start is safe to run twice: anything already running is skipped.
- Stop only touches MealScout's ports (5173, 5000, 8000, 27017). FabSmart (Expo, 8081) is left alone.
- Your data persists across restarts and reboots. It lives in `backend\.local-mongo-data`. A full stop → start cycle was verified on 10 Dec 2026 with all 31 collections unchanged. Don't delete that folder.
- Logs are in `logs\` if something fails to start.

## 6. Install MealScout on an Android phone (PWA)

A phone can install MealScout only from a **secure origin**: `https://`, or `http://localhost`. The phone reaches the laptop's `localhost` over USB, so no certificate and no paid service are needed. Use the **production build**: the service worker (offline mode) is enabled only there, and the dev server should not be exposed to a network.

**One-time phone setup:** Settings → About phone → tap **Build number** 7 times → Developer options → turn on **USB debugging**.

**Each time:**
1. Start MealScout as usual (section 5); the API must be running.
2. Build and serve the production app (second PowerShell window):
   ```powershell
   cd frontend
   npm run build
   npm run preview          # serves http://localhost:4173 and proxies /api to the backend
   ```
3. Plug in the phone by USB, accept the "Allow USB debugging?" prompt, then:
   ```powershell
   & "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" devices                 # the phone must be listed as "device"
   & "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" reverse tcp:4173 tcp:4173
   ```
4. On the phone, open **Chrome** → `http://localhost:4173`.
5. Install: Chrome menu ⋮ → **Install app** (or **Add to Home screen** → Install). You can also use **Install the app** in the MealScout footer when it appears.

**Test checklist on the phone:**
- [ ] The MealScout icon is on the home screen and opens full-screen, without the browser address bar.
- [ ] Set location → Nerul; search "biryani"; open a comparison.
- [ ] Bill Scanner: take or pick a screenshot → the review screen appears.
- [ ] Turn on airplane mode and reopen the app. The app shell loads and shows the offline banner; no prices are shown from cache.
- [ ] Turn airplane mode off. The banner disappears and data loads again.

**Notes:**
- The installed app keeps working only while the phone is connected (`adb reverse`) and the laptop is serving. A permanent install needs an HTTPS deployment, which is not part of this local project.
- Wi-Fi without USB is possible: run `npm run preview -- --host`, allow Node through Windows Firewall on **Private** networks only, then on the phone open `chrome://flags` → *Insecure origins treated as secure* → add `http://<laptop-IP>:4173` → Relaunch. Use this only on your home network, and turn the flag off afterwards.
- To undo the USB forwarding: `adb reverse --remove-all`.
