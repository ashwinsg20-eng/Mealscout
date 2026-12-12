# MealScout Architecture

## 1. System architecture

```mermaid
flowchart LR
  subgraph Clients
    W[React + Vite website / PWA]
    X[Chrome/Edge MV3 extension]
  end
  subgraph Backend["Express REST API (Node 20)"]
    MW[Helmet · CORS · rate limits · sanitiser · CSRF · Zod]
    AUTH[Auth & sessions<br/>JWT + rotating refresh + 2FA + Google]
    LOC[Location<br/>gazetteer geocode · 2dsphere · Haversine]
    SRCH[Search & comparison engine]
    BILL[Bill engine · coupon optimiser · ranking<br/>pure deterministic algorithms]
    AD[Platform adapters x5<br/>common interface, fan-out, timeouts]
    USR[Favorites · alerts · history · Meal Lens]
    ADM[Admin · import · audit]
    JOB[node-cron jobs<br/>alert evaluation]
  end
  subgraph AI["Python FastAPI AI service"]
    NORM[Normalisation]
    FZ[RapidFuzz]
    EMB[Embeddings<br/>MiniLM or TF-IDF fallback]
    HYB[Hybrid matcher + attribute rules]
    NLP[Query parser · grounded explanations]
  end
  DB[(MongoDB / Atlas)]
  EXT[[Optional: OpenAI/Gemini · SMTP · Google OAuth · authorised partner APIs]]

  W -- HTTPS cookies --> MW
  X -- HTTPS guest --> MW
  MW --> AUTH & LOC & SRCH & USR & ADM
  SRCH --> AD --> DB
  SRCH --> BILL
  SRCH -- timeout + JS fallback --> AI
  AUTH & LOC & USR & ADM & JOB --> DB
  NLP -. optional .-> EXT
  AUTH -. optional .-> EXT
```

**Key decisions**

- **One backend for every client.** The website, PWA and extension all use the same Express API and database.
- **Deterministic money.** Bills, coupons and ranking are pure functions in `backend/src/algorithms/`, use integer paise and are unit-tested. The LLM never calculates prices.
- **AI is optional at runtime.** Every AI call has a timeout and falls back to a JavaScript matcher, so search still works when the AI service is down.
- **Adapter pattern.** Each platform implements `getListings()` and runs in one of three modes: `demo`, `curated` or `partner`. `Promise.allSettled`, timeouts and one retry mean one failing platform never breaks a comparison.
- **Data modes are never mixed silently.** Every listing carries `dataType` and `collectedAt`, and the UI shows a banner and badges.

## 2. Comparison sequence

```mermaid
sequenceDiagram
  participant U as User (browser)
  participant API as Express /api/compare
  participant L as Location service
  participant A as Adapters (5, parallel)
  participant M as AI /match
  participant B as Bill+Coupon+Rank
  U->>API: POST /compare {dishId, location, qty, mode}
  API->>L: resolveLocation + nearbyRestaurants($nearSphere)
  API->>A: fanOut(getListings) with timeout/retry
  A-->>API: listings + charge rules + coupons (+status per platform)
  API->>M: classify listing names vs reference (2.5 s timeout)
  M-->>API: exact / equivalent / similar / non_match
  API->>B: computeBill + optimizeCoupons per listing, rankOptions
  B-->>API: ranked options, badges, savings
  API-->>U: summary, outlets, explanation, alternatives, disclaimer
```

## 3. Components (repository map)

| Layer | Path | Responsibility |
|---|---|---|
| Algorithms | `backend/src/algorithms/` | bill, coupons, ranking, geo, textMatch, dealIntel, cart (no I/O) |
| Integrations | `backend/src/integrations/{swiggy,zomato,eatclub,eatsure,toing}` | adapter per platform + `base.js` contract + `index.js` fan-out |
| Services | `backend/src/services/` | comparison, location, catalogue, AI client, alerts, import, assistant, recommendations, mailer |
| HTTP | `backend/src/routes`, `controllers`, `validators`, `middleware` | routing, Zod validation, auth/RBAC, CSRF, errors |
| AI | `ai-service/app/` | matching, embeddings, recommendations (parser/explain/LLM), evaluation |
| UI | `frontend/src/` | pages, components, contexts (auth, location, cart), services (axios) |
| Extension | `extension/` | MV3 popup, on-click page reader, options |

## 4. Deployment

```mermaid
flowchart LR
  V[Vercel / Netlify<br/>static frontend] -->|/api| R[Render / Railway<br/>Express API]
  R --> AT[(MongoDB Atlas M0)]
  R -->|private URL| P[Render / Railway<br/>FastAPI AI service]
  E[Chrome extension] --> R
```

See `documentation/deployment/DEPLOYMENT.md`.
