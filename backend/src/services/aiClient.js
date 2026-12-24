// Client for the Python AI service. Every call has a timeout and a deterministic JS fallback,
// so the platform keeps working (with reduced matching quality) when the AI service is down.
import { env } from '../config/env.js';
import { querySimilarity, normalise, hasNativeScript, nativeSimilarity, classifyPair } from '../algorithms/textMatch.js';

let lastHealth = { ok: false, checkedAt: 0, model: null };

async function call(path, body, { timeoutMs = env.AI_SERVICE_TIMEOUT_MS, method = 'POST' } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(env.AI_SERVICE_URL + path, {
      method,
      headers: { 'content-type': 'application/json', ...(env.AI_SHARED_SECRET ? { 'x-ai-secret': env.AI_SHARED_SECRET } : {}) },
      body: method === 'GET' ? undefined : JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const err = new Error(`AI service ${path} -> ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

export async function aiHealth(force = false) {
  if (!force && Date.now() - lastHealth.checkedAt < 30_000) return lastHealth;
  try {
    const h = await call('/health', null, { method: 'GET', timeoutMs: env.AI_HEALTH_TIMEOUT_MS });
    lastHealth = { ok: true, checkedAt: Date.now(), model: h.embedding_model, catalogSize: h.catalog_size, llm: h.llm_enabled };
  } catch {
    lastHealth = { ok: false, checkedAt: Date.now(), model: null };
  }
  return lastHealth;
}

/** The dish catalogue in the AI service's /catalog/sync shape (also served to it by GET /api/internal/ai-catalog). */
export const aiCatalogItems = (dishes) =>
  dishes.map((d) => ({
    id: d.dishId, name: d.canonicalName, category: String(d.category || '').slice(0, 40), cuisine: String(d.cuisine || '').slice(0, 60), food_type: d.foodType,
    portion: d.portionSize, is_combo: d.isCombo, description: String(d.description || '').slice(0, 500), aliases: aliasTexts(d),
  }));

let catalogSynced = false;
export async function syncCatalog(dishes) {
  try {
    const r = await call('/catalog/sync', { items: aiCatalogItems(dishes) }, { timeoutMs: 60_000 });
    catalogSynced = true;
    return r;
  } catch (e) {
    catalogSynced = false;
    return { ok: false, error: e.message };
  }
}

/**
 * Semantic + fuzzy search over the dish catalogue.
 * Returns [{ id, score, method }] sorted by score desc.
 */
export async function searchDishes(query, dishes, { topK = 25, ids } = {}) {
  if ((await aiHealth()).ok) {
    try {
      if (!catalogSynced) await syncCatalog(dishes);
      const body = { query, top_k: Math.min(300, topK), ...(ids ? { ids: [...ids].slice(0, 20000) } : {}) };
      let r;
      try {
        r = await call('/search', body);
      } catch (e) {
        if (e.status !== 409) throw e;
        // This AI service instance has no catalogue (restart, or a new serverless instance): resync and retry once.
        catalogSynced = false;
        await syncCatalog(dishes);
        r = await call('/search', body);
      }
      return r.results.map((x) => ({ id: x.id, score: x.score, fuzzy: x.fuzzy, semantic: x.semantic, method: r.method }));
    } catch (e) {
      if (e.status === 409) catalogSynced = false; // still without a catalogue; resync next time
    }
  }
  // Deterministic fallback (same rules as the AI service: aliases, native-script names)
  const allowed = ids ? new Set(ids) : null;
  const native = hasNativeScript(query);
  return dishes
    .filter((d) => !allowed || allowed.has(d.dishId))
    .map((d) => {
      const aliases = aliasTexts(d);
      const s = native
        ? Math.max(0, ...aliases.filter(hasNativeScript).map((a) => nativeSimilarity(query, a)))
        : Math.max(
            querySimilarity(query, d.canonicalName),
            groupScore(query, d.category, 0.92),
            groupScore(query, d.cuisine, 0.85),
            ...aliases.filter((a) => !hasNativeScript(a)).map((a) => querySimilarity(query, a) * 0.97),
          );
      return { id: d.dishId, score: Math.round(s * 1000) / 1000, method: 'fuzzy-js-fallback' };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

/** Classify candidate listings against a reference dish (hybrid in AI service, JS fallback). */
export async function matchCandidates(reference, candidates) {
  if ((await aiHealth()).ok && candidates.length) {
    try {
      const r = await call('/match', { reference, candidates });
      return r.matches;
    } catch {
      /* fall through */
    }
  }
  return candidates.map((c) => ({ id: c.id, ...classifyPair(reference, c) }));
}

export async function parseQuery(text) {
  if ((await aiHealth()).ok) {
    try {
      return await call('/parse-query', { text });
    } catch {
      /* fall back */
    }
  }
  return null;
}

export async function explain(facts) {
  if ((await aiHealth()).ok) {
    try {
      return await call('/explain', { facts });
    } catch {
      /* fall back */
    }
  }
  return null;
}

// A category/cuisine word alone ("biryani") matches the whole group; a more specific query
// ("chicken biryani") that only shares the group word stays below the 0.78 primary-match threshold
// so e.g. Veg Dum Biryani is offered as an alternative, never as a direct match.
function groupScore(query, group, weight) {
  if (!group) return 0;
  const s = querySimilarity(query, group) * weight;
  return normalise(query) === normalise(group) ? s : Math.min(s, 0.77);
}

/** Alias strings for a dish (English names, Hinglish spellings, native-script names). */
export function aliasTexts(d) {
  return [...new Set((d.aliases || []).map((a) => (typeof a === 'string' ? a : a.text)).filter(Boolean))].slice(0, 60);
}
