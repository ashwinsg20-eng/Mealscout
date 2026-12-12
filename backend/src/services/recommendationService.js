// Content-based personalisation (no collaborative filtering is claimed).
// Profile vector = preferred cuisines/categories (explicit preferences + recent searches + favourites).
// Item score = 0.45 * profile match + 0.30 * value (price/rating/ETA) + 0.25 * popularity (rating / 5).
import { SearchHistory, Favorite } from '../models/activity.js';
import { getCatalog } from './catalogService.js';
import { nearbyDeals } from './comparisonService.js';

export async function recommend({ origin, user, limit = 12 }) {
  const catalog = await getCatalog();
  const byId = new Map(catalog.map((d) => [d.dishId, d]));
  const weights = new Map(); // category/cuisine -> weight
  const bump = (k, w) => k && weights.set(k.toLowerCase(), (weights.get(k.toLowerCase()) || 0) + w);
  let reasonsBase = 'Popular nearby';
  const prefs = user?.preferences;
  if (user && prefs?.personalization !== false) {
    for (const c of prefs.cuisines || []) bump(c, 3);
    const [hist, favs] = await Promise.all([
      SearchHistory.find({ userId: user._id }).sort({ createdAt: -1 }).limit(30).lean(),
      Favorite.find({ userId: user._id, type: 'dish' }).limit(30).lean(),
    ]);
    for (const h of hist) {
      const d = h.dishId && byId.get(h.dishId);
      if (d) {
        bump(d.category, 1);
        bump(d.cuisine, 0.5);
      } else if (h.query) bump(h.query, 0.5);
    }
    for (const f of favs) {
      const d = byId.get(f.refId);
      if (d) {
        bump(d.category, 2);
        bump(d.cuisine, 1);
      }
    }
    reasonsBase = 'Matches your tastes';
  }
  const diet = prefs?.diet && prefs.diet !== 'any' ? prefs.diet : null;
  const budget = prefs?.budgetPerMealPaise || null;
  const { deals, dataMode, disclaimer } = await nearbyDeals({ origin, diet, budgetPaise: budget, user, limit: 200 });
  const maxW = Math.max(1, ...weights.values());
  const prices = deals.map((d) => d.finalPaise);
  const [minP, maxP] = [Math.min(...prices), Math.max(...prices)];
  const scored = deals.map((d) => {
    const dish = byId.get(d.dishId);
    const profile = ((weights.get(dish?.category) || 0) + (weights.get(dish?.cuisine?.toLowerCase()) || 0)) / (2 * maxW);
    const value = 0.5 * (maxP === minP ? 1 : (maxP - d.finalPaise) / (maxP - minP)) + 0.25 * ((d.rating ?? 3) - 3) / 2 + 0.25 * Math.max(0, (60 - (d.etaMinutes ?? 60)) / 40);
    const popularity = (d.rating ?? 3) / 5;
    const score = 0.45 * profile + 0.3 * value + 0.25 * popularity;
    const reasons = [];
    if (profile > 0) reasons.push(`${reasonsBase}: ${dish.category}`);
    if (budget && d.finalPaise <= budget) reasons.push('within your budget');
    if ((d.rating ?? 0) >= 4.3) reasons.push('highly rated');
    if (!reasons.length) reasons.push('Good value nearby');
    return { ...d, score: Math.round(score * 1000) / 1000, reasons };
  });
  // diversity: max 2 per category
  const perCat = new Map();
  const out = [];
  for (const s of scored.sort((a, b) => b.score - a.score)) {
    const c = s.category || 'other';
    if ((perCat.get(c) || 0) >= 2) continue;
    perCat.set(c, (perCat.get(c) || 0) + 1);
    out.push(s);
    if (out.length >= limit) break;
  }
  return { recommendations: out, personalized: Boolean(user && prefs?.personalization !== false), method: 'content-based', dataMode, disclaimer };
}
