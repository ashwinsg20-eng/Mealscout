# MealScout India dataset: schema

This document lists the fields of the generated files (`datasets/india/…`) and the MongoDB collections they are
loaded into. The Mongoose models are in `backend/src/models/catalog.js`. Fields marked † are added by the India
dataset; everything else existed before and keeps its meaning.

Common dataset fields on every record created by the pipeline are listed below.

| Field | Type | Meaning |
|---|---|---|
| `datasetTag` † | string | Always `india-v1`. Used for pruning and removal. Records without it are original demo or user data and are never overwritten. |
| `isSynthetic` † | bool | `true` for generated outlets, listings and offers |
| `dataType` | enum | `live`, `licensed`, `curated`, `user_provided` or `simulated`. Generated commercial data is always `simulated`; GeoNames data is `licensed`. |
| `disabled` † | bool | Set by an admin; disabled records are excluded from search, deals and the AI catalogue |
| `source` | string | Human-readable provenance |

## geostates †

`stateId` (2-letter code, e.g. `MH`), `name`, `kind` (`state` or `ut`), `capital`, `districts`, `cities`,
`localities`, `restaurants` (count, maintained by the `stats` step).

## geodistricts †

`districtId` (`MH-pune`), `name`, `stateId`, `state`.

## geocities †

`cityId` (`C` + GeoNames ID), `geonameId`, `name`, `nameLower`, `alternateNames[]`, `stateId`, `state`, `districtId`,
`district`, `location` (GeoJSON point, 2dsphere), `population`, `tier` (`metro`, `tier1`, `tier2`, `tier3` or `town`),
`radiusKm`, `featureCode`, `isAdminSeat`, `localities`, `restaurants` (outlets in the city, including original demo outlets).

## localities (extended)

Existing fields are `locality`, `city`, `pinCode` and `location`. The unique key is now `{locality, city, pinCode}`.

The dataset adds: `localityId` (`IN-<PIN>-<slug>`), `officeName`, `cityId`, `cityKind` (`town`, `subdistrict` or
`district`), `subdistrict`, `district`, `districtId`, `state`, `stateId`, `nameLower`, `coordinateQuality` (`matched`,
`gazetteer-name-match` or `estimated`), `postalLat`/`postalLng` (the original PIN-level point when it was replaced)
and `source`.

## dishes (extended)

| Field | Type | Notes |
|---|---|---|
| `dishId` | string | `IN-D00001`… or a reused legacy `D001`… |
| `canonicalName`, `normalizedName` | string | Unique normalised name |
| `aliases[]` † | `{lang, text, source}` | `lang` is one of `en`, `hinglish`, `hi`, `mr`, `gu`, `pa`, `bn`, `as`, `or`, `ta`, `te`, `kn`, `ml`; `source` is `spelling-variant`, `editorial-transliteration` or `editorial` |
| `aliasText` † | string | Aliases joined with ` \| ` |
| `cuisine`, `cuisineId` †, `subCuisine` † | string | 73 cuisines |
| `category` | string | One of the original 16 UI categories (kept for existing pages) |
| `section` †, `categories[]` † | string / string[] | 31 menu sections and 51 categories |
| `description`, `descriptionSource` † | string | `template` or `editorial` |
| `ingredients[]` †, `mainProtein` †, `preparationStyle` † | | Key ingredients only |
| `foodType` | `veg`, `non-veg` or `egg` | |
| `isVegan` † | bool | Derived from the listed ingredients |
| `isJain` † | bool or null | `null` means unknown; it is never shown as Jain |
| `dietBasis` †, `dietConfidence` † | string | |
| `spiceLevel` † (0–4), `spiceLabel` † | | |
| `servingSizes[]` †, `isCombo` | | |
| `nutrition` † | `{calories, proteinG, carbsG, fatG, per, basis, confidence, note}` | `basis: "category-template-estimate"`, `confidence: "low"` |
| `allergens[]` †, `allergenBasis` † | | Derived from ingredients |
| `seasonality` † | string or null | e.g. `winter`, `monsoon`, `festival:Diwali` |
| `regionalStates[]` † | stateId[] | Home states of a regional specialty |
| `restrictedToStates[]` † | stateId[] or null | Beef and pork dishes |
| `image` † | `{type, key, representative, attribution}` | Representative illustration only |
| `recipeRef` † | string or null | Link slot for Cook Yourself |
| `referencePriceRange` † | `[minRs, maxRs]` | Generator input; not a market price |
| `origin` † | `curated`, `variant-family`, `flavour-family`, `legacy-demo` or `admin` | |
| `family` †, `legacyDishIds[]` † | | |
| `confidence` † | `low`, `medium` or `admin-verified` | |
| `verifiedAt` † | date | Set when an admin verifies the dish |

## restaurants (extended)

Existing fields: `restaurantId`, `name`, `outletName`, `normalizedName`, `cuisines[]`, `address`, `locality`, `city`,
`pinCode`, `location`, `foodType`, `openingHours`, `available`.

The dataset adds: `categories[]`, `archetype`, `localityId`, `cityId`, `district`, `state`, `stateId`, `cityTier`,
`priceLevel` (1–4), `prepMinutes`, `coordinateBasis`, `localityCoordinateQuality`,
`verificationStatus` (`verified`, `unverified` or `synthetic`) and `datasetMode` (`small`, `medium` or `large`).

## platformlistings

`restaurantId`, `platformId`, `externalName`, `rating`, `totalReviews`, `avgPrepMinutes`, `serviceable`, `orderUrl`
(an official platform domain only), `dataType`, `collectedAt` and `source`. For generated records `source` reads
"synthetic rating (not a real review score)".

## menulistings

`recordId` (`IN-M-<city>-<n>-<platform>-<dishId>`), `restaurantId`, `dishId`, `platformId`, `externalName`,
`normalizedName`, `pricePaise`, `packagingPaise`, `portionSize`, `quantity`, `available`, `orderUrl`,
`pricingConditions` ("Simulated demo price - not a real-time platform price"), `dataType` and `collectedAt`.

## coupons (extended)

Existing fields: `code`, `platformId`, `discountType`, `value`, `minOrderPaise`, `maxDiscountPaise`,
`eligibleRestaurantIds[]`, `firstOrderOnly`, `membershipRequired`, `paymentMethod`, `startsAt`, `expiresAt`, `status`,
`verificationStatus` and `description`.

The dataset adds:

- `discountType` values `bogo` and `combo`;
- `minItems`, the unit threshold for combo offers;
- `campaign`, e.g. `Christmas` or `Pongal`;
- `offerKind`: `festival`, `payment`, `membership` or `restaurant-specific`;
- `stackable`.

`verificationStatus` is always `simulated` for generated offers, and their codes start with `DEMO-`.

## datasetimports †

`datasetTag`, `step` (`migrate`, `geo:states`, `geo:cities`, `geo:localities`, `dishes`, `listings:restaurants`,
`listings:platform`, `listings:menu`, `offers` or `stats`), `mode` (`small`, `medium`, `large` or `all`), `checksum`
(sha256 prefix of the input file), `status` (`running`, `done` or `failed`), `counts` (`{upserted, modified, matched,
skipped, wouldWrite, seconds, …}`), `error`, `startedAt` and `finishedAt`.

## Generated files

| File | Format | Rows (Medium) |
|---|---|---|
| `datasets/india/geo/states.json`, `districts.json`, `cities.json` | JSON | 36 / 658 / 6,576 |
| `datasets/india/geo/localities.jsonl.gz` | gzip JSON lines | 155,546 |
| `datasets/india/dishes.json`, `cuisines.json`, `categories.json` | JSON | 2,096 / 73 / 51 + 31 sections |
| `datasets/india/generated/<mode>/restaurants.jsonl` | JSON lines | 5,583 |
| `…/platform_listings.jsonl` | JSON lines | 9,985 |
| `…/menu_listings.jsonl` and `menu_listings.csv` | JSON lines / CSV | 100,019 |
| `…/coupons.json`, `report.json` | JSON | 1,709 offers; counts and validation |

The legacy CSV import format (`Record_ID, Platform, Restaurant_ID, …`, used by Admin → Import) is unchanged.

## Dataset v2: exported files and the flat listing record

`scripts/dataset/export_dataset.py --mode <mode>` writes `datasets/india/export/<mode>/` (git-ignored, about 670 MB for
Medium). Every collection is written three ways: `csv/<name>.csv`, `json/<name>.json` (an array) and `mongo/<name>.jsonl`
(MongoDB Extended JSON, one document per line, `_id` = the record id, dates as `{"$date": …}`).

| Set | Collection | Rows (Medium) | Real or synthetic |
|---|---|---|---|
| `verified/` | `locations` (localities with PIN), `locations_cities`, `locations_states` | 155,546 / 6,576 / 36 | Real: GeoNames, CC BY 4.0 |
| `verified/` | `listings` (flat records, same columns as below) | **0** | Filled only by verified feeds (`import_feed.py`) |
| `reference/` | `food_items` (dish master) | 2,096 | MealScout editorial catalogue |
| `synthetic/` | `food_listings` (flat, one row per food × outlet × platform) | 100,019 | Synthetic |
| `synthetic/` | `restaurants`, `platform_listings` | 5,583 / 9,985 | Synthetic |
| `synthetic/` | `coupons` (festival, outlet, membership, first-order offers) | 1,694 | Simulated, `DEMO-` codes |
| `synthetic/` | `payment_offers` (UPI, card, wallet cashback) | 15 | Simulated |
| `synthetic/` | `delivery_charges` (fee model per platform) | 5 | Simulated |
| `synthetic/` | `platform_availability` (every GeoNames city × 5 platforms) | 32,880 | `available` / `unavailable` are simulated; `no_data` = no outlets in the dataset |

Also written: `manifest.json` (record counts, file sizes, sha256 prefixes), `coverage_report.json` (the full numbers
behind [DATASET_COVERAGE_REPORT.md](DATASET_COVERAGE_REPORT.md)) and, after `validate_dataset.py`, `validation_report.json`.

### Data dictionary: flat listing record

The column list is defined once in `scripts/dataset/listing_rules.py` (`FLAT_COLUMNS`). The same columns are used by the
synthetic export, the verified export and the verified feed template (`datasets/metadata/verified_listing_template.csv`).
**Empty means unknown (null). No value is invented.**

| Column | Type | Meaning | Synthetic set | Verified feed |
|---|---|---|---|---|
| `food_id` | string | Unique listing id | `IN-M-…` record id | Given, or `VF-<feed>-<line>` |
| `food_name` | string | Item name as listed | Canonical dish name | As listed; standardised spacing and case |
| `restaurant_name` | string | Outlet brand name | Fictional | Required |
| `platform` | enum | `swiggy`, `zomato`, `eatclub`, `eatsure`, `toing` | | Required; aliases such as "Eat Sure" are accepted |
| `state`, `city`, `locality` | string | Standard GeoNames names ("Orissa" → Odisha, "Bangalore" → Bengaluru) | | `city` required |
| `pincode` | string | 6 digits, first digit 1–9, checked against GeoNames and the state | | Optional |
| `price` | number, INR | Current item price | Simulated | Required, > 0; converted with `--fx` if `currency` ≠ INR |
| `original_price` | number, INR | Price before the platform's own markdown | = `price` (the generator has no item markdowns) | Optional; must be ≥ `price` |
| `discount_percentage` | number 0–100 | Percentage offer available on this listing | From an active outlet offer, else null | Given, or derived from the two prices |
| `coupon_code` | string | Offer shown for this listing (active offers only) | `DEMO-…` | Free text from the source |
| `coupon_discount` | string | What the offer gives, e.g. "20% off up to Rs 100" | | |
| `payment_offer` | string | UPI / card / wallet offers with their value | | |
| `offer_conditions` | string | Minimum order, cap, first order, membership, payment method, outlet-only, expiry, "one offer per order" | | |
| `rating` | number 0–5 | Rating, if any | Synthetic outlet rating | Optional |
| `rating_type` | `food` or `restaurant` | What the rating is of | `restaurant` | Required when `rating` is given |
| `food_type` | `Veg`, `Non-Veg`, `Egg` or `Unknown` | Diet | From the dish master | As given (`veg`, `nv`, `non veg` … accepted); `Unknown` is filled from the matched dish |
| `source_url` | URL | Where this record came from | **Always null** (synthetic) | **Required** |
| `last_updated` | ISO time | When the data was collected | Generation time | Required; > 30 days old = `outdated` warning |
| `dish_id`, `restaurant_id` | string | Links to `food_items` / `restaurants` | | `dish_id` from matching; `restaurant_id` = `VF-R-<hash of name + PIN/locality + city>` |
| `category`, `cuisine`, `portion_size`, `available` | | | | Portion is split off the name ("(Full)", "8 Pcs") |
| `packaging_charge`, `delivery_fee_base`, `delivery_fee_per_km`, `free_delivery_above`, `platform_fee`, `small_order_fee`, `small_order_threshold`, `tax_rate_pct`, `prices_include_tax` | number / bool | Fees for the final-price formula | Simulated fee model (delivery base covers the first 2 km) | Optional; null = unknown, so the app labels the bill *estimated* |
| `estimated_delivery_minutes` | number | prep + travel at 18 km/h + 5 min buffer, at the nominal distance | Estimate | Optional |
| `estimated_final_price` | number, INR | Price + packaging + delivery + platform fee + small-order fee + 5 % GST − the best offer that needs no payment method, membership or first order. Cashback is excluded. | 1 unit at 3 km | — |
| `final_price_is_estimate`, `final_price_basis` | bool / string | Always an estimate in the export; the app recomputes the exact bill for the user's location | | |
| `data_source`, `source_license`, `is_synthetic`, `verification_status` | | Provenance | generator / `synthetic` / `true` | feed name / `--license` / `false` / `verified` |

### New database fields (dataset v2)

- `menulistings`: `originalPricePaise`, `itemRating` (a food-level rating), `offerNote` (offer text from the source),
  `sourceUrl`, `verificationStatus`, `matchScore` (dish-match score from `import_feed.py`), `staleSince` (set by maintenance).
  All of them are unset on synthetic records.
- `coupons`: `discountType: "cashback"` (`value` %, capped by `maxDiscountPaise`, credited after the order and **never**
  deducted from the payable amount); `status: "expired"` (set by maintenance once `expiresAt` has passed).
- `datasetimports`: `datasetTag: "maintenance"` with `step: "maintenance"`, and `datasetTag: "feed:<id>"` with `step: "feed"`.
- Verified feed records use `datasetTag: "feed:<id>"`, ids prefixed `VF-`, `isSynthetic: false` and a `dataType` of
  `licensed`, `curated`, `user_provided` or `live`.
