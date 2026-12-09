# Viva preparation: likely questions & short answers

**Why is MealScout needed?** Listed menu prices hide delivery, platform, packaging, small-order fees, taxes and coupon rules. Users switch apps to compare. MealScout computes the *final payable* amount for every option in one place.

**How is it different from BuyHatke and from the delivery apps?** BuyHatke compares products across e-commerce stores. MealScout adapts the same ideas to food, where the price depends on location, outlet, fees and coupons, and the same dish has many names. Delivery apps only show their own prices.

**Why do you need AI?** The same dish is written differently on each app ("Chkn Dum Biriyani [Bestseller]"). Exact string matching fails. Fuzzy matching handles typos, embeddings handle paraphrases, and rules handle dangerous differences such as veg vs non-veg or half vs full.

**What is cosine similarity?** cos(A,B) = (A·B)/(‖A‖‖B‖). It measures the angle between two embedding vectors: 1 means the same direction (same meaning) and 0 means unrelated. We L2-normalise the vectors so it becomes a dot product.

**Explain the final bill.** final = items + delivery + platform + packaging + tax + small-order + other − discount, in integer paise. It is never negative, and the discount never exceeds the food total. Unknown charges make the bill "estimated".

**How is the best coupon found?** For each coupon we check expiry, platform, outlet, minimum order, first-order, membership and payment method. For each eligible coupon we recompute the whole bill and pick the lowest final amount. Only one coupon is applied per order.

**How does ranking work?** Min-max normalise price, rating and ETA (lower price and ETA are better), then score = 0.5·price + 0.25·rating + 0.25·delivery. Users can change the weights. Ties are broken by price, then rating.

**How does location work?** GPS with consent, or locality/PIN through our gazetteer. MongoDB `2dsphere` `$nearSphere` finds outlets within a radius, and Haversine gives the distance. Being nearby doesn't guarantee delivery, so serviceability is labelled "estimated".

**What happens if no platform gives an API?** That is the real situation (see the feasibility matrix). We use an adapter interface with demo, curated and partner modes, clearly labelled simulated data, and admin import. Swiggy has a partner programme (Builders Club) we could apply to.

**How accurate is the matcher?** On our held-out test split: hybrid F1 0.932 with precision 0.971, against 0.902 for fuzzy alone. Thresholds were tuned on a separate validation split. The dataset is small and was labelled by the developer, so treat these as indicative numbers.

**How is it secured?** bcrypt, HTTP-only cookies, rotating refresh tokens with reuse detection, CSRF tokens, RBAC with ownership checks, Zod validation, NoSQL key stripping, Helmet, CORS and rate limits, an SSRF-free URL resolver, audit logs, 2FA, and LLM output validation. Each control has automated tests.

**Scalability?** The API is stateless (JWT), the AI service is separate, and adapters run in parallel. For scale-out, move the cache and rate-limiter to Redis, use Atlas sharding, and precompute embeddings.

**Limitations?** Demo data only until authorised feeds exist. ETA and fees are estimates. The labelled dataset is small. Integration runs and E2E tests are still pending (see PROJECT_STATUS.md).
