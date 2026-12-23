# MealScout India dataset: quality report

> **Dataset v2 (12 Dec 2026):** the Medium dataset was regenerated with realistic menus and reseeded (5,583 outlets,
> 100,019 listings). Current counts are in [DATASET_COVERAGE_REPORT.md](DATASET_COVERAGE_REPORT.md); tests, validation,
> new latency numbers and limitations are in [DATASET_VALIDATION_REPORT.md](DATASET_VALIDATION_REPORT.md). The figures
> below are the 8 Dec 2026 measurements and are kept for reference.
>
> **23 Dec 2026:** Toing, EatClub and EatSure coverage was raised so most dishes compare across all five apps. Medium
> is now 3,954 outlets and 100,024 listings (Toing 1,416, EatSure 1,200 and EatClub 1,020 outlets, up from 291, 297
> and 227).

- **Measured:** 8 Dec 2026, on the local development database seeded in **Medium** mode.
- **Hardware:** Windows 11 laptop, 12 logical CPUs, 15.7 GB RAM; MongoDB in `mongodb-memory-server`.
- Every number below was **counted or measured**, not estimated, unless it is marked as an estimate. Live values are available in Admin → Dataset (`GET /api/admin/dataset/stats`).

## 1. Record counts (database)

| Collection | Records | Notes |
|---|---|---|
| geostates | 36 | All states and UTs |
| geodistricts | 658 | |
| geocities | 6,576 | 450 with outlets (all 36 states/UTs have at least one) |
| localities | 155,558 | 155,543 dataset + 15 original demo |
| dishes | 2,098 | 2,096 dataset (including 61 enriched legacy dishes) + 2 original demo dishes without a dataset equivalent |
| restaurants | 5,730 | 5,595 synthetic + 135 original demo, all `dataType: simulated` |
| platformlistings | 10,288 | |
| menulistings | 102,372 | 100,003 synthetic + 2,369 original demo |
| coupons | 1,724 | 1,709 simulated dataset offers + 15 original demo |
| users | 5 | Untouched by every import |

**Storage (MongoDB `dbStats`):** 168.3 MB data, 44.8 MB on disk (compressed), 48.7 MB of indexes.

**Files:**

| Path | Size |
|---|---|
| `datasets/india/generated/medium/` | 87 MB |
| `datasets/india/generated/small/` | 8.6 MB |
| `datasets/india/dishes.json` | 3.9 MB |
| `datasets/india/geo/` | 6.5 MB |
| GeoNames downloads | 20 MB |

## 2. Targets

| Target | Actual | Met? |
|---|---|---|
| 36 states/UTs | 36 | Yes |
| 1,000+ cities | 6,576 (geography); 450 with outlets | Geography yes; outlets in 1,000+ cities need Large mode |
| 10,000+ localities | 155,543 | Yes |
| 60+ cuisines | 73 (all with dishes) | Yes |
| 10,000+ unique dishes | 2,096 | **No.** Not padded with duplicates. |
| 50,000+ restaurants | 5,595 synthetic | **No** at Medium |
| 500,000+ listings | 100,003 | **No.** Large mode is ready but has not been run (needs approval). |
| Small / Medium / Large modes | Small 10,038 and Medium 100,003 listings generated; Large not run | Partly |

## 3. Integrity and validation (all must be 0)

The first five checks come from the live database (`/admin/dataset/stats`); the rest come from the generator's `report.json`.

| Check | Small | Medium | Live DB |
|---|---|---|---|
| Menu listings pointing at an unknown dish | 0 | 0 | 0 |
| Menu listings pointing at an unknown outlet | 0 | 0 | 0 |
| Duplicate listing keys (dish × outlet × platform) | — | — | 0 |
| Duplicate dish names (normalised) | — | — | 0 (10 duplicates removed at build time, e.g. Upma, Goan Fish Curry) |
| Duplicate record IDs / outlet IDs | 0 / 0 | 0 / 0 | unique indexes |
| Non-positive prices | 0 | 0 | — |
| Veg-only outlets with non-veg items | 0 | 0 | — |
| Regional specialties outside their home states | 0 | 0 | — |
| Beef/pork dishes outside allowed states | 0 | 0 | — |
| All generated records labelled simulated | yes | yes | 5,730 / 5,730 outlets, 102,372 / 102,372 listings |

## 4. Content breakdown

**Dishes (2,096 dataset)**

- **By origin:** curated 1,186 · variant family 459 · flavour family 443 · legacy demo 8.
- **By diet:** veg 1,403 · non-veg 575 · egg 118. Vegan: 691.
- **Jain status:** true for 441; unknown (`null`) for 642. Unknown is never shown as Jain. The live database reports 624 veg dishes with unknown Jain status.
- **Confidence:** medium 1,186 (curated) · low 910 (generated variants). Nutrition is a category-template estimate for all 2,096.
- **Coverage:** all 73 cuisines and all 51 categories have dishes; all 36 states/UTs have regional specialties.
- **Listed in synthetic menus:** 1,970 distinct dishes in the database (1,968 in the Medium files, 1,429 in Small).

**Aliases (5,847)**

| Language | Aliases |
|---|---|
| Hinglish / alternate spellings | 4,484 |
| Hindi | 463 |
| Marathi | 112 |
| English | 107 |
| Tamil | 102 |
| Telugu | 98 |
| Bengali | 97 |
| Punjabi | 92 |
| Malayalam | 84 |
| Kannada | 79 |
| Gujarati | 74 |
| Odia | 38 |
| Assamese | 17 |

724 dishes have at least one native-script name.

**Localities by coordinate quality**

| Quality | Localities |
|---|---|
| `matched` | 135,906 |
| `estimated` (PIN-level) | 15,231 |
| `gazetteer-name-match` | 4,409 |
| original demo | 12 |

**Outlets**

- **By tier:** metro 808 · tier-1 1,477 · tier-2 3,294 · tier-3 13 · town 3 · original demo 135.
- **By state:** the largest are MH 882, UP 619, TN 471, WB 414 and GJ 410; the smallest are AR, PY, LD and LA with 3 each.
- **Veg-only:** 2,689 of the 5,595 synthetic outlets.

**Menu listings by platform** (simulated presence by city tier)

| Platform | Listings |
|---|---|
| Swiggy | 46,754 |
| Zomato | 46,711 |
| Toing | 3,462 |
| EatSure | 3,140 |
| EatClub | 2,305 |

## 5. Import performance (measured, `datasetimports` log)

| Step | First load | Second run (geo/dishes: unchanged data re-applied; Medium: after regenerating, 82k new + 18k updated) |
|---|---|---|
| geo: 36 states + 658 districts | 0.3 s | 0.1 s |
| geo: 6,576 cities | 3.6 s | 2.1 s |
| geo: 155,543 localities | 144.4 s | 74.1 s |
| dishes: 2,096 | 3.1 s | 1.9 s |
| Small listings (510 outlets, 1,005 platform, 10,002 menu) | 8.2 s | — |
| Medium listings (5,595 outlets, 9,988 platform, 100,003 menu) | 92.5 s | 87.6 s |
| offers (Medium) | 1.4 s | 1.3 s |
| Unchanged step (checksum match) | skipped | — |

Generators: `build_geo.py` 17.7 s · `build_dishes.py` about 2 s · `generate_listings.py` 1.6 s (Small) / 6.9 s (Medium).

## 6. Query performance (measured)

**How it was measured:**

- Script: `node scripts/dataset/benchmark.mjs --rounds 1 --label medium_final`, run at 2026-12-08T15:33Z. Raw results are in `datasets/india/performance_medium_final.json`.
- Requests went one at a time from a single client to the running backend, which was in watch mode, with the AI service up (hybrid search).
- There was a 550 ms gap between requests, so the API's own rate limits were respected rather than weakened.
- The run covered 20 places across India × 10 queries, including `biriyani`, `बिरयानी` and `இட்லி`. **0 errors.**

| Endpoint | n | p50 | p95 | max |
|---|---|---|---|---|
| `GET /foods/search?q=…` (AI service ranking included) | 200 | 64.6 ms | 245.9 ms | 1,186 ms (one outlier) |
| `GET /foods/search` (browse, no query) | 20 | 114.2 ms | 343.7 ms | 343.7 ms |
| `GET /deals` | 20 | 85.3 ms | 542.6 ms | 542.6 ms |
| `GET /restaurants/nearby` (7 km) | 20 | 24.2 ms | 172.1 ms | 172.1 ms |
| `GET /location/search` (locality / PIN) | 10 | 18.5 ms | 32.9 ms | 32.9 ms |
| `GET /location/states` | 1 | 100.3 ms | — | — |
| `GET /location/cities?stateId=…` | 5 | 15.4 ms | 47.9 ms | 47.9 ms |
| `GET /admin/dataset/stats` (dashboard aggregates) | 1 | 1,561 ms | — | — |

An earlier run on the same data, before the search guard and with a cold cache (`performance_medium.json`), measured
search at p50 136.6 ms and p95 262.2 ms.

**Coverage at a 7 km radius (same run):**

| Place | Outlets in range | Results for "biryani" |
|---|---|---|
| Delhi | 133 | 66 |
| Navi Mumbai (original demo) | 101 | 75 |
| Hyderabad | 90 | 54 |
| Mumbai | 87 | 80 |
| Kolkata | 67 | 24 |
| Chennai | 65 | 44 |
| Pune | 58 | 57 |
| Ahmedabad | 51 | 15 |
| Bengaluru | 43 | 27 |
| Lucknow | 40 | 20 |
| Indore | 34 | 2 |
| Kochi | 33 | 24 |
| Patna | 27 | 3 |
| Chandigarh | 23 | 0 |
| Guwahati | 21 | 4 |
| Bhubaneswar | 21 | 0 |
| Jaipur | 11 | 2 |
| Port Blair | 2 | 0 |
| Leh | 0 | **coverage notice** (`available: false`) |
| Rural Kerala | 0 | **coverage notice** (`available: false`) |

Zero biryani results in Chandigarh, Bhubaneswar and Port Blair is real behaviour of the synthetic menus: no outlet in
range happened to list a biryani. It is not a search failure; other dishes are returned there.

## 7. Tests

| Suite | Result |
|---|---|
| Backend (`npm test`: unit + API integration, in-memory MongoDB) | **87 / 87 pass** (includes the dataset unit tests: BOGO, combo, festival windows, native-script matching, filters, search diet/protein guard; and the API test for locations, coverage, Hindi search, the Jain filter and admin dataset tools) |
| AI service (`pytest -q`) | **17 / 17 pass** (includes alias, native-script and ID-restricted search) |
| Frontend (`vitest run`) | **3 / 3 pass**; production build passes |

## 8. Known limitations

- **Synthetic data:** commercial data (outlets, prices, ratings, ETAs, platform presence, offers) is synthetic. It is useful for demonstrating the comparison logic, not for real decisions.
- **Dish count:** 2,096 dishes against the 10k target. Generated variants have `confidence: "low"`.
- **Nutrition:** category templates only.
- **Dietary flags:** allergen, vegan and Jain flags are derived from key ingredients and can miss recipe-specific ingredients.
- **Coordinates:** 15,231 localities keep PIN-level estimated coordinates, labelled in the location picker.
- **Outlet density:** Medium covers 450 cities. Smaller towns show the coverage notice, which is the intended behaviour, not an error.
- **Measurement setup:** all latency comes from a single local client against a development server in watch mode, with an in-memory MongoDB. Production numbers will differ.
