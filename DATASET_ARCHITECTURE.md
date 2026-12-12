# MealScout India dataset: architecture

This document covers how the India-wide food dataset is built, stored and served. See also
[INDIA_FOOD_DATASET.md](INDIA_FOOD_DATASET.md) (contents), [DATASET_SCHEMA.md](DATASET_SCHEMA.md) (fields),
[DATASET_SOURCES.md](DATASET_SOURCES.md) (provenance and licences), [DATASET_IMPORT_GUIDE.md](DATASET_IMPORT_GUIDE.md)
(how to run it) and [DATASET_QUALITY_REPORT.md](DATASET_QUALITY_REPORT.md) (measured numbers).

## 1. Design principles

| Principle | How it is enforced |
|---|---|
| Real geography only | States, districts, cities, localities, PIN codes and coordinates come from GeoNames (CC BY 4.0). No coordinate or PIN code is invented. Each locality records its `coordinateQuality`. |
| Synthetic data is labelled | Every generated outlet, price, rating, platform presence and offer has `dataType: "simulated"`, `isSynthetic: true` and `datasetTag: "india-v1"`. The UI demo-mode disclaimer is unchanged. |
| No padding | Dishes are curated names plus genuine style × protein or flavour variants. There are no numbered or duplicate names. The 10,000-dish target is reported as **not met** rather than padded. |
| Never overwrite user or demo data | Every import is an upsert keyed by a stable ID. Records without the dataset tag (the original demo data) are never replaced, and user collections are never touched. |
| Reproducible | The generator is seeded (`--seed 20261208`) and every random choice derives from `(seed, cityId, k)`. The same inputs always give the same files. |
| Incremental and resumable | Each import step is logged with its input checksum, so an unchanged step is skipped and an interrupted run can be resumed. |
| Honest coverage | Search only returns outlets within the chosen radius. When there are none, the API returns `coverage.available = false` together with the nearest covered city and its distance, and never substitutes another city's outlets. |

## 2. Pipeline

```
 datasets/raw/geonames/*            scripts/dataset/catalog/*.py
 (GeoNames downloads)               (curated dishes, families, taxonomy, alias tables)
        │                                         │
 fetch_sources.py ─► build_geo.py          build_dishes.py
        │                                         │
 datasets/india/geo/                      datasets/india/
   states.json  districts.json              dishes.json  cuisines.json
   cities.json  localities.jsonl.gz         categories.json  dish_report.json
        └──────────────────┬──────────────────────┘
                generate_listings.py --mode small|medium|large --seed N
                           │
          datasets/india/generated/<mode>/
            restaurants.jsonl  platform_listings.jsonl  menu_listings.jsonl (+ .csv)
            coupons.json  report.json (counts + validation checks)
                           │
                backup_db.mjs  (backup first)
                           │
                seed_india.mjs --mode <mode>
            migrate → geo → dishes → listings → offers → stats   (logged in datasetimports)
                           │
                       MongoDB  ─►  backend API  ─►  AI service catalogue sync  ─►  React UI
                           │
                benchmark.mjs  → datasets/india/performance_<label>.json (measured latency)
```

| Stage | Script | Output | Notes |
|---|---|---|---|
| Import | `fetch_sources.py` | `datasets/raw/geonames/` | Downloads only missing files (`--force` re-downloads them). |
| Normalise and dedupe geography | `build_geo.py` | `datasets/india/geo/` | Builds State → District → City/Town → Locality → PIN. Removes duplicate localities, re-geocodes PIN-estimated points from the gazetteer only when the name match is unambiguous, and assigns city tiers by population. |
| Normalise and dedupe dishes | `build_dishes.py` | `dishes.json` and others | Dedupes on a normalised name key, derives allergens, vegan and Jain flags from ingredients, generates multilingual aliases, and reuses legacy IDs D001–D063 where names match. |
| Generate | `generate_listings.py` | `generated/<mode>/` | Picks cities (the largest city of every state first, then by population), allocates outlets by population^0.75, weights localities by distance from the city centre, and builds menus from archetypes under regional and dietary rules. |
| Validate | built into the generators and `/admin/dataset/stats` | `report.json`, live dashboard | Checks for duplicate IDs, dangling references, non-positive prices, veg outlets serving non-veg items, regional dishes outside their home state, and restricted dishes outside allowed states. |
| Seed | `seed_india.mjs` | MongoDB | Upserts in batches. Supports `--dry-run`, `--only`, `--prune` (needs `--force`) and `--remove-synthetic`. |
| Export | `GET /api/admin/dataset/export` | CSV or JSON lines | Exports dishes, restaurants, menu listings or cities, up to 200k rows. The export is audited. |

## 3. Runtime data flow (search)

1. **Resolve the location.** GPS, a saved place, a state or city choice, a locality name or a PIN code becomes a point (`locationService.resolveLocation`).
2. **Find nearby outlets.** A `$geoNear` query on `restaurants.location` (2dsphere index) finds outlets within the radius (3–15 km); disabled outlets are excluded.
3. **Coverage check.** `coverageInfo` runs. With zero outlets it reports the nearest `GeoCity` that has outlets, with its distance, and the result list stays empty.
4. **Collect nearby dishes.** `MenuListing.distinct('dishId')` for those outlets gives the dish IDs sold nearby. Only these are ranked, so roughly 2,000 catalogue dishes cannot crowd out what is actually available.
5. **Rank dishes.** The AI service ranks them with `/search` (`ids` restricts the candidate set; RapidFuzz plus embeddings, aliases included, plus native-script matching). If the AI service is down, a deterministic JS fallback (`aiClient.searchDishes`) applies the same rules.
6. **Apply filters and price.** Diet, vegan, Jain, spice, allergen, calorie, cuisine and category filters (`dishMatchesFilters`) are applied. Platform adapters then fan out, and `priceListing` computes full bills with the best eligible simulated coupon (percentage, flat, free delivery, BOGO or combo).

## 4. Storage model (normalised collections)

| Collection | Key | Main indexes |
|---|---|---|
| `geostates` | `stateId` (2-letter) | unique `stateId` |
| `geodistricts` | `districtId` | unique `districtId`, `stateId` |
| `geocities` | `cityId` | unique `cityId`, 2dsphere `location`, `stateId + population`, `nameLower` |
| `localities` | `locality + city + pinCode` (unique) | 2dsphere `location`, `pinCode`, `nameLower`, `cityId`, `stateId`, `datasetTag` |
| `dishes` | `dishId` | unique `dishId`, `normalizedName`, `category`, `cuisineId`, `section`, `categories`, `datasetTag`, text index |
| `restaurants` | `restaurantId` | unique `restaurantId`, 2dsphere `location`, `cityId`, `stateId`, `locality`, `datasetTag` |
| `platformlistings` | `restaurantId + platformId` | unique compound key |
| `menulistings` | `recordId` | unique `recordId`, `dishId`, `restaurantId`, `platformId`, `dishId + restaurantId + platformId`, `datasetTag` |
| `coupons` | `platformId + code` (unique) | `platformId`, `expiresAt`, `datasetTag` |
| `datasetimports` | — | `datasetTag`, `step` (one log entry per step run, with checksum and counts) |

Mongoose models live in `backend/src/models/catalog.js`. The `migrate` step of `seed_india.mjs` drops the obsolete
`locality_1_city_1` index, back-fills `nameLower` and runs `syncIndexes()` on every dataset model.

## 5. Demo vs verified mode and adapters

- `DATA_MODE=demo` (the default): synthetic records are served with the existing demo disclaimer, and each listing carries its `dataType`.
- Platform adapters (`backend/src/integrations/*`) implement one interface: `listings({dishIds, restaurants})` and `couponsFor(restaurantId)`. A verified or licensed adapter can replace the demo adapter per platform without changing the search pipeline, provided it returns listings with `dataType: "live"` or `"licensed"` and a `collectedAt` timestamp.
- Restaurants have `verificationStatus` set to `verified`, `unverified` or `synthetic`. Admins can verify dishes (`confidence: "admin-verified"`) and disable dishes or outlets. Disabling an outlet also disables its menu listings.
- No adapter scrapes platforms or bypasses authentication, CAPTCHAs or rate limits. Platform links use only the official domains (`swiggy.com`, `zomato.com`, `eatsure.com`, `eatclub.in`, `toing.in`).

## 6. Scaling notes

- Medium mode (100k listings) is measured in [DATASET_QUALITY_REPORT.md](DATASET_QUALITY_REPORT.md): search p50 is 65 ms and p95 is 246 ms on one laptop (single client).
- Large mode (500k listings, about 1,500 cities) has **not been run**. Expect roughly 5× the Medium storage (around 430 MB of generated files and around 0.8 GB of MongoDB data plus indexes). Per-search work stays bounded by the radius query, so latency should grow more slowly than the dataset. This must be measured with `benchmark.mjs` before any claim is made.
- The admin quality dashboard runs its aggregations at request time (1.6 s on Medium). At Large scale it should be cached or moved to the `stats` import step.
