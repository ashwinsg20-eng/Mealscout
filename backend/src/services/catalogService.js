// In-memory dish catalogue (hundreds-to-thousands of dishes) used for fast search & matching.
import { Dish } from '../models/catalog.js';
import { syncCatalog } from './aiClient.js';

let dishes = [];
let byId = new Map();
let loadedAt = 0;
let signature = '';

// Fields the search, comparison and filters need; nutrition etc. is fetched per dish when a page needs it.
const FIELDS = 'dishId canonicalName normalizedName description category cuisine cuisineId section categories foodType portionSize isCombo isVegan isJain spiceLevel allergens aliases mainProtein regionalStates image imageUrl nutrition servingSizes dataType datasetTag updatedAt';

export async function loadCatalog({ syncAI = true } = {}) {
  const fresh = await Dish.find({ disabled: { $ne: true } }, FIELDS).lean();
  const sig = `${fresh.length}:${Math.max(0, ...fresh.map((d) => +new Date(d.updatedAt || 0)))}`;
  const changed = sig !== signature;
  dishes = fresh;
  byId = new Map(dishes.map((d) => [d.dishId, d]));
  loadedAt = Date.now();
  signature = sig;
  // re-sync the AI service whenever the catalogue changed (e.g. after a dataset import), not only on first load
  if ((syncAI || changed) && dishes.length) syncCatalog(dishes).catch(() => {});
  return dishes.length;
}

export async function getCatalog() {
  if (!dishes.length || Date.now() - loadedAt > 10 * 60_000) await loadCatalog({ syncAI: !dishes.length });
  return dishes;
}

/** Force a reload (admin data tools call this after changing dishes). */
export const reloadCatalog = () => loadCatalog({ syncAI: true });

export async function getDish(dishId) {
  if (!byId.size) await loadCatalog();
  return byId.get(dishId) || null;
}

export function categories() {
  const m = new Map();
  for (const d of dishes) m.set(d.category, (m.get(d.category) || 0) + 1);
  return [...m.entries()].map(([category, count]) => ({ category, count })).sort((a, b) => a.category.localeCompare(b.category));
}
