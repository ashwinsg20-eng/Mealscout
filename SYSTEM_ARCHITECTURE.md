# MealScout: System Architecture

MealScout is a four-tier web application: a React PWA, a Node.js REST API, a Python AI service and a MongoDB database. Every service runs on the developer's own laptop and needs no paid API or cloud service. The detailed design (sequence diagrams, repository map, deployment) is in [documentation/architecture/ARCHITECTURE.md](documentation/architecture/ARCHITECTURE.md). The database schema is in [documentation/database/SCHEMA.md](documentation/database/SCHEMA.md).

## 1. Components and ports

```mermaid
flowchart LR
  U[User: browser / installed PWA / Chrome extension]
  subgraph Laptop
    FE["Frontend<br/>React 18 + Vite + Tailwind<br/>:5173"]
    API["Backend API<br/>Node.js + Express + Mongoose<br/>:5000"]
    AI["AI service<br/>Python FastAPI<br/>:8000"]
    DB[("MongoDB 7<br/>:27017")]
  end
  U -->|HTTPS / HTTP| FE
  FE -->|/api proxy, cookies + CSRF| API
  API -->|search, match, parse, explain, OCR| AI
  API --> DB
```

| Tier | Technology | Responsibility |
|---|---|---|
| Frontend | React 18, React Router 6, Tailwind CSS 3, Vite 5, Recharts, service worker | Pages, location picker, comparison UI, Budget Finder, Group Planner, Bill Scanner, Cook Yourself, Smart Cart, PWA install and offline shell |
| Backend API | Node.js 20.19+, Express 4, Mongoose 9, Zod validation | Auth (bcrypt, JWT + rotating refresh, CSRF), location, the **bill engine** (item + delivery + platform fee + packaging + tax + small-order fee − best eligible coupon), ranking, deals, group planner, recipe costs, bill parsing, admin, rate limits |
| AI service | FastAPI, RapidFuzz, scikit-learn TF-IDF (optional MiniLM), RapidOCR on onnxruntime | Typo-tolerant and multilingual dish matching (hybrid fuzzy + semantic), natural-language query parsing, explanations, **local OCR** of bill screenshots |
| Database | MongoDB 7 (local; the launcher uses `mongodb-memory-server` with on-disk data) | Dishes, restaurants, menu listings, coupons, geography, users, favourites, history, alerts, group sessions |

If the AI service is down, the backend falls back to JavaScript matching, so search keeps working. If the API is down, the frontend shows a red "Cannot reach the MealScout server" banner and re-checks every 5 seconds.

## 2. Key request flow: "compare a dish"

1. The browser sends `POST /api/compare` with the dish, the saved location and the search radius.
2. The API resolves the location (GPS, locality or PIN) using the India-wide GeoNames gazetteer, then finds outlets within the radius with a MongoDB `2dsphere` query (about 3 ms).
3. Platform **adapters** (Swiggy, Zomato, EatClub, EatSure, Toing) return listings in parallel. They currently run in **demo mode** over the simulated dataset, because no platform offers a public price API.
4. The bill engine prices every option in integer paise, applies the best *eligible* coupon, and marks unknown charges as estimates.
5. The ranking engine scores options (default 50% price, 25% rating, 25% delivery time, or the user's own weights). A template explanation (or an optional LLM rephrasing) describes the choice.
6. The response always carries `dataMode: "demo"` and a disclaimer, which the UI displays.

## 3. Data

| Data | Source | Real or simulated |
|---|---|---|
| States, districts, cities, localities, PIN codes (36 / 658 / 6,576 / 155,558) | GeoNames (CC BY 4.0) | **Real** (some coordinates are approximate and labelled) |
| Dish master: 2,098 dishes, 73 cuisines, aliases in Hinglish and 11 Indian scripts | Curated + derived | Real dish names; vegan / Jain / allergen flags derived from ingredient lists |
| Restaurants (5,730), menu listings (102,372), coupons (1,724), price history (7,306) | Reproducible generator | **Simulated**, every record `dataType: "simulated"` |
| Recipes, ingredient prices | Curated | Prices are labelled reference estimates |

## 4. Security design

- Passwords hashed with bcrypt; login uses generic error messages and account lockout.
- HTTP-only cookies carry a short-lived access JWT and a rotating refresh token with reuse detection. A double-submit CSRF token protects state-changing requests.
- Zod validates every request. Mongo operators and prototype keys are stripped. Body size is limited (100 KB JSON).
- Every user-data query is scoped to the signed-in user. Admin routes check the role on the server.
- Rate limits apply per route group. Bill images stay in memory only, are checked by magic bytes, are processed by local OCR, and phone numbers, addresses and order IDs are redacted.
- CORS is limited to `FRONTEND_ORIGINS`. Secrets live only in `.env` files, which are git-ignored.

Details: [documentation/security/SECURITY.md](documentation/security/SECURITY.md).

## 5. Performance (measured on the development laptop, 16 GB RAM)

| Measure | Value |
|---|---|
| Memory, all four services running | ~790 MB working set (frontend 145 MB, API 129 MB, AI 333 MB with the OCR model loaded, MongoDB 183 MB) |
| Dish search (Nerul, typo query) | 50–130 ms |
| Full comparison (6 options, 4 platforms) | ~75 ms |
| Nearby restaurants within 7 km (2dsphere index) | 3 ms in MongoDB |
| OCR of one bill screenshot (CPU) | ~4.7 s |

The database has 120 indexes, including geo, compound listing and text indexes. The frontend lazy-loads each page as its own chunk and never downloads the dataset; it pages through API results. The OCR model loads only on the first scan.
