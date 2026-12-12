# MealScout India dataset: sources and licences

| Data | Source | Licence / status | How it is used |
|---|---|---|---|
| States, districts, cities, towns, population, alternate names | GeoNames gazetteer for India (`download.geonames.org/export/dump/IN.zip`, `admin1CodesASCII.txt`, `admin2Codes.txt`) | **CC BY 4.0**: attribution required | City list, tiers by population, city centres |
| Localities, PIN codes, district/state of each post office, coordinates | GeoNames postal codes for India (`download.geonames.org/export/zip/IN.zip`) | **CC BY 4.0** | Locality search, PIN lookup, coordinates (`coordinateQuality` records how good each one is) |
| Dish names, cuisines, categories, ingredients, regional homes, spice, seasonality | MealScout editorial catalogue (`scripts/dataset/catalog/*.py`) | Original work in this project | Dish master |
| Native-script dish names | MealScout editorial word tables (`catalog/aliases.py`), composed word by word | Original work; reviewed tables, not machine translation | Multilingual search |
| Nutrition | Per-section templates (`catalog/taxonomy.py` `TEMPLATES`) with protein adjustments | Original estimate, `confidence: "low"` | Shown only as an estimate |
| Allergen, vegan and Jain flags | Derived by rules from the listed key ingredients | Derived | Filters, with the basis stored on each dish |
| Restaurants, prices, packaging, ratings, reviews, ETAs, platform presence, offers | `generate_listings.py` (seeded random generator) | **Synthetic / simulated**: not real | Demo mode only, always labelled |
| Original demo data (135 outlets around Navi Mumbai, 63 dishes, demo coupons) | `datasets/simulated/` (pre-existing) | Simulated | Kept unchanged |
| Illustrations | MealScout original illustrations | Original | Representative images only |
| Platform URLs | Official domains only: swiggy.com, zomato.com, eatsure.com, eatclub.in, toing.in | — | "Open on platform" links |

## Attribution text (shown in the app)

> Places & PIN codes: GeoNames (CC BY 4.0). Outlets, prices and offers are simulated demo data.

It is shown in the location picker; the full credit reads "Contains data from GeoNames (https://www.geonames.org),
licensed under CC BY 4.0." Keep this attribution if you redistribute the geography files.

## What is deliberately NOT used

- No scraping of Swiggy, Zomato or any other platform, and no use of private or undocumented APIs.
- No bypassing of authentication, CAPTCHAs or rate limits.
- No real restaurant names, menus, prices, ratings or coupons are copied. No real offer is claimed to be active.
- No invented coordinates or PIN codes. Where GeoNames only has a PIN-level estimate, it is kept and labelled as one.

## Adding verified data later

The integration path is in [DATASET_ARCHITECTURE.md §5](DATASET_ARCHITECTURE.md#5-demo-vs-verified-mode-and-adapters).

- **Licensed or partner feeds** come in through a platform adapter or Admin → Import, with
  `dataType: "licensed"` or `"live"`, a `collectedAt` timestamp and `verificationStatus: "verified"`.
- **Dish corrections** go through Admin → Dataset (`PUT /api/admin/dataset/dishes/:dishId`). Every change is audited.
