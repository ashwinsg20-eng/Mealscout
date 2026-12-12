# MealScout: Phase 1 Requirements, Feasibility & Plan

Collection date for all web facts below: **3 December 2026**. Anything marked *unverified* must be re-checked before it is cited in the report or viva.

## 1. Understanding

MealScout is meant to do for food delivery what BuyHatke does for e-commerce. The user searches once with a delivery location. MealScout then compares the same dish (or a close alternative) across Swiggy, Zomato, EatClub, EatSure and Toing on the **complete bill**, which covers food, delivery, platform fee, packaging, tax, small-order fee and other charges minus eligible coupons. It ranks the options and explains the result. It also offers price history, alerts, a smart cart, spending analytics (Meal Lens), a PWA and a browser extension.

## 2. BuyHatke feature mapping (publicly observable only)

The rows below are based on BuyHatke's public website, Chrome Web Store listing and App Store listing. No internal methods are assumed.

| BuyHatke (observed) | MealScout adaptation | Algorithm / data needed | Limitation |
|---|---|---|---|
| Price comparison across stores | 5-platform dish comparison on the *final payable* amount | Adapters + bill engine + hybrid matcher | Needs authorised data per platform |
| Price graph (3-month history) | Dish price history per platform/outlet (7/30/90 days/all) | `price_observations` time series | Only genuine observations; demo data is labelled |
| Price-drop alerts (email/push) | Target-price alerts per listing | Scheduled job over new observations | Only as fresh as the observations |
| Auto coupons at checkout | **Find Best Coupon**: evaluates every coupon, user copies the code | Coupon optimiser (eligibility + bill recompute) | No auto-apply without an authorised integration |
| "Ditto" exact-product finder | Exact-match vs alternative food matching | RapidFuzz + sentence embeddings + attribute rules | Half/full, veg/non-veg and combo are never merged |
| Spend Lens (spend tracking incl. Zomato) | **Meal Lens**: manual/receipt/CSV food spend analytics and budgets | Aggregations | No scraping of user order accounts |
| Wishlist / watch price | Favorites and watchlist | User-owned collections | n/a |
| Browser extension + mobile app | MV3 extension + installable PWA | Content script on user click | Extension cannot read native apps |

Sources: [BuyHatke Chrome Web Store listing](https://chromewebstore.google.com/detail/buyhatke-price-history-tr/ojplmecpdpgccookcobabopnaifgidhf), [BuyHatke iOS app](https://apps.apple.com/us/app/id6476868488), [buyhatke.com](https://buyhatke.com/).

## 3. Five-platform capability matrix

| Platform | Owner (verified) | Official programmatic access found | Access requirement | Fields available (per docs) | MealScout mode now | Feasibility |
|---|---|---|---|---|---|---|
| **Swiggy** | Swiggy Ltd | **Swiggy MCP**: Food server `mcp.swiggy.com/food` (restaurant discovery, menus, ordering, tracking) plus the **Builders Club** developer programme | Application → review → staging credentials → production. Monitoring forbids scraping / bulk catalogue export | Restaurants, menus, prices (per tool), cart, orders | `demo` + `admin/manual`; `partner` adapter slot **blocked until approval** | Medium: apply via Builders Club |
| **Zomato** | Eternal Ltd | **Zomato MCP server** `mcp-server.zomato.com/mcp` (discovery, menus, cart, orders, QR payment). The old public REST API (developers.zomato.com) is no longer available | **End-user OAuth with their own Zomato login**. Built for a user's AI assistant, not for bulk aggregation | Restaurants, menu prices, ratings, cart | `demo` + `admin/manual`; `user-delegated` slot **not implemented** (would need Zomato's approval for third-party apps) | Low–Medium |
| **EatClub** | EatClub Brands (Box8, Mojo Pizza…) | None found | Partnership only | n/a | `demo` + `admin/manual` | Low |
| **EatSure** | Rebel Foods | None found | Partnership only | n/a | `demo` + `admin/manual` | Low |
| **Toing** | **Swiggy** (budget app, launched Sept 2025; live in Mumbai since Mar 2026) | None found. Not listed as a Swiggy MCP server | Partnership only | Public claims: no platform fee and no packaging charges | `demo` + `admin/manual`. Demo charge rule uses ₹0 platform and packaging fees per its public claim | Low |

Sources: [Swiggy Builders Club](https://mcp.swiggy.com/builders), [What is Swiggy MCP](https://mcp.swiggy.com/builders/docs/start/what-is-swiggy-mcp/), [Swiggy access & onboarding](https://mcp.swiggy.com/builders/docs/operate/access/), [Swiggy MCP press release](https://www.swiggy.com/corporate/?p=16731), [Zomato MCP guide (Analytics Vidhya)](https://www.analyticsvidhya.com/blog/2025/11/zomato-mcp-server/), [Zomato MCP on mcpservers.org](https://mcpservers.org/servers/zomato-mcp), [Zomato API policy (Eternal)](https://www.eternal.com/policies/api-policy), [Toing Delhi NCR launch (Swiggy corporate)](https://www.swiggy.com/corporate/?p=16832), [Toing in Mumbai (Angel One)](https://www.angelone.in/news/unlisted-companies/toing-expands-food-delivery-service-to-mumbai-reaches-18-cities-in-india), [EatClub iOS listing](https://apps.apple.com/us/app/id1535583068), [EatSure iOS listing](https://apps.apple.com/app/id808796222).

**Key conclusion for the report and viva:** no platform gives an open, licence-cleared price feed for comparison apps. MealScout therefore ships with:

1. a common adapter interface that each platform implements,
2. a **clearly labelled simulated dataset** (Priority 5) for the demo,
3. admin CSV/JSON import and manual entry (Priority 3) for real curated observations, and
4. adapter slots for authorised partner access (Priority 1). Swiggy's is the most realistic to obtain.

Data modes are never mixed silently. Every price carries `dataType` (`live | licensed | curated | user_provided | simulated`) and `collectedAt`.

## 4. Collection strategy (as implemented)

| Priority | Source | Status in repo |
|---|---|---|
| 1 | Official / partner APIs | Adapter interface ready; Swiggy partner mode stubbed as `blocked` with no invented endpoints |
| 2 | Public datasets (Kaggle etc.) | Import script accepts any CSV in the MealScout template; licence must be recorded in `datasets/metadata/` |
| 3 | Admin manual entry / CSV import / user-provided receipts | Implemented (admin import with preview, validation and formula-injection guard) |
| 4 | Permitted automated collection | **Not implemented**: terms of service generally prohibit it, and it is not needed for the project |
| 5 | Simulated dataset | Implemented (`scripts/seed/generate_demo_dataset.py`), labelled `simulated` everywhere |

## 5. Stack (as specified, with the reason for each choice)

- **Frontend:** React 18 + Vite + Tailwind + React Router + Axios + Recharts + Lucide. PWA via manifest and a hand-written service worker.
- **Backend:** Node 20+, Express 4, Mongoose 8, JWT (access) + rotating opaque refresh tokens, bcrypt, Zod, Helmet, express-rate-limit, node-cron, Nodemailer, otplib (2FA), google-auth-library (Google sign-in).
- **AI service:** Python 3.11+, FastAPI, RapidFuzz, scikit-learn, NumPy. `sentence-transformers` (all-MiniLM-L6-v2) is *optional*. If it is not installed, a character n-gram TF-IDF embedding is used, and the active model is reported by `/health`.
- **DB:** MongoDB (local or Atlas free tier) with 2dsphere indexes.
- **Costs:** everything runs locally for free. Free tiers are available on Atlas M0, Render/Railway and Vercel (check current limits before deploying).

## 6. Algorithms (viva summary)

- **Haversine distance:** great-circle distance between the user's coordinates and the outlet's.
- **Final bill (integer paise):** `subtotal + delivery + platform + packaging + tax + smallOrder + other − discount`, floored at 0. Any `null` charge marks the bill **estimated** and keeps it out of the "confirmed cheapest" badge.
- **Coupon optimiser:** filter by expiry, platform, outlet, minimum order, first-order, membership and payment method. Recompute the full bill for every eligible coupon and keep the lowest final amount.
- **Ranking:** min-max normalise; `score = 0.50·price + 0.25·rating + 0.25·delivery`. Lower price and ETA score higher. Weights can be personalised.
- **Hybrid matching:** normalise (spelling, abbreviations) → RapidFuzz token-set ratio → cosine similarity of embeddings `(A·B)/(‖A‖‖B‖)` → attribute rules (diet, portion, combo, protein). Results are classified as exact / equivalent / similar / uncertain / non-match.
- **Deal Intelligence:** percentile of the current final price within ≥ 8 comparable observations. ≤P20 excellent, ≤P40 good, ≤P70 average, otherwise higher than usual.
- **Smart cart:** each restaurant is a separate order with its own charges. Single-platform totals are calculated, and the cheapest multi-platform split is exact because restaurant orders are independent.

## 7. Security architecture (summary)

bcrypt (cost 12). 15-minute access JWT and 30-day rotating refresh token, both in HTTP-only cookies. Refresh tokens are stored as SHA-256 hashes, reuse of an old token revokes the whole token family, and a double-submit CSRF token protects cookie-authenticated writes. Other measures:

- RBAC, with ownership checks on every user-owned record
- Zod validation, NoSQL operator stripping and body size limits
- Helmet, strict CORS and rate limits
- generic auth responses, so attackers can't tell which emails are registered
- TOTP 2FA, mandatory for admins in production
- audit logs
- an SSRF-free URL resolver: it parses the URL and never fetches it
- the LLM only receives structured backend results and is never asked to do arithmetic

## 8. Challenges → solutions

| Challenge | Solution |
|---|---|
| No open price APIs | Adapter interface + labelled demo data + admin import + partner slots |
| Same dish, different names | Hybrid matcher with attribute guards |
| Fees vary by distance/time | Charge rules per platform with distance-based delivery fee; unknown → `null` (estimated) |
| Coupons are conditional | Show the conditions, label them "not guaranteed", never auto-apply |
| Small dataset ≠ national claim | Analytics state their geographic and data scope |

## 9. Acceptance criteria

See `PROJECT_STATUS.md`. Every feature is tracked as *implemented/tested*, *implemented/not fully tested*, *demo only*, *blocked by external dependency* or *not implemented*.
