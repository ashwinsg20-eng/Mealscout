# Test plan

| Level | Tool | Location | What it covers | Run |
|---|---|---|---|---|
| Unit (backend) | node:test | `backend/tests/algorithms.test.js` | bill engine (incl. spec demo values), quantity/tax/small-order/unknown charges, negative totals, coupons (eligibility, caps, minimums, best pick), ranking (weights, ties, missing, excluded), Haversine, serviceability, delivery fee, PIN, normalisation/fuzzy/attribute guards, Deal Intelligence, smart cart, money | `npm run test:unit` |
| Unit (security) | node:test | `backend/tests/security.test.js` | sanitiser, password policy, bcrypt, JWT type confusion, AES-GCM tamper | `npm run test:unit` |
| Integration (API + DB) | node:test + mongodb-memory-server + fetch | `backend/tests/api.test.js` | health/ready, search (typo, diet filter, location required), compare, coupons, cart, URL resolver SSRF, full auth lifecycle (CSRF, enumeration, refresh reuse), RBAC, BOLA, NoSQL injection, alerts → notifications, price history, Meal Lens, admin analytics; AI service down → fallback | `npm run test:api` |
| Unit/API (AI) | pytest | `ai-service/tests/` | normalisation, fuzzy, cosine, guards, search ranking, classification, parser, injection text, explain fallback, FastAPI endpoints & validation | `pytest -q` |
| AI evaluation | script | `ai-service/app/evaluation/evaluate.py` | keyword vs fuzzy vs semantic vs hybrid (P/R/F1, confusion, errors, latency); search P@5/R@5/MRR | `python -m app.evaluation.evaluate` |
| Frontend unit | vitest | `frontend/tests/` | formatting helpers | `npm test` |
| Extension | node:test | `extension/tests/` | domain detection (look-alike domains) | `node --test extension/tests/adapters.test.mjs` |
| E2E | Playwright | _to add_ | demo workflow from README §6 | — |
| Security scan | npm audit, pip-audit, OWASP ZAP | see `documentation/security/SECURITY.md` | dependencies, baseline scan | — |
| Performance | autocannon / k6 | _to add_ | mean/median/P95 for search & compare with dataset size noted | — |

## Edge cases checklist

- [x] Unsupported location → 400 with helpful message
- [x] Only one platform has the dish → ranking still works (max = min → score 1)
- [x] Missing fees → `estimated`, never "cheapest"
- [x] Expired / ineligible coupons → listed with reasons
- [x] Duplicate import rows → counted, skipped
- [x] Wrong portion / veg vs non-veg → never exact
- [x] AI service down → JS fallback (API test runs without it)
- [x] Platform adapter failure → partial results + status
- [x] Empty basket / unavailable item → plan "none" or platform infeasible
- [x] Bad URL / non-allowlisted host → 400
- [x] Bad upload type → 400 (multer filter)
- [ ] Stale data UI labels (manual check)
- [ ] Network failure UI (manual check)
