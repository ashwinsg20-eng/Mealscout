# MealScout dataset v2: testing, validation and limitations

_Branch `dataset/nationwide-v2` · measured 12 Dec 2026 on the local development machine (Windows 11, Node 26.15,
Python 3.14, MongoDB 7.0.24 from `mongodb-memory-server`) · Medium mode_

## 1. Summary

| | Status |
|---|---|
| Real (verified) food listings from Swiggy, Zomato, EatClub, EatSure, Toing | **0. None could be collected legitimately.** No source gives licence-cleared item prices, and every platform needs approval or a partnership (see [DATASET_SOURCES.md](DATASET_SOURCES.md#source-review-for-dataset-v2-12-dec-2026)). |
| Real geography (all 36 states/UTs, 6,576 cities, 155,546 PIN-coded localities) | **Verified set**, GeoNames CC BY 4.0 |
| Synthetic listings for development and demo | 100,019 listings · 5,583 outlets · 450 cities · 36 states/UTs · 5 platforms. Labelled synthetic everywhere and kept in a separate set. |
| Import path for real data (clean → validate → match → load → refresh) | Built and tested end to end on a fixture. Ready for the first authorised or licensed feed. |
| Nationwide coverage, real-time prices | **Not achieved and not claimed.** Real-time pricing needs an authorised platform feed. |

## 2. What existed and what was added

The repository already had most of the pipeline from 8 Dec 2026. It was analysed first and extended rather than rebuilt.
The UI, authentication, APIs and deployment configuration were not changed, apart from the two small UI additions listed below.

| Brief section | Existed before | Added in v2 |
|---|---|---|
| 1. Platforms | 5 adapters (no other platform exists in the code) | — |
| 2. Columns | Normalised DB schema | Flat 20-column record plus fees, ETA, estimated final price and provenance (`listing_rules.py`, `export_dataset.py`) |
| 3. Coverage | GeoNames geography; synthetic outlets in 450 cities | `platform_availability` for all 6,576 cities × 5 platforms (`available` / `unavailable` / `no_data`) |
| 4. Categories | 2,096 dishes, 73 cuisines, 51 categories | Realistic menus (see §6): everyday staples, core items per outlet type, nationwide dishes |
| 5. Collection | GeoNames fetcher; synthetic generator | Re-checked every candidate source; documented what needs paid access or authorisation |
| 6. Offers | Percentage, flat, free delivery, BOGO, combo, festival, UPI/card, membership, first order | **Wallet cashback** (separate from the payable amount); `expired` status; conditions text on every row |
| 7. Size | Small 10k / Medium 100k / Large 500k generator | Medium regenerated and seeded. Large is still not run (it needs your approval and a resource check). |
| 8. Matching | Hybrid matcher (fuzzy + semantic + diet/portion/combo guards), F1 0.932 | Used for verified feeds: portion split, outlet identity across platforms (name + PIN/locality + city), diet-safe matching |
| 9. Cleaning | Generator self-checks; legacy CSV cleaner | `validate_dataset.py` (22 issue codes) and `import_feed.py` (standardise, validate, de-duplicate, reject with reasons) |
| 10. Formats | JSONL + CSV of listings | CSV + JSON + MongoDB Extended JSON for 12 collections in 3 sets; `import_bundle.mjs`; schema, data dictionary, coverage report |
| 11. Location | PIN/locality/GPS → radius → outlets; coverage notice | — (re-tested, §5) |
| 12. Final price | Bill engine in paise, tax-inclusive flag, unknown charges = *estimated*, one offer per order | Cashback reported separately; `combinableWithBest` only when both offers are stackable |
| 13. Updates | Incremental importer with checksums and prune | `refresh_dataset.mjs` (feed load, retire missing records, remove feed, status) and a daily maintenance job (expire offers, switch off stale real prices) |
| 14. Integration | — | Git repository initialised; baseline commit on `main`; all work on `dataset/nationwide-v2` (not merged) |

UI changes:
- Compare: a "or ₹x cashback later" line under the payable amount.
- Coupon panel: cashback shown as "credited later · you still pay ₹y".
- Payment selector: **Card** and **Wallet** options. Before this, the India dataset's card offers could not be selected.

## 3. Dataset validation (`validate_dataset.py --mode medium`)

| Check | Records | Errors | Warnings |
|---|---|---|---|
| Synthetic food listings (all 22 issue codes, incl. duplicates and inactive offers on rows) | 100,019 | 0 | 0 |
| Verified listings (separation, source URL) | 0 | 0 | 0 |
| Coupons and payment offers (expired-but-active, not-started-but-active, `DEMO-` prefix, values) | 1,709 | 0 | — |
| References (listing → restaurant, listing → dish) | 100,019 | 0 | — |

The rules: required fields, known platform, INR amounts ≥ 0, price > 0, original ≥ price, discount 0–100, rating 0–5
with a rating type, food-type enum, veg name conflicts, 6-digit PIN present in GeoNames and in the stated state, known
state, parseable and non-future timestamp, outdated (> 30 days), synthetic/verified separation, no source URL on
synthetic rows, duplicate key (platform + outlet + food + portion).

Generator self-checks (`report.json`), all 0:
- duplicate ids;
- unknown dish or restaurant;
- non-positive prices;
- veg-only outlets with non-veg items;
- regional dishes outside their home state;
- beef/pork outside the states allowed for them.

The validator's first run raised 41 false "Veg Seekh Kebab" warnings. The rule was fixed (a veg marker plus a style word is not a conflict) and re-run.

Maintenance on the seeded database found **one real issue**: the original demo coupon `DEMO-SWGOLD` expired on
30 Nov 2026 but was still marked `active`. It is now `expired`. The bill engine already refused to apply it.

## 4. Automated tests

| Suite | Result | New in v2 |
|---|---|---|
| Backend (`npm test`, includes API integration on an in-memory MongoDB) | **95 / 95 pass** | `offers.test.js` (5: cashback, cap, minimum order, stacking, payment method, expired status), `maintenance.test.js` (3: expiry, staleness never touches synthetic data, run log and failure log) |
| Dataset tools (`pytest scripts/dataset/tests`) | **8 / 8 pass** | Validation rules, warnings, standardisation, portion split, bill estimate, offer status, full fixture import |
| AI service (`pytest`) | 17 / 17 pass | — |
| Frontend (`vitest`) + production build | 3 / 3 pass; build OK | — |
| Extension | 1 / 1 pass | — |

The fixture import (`scripts/dataset/tests/fixtures/`, invented rows at example.com) checks every requirement in the
brief's cleaning list:
- **Rejected with a reason:** a bad PIN, a negative price, a rating of 7, a missing source, and a synthetic row submitted as verified.
- **De-duplicated:** the newest copy of a duplicate is kept.
- **Standardised:** "Bangalore" → Bengaluru, "Orissa" → Odisha, USD → INR.
- **Diet-safe matching:** a "Chicken Biryani" marked Veg is never matched.
- **Matched across platforms:** **Swiggy "Paneer Butter Masala" and Zomato "Butter Paneer Masala" at the same kitchen → one outlet, one dish**.
- **Portions kept apart:** "(Full)" is its own portion.
- **Offers:** an expired offer is stored as `expired`.

## 5. End-to-end checks through the running API

**Verified data path.** The fixture feed was loaded into the local database, compared through `POST /api/compare`
for PIN 400703 with payment = wallet, and then removed with `--remove-feed`. The removal was confirmed: 0 `feed:` records left.
- Both fixture listings were ranked side by side as `licensed`: Swiggy ₹294.00 and Zomato ₹347.50 final payable.
- The Full portion was excluded with the reason "match is similar".
- Cashback was shown separately (`DEMO-WALLET-EAT` ₹21.90 later) and did not change the payable amount.

**Search by location** (`GET /api/foods/search`):

| Query | PIN → resolved place | Result |
|---|---|---|
| butter paneer masala | 400703 → Navi Mumbai | Paneer Butter Masala, 49 results |
| masala dosa | 600017 → Chennai | Masala Dosa first. Before the menu fix, all results were "alternatives" (Masala Fries …) |
| chicken biryani | 560034 → Bengaluru | Chicken Dum Biryani / Chicken Biryani on 3 platforms |
| chiken biriyani (typos) | 226001 → Lucknow | Biryanis, 8 direct matches |
| veg momos | 411001 → Pune | Veg Fried Momos, 15 direct matches |
| pav bhaji | 395003 → Surat | Pav Bhaji |
| fish curry | 682011 → Kochi | Kerala Fish Curry |
| paneer butter masala | 194101 → Leh | **0 results + coverage notice** naming Srinagar (65.8 km). Nothing from another city is shown |
| momos | 793001 → Shillong | 0 results: only 1 synthetic outlet is in range and it sells no momos (Medium coverage limit) |

**Browser** (headless Edge, `/compare/D028`, payment = Wallet): the page rendered the cashback line and the coupon
panel correctly, with no console errors.

**Latency** (`benchmark.mjs`, 3 rounds, 20 places, local machine, single client; `datasets/india/performance_medium-v2.json`):

| Endpoint | n | p50 ms | p95 ms |
|---|---|---|---|
| search | 600 | 27.1 | 42.9 |
| search (browse) | 60 | 34.3 | 105.4 |
| deals | 60 | 29.9 | 60.0 |
| nearby outlets | 60 | 12.8 | 26.3 |
| location search | 30 | 6.1 | 9.3 |

0 errors. Leh and rural Kerala correctly return `available: false`.

## 6. Data-quality fix made during testing

Testing showed that synthetic menus were unrealistic. Masala Dosa appeared on 83 of 100,003 listings nationwide,
and Chicken Biryani was only menued in Delhi, UP and Telangana, because generic biryanis are filed under the
"Mughlai" cuisine. Momos and kathi rolls had the same problem. The generator now has three additions:
- `STAPLES`: everyday dishes favoured in half of the menu picks;
- `ARCH_CORE`: core items per outlet type, e.g. a tiffin centre lists Masala Dosa with 90 % probability;
- `NATIONWIDE`: 25 dishes whose cuisine has a home region but which are sold all over India.

Truly regional dishes (Misal Pav, Ven Pongal, Gujarati Thali …) stay regional.

| Dish | Before | After |
|---|---|---|
| Masala Dosa | 83 | 692 |
| Chicken Biryani | 104 | 983 |
| Veg Steamed Momos | 34 | 518 |
| Paneer Butter Masala | 483 | 1,245 |

The data is still synthetic. The fix only makes it representative for testing search and comparison.

## 7. Unavailable data and limitations

- **No real listings, prices, ratings, fees, ETAs or offers.** Everything commercial is synthetic and labelled. The
  10k / 50k / 100k / 500k listing milestones are met **only with synthetic data**: Small 10k and Medium 100k are generated, Large 500k is not run.
- **Platform presence is assumed.** `platform_availability` is the generator's assumption by city tier, not real coverage.
  Real presence needs platform data.
- **Coverage is thin outside large cities.** Medium has 450 cities with outlets. Some state capitals have few outlets near the
  centre (Jaipur 11, Chandigarh 23, Shillong 1 within 7 km). Large mode (1,500 cities) has not been run.
- **Fees** come from one simulated model per platform for every city. Delivery depends only on distance. Surge, rain and
  late-night fees are not modelled. Toing's ₹0 platform and packaging fee follows its public claim.
- **Taxes:** 5 % GST on food + packaging. GST on platform and delivery fees is treated as already included in the fee.
- **Offers:** one offer per order unless both offers are marked stackable; none of the simulated offers are stackable.
  Bank-specific card offers (other than the original demo HDFC offer), membership prices and combo meal pricing are
  not modelled beyond the simple types listed.
- **Dish master:** 2,096 dishes, below the 10k target from the earlier brief (not padded). Nutrition is a low-confidence estimate.
- **Matching:** the hybrid matcher was evaluated on MealScout's own labelled pairs (F1 0.932), not on real platform menus.
  The 0.82 threshold may need tuning on the first real feed. `unmatched.csv` is there for that review.
- **Outlet identity** across platforms relies on the same name at the same PIN or locality. Chains with several outlets in
  one PIN need the source's outlet id or address to be told apart.
- **Exports are a snapshot.** Offer status on rows is evaluated at export time, so re-export after a festival window changes.
  The live app always evaluates offers at request time.

## 8. Next steps (need your decision)

1. Ask Swiggy (builders@swiggy.in) whether a cross-platform price comparison is permitted under Builders Club before
   applying. Their published rules exclude "competitive intelligence or benchmarking".
2. Approve **Large mode** (500k synthetic listings, an estimated 1.5–2 GB) if bigger demo coverage is wanted.
3. If a licensed vendor is considered, require written proof of platform authorisation before buying.
4. ~~Merge `dataset/nationwide-v2` into `main`~~ (done 12 Dec 2026).
