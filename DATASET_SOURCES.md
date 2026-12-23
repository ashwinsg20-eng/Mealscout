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
| MMR demo expansion (173 more outlets in 30 more Thane, Mumbai and Navi Mumbai localities; 9 more fictional brands) | `datasets/simulated/`, appended by `scripts/seed/generate_demo_dataset.py` | Simulated | Original 135 outlets unchanged |
| Local restaurants on no delivery app (114 outlets, 10 fictional brands, platform `direct`: order by phone, WhatsApp or walk-in) | `datasets/simulated/`, appended by `scripts/seed/generate_demo_dataset.py` | Simulated | Earlier outlets unchanged |
| Kalyan, Dombivali, Diva and Mumbra (4 new localities) plus extra outlets in Airoli, Juinagar, Nerul, Kharghar and Panvel (86 outlets in all) | `datasets/simulated/`, appended by `scripts/seed/generate_demo_dataset.py` | Simulated | Earlier outlets unchanged |
| Real MMR listings template (hand-checked Swiggy, Zomato, Toing, EatClub, EatSure rows) | `datasets/metadata/mmr/` | Curated, once filled | Empty: no real rows yet |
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

## Source review for dataset v2 (12 Dec 2026)

The nationwide dataset brief asked for real listings from official APIs, Kaggle/GitHub datasets, open government data,
public menus and authorised providers. Each candidate was checked again on 12 Dec 2026. **Result: no source found gives
licence-cleared, item-level prices for Swiggy, Zomato, EatClub, EatSure or Toing.** The verified set therefore contains
real geography only, and the import path for verified listings is ready but empty (see DATASET_IMPORT_GUIDE.md §8).

| Candidate | What it offers | Decision | Why |
|---|---|---|---|
| Swiggy Builders Club / Swiggy MCP (Food server) | Restaurant discovery, menus, prices, cart, orders | **Not used; needs approval** | Invite-led application → review → staging → production credentials. Its published rules also forbid scraping or extracting data beyond the APIs, *competitive intelligence or benchmarking*, aggregation layers that hide Swiggy's brand, and misrepresenting prices. A cross-platform price comparison may fall under these, so it must be cleared with Swiggy (builders@swiggy.in) **before** applying. |
| Zomato MCP server | Discovery, menus, cart, orders | **Not used; not suitable** | Uses each end user's own Zomato OAuth login. It is meant for that user's AI assistant, not for bulk collection or for a third-party comparison app. The old public REST API has been closed. |
| EatClub, EatSure, Toing | — | **Not used; no API** | No public or partner API found. Only a direct partnership could provide data. Toing is owned by Swiggy. |
| Kaggle / Hugging Face "Swiggy", "Zomato", "Swiggy vs Zomato" datasets | Restaurant lists, some menus and prices, mostly 2019–2024 | **Not used** | Built by scraping the platforms. Their terms of service prohibit this, so a licence shown on the dataset page does not clear redistribution. Many have no licence at all. The data is also years out of date. |
| Commercial scraped-data vendors (Actowiz, Bright Data, Apify actors and similar) | Menu, price and offer feeds for 500+ cities | **Not used; paid, and scraped** | Paid, with negotiated licences. They are still produced by scraping, so the platforms' terms remain the problem. If a vendor can show platform authorisation, its feed can come in through `import_feed.py` with `--data-type licensed`. |
| data.gov.in / MoSPI CPI "Restaurants and hotels" (India Data Portal, ODC-By) | Price index by month | **Not used for listings** | It is an index, not menu prices. It could later calibrate the synthetic price level by state; not done yet. |
| Dept. of Consumer Affairs daily retail prices (via Ashoka CEDA) | 22 essential commodities from about 180 centres | **Not used** | Grocery commodities, not restaurant dishes. A possible future input for Cook Yourself ingredient costs. |
| "india-dish-prices-sample" (gitea) | Small sample built from a third-party API | **Not used** | Unverified provenance and a sample only. |
| Official platform offer pages (bank / UPI / wallet offers) | Offer terms | **Not used automatically** | They change daily, are personalised and are read on the platform's site. Real offers can be entered by an admin, or through `import_feed.py --offers` with `source_url` and `expires_at` (both required). |
| GeoNames postal codes and gazetteer | States, districts, cities, localities, PINs | **Used: verified set** | CC BY 4.0 (see above). |

Sources checked: [Swiggy Builders Club access rules](https://mcp.swiggy.com/builders/access/),
[What is Swiggy MCP](https://mcp.swiggy.com/builders/docs/start/what-is-swiggy-mcp/),
[Builders Club launch (Swiggy, Apr 2026)](https://www.swiggy.com/corporate/?p=17633),
[Swiggy enterprise programme](https://mcp.swiggy.com/builders/enterprises/),
[Zomato API policy (Eternal)](https://www.eternal.com/policies/api-policy),
[Hugging Face Swiggy/Zomato compare dataset](https://huggingface.co/datasets/shambhuraje/Swiggy_Zomato_Compare_Data),
[Actowiz Swiggy/Zomato datasets](https://www.actowizsolutions.com/datasets/details/zomato-swiggy-india-food-delivery-datasets),
[Bright Data Swiggy datasets](https://brightdata.com/products/datasets/swiggy),
[Apify Swiggy/Zomato menu price monitor](https://apify.com/technicaldost/swiggy-zomato-menu-price-monitor-india.md),
[CPI Restaurants and hotels, India (FRED)](https://fred.stlouisfed.org/data/INDCP110000IXNBM),
[CEDA daily food prices](https://dca.ceda.ashoka.edu.in/README.html),
[india-dish-prices-sample](https://gitea.com/indiarestros/india-dish-prices-sample).

### What needs paid access, authorisation or credentials

| Platform / source | Needed | Status |
|---|---|---|
| Swiggy (and Toing, which Swiggy owns) | Builders Club approval, plus written confirmation that price comparison is allowed | Not applied for |
| Zomato | Zomato/Eternal approval for third-party use of the MCP server | Not applied for |
| EatClub (EatClub Brands), EatSure (Rebel Foods) | A business partnership | None |
| Licensed data vendors | A paid licence **and** proof of platform authorisation | None |
