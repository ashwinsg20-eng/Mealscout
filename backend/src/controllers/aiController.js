import { getCatalog, getDish } from '../services/catalogService.js';
import { searchDishes, matchCandidates, aiHealth } from '../services/aiClient.js';
import { chat as assistantChat } from '../services/assistantService.js';
import { findAlternatives, userContext, compareDish } from '../services/comparisonService.js';
import { resolveLocation, nearbyRestaurants } from '../services/locationService.js';
import { notFound } from '../utils/http.js';

export async function aiSearch(req, res) {
  const catalog = await getCatalog();
  const byId = new Map(catalog.map((d) => [d.dishId, d]));
  const results = await searchDishes(req.body.query, catalog, { topK: req.body.topK });
  res.json({ results: results.map((r) => ({ ...r, name: byId.get(r.id)?.canonicalName, category: byId.get(r.id)?.category, foodType: byId.get(r.id)?.foodType })), ai: await aiHealth() });
}

export async function aiMatch(req, res) {
  const d = await getDish(req.body.dishId);
  if (!d) throw notFound('Dish not found');
  const ref = { name: d.canonicalName, foodType: d.foodType, portionSize: d.portionSize, isCombo: d.isCombo, category: d.category, dishId: d.dishId };
  res.json({ reference: ref, matches: await matchCandidates(ref, req.body.candidates.map((c) => ({ ...c, category: d.category }))) });
}

export async function aiExplain(req, res) {
  // Never trusts client-supplied numbers: the comparison is recomputed server-side, then explained.
  const origin = await resolveLocation(req.body.location || {});
  const c = await compareDish({ dishId: String(req.body.dishId || ''), restaurantId: req.body.restaurantId, origin, quantity: Number(req.body.quantity) || 1, user: req.user, includeAlternatives: false });
  res.json({ explanation: c.explanation, summary: c.summary });
}

export async function aiChat(req, res) {
  res.json(await assistantChat({ message: req.body.message, location: req.body.location, user: req.user }));
}

export async function aiAlternatives(req, res) {
  const d = await getDish(String(req.body.dishId || ''));
  if (!d) throw notFound('Dish not found');
  const origin = await resolveLocation(req.body.location || {});
  const nearby = await nearbyRestaurants(origin, 7);
  res.json({ reference: d.canonicalName, alternatives: await findAlternatives(d, nearby, { userCtx: userContext(req.user), exclude: d.dishId, limit: 8 }) });
}
