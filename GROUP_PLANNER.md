# Smart Group Meal Planner & AI Group Negotiator

_Last updated: 7 Dec 2026_

The Group Planner builds a meal for 2–30 people from the simulated MealScout dataset. Every plan stays within the budget, respects every member's diet, feeds the whole group and meets the delivery-time limit. Within those limits it tries to satisfy as many preferences as it can.

All prices, fees, coupons, ratings and delivery times come from the **simulated demo data**. The planner never invents a price for a dish that a platform doesn't list.

## 1. Architecture

```
Home ─ GroupPlannerCard ─► /group-planner (GroupPlanner.jsx, 4 steps)
                              │  POST /api/group/plan      → plans + conflicts
                              │  POST /api/group/evaluate  → re-price an edited plan
                              │  POST /api/group/split     → exact split
                              └─ "Invite friends" → POST /api/groups → /group/:id (GroupSession.jsx)

routes/index.js → controllers/groupController.js → services/groupService.js
                                                     ├─ algorithms/groupPlanner.js   (optimiser, pure)
                                                     ├─ algorithms/split.js          (bill split, pure)
                                                     ├─ existing: fanOut adapters, chargesFromRule,
                                                     │  optimizeCoupons, computeBill, nearbyRestaurants,
                                                     │  resolveLocation, searchDishes
                                                     └─ models/group.js              (GroupSession)
```

| File | Role |
|---|---|
| `backend/src/algorithms/groupPlanner.js` | Diet rules, serving estimates, preference targets, covering-knapsack DP, plan evaluation, scoring, explanations and conflicts. Has no I/O, so it can be unit-tested. |
| `backend/src/algorithms/split.js` | Equal (with contribution caps), custom and item-based splits. Uses integer paise and largest-remainder rounding. |
| `backend/src/services/groupService.js` | Loads the local market (a 60 s cache per location) and builds the `priceOrder(restaurant, platform, lines)` function, which reuses the existing bill and coupon engine. Also holds the session logic. |
| `backend/src/models/group.js` | The `GroupSession` collection. |
| `backend/src/validators/schemas.js` | zod schemas for every group endpoint. All are strict objects. |
| `backend/tests/groupPlanner.test.js` | 16 unit tests on a synthetic market. |
| `frontend/src/components/group/*` | Home card, SVG art, results, combo builder, platform cards, split and share. |
| `frontend/src/pages/GroupPlanner.jsx`, `GroupSession.jsx` | The planner wizard, plus the session and join pages. |
| `frontend/src/hooks/useMotion.js` | Reduced motion, off-screen pausing and animated numbers. |

No new dependencies were added.

## 2. Inputs

- **Group size:** 2–30, default 4.
- **Diet counts:** veg, non-veg, vegan, Jain and "no restriction". The counts must add up to the group size; otherwise the API returns 400.
- **Budget:** ₹100–₹20,000, default ₹800, entered in steps of ₹50. The planner compares it with the final payable amount: food + delivery + platform fee + packaging + tax − one coupon per order.
- **Preference cards:**

  | Card | Dataset categories |
  |---|---|
  | Pizza Party | pizza |
  | Indian Meals | north indian, thali |
  | Fast Food | burgers, sandwiches, rolls (+ sides) |
  | Chinese | chinese, momos |
  | Biryani Party | biryani |
  | South Indian | south indian, breakfast |
  | Party Snacks | snacks (+ sides) |
  | Healthy | the dataset's "healthy food" category only (no nutrition claims) |
  | Desserts | desserts |
  | Mixed, Surprise me | all categories |

- **Per-member settings (optional):**
  - name and diet
  - preferred food and cuisine
  - spice level
  - foods to avoid
  - allergies
  - maximum contribution
- **Maximum delivery time:** 20, 30, 40 (default) or 60 minutes, or no preference.
- **Optimise for:** best value (default), lowest price, fastest delivery, best rated or most satisfied.
- **Other options:** single platform only; add a drink for everyone.

## 3. Hard constraints

A plan that breaks any of these is never returned as valid.

| Constraint | How it is enforced |
|---|---|
| **Diet** | `dietAllows(diet, dish)`: veg allows only veg/vegan dishes; vegan requires `foodType === 'vegan'`; Jain requires an explicit `jain === true` flag. The demo dataset has no vegan- or Jain-flagged dishes, so vegan and Jain members are reported as a diet conflict rather than served something assumed to be suitable. |
| **Vegetarian servings** | Vegetarian main servings must be at least the number of veg, vegan and Jain members. |
| **Quantity** | Total main servings must be at least the group size. |
| **Budget** | The cheapest final payable option must be ≤ the budget. |
| **Location** | Only restaurants serviceable from the chosen location (via `nearbyRestaurants` and serviceability) are used. |
| **Delivery time** | When a maximum time is set, every order's ETA must be within it. |
| **Availability** | A platform is used only if it lists every dish of that restaurant's order; otherwise it is "Not available, never priced or guessed". |
| **Avoid / allergies** | Dishes whose name, ingredients or description mention an avoided word, or a common synonym (e.g. dairy → paneer, butter, ghee…), are excluded. This only ever excludes dishes: the dataset has no allergen data, so plans carry a warning that allergens are **unverified** and must be confirmed with the restaurant. |

## 4. Soft constraints (weighted targets)

- Each member's preferred food: weight 1.
- Each member's cuisine: 0.5.
- Spicy preference: 0.5.
- Each selected card: 0.5.
- Each voted suggestion in a session: 0.3 + 0.5 × its share of votes.

Satisfaction = (weight of satisfied targets) ÷ (total weight). The UI shows each target as met or not met, together with the dish that met it.

## 5. Algorithm

1. **Market.** `loadMarket` takes the serviceable restaurants near the location (≈54 for Nerul). For each one it builds the menu, and for every dish the cheapest listed price and the set of platforms listing it.
2. **Candidate units per restaurant.** Each allowed dish becomes a unit with these values:
   - **cost:** the lowest listed price
   - **servings:** in half-servings, from `servingHalves`
     - half portion = 1
     - medium pizza = 4
     - large = 6
     - otherwise 2
   - **veg flag**

   Curries that are normally eaten with bread are bundled with 2 naan. Serving sizes are **estimates**, and the UI labels them "(est.)".
3. **Forced picks.** For each preference target that this restaurant can meet, the cheapest dish meeting it is added first.
4. **Covering knapsack DP** (`coverDP`). It finds the minimum-cost multiset of units that covers the remaining (veg half-servings, total half-servings) need. This is a bounded DP over a 2-D state with binary splitting of unit multiplicities. A variety cap limits any single dish to 60% of the servings; if that is infeasible, the DP is retried without the cap. A unit test compares it with brute force.
5. **Extras.** Desserts, drinks and sides are added when a card or a member asks for them, or when "add a drink for everyone" is on.
6. **Exact evaluation per platform.** For every platform, each restaurant is billed as a **separate order** through the existing engine:
   - `chargesFromRule`: delivery, platform fee, packaging, small-order fee and tax
   - `optimizeCoupons`: the best eligible coupon, one per order

   A platform is either feasible with full totals or unavailable with the reason.
7. **Split option.** Each restaurant's order uses its cheapest platform that meets the ETA. The split is recommended over a single platform only if it saves at least ₹30 or 5% (whichever is larger).
8. **Relaxation.** While a plan breaks a hard constraint, the lowest-weight preference target is dropped and the plan is rebuilt. The dropped preference is reported as a conflict.
9. **Two-restaurant combinations.** For each target, the planner takes the 2 cheapest restaurants plus the 3 best single-restaurant plans (at most 10 restaurants, so at most 45 pairs). Each pair is tried with and without extras. A pair is kept only if it satisfies more than the best single-restaurant plan.
10. **Scoring and selection.** Every valid candidate is scored. The planner returns three alternatives: **Best Overall Value** (highest score), **Lowest Total Price** and **Fastest Delivery**. Duplicate plans are merged and keep all their labels.

Typical run on the demo data: 50–110 combinations evaluated in 20–65 ms.

## 6. Scoring formula

```
score = w_sat·satisfaction + w_cost·cost + w_rating·rating + w_speed·speed + w_simple·simplicity

cost        = 1 − total / budget                 (0…1, higher = cheaper)
rating      = (avgRating − 3) / 2, clamped 0…1
speed       = 1 − (maxEta − 15) / 45, clamped 0…1
simplicity  = 1 / numberOfOrders
```

| Optimise for | satisfaction | cost | rating | speed | simplicity |
|---|---|---|---|---|---|
| Best value (default) | 0.50 | 0.20 | 0.12 | 0.08 | 0.10 |
| Lowest price | 0.15 | 0.60 | 0.10 | 0.05 | 0.10 |
| Fastest delivery | 0.15 | 0.15 | 0.10 | 0.50 | 0.10 |
| Best rated | 0.15 | 0.15 | 0.50 | 0.10 | 0.10 |
| Most satisfied | 0.60 | 0.15 | 0.10 | 0.05 | 0.10 |

Each plan's "Why this plan" panel shows its score, every component and the weights used.

## 7. When nothing fits

`conflicts[]` explains each problem in plain words, each with a suggested fix:

| Type | Meaning |
|---|---|
| `diet` | No dish in the dataset is confirmed for vegan or Jain members. |
| `preference` | A member's request conflicts with their own diet (e.g. a veg member asking for butter chicken; diet wins), or nothing nearby matches it. |
| `budget` | The cheapest valid combination costs more than the budget. Includes `minimumPaise` and a `suggestedBudgetPaise` (rounded up to ₹50). |
| `delivery` | No order meets the time limit. Suggests a longer limit. |
| `availability` | No serviceable restaurant has enough suitable dishes. |
| `constraints` | The combination of constraints is infeasible. |

## 8. Combo builder (edits)

The client sends `{restaurantId, dishId, quantity}[]` to `POST /api/group/evaluate`. The server re-prices the edited plan from scratch with `evaluatePlan`, reusing the same diet, serving, budget and ETA checks. It returns the new totals plus `valid` and `violations[]` (e.g. "Only about 1 main servings for 4 people"). Prices sent by the client are never trusted.

## 9. Bill split (`split.js`)

All amounts are integer paise. Every split method adds up to the total exactly.

- **Equal:** `allocate(total, weights)` uses largest-remainder rounding, so any extra paise go to the first members (and the UI says so). When members have a maximum contribution, the planner uses water-filling: capped members pay their cap and the rest share the remainder. If the caps make the split impossible, it reports `feasible: false` with the shortfall.
- **Custom:** returns allocated and unallocated amounts. Finalising requires a balanced split.
- **By item:** each line is shared by its assignees; lines with no assignees are shared by everyone. Fees, taxes and coupons (total − Σ lines) are shared equally.
- **Paid / pending:** members mark payments by hand. MealScout does **not** process or verify payments.

## 10. Group sessions & security

- **Accounts:** all `/api/groups*` routes require a signed-in user (`requireAuth`) and the CSRF header on writes.
- **Session ids:** 128-bit random, base64url. The invite token (24 random bytes) and the 8-character join code are stored **only as SHA-256 hashes**. The owner sees them once, at creation or rotation. Rotating invalidates the old ones.
- **Non-members:** get **404**, the same response as a missing group, so session ids cannot be probed. A member trying an owner-only action gets **403**.
- **Private fields:** other members' allergies and maximum contribution are never returned. Members see only `hasAllergies`. Session plans strip these fields from the public request.
- **Votes:**
  - one vote per member per suggestion (voting again removes the vote)
  - at most 3 votes per member
  - at most 60 suggestions per session
  - no duplicate dishes
  - votes are soft targets only and never override a diet or the budget
- **Finalising:** owner only. The server re-prices the plan, checks the budget, requires custom splits to balance and applies contribution caps in equal splits. Editing a finalised session's settings re-opens it.
- **Closing:** closed sessions reject joins, votes and edits.
- **Rate limits:** `/group/*` uses the compare limiter (120/min); joining uses the auth limiter (30 per 15 min). The global limit is 600 per 15 min.
- **Sharing:** Share uses `navigator.share`, a `wa.me` link or copy-to-clipboard. Nothing is sent automatically.
- **Savings:** "Potential group savings" is labelled as estimated (the most expensive comparable platform's bill − this plan) and is **not** written to the user's savings history.

## 11. API

| Method & path | Auth | Purpose |
|---|---|---|
| `POST /api/group/plan` | optional | Generate up to 3 plans + conflicts |
| `POST /api/group/evaluate` | optional | Re-price an edited item list |
| `POST /api/group/split` | optional | Equal / custom / item split |
| `GET /api/groups` | user | My sessions |
| `POST /api/groups` | user | Create a session (returns the invite once) |
| `POST /api/groups/join` | user | Join with `{token}` or `{code}` |
| `GET /api/groups/:id` | member | Session view (private fields hidden) |
| `PATCH /api/groups/:id` | owner | Name, size, budget, prefs, location |
| `POST /api/groups/:id/invite` | owner | Rotate the invite link and code |
| `PATCH /api/groups/:id/me` | member | My diet and preferences |
| `POST /api/groups/:id/leave` | member | Leave |
| `DELETE /api/groups/:id/members/:memberId` | owner | Remove a member |
| `POST /api/groups/:id/suggestions` | member | Suggest a dish `{dishId}` |
| `DELETE /api/groups/:id/suggestions/:sid` | owner or suggester | Remove a suggestion |
| `POST /api/groups/:id/suggestions/:sid/vote` | member | Toggle a vote |
| `POST /api/groups/:id/plan` | member | Plan using members' diets and preferences + votes |
| `POST /api/groups/:id/finalize` | owner | Fix the plan + split (server re-priced) |
| `PATCH /api/groups/:id/split/:memberId` | owner or that member | Mark paid / pending |
| `POST /api/groups/:id/close` | owner | Close the session |

**Database:** new collection `groupsessions`, model `GroupSession`.
- Unique indexes on `sessionId`, `inviteTokenHash` and `joinCodeHash`.
- Members, suggestions, the final plan and the split are embedded.

**Related fix:** `User.googleSub` no longer defaults to `null`. A sparse unique index still indexes explicit nulls, so every second local sign-up failed with 409. Existing databases need a one-off cleanup:

```
db.users.updateMany({ googleSub: null }, { $unset: { googleSub: 1 } })
```

## 12. Tests (7 Dec 2026, actual results)

- **Unit tests:** `backend/tests/groupPlanner.test.js` passes 16/16. It covers:
  - diet facts and the DP compared with brute force
  - groups of 2 at ₹300, 4 at ₹800 and 10 at ₹2,000
  - mixed veg and all-veg groups
  - vegan and Jain conflicts
  - insufficient budget
  - conflicting preferences
  - allergy exclusion with the unverified warning
  - missing platform pricing and unavailable dishes
  - the ETA limit
  - single platform only
  - exact splits
- **API integration:** 55 of 55 checks pass against the running server. They cover:
  - every scenario above, run on the real demo market
  - validation errors (400)
  - evaluate edits
  - all three split methods
  - guest 401, non-member 404 and member 403 responses
  - joining by link and by code, and repeat joins
  - private fields
  - duplicate suggestions and votes, and the 3-vote limit
  - finalising with a custom split that doesn't balance (400) and with an equal split under a contribution cap
  - paid toggles
  - removing a member, rotating the invite and closing the session
- **Browser (headless Edge):** tested at 320, 360, 375, 390, 412 and 430 px and at 1440 px, in light and dark mode. Results:
  - no console errors
  - no horizontal overflow
  - the home card sits between Smart Budget Finder and Explore your favourites, with the exact gradient, 20px radius and #6D28D9 button
  - reduced motion: 0 of 24 animations run
  - the home art pauses when scrolled off-screen
  - the session page works: invite, voting, plan and split

## 13. Limitations

- The dataset has **no vegan, Jain or allergen data**. Vegan and Jain members always get a diet conflict, and allergy filtering is keyword-based only and never certifies a dish as safe.
- **Serving sizes are estimated** from the portion label.
- **Coupons:** one coupon per order is applied. Re-using the same coupon across several orders is flagged but not modelled.
- **Splitting orders:** a single restaurant's order is never split across platforms. Combinations use at most 2 restaurants.
- **Data:** all prices, fees, coupons, ratings and delivery times are simulated demo data. No live platform data or ordering exists.
- **Sharing:** WhatsApp sharing is a `wa.me` link only, and payments are tracked by hand only.
- **Single instance only:** the market cache and rate limiters are held in memory.
