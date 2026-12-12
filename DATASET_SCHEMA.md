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
| `datasets/india/generated/<mode>/restaurants.jsonl` | JSON lines | 5,595 |
| `…/platform_listings.jsonl` | JSON lines | 9,988 |
| `…/menu_listings.jsonl` and `menu_listings.csv` | JSON lines / CSV | 100,003 |
| `…/coupons.json`, `report.json` | JSON | 1,709 offers; counts and validation |

The legacy CSV import format (`Record_ID, Platform, Restaurant_ID, …`, used by Admin → Import) is unchanged.
