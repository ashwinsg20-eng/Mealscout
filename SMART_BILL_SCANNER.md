# AI Smart Bill Scanner

The **Compare** tab (`/cart`) is the Smart Bill Scanner. You upload a screenshot or photo of a food-delivery bill and MealScout reads it on its own server. You then check and correct what was read and confirm it. MealScout compares the whole basket across Swiggy, Zomato, EatClub, EatSure and Toing using the existing bill engine.

The original Smart Cart is still available at **`/cart/items`**. The header basket icon, a "Smart cart" card at the top of the scanner and the footer link all open it. The bottom-nav **Compare** tab stays on `/cart`.

Screenshots are in `documentation/screenshots/smart-bill-scanner/`. All of them use synthetic, invented bills.

## Flow

```
Choose / Take photo / Drop ─▶ validate in browser ─▶ preview, crop (optional) ─▶ Scan Bill
   ─▶ browser re-encodes the cropped image (EXIF/GPS removed)
   ─▶ POST /api/bills/ocr     backend: multer memory, 10 MB, magic-byte sniff ─▶ AI service POST /ocr/bill (RapidOCR, local)
   ─▶ POST /api/bills/parse   rows → structured bill + reconciliation (personal-data rows dropped)
   ─▶ Review: every field editable, confidence shown, live POST /api/bills/validate
   ─▶ user ticks "These details match my bill"
   ─▶ POST /api/bills/compare { bill, confirmed: true, location }
   ─▶ Analysis dashboard ─▶ optional "Save scan" (summary only)
```

The progress card shows only stages backed by a real request:

| Stage | Request |
|---|---|
| Reading screenshot | `/bills/ocr` |
| Extracting food items | `/bills/parse` |
| Identifying additional charges | `/bills/parse` |
| Reviewing bill totals | `/bills/parse` |
| Searching comparable deals | `/bills/compare` |
| Preparing savings analysis | `/bills/compare` |

The three parse stages each finish with what was actually found, for example "2 items found from Konkan Kitchen on Swiggy" or "Totals don't fully add up: please review". The server doesn't report progress within a request, so there are **no percentages**. An elapsed-seconds counter, **Cancel** (AbortController) and **Try again** are provided.

**Enter your bill manually** opens the same review form empty and uses the same engine.

## Files

| Layer | File | Role |
|---|---|---|
| OCR | `ai-service/app/ocr/engine.py` | Pre-processing and RapidOCR. In memory only, never logs text |
| OCR | `ai-service/main.py` → `POST /ocr/bill` | 503 if OCR isn't installed, 415 wrong type, 413 > 10 MB, 422 unreadable |
| OCR | `ai-service/requirements-ocr.txt` | `rapidocr==3.10.1`, `onnxruntime==1.32.0`, `pillow==13.0.0` (additive) |
| Parser | `backend/src/algorithms/billParser.js` | Platform, restaurant, items, charges, personal-data filter, reconciliation, misread suggestions |
| Score | `backend/src/algorithms/billScore.js` | Bill Health Score |
| Service | `backend/src/services/billService.js` | OCR proxy, item matching, whole-basket comparison, breakdown, cook suggestions, history |
| API | `backend/src/controllers/billController.js`, `routes/index.js`, `validators/schemas.js` | zod-validated, `no-store` responses |
| Model | `backend/src/models/billScan.js` | Recent Scans: structured summary only |
| UI | `frontend/src/pages/BillScanner.jsx` | Page and state machine |
| UI | `frontend/src/components/bill/*` | `BillArt` (hero SVG), `UploadPanel`, `ScanProgress`, `BillReview`, `BillAnalysis`, `RecentScans` |
| UI | `frontend/src/utils/bill.js` | File checks, crop export, form ↔ API conversion, guest history |
| CSS | `frontend/src/index.css` ("Smart Bill Scanner") | Lavender palette, keyframes, reduced-motion overrides |

## API

| Method | Path | Auth | Limit | Body / result |
|---|---|---|---|---|
| POST | `/api/bills/ocr` | optional | 12 / 10 min | multipart `image` (JPEG/PNG/WebP ≤ 10 MB) → `{ rows, ocr }`. Rows are already redacted |
| POST | `/api/bills/parse` | optional | – | `{ rows }` → `{ bill, reconciliation }` |
| POST | `/api/bills/validate` | optional | – | `{ bill }` → `{ reconciliation, breakdown }`. Used for live review |
| POST | `/api/bills/compare` | optional | 120 / min | `{ bill, confirmed: true, location }`. Without `confirmed: true` → 400 |
| GET / POST / DELETE | `/api/bills/history`, `DELETE /api/bills/history/:id` | required | – | Summary only (strict schema rejects extra fields such as images) |

## OCR (local, Python 3.14)

- **Engine:** RapidOCR 3.10.1. PP-OCRv6 detection and recognition models ship inside the wheel and run on onnxruntime 1.32. It runs fully offline with no cloud API and no key.
  - Installed **additively** into the existing venv. No package was upgraded or downgraded; numpy stays 2.5.5.
  - Pip also installs RapidOCR's own dependencies: opencv-python-headless, shapely, pyclipper and omegaconf.
- **Pre-processing:**
  - verify the image and check the format (JPEG/PNG/WebP), reject images under 120×120 px or over 40 MP
  - apply EXIF orientation, flatten transparency, convert to grayscale
  - invert dark-mode screenshots (mean brightness < 110)
  - upscale screenshots narrower than 600 px; downscale anything with a long side over 4000 px
  - auto-contrast, then denoise camera photos (median 3×3) or sharpen upscaled screenshots
  - The steps applied are returned and shown in the progress card.
- **Text regions:** detected boxes are grouped into rows with cells, which keeps label and amount columns apart.
- **Speed:** 1.5 to 3 s per bill on the test machine (4 ONNX threads). One recognition runs at a time.

## Parsing rules

| What | Rule |
|---|---|
| Platform | Name or domain on the bill. EatSure sub-brands (Behrouz, Faasos, Oven Story) count only as a low-confidence hint. Otherwise unknown. |
| Amounts | ₹ / Rs / INR, the ₹ sign misread as Z, % or ? (OCR debris such as 天 is removed from labels), Indian digit grouping, decimal commas, minus signs, "FREE" = ₹0. Distances, ml, pcs, percentages and times are not money. |
| Items | Rows above the charges block with a price. Quantity comes from `2 x`, `x2`, `Qty 2` or a quantity column. A missing quantity is assumed to be 1 and flagged orange in the review. |
| Charge labels | Ordered: "you saved" info lines (ignored), then discount, final (to pay / grand total / paid), subtotal (item total), packaging, other, platform fee, delivery, taxes (GST / restaurant charges). |
| Payment lines | "Paid via UPI ending 4321" is never read as ₹4,321. If no "to pay" line exists, the paid amount is used at lower confidence, with a note. |
| Unknown | A charge that isn't found is `null` and is shown as **Unknown**, never ₹0. |
| Confidence | OCR score × rule certainty. Shown as dots (high ≥ 0.85, check ≥ 0.6, low) and orange inputs. |

**Reconciliation**, with a tolerance of ₹1:
- Do the item prices add up to the item total?
- Is food + charges − discounts = final?

Mismatches are explained in words, and unknown charges are named. **Misread suggestions** (for example, a leading "7" or "2" that was really a ₹ sign) appear only if fixing them would make the bill reconcile. They are applied **only when the user taps them**, so the bill is never changed silently. Any edit clears the confirmation tick.

## Comparison: whole basket only

1. **Item matching:**
   - Each item goes through the existing hybrid search (`searchDishes`): exact ≥ 0.85, similar ≥ 0.65.
   - A portion on the bill ("Half", "8 pcs", "Medium", "Full") must equal the dataset portion.
   - A protein on the bill (chicken, mutton, fish, prawn, egg, paneer, mushroom) must appear in the dataset dish. Mutton biryani is never swapped for chicken biryani.
   - "Similar" also requires the same diet, portion and category, and excludes combos.
   - An item with no match is shown as **Unavailable** with the reason.
2. **Restaurants:** for every nearby restaurant (the existing market loader, by location) that sells **every** item, the whole basket is priced on each platform with the existing bill engine. That includes fees, packaging, small-order fee, taxes and the best eligible coupon. Options are labelled **Exact dishes** or **Similar dishes**, and incomplete prices are flagged.
3. **Savings:**
   - savings = uploaded final − alternative final
   - % = savings ÷ uploaded final × 100
   - Alternatives with exact dishes are preferred. A similar basket is used only when no exact one exists, and is labelled as similar.
   - If nothing is cheaper, the page says "Your current order appears to be the best available deal in our dataset."
   - If no basket is comparable, no saving is claimed and the reasons are listed.
4. **Visit Best-Price Platform** opens the platform's official site (Toing: its Play Store page) in a new tab. The page says the basket is **not** transferred. MealScout never places orders or takes payments.

## Analysis dashboard

- **Savings card:** the real bill vs the cheapest alternative (simulated), with rupees, %, platform, ETA and restaurant.
- **Your bill:** platform, restaurant, items and quantities, and an animated SVG doughnut.
  - Doughnut segments: food, delivery, platform fee, packaging, taxes and other.
  - Discounts are listed separately, below the chart.
  - The centre shows the additional-charges %.
- **Where is your money going?:** a bar per component with a neutral one-line explanation. Fees and taxes are described as disclosed charges, never as hidden or unfair.
- **Match list, then the top 6 alternatives:** each alternative expands to show its dishes, its bill breakdown and a visit button.
- **Bill Health Score:**
  - Components:
    - **price** 50%: 100 when nothing comparable is cheaper, falling linearly to 0 when an alternative is 50% cheaper
    - **charges** 35%: 100 at 0% extra charges, 0 at 40% or more of the final bill
    - **discount** 15%: 0% → 0, 20% or more of the food price → 100
  - Weights are re-normalised over the components that are known. No score is shown unless both price and charges are known.
  - Bands: 80+ Excellent, 60+ Good, 40+ Moderate value, otherwise Better alternatives available.
  - Labelled as a price comparison, not a quality rating.
- **Could cooking at home save you more?:** reuses the Cook Yourself recipe mapping and ingredient calculator (estimated ingredient value plus cooking energy), with Watch Recipe or YouTube-search links and a recipe page link. It shows an incomplete price instead of guessing when an ingredient has no reference price (for example saffron).

## Recent Scans

- **Opt-in only:** nothing is saved until you tap **Save scan**.
- **Where:**
  - Signed in: MongoDB `BillScan`, latest 50 per user.
  - Guest: this browser's localStorage, latest 20.
- **What:** the structured summary only:
  - platform, restaurant, items, subtotal and charge lines, discount and final
  - best alternative, savings and score
- **Never stored:** the screenshot, OCR text, address, phone or order ID.
- **Actions:** delete one, or **Clear all** (asks for confirmation). **Re-check prices** reloads the saved bill into the review form.

## Privacy & security

- Crop control before scanning. The browser re-encodes the image, which removes EXIF data including GPS location.
- The image is checked twice:
  - in the browser: magic bytes, decodable, 120 px minimum, 10 MB maximum
  - on the backend: multer limit plus magic-byte sniff
- The image is held in memory only: `file.buffer` is released after OCR. The AI service doesn't write it to disk.
- Rows that look like phone numbers, emails, UPI IDs, card numbers, order IDs, addresses, PIN codes or "delivered to / Home / Hi <name>" lines are dropped **before** the rows reach the browser. Numbers like these are also scrubbed from the text before amounts are parsed.
- No raw bill text is logged (request logs show method, path and status only). Responses are `Cache-Control: no-store`.
- Rate limits: OCR 12 per 10 min; compare uses the shared comparison limiter. CSRF applies to every POST.
- No third-party API is used, so there are no credentials. (YouTube keys for recipe videos stay backend-only, as before.)

## Setup

```powershell
cd ai-service
.\.venv\Scripts\pip install -r requirements-ocr.txt   # once; additive
cd ..
powershell -ExecutionPolicy Bypass -File .\start-mealscout.ps1
# open http://localhost:5173/cart
```

Without the OCR packages, `/health` reports `ocr.available: false`. The upload then returns a clear 503 message, and manual entry still works.

## Tests (8 Dec 2026)

| Suite | Result |
|---|---|
| `backend/tests/bills.test.js` | 12/12. Uses **real RapidOCR rows** from synthetic bills; covers amounts, 5 layouts, personal data, payment lines, reconciliation, suggestions, health score, portions and image sniffing |
| `backend/tests/api.test.js` (bill scanner test) | Passes. Covers: fake PNG rejected, confirmation required, whole-basket compare, history needs auth, images rejected, `charges` saved, user B can't see or delete A's scans, delete and clear |
| Full backend suite | 79/80. The only failure is the old search-fallback test, which predates this work |
| `ai-service` pytest | 16/16 (5 OCR tests: Swiggy rows, dark-mode inversion, non-image / wrong type / truncated rejected, tiny image, blank image) |
| Frontend vitest | 3/3 |
| Headless Edge | See below |

**Bill layouts tested.** All are synthetic and generated by `ai-service/tests/fixtures/make_bills.py`. No real customer bills were used.

| Bill | Layout | Width / theme | OCR + parse | Compare |
|---|---|---|---|---|
| Swiggy | multi-item, coupon, 2× quantity | 390 light | 2 items, final ₹901.35, reconciles | similar basket ₹764.10 (save ₹137.25, 15.2%), score 67 |
| Swiggy | dark-mode screenshot | 390 dark | same values (inverted) | same |
| Zomato | single item, blurry JPEG | 320 dark | ₹323.45, reconciles | exact ₹214.95 (save ₹108.50, 33.5%), score 37 |
| EatClub | quantity column, large WebP | 1280 light | 2 items, ₹385.35 | "best available deal" (next ₹393.50), score 80 |
| EatSure | free delivery, "(Half)" mutton | 390 light | ₹410 | not compared: no mutton half in the dataset (no chicken substitute) |
| Toing | phone photo, EXIF rotation | 430 light | 3× Vada Pav, ₹139.25 | exact ₹74.85 (save ₹64.40, 46.2%), score 20 |

**Browser checks:**
- upload, crop and scan
- review values, editing (mismatch shown, "edited by you", confirmation reset, Compare disabled until confirmed)
- result sections and the Visit link (official URL)
- save and delete from Recent Scans
- manual entry → compare
- invalid files: text-as-PNG and `.txt` → "Unsupported file"; 11 MB → size message; 60×60 → "too small"
- no horizontal overflow at 320/390/430/1280
- no console errors

Regression pass on Home, Explore, Cook Yourself, Group Planner, Smart Cart (`/cart/items`) and the AI Assistant.

## Limitations

- **Synthetic bills only:** the parser has been tested only on invented bills that imitate common layouts, not on real platform screenshots. Real apps change their layouts often, so expect to add label patterns. Every field stays editable for that reason.
- **Simulated prices:** alternative prices are **simulated demo data** (the existing dataset). Only the uploaded bill is real. Savings are estimates and are not guaranteed.
- **One restaurant per basket:** a basket is compared only against single restaurants that sell every item. Splitting across restaurants is not offered for a bill.
- **OCR quality:** OCR is CPU-bound (about 1.5–3 s) and weaker on curved or very low-light photos, handwriting and non-Latin menus. One recognition runs at a time.
- **Not detected:** the platform logo alone isn't recognised (only text). Restaurant names are taken from the top rows and may need correcting.
- **Estimates:** cook-at-home costs use reference ingredient prices and estimated servings.
- **Guest history** lives in one browser and is lost if site data is cleared.
