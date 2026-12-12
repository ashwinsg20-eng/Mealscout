# MealScout India food dataset (india-v1)

This document describes what the India-wide dataset contains, what is real and what is synthetic, and how each
MealScout feature uses it. The counts below are from the database currently seeded in **Medium** mode
(regenerated for dataset v2 on 12 Dec 2026). Full breakdowns: [DATASET_COVERAGE_REPORT.md](DATASET_COVERAGE_REPORT.md) (platform, state, city, category counts) and [DATASET_VALIDATION_REPORT.md](DATASET_VALIDATION_REPORT.md) (tests and limitations).

> **Demo-mode notice.** Outlet names, prices, packaging fees, ratings, delivery times, which platform lists an outlet,
> and every offer are **simulated demo data**. They are not real-time or real platform information. The geography is
> real (GeoNames, CC BY 4.0). The existing in-app demo disclaimer is unchanged.

## 1. What is in it

| Layer | Count | Real or synthetic |
|---|---|---|
| States and union territories | 36 of 36 | Real (GeoNames admin1, current boundaries, including Ladakh and DNH & DD) |
| Districts | 658 | Real (GeoNames admin2 / postal) |
| Cities and towns | 6,576 | Real (GeoNames gazetteer), tiered as metro 8, tier-1 48, tier-2 482, tier-3 2,429, town 3,609 |
| Localities (post-office areas) | 155,543 dataset + 15 original demo | Real names and PIN codes (19,238 distinct PINs). Coordinates follow `coordinateQuality` (see below). |
| Cuisines | 73 | Editorial taxonomy (regional Indian and international) |
| Categories / menu sections | 51 / 31 | Editorial |
| Unique dishes | 2,096 dataset + 2 admin/demo | Editorial names; nutrition is an estimate |
| Restaurants (outlets) | 5,583 synthetic + 135 original demo | **Synthetic**, fictional names |
| Platform listings (outlet × platform) | 9,985 | **Synthetic** presence and ratings |
| Menu listings (dish × outlet × platform) | 100,019 synthetic + 2,369 original demo | **Synthetic** prices |
| Offers | 1,709 dataset (incl. 5 wallet-cashback) + 15 original demo | **Simulated** (`DEMO-` codes) |
| Cities / states with outlets | 450 / 36 | — |

### Targets vs actual (honest status)

| Target from the brief | Actual | Status |
|---|---|---|
| All 36 states/UTs | 36 | Met |
| 1,000+ cities | 6,576 in the geography; 450 with outlets in Medium (1,500 with outlets in Large mode) | Met for geography; Large mode not run |
| 10,000+ localities | 155,543 | Met |
| 60+ cuisines | 73 | Met |
| 10,000+ unique dishes | **2,096** | **Not met.** Only genuine dishes and real variants are generated; the count was not padded (see §3). |
| 50,000+ restaurants | 5,583 (Medium) | Not met at Medium; Large mode needs approval |
| 500,000+ listings | 100,019 (Medium) | Large mode generates 500k but has **not been run** (it needs a resource check and approval) |

## 2. Geography

- **Hierarchy:** State → District → City/Town → Locality → PIN code.
- **Coordinates** (`localities.coordinateQuality`):
  - `matched` (135,906): the GeoNames postal-code coordinate.
  - `gazetteer-name-match` (4,409): the postal point was a PIN-level estimate, replaced by an unambiguous same-name gazetteer place in the same district.
  - `estimated` (15,231): the PIN-level estimate is kept. The UI labels these "PIN-level estimate".
- **Cities** carry population (where GeoNames has it), tier, a service radius and alternate names. A "Navi Mumbai" query resolves through name prefix, "locality, city" syntax or a PIN code.
- **Coverage is never faked.** If no outlet lies within the chosen radius (3, 5, 7, 10 or 15 km), the results are empty and the UI shows a `CoverageNotice` naming the nearest city with demo outlets and its distance. Measured: Leh and rural Kerala → `available: false`; Mumbai → 87 outlets in range; Delhi → 133.

## 3. Dish master

The 2,096 dataset dishes break down by origin as follows:

- **Curated (1,186):** individually written dishes with key ingredients, spice level, seasonality where relevant, regional home states and aliases. Every state and UT has regional specialties.
- **Variant families (459):** real style × protein combinations, e.g. *Kadai* × {Paneer, Chicken, Mushroom, Veg}. Each family lists only proteins that are actually cooked in that style.
- **Flavour families (443):** real flavour ranges, e.g. shakes, lassis, ice creams and cakes. Brand-like names were removed.
- **Legacy demo (8):** original demo dishes that had no dataset equivalent. 61 legacy IDs (D001–D063) are reused by the matching dataset dishes, so carts, history and alerts keep working.

Each dish also carries the following fields:

- **Diet flags:**
  - `foodType` is veg, non-veg or egg; 1,403 / 575 / 118 in `dishes.json`.
  - `isVegan` (691 vegan) is derived from the listed key ingredients.
  - `isJain` is `true` only when the dish is Jain-safe by section or explicitly Jain (441); `false` when an excluded ingredient such as onion, garlic or a root vegetable is listed; `null` when it is unknown (642). The Jain filter only shows `true`.
- **Allergens:** milk, gluten, peanut, tree nuts, sesame, soy, egg, fish, crustaceans, mustard. They are derived from the listed ingredients and labelled as such, because restaurant recipes can differ.
- **Nutrition:** a per-serving **category-template estimate** (`basis: "category-template-estimate"`, `confidence: "low"`). It is never presented as measured.
- **Aliases** (5,847 in total):
  - Hinglish and alternate spellings: 4,484.
  - Native-script names: Hindi 463, Marathi 112, Tamil 102, Telugu 98, Bengali 97, Punjabi 92, Malayalam 84, Kannada 79, Gujarati 74, Odia 38, Assamese 17.
  - English alternate names: 107.

  A native-script alias is only produced when every word of the dish name is in the editorial word table for that language, so there are no machine-guessed transliterations. 724 dishes have at least one.
- **Regional rules:** `regionalStates` marks home states. Synthetic menus only include a regional specialty in its home state(s). Beef and pork dishes carry `restrictedToStates`, and the generator never places them elsewhere (validation count 0).
- **Images:** representative MealScout illustrations per section (`image.representative: true`), never presented as the actual dish.

**Why only 2,096 dishes?** Reaching 10,000 would have required meaningless duplicates (numbered names, "Special Paneer
Tikka 2", invented fusions). The brief forbids padding, so the gap is reported instead. See
[DATASET_IMPORT_GUIDE.md](DATASET_IMPORT_GUIDE.md#expanding-the-dataset) for how to add verified dishes.

## 4. Synthetic restaurants, listings and offers

- **Outlets:**
  - Twenty archetypes (biryani house, tiffin centre, dhaba, sweets, regional kitchen, Chinese, pizza, café, seafood and others) define the menu sections and price level.
  - Names are fictional.
  - The address reads "Synthetic demo outlet near <locality>, <city>, <state> <PIN>". Coordinates are a GeoNames locality point moved by up to 600 m, so they never point at a real shop.
  - Veg-only outlets (2,712 in Medium) never list non-veg items.
- **Allocation:**
  - The largest city of every state is chosen first, then the remaining cities by population (60 / 450 / 1,500 cities for Small / Medium / Large).
  - Outlets per city scale with population^0.75.
  - Within a city, localities nearer the centre are more likely to be chosen.
- **Platform presence** is a **simulated assumption** by city tier. Swiggy and Zomato are present in most cities; EatSure, EatClub and Toing only in metro and tier-1 cities. This is not real coverage data, and the API does not assume every platform operates everywhere.
- **Prices:** a dish reference range × city-tier factor × per-platform markup. Ratings and review counts are synthetic (labelled "synthetic rating (not a real review score)").
- **Offers** are all simulated, with `DEMO-` codes and `verificationStatus: "simulated"`. None is claimed to be live:
  - festival campaigns with real date windows (Christmas, New Year, Pongal, Republic Day, Holi, Eid), applied only while the window is open;
  - UPI and card payment offers;
  - membership free delivery;
  - restaurant-specific offers: percentage, flat, BOGO, combo, free delivery and first order.
- The **discount engine** supports BOGO (the cheaper unit of each pair is free) and combo (a flat amount off at ≥ `minItems` units), alongside percentage, flat and free delivery. It always recomputes server-side.

## 5. Multilingual search

The following query forms all reach the same dish:

- English and Hinglish spellings: `biryani`, `biriyani`, `chiken biryani`, `paneer tikka`, `pnr tikka`.
- Native script in 11 languages, e.g. `बिरयानी` (Hindi), `இட்லி` (Tamil), `মশলা ধোসা` (Bengali).

Both the AI service (`/search`, RapidFuzz + embeddings + native-script matcher) and the JS fallback match:

- aliases;
- scripts normalised to Unicode NFC;
- for native-script queries, native-script aliases only;
- a category word on its own ("biryani") as a match for the whole category. A more specific query ("chicken biryani") that only shares the category word is shown as an *alternative*, never as a direct match.

## 6. Integration with existing features

| Feature | Uses the dataset by |
|---|---|
| Home / search / compare | Location → nearby outlets → nearby dish IDs → ranked matches → full bills per platform |
| Explore & deals | `nearbyDeals` with the same diet (including vegan and Jain) and category filters, and a coverage notice |
| Smart Bill Scanner | Scanned items are matched against the enriched dish master (aliases included) |
| Cook Yourself | Unchanged; uses its own recipe data. Dishes keep a `recipeRef` slot for linking. |
| Smart Budget Finder / Group Meal Planner | Use nearby menu listings within their radius, so they work wherever the dataset has outlets |
| Saved items, cart, history, alerts | Legacy dish IDs are preserved; user collections are never modified by imports |
| Admin | **Dataset** tab: live quality dashboard, integrity checks, dish review (verify / disable), CSV and JSONL export |
