// Smart Bill Scanner service: OCR proxy, parsing, basket comparison, savings, health score,
// Cook vs Order and scan history.
//
// Privacy: images are held in memory only (multer memoryStorage → AI service → discarded), never
// written to disk or logged; OCR text is redacted before it reaches the browser; history stores only
// the structured, user-confirmed bill summary, and only when the user opts in.
import { env } from '../config/env.js';
import { ApiError, badRequest, notFound } from '../utils/http.js';
import { parseBill, redact, reconcile, EXTRA_KEYS, PLATFORMS } from '../algorithms/billParser.js';
import { billHealthScore } from '../algorithms/billScore.js';
import { querySimilarity } from '../algorithms/textMatch.js';
import { costRecipe, servingsPerOrderUnit, cookVsOrderMaths } from '../algorithms/recipes.js';
import { INGREDIENTS } from '../data/recipes.js';
import { searchDishes } from './aiClient.js';
import { loadMarket, makePriceOrder } from './groupService.js';
import { recipeIndex } from './recipeService.js';
import { knownVideos } from './youtubeService.js';
import { disclaimer, WIDEN_STEPS_KM } from './comparisonService.js';
import { BillScan } from '../models/billScan.js';

export const OFFICIAL_URLS = {
  swiggy: 'https://www.swiggy.com/',
  zomato: 'https://www.zomato.com/',
  eatclub: 'https://eatclub.in/',
  eatsure: 'https://www.eatsure.com/',
  toing: 'https://play.google.com/store/apps/details?id=in.swiggy.android.toing', // app-only; the UI swaps in the App Store link on Apple devices
};
// The bill parser only knows the apps; local restaurants on no app can still be the cheaper alternative.
const PLATFORM_NAME = { ...Object.fromEntries(Object.entries(PLATFORMS).map(([id, p]) => [id, p.name])), direct: 'Direct from restaurant' };

// Match thresholds on the hybrid (semantic + fuzzy) score from the AI service / JS fallback.
export const MATCH = Object.freeze({ exact: 0.85, similar: 0.65 });
const OPTIONS_SHOWN = 6;

/* ---------------- OCR ---------------- */

const MAGIC = [
  ['image/jpeg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['image/png', (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  ['image/webp', (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP'],
];
export function sniffImage(buf) {
  if (!buf || buf.length < 12) return null;
  return MAGIC.find(([, test]) => test(buf))?.[0] || null;
}

/** Send image bytes to the local AI service for OCR; return redacted rows only. */
export async function ocrImage(file) {
  const type = sniffImage(file?.buffer);
  if (!type) throw new ApiError(400, 'This file is not a JPG, PNG or WebP image (the content does not match an image format).', 'BAD_IMAGE');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60_000);
  let res;
  try {
    res = await fetch(`${env.AI_SERVICE_URL}/ocr/bill`, { method: 'POST', headers: { 'content-type': type, ...(env.AI_SHARED_SECRET ? { 'x-ai-secret': env.AI_SHARED_SECRET } : {}) }, body: file.buffer, signal: ctrl.signal });
  } catch (e) {
    throw new ApiError(503, e.name === 'AbortError' ? 'Reading the screenshot took too long. Try a smaller or cropped image, or enter the bill manually.' : 'The bill reader (MealScout AI service) is not reachable right now. You can enter the bill manually.', 'OCR_UNAVAILABLE');
  } finally {
    clearTimeout(timer);
    file.buffer = null; // drop our reference to the upload as soon as it has been sent
  }
  let body = null;
  try {
    body = await res.json();
  } catch {
    /* ignore */
  }
  if (res.status === 422 || res.status === 415 || res.status === 413) throw new ApiError(422, body?.detail || 'The image could not be read.', 'BAD_IMAGE');
  if (res.status === 503) throw new ApiError(503, 'The OCR engine is not installed on this server. You can enter the bill manually.', 'OCR_UNAVAILABLE');
  if (!res.ok || !body) throw new ApiError(502, 'The bill reader failed. Please try again or enter the bill manually.', 'OCR_FAILED');
  const rows = body.rows.map((r) => ({ text: redact(r.text), score: r.score, cells: r.cells.map((c) => ({ text: redact(c.text), score: c.score })) }));
  return {
    rows,
    ocr: { engine: body.engine, ms: body.ms, lineCount: body.lineCount, meanConfidence: body.meanConfidence, preprocessing: body.preprocessing, image: body.image, local: true },
  };
}

export function parseRows(rows) {
  const out = parseBill(rows);
  if (!rows.length) out.bill.notes.unshift('No text was found in the screenshot. Try a sharper, uncropped image or enter the bill manually.');
  return out;
}

/* ---------------- comparison ---------------- */

/** Portion written on the bill ("(Half)", "Full", "Medium", "8 pcs") → dataset portion labels it may match. */
export function statedPortion(name) {
  const n = String(name).toLowerCase();
  const pcs = /\b(\d{1,2})\s*(pcs?|pieces?)\b/.exec(n);
  if (pcs) return { label: `${pcs[1]} pcs`, allowed: [Number(pcs[1]) === 1 ? '1 pc' : `${pcs[1]} pcs`] };
  if (/\bhalf\b/.test(n)) return { label: 'half', allowed: ['half'] };
  if (/\bfull\b/.test(n)) return { label: 'full', allowed: ['regular'] };
  if (/\bmedium\b/.test(n)) return { label: 'medium', allowed: ['medium'] };
  if (/\blarge\b/.test(n)) return { label: 'large', allowed: ['large'] };
  if (/\b(small|regular)\b/.test(n)) return { label: 'regular', allowed: ['regular'] };
  return null;
}

const PROTEINS = { chicken: /\bchicken\b/, mutton: /\b(mutton|lamb|goat)\b/, fish: /\bfish\b/, prawn: /\b(prawns?|shrimps?)\b/, egg: /\b(egg|anda)\b/, paneer: /\bpaneer\b/, mushroom: /\bmushroom\b/ };
const proteinsIn = (name) => Object.keys(PROTEINS).filter((k) => PROTEINS[k].test(String(name).toLowerCase()));

async function matchItem(item, catalog, byId) {
  const all = await searchDishes(item.name, catalog, { topK: 12 });
  const portion = statedPortion(item.name);
  // A portion stated on the bill must match the dataset dish's portion (half ≠ full plate).
  // A protein named on the bill (mutton, chicken, paneer…) must also be in the dataset dish: never swap mutton for chicken.
  const wanted = proteinsIn(item.name);
  const proteinOk = (x) => !wanted.length || wanted.some((p) => proteinsIn(byId.get(x.id)?.canonicalName || '').includes(p));
  const res = all.filter((x) => (!portion || portion.allowed.includes(byId.get(x.id)?.portionSize || 'regular')) && proteinOk(x));
  const top = res[0];
  if (!top || top.score < MATCH.similar) {
    const sameProtein = all.filter(proteinOk);
    const anyPortion = portion && sameProtein[0] && sameProtein[0].score >= MATCH.similar ? byId.get(sameProtein[0].id) : null;
    const proteinMiss = wanted.length && !sameProtein.some((x) => x.score >= MATCH.similar);
    return { matchType: 'none', score: top?.score ?? 0, exact: [], similar: [], reason: proteinMiss ? `MealScout’s dataset has no ${wanted.join('/')} dish like this, so a different dish isn’t substituted.` : anyPortion ? `MealScout’s dataset has ${anyPortion.canonicalName} only as a ${anyPortion.portionSize || 'regular'} portion, not ${portion.label}, so it isn’t comparable.` : 'Not found in MealScout’s dataset.' };
  }
  const d0 = byId.get(top.id);
  const sameKind = (d) => d && d.foodType === d0.foodType && (d.portionSize || 'regular') === (d0.portionSize || 'regular') && !d.isCombo;
  const exact = top.score >= MATCH.exact ? res.filter((x) => x.score >= top.score - 0.02 && sameKind(byId.get(x.id))).map((x) => x.id) : [];
  const similar = res.filter((x) => x.score >= MATCH.similar && !exact.includes(x.id) && sameKind(byId.get(x.id)) && byId.get(x.id).category === d0.category).map((x) => x.id);
  return { matchType: exact.length ? 'exact' : 'similar', score: Math.round(top.score * 1000) / 1000, method: top.method, dish: { dishId: d0.dishId, name: d0.canonicalName, foodType: d0.foodType, portionSize: d0.portionSize, category: d0.category }, exact, similar: exact.length ? similar : [top.id, ...similar.filter((id) => id !== top.id)] };
}

/**
 * Price the WHOLE basket at every nearby restaurant that sells every item (exact dish, or a
 * similar dish of the same diet, portion and category), on every platform, through the existing
 * bill engine (fees, taxes, packaging, best eligible coupon). Never compares a basket to one dish.
 */
export async function compareBill({ bill, origin, user }) {
  const market = await loadMarket(origin);
  const catalog = market.catalog;
  const byId = new Map(catalog.map((d) => [d.dishId, d]));
  const items = bill.items.filter((i) => i.name && i.quantity > 0);
  if (!items.length) throw badRequest('Add at least one food item to compare.');
  const matches = [];
  for (const it of items) matches.push({ name: it.name, quantity: it.quantity, linePaise: it.linePaise ?? null, ...(await matchItem(it, catalog, byId)) });

  const unmatched = matches.filter((m) => m.matchType === 'none').map((m) => m.name);
  const priceOrder = makePriceOrder(market, (id) => byId.get(id)?.canonicalName || id, user);
  const options = [];
  let restaurantsCovering = 0;
  if (!unmatched.length) {
    for (const [rid, r] of market.restaurants) {
      const chosen = [];
      for (const m of matches) {
        const pick = (ids) => ids.map((id) => ({ id, info: r.dishes.get(id) })).filter((x) => x.info).sort((a, b) => a.info.minPaise - b.info.minPaise)[0];
        const ex = pick(m.exact);
        const sim = ex ? null : pick(m.similar);
        const c = ex || sim;
        if (!c) break;
        chosen.push({ dishId: c.id, quantity: m.quantity, exact: Boolean(ex), forItem: m.name });
      }
      if (chosen.length !== matches.length) continue;
      restaurantsCovering += 1;
      const sameRestaurant = bill.restaurantName ? querySimilarity(bill.restaurantName, r.name) >= 0.8 : false;
      for (const pid of market.platformIds) {
        const o = priceOrder(rid, pid, chosen.map(({ dishId, quantity }) => ({ dishId, quantity })));
        if (!o || o.unavailable) continue;
        options.push({
          restaurantId: rid,
          restaurantName: r.name,
          distanceKm: r.distanceKm,
          sameRestaurant,
          platformId: pid,
          platformName: PLATFORM_NAME[pid] || pid,
          matchType: chosen.every((c) => c.exact) ? 'exact' : 'similar',
          items: chosen.map((c) => ({ forItem: c.forItem, dishId: c.dishId, name: byId.get(c.dishId)?.canonicalName, quantity: c.quantity, exact: c.exact })),
          bill: o.bill,
          finalPaise: o.bill.finalPaise,
          complete: o.bill.complete,
          coupon: o.coupon?.code || null,
          etaMinutes: o.etaMinutes ?? null,
          rating: o.rating,
          dataType: o.dataType,
          url: OFFICIAL_URLS[pid] || null,
        });
      }
    }
  }
  options.sort((a, b) => a.finalPaise - b.finalPaise);
  let itemDeals = dealsPerItem(matches, market, priceOrder, byId);
  // A dish with no deal nearby, or only a similar one when the exact dish exists: look a little further
  // out for the nearest outlets selling it (same steps as Compare).
  const wants = (d, k) => d.matchType !== 'none' && (!d.deals.length || (!d.deals[0].exact && matches[k].exact.length > 0));
  let searchedKm = market.radiusKm;
  for (const km of WIDEN_STEPS_KM) {
    if (!itemDeals.some(wants)) break;
    searchedKm = km;
    const wide = await loadMarket(origin, km);
    const wider = dealsPerItem(matches, wide, makePriceOrder(wide, (id) => byId.get(id)?.canonicalName || id, user), byId);
    itemDeals = itemDeals.map((d, k) => (wants(d, k) && wider[k].deals.length && (!d.deals.length || wider[k].deals[0].exact) ? { ...wider[k], widened: true, radiusKm: km } : d));
  }
  itemDeals = itemDeals.map((d) => (d.radiusKm ? d : { ...d, widened: false, radiusKm: d.deals.length ? market.radiusKm : searchedKm }));
  const complete = options.filter((o) => o.complete);
  const bestExact = complete.find((o) => o.matchType === 'exact') || null;
  const bestSimilar = complete.find((o) => o.matchType === 'similar') || null;
  const best = bestExact || bestSimilar;

  const rec = reconcile(bill);
  const finalPaise = bill.finalPaise ?? null;
  let savings = null;
  if (best && finalPaise != null) {
    const s = finalPaise - best.finalPaise;
    savings = { savingsPaise: Math.max(0, s), savingsPct: s > 0 ? Math.round((s / finalPaise) * 1000) / 10 : 0, cheaper: s > 0, basis: best.matchType, alternative: best };
  }
  const additionalPaise = rec.additionalPaise;
  const health = billHealthScore({ finalPaise, subtotalPaise: rec.subtotalPaise, additionalPaise, discountPaise: bill.discountPaise ?? null, cheapestComparablePaise: best ? best.finalPaise : null });
  const cook = await cookSuggestions(matches, byId, finalPaise, rec.subtotalPaise);

  const notes = [];
  if (unmatched.length) {
    notes.push(`We couldn’t find a comparable ${unmatched.join(', ')} in MealScout’s dataset, so the whole order can’t be compared like for like. Edit the dish name or remove that item to compare the rest.`);
    for (const m of matches) if (m.matchType === 'none' && m.reason && !m.reason.startsWith('Not found')) notes.push(m.reason);
  }
  else if (!restaurantsCovering) notes.push(`No single nearby restaurant in the dataset sells every item on this bill, so there is no like-for-like basket to compare.${itemDeals.some((d) => d.deals.length) ? ' The cheapest place for each dish is shown below.' : ''}`);
  else if (!complete.length) notes.push('Matching restaurants were found, but their prices are incomplete, so no savings are claimed.');
  if (!bestExact && bestSimilar) notes.push('No restaurant sells exactly these dishes; the comparison uses similar dishes (same diet, portion and category).');
  if (finalPaise == null) notes.push('Your final amount is unknown, so savings cannot be calculated.');

  return {
    matches,
    options: options.slice(0, OPTIONS_SHOWN),
    optionsTotal: options.length,
    restaurantsCovering,
    itemDeals,
    itemDealsTotalPaise: itemDeals.length && itemDeals.every((d) => d.deals.length) ? itemDeals.reduce((s, d) => s + d.deals[0].finalPaise, 0) : null,
    best,
    bestExact,
    bestSimilar,
    savings,
    verdict: !best || finalPaise == null ? null : savings.cheaper ? 'cheaper_found' : 'best_deal',
    breakdown: breakdown(bill, rec),
    reconciliation: rec,
    health,
    cook,
    notes,
    labels: { uploaded: 'Your uploaded bill (real)', alternatives: env.DATA_MODE === 'demo' ? 'Alternative prices are simulated development data' : 'Alternative prices from MealScout’s dataset' },
    location: { label: origin.label || origin.locality || null },
    dataMode: env.DATA_MODE,
    disclaimer: disclaimer(),
  };
}

const DEALS_PER_ITEM = 3;

/**
 * For each matched bill item on its own: the cheapest nearby restaurant + platform selling the
 * same dish (or, if none sells it exactly, a similar dish), priced as a one-item order through the
 * bill engine (fees, taxes, packaging, best eligible coupon). This still works when no single
 * restaurant sells the whole basket. One deal per restaurant, so the list isn't one outlet repeated.
 */
function dealsPerItem(matches, market, priceOrder, byId) {
  return matches.map((m) => {
    const base = { forItem: m.name, quantity: m.quantity, linePaise: m.linePaise, matchType: m.matchType };
    if (m.matchType === 'none') return { ...base, deals: [], dealsTotal: 0 };
    const found = [];
    for (const [rid, r] of market.restaurants) {
      const exact = m.exact.filter((id) => r.dishes.has(id));
      const ids = exact.length ? exact : m.similar.filter((id) => r.dishes.has(id));
      let bestHere = null;
      for (const dishId of ids) {
        for (const pid of r.dishes.get(dishId).platforms) {
          const o = priceOrder(rid, pid, [{ dishId, quantity: m.quantity }]);
          if (!o || o.unavailable || !o.bill.complete) continue;
          if (bestHere && bestHere.finalPaise <= o.bill.finalPaise) continue;
          bestHere = {
            restaurantId: rid,
            restaurantName: r.name,
            distanceKm: r.distanceKm,
            platformId: pid,
            platformName: PLATFORM_NAME[pid] || pid,
            dishId,
            dishName: byId.get(dishId)?.canonicalName || dishId,
            exact: exact.length > 0,
            itemPaise: o.lines.reduce((s, l) => s + l.unitPricePaise * l.quantity, 0),
            finalPaise: o.bill.finalPaise,
            bill: o.bill,
            coupon: o.coupon?.code || null,
            etaMinutes: o.etaMinutes ?? null,
            rating: o.rating,
            dataType: o.dataType,
            url: OFFICIAL_URLS[pid] || null,
          };
        }
      }
      if (bestHere) found.push(bestHere);
    }
    // Same dish first; similar dishes only when no nearby restaurant sells the exact one.
    const pool = found.some((d) => d.exact) ? found.filter((d) => d.exact) : found;
    pool.sort((a, b) => a.finalPaise - b.finalPaise || a.distanceKm - b.distanceKm);
    return {
      ...base,
      deals: pool.slice(0, DEALS_PER_ITEM).map((d) => ({ ...d, itemSavingsPaise: m.linePaise != null ? m.linePaise - d.itemPaise : null })),
      dealsTotal: pool.length,
    };
  });
}

/** Doughnut segments: positive bill parts only (discount is reported separately). */
export function breakdown(bill, rec = reconcile(bill)) {
  const seg = [
    ['food', 'Food price', rec.subtotalPaise],
    ['delivery', 'Delivery', bill.deliveryPaise],
    ['platform', 'Platform fees', bill.platformFeePaise],
    ['packaging', 'Packaging', bill.packagingPaise],
    ['taxes', 'Taxes', bill.taxPaise],
    ['other', 'Other charges', bill.otherPaise],
  ].map(([id, label, paise]) => ({ id, label, paise: paise ?? null }));
  const gross = seg.reduce((s, x) => s + (x.paise || 0), 0);
  return {
    segments: seg.map((x) => ({ ...x, pctOfGross: x.paise != null && gross ? Math.round((x.paise / gross) * 1000) / 10 : null })),
    grossPaise: gross,
    discountPaise: bill.discountPaise ?? null,
    finalPaise: bill.finalPaise ?? null,
    additionalPaise: rec.additionalPaise,
    additionalPct: rec.additionalPct,
    unknown: seg.filter((x) => x.paise == null).map((x) => x.id),
  };
}

async function cookSuggestions(matches, byId, finalPaise, subtotalPaise) {
  const index = await recipeIndex();
  const byDish = new Map();
  for (const r of index.list) for (const d of r.dishIds) if (!byDish.has(d.dishId)) byDish.set(d.dishId, r);
  const out = [];
  for (const m of matches) {
    if (m.matchType === 'none') continue;
    const d = byId.get(m.dish.dishId);
    const recipe = byDish.get(m.dish.dishId);
    if (!recipe || !recipe.hasRecipe) continue;
    const servings = Math.max(1, Math.round(m.quantity * servingsPerOrderUnit(d.portionSize, d.category)));
    const home = costRecipe(recipe, INGREDIENTS, { servings, energy: { include: true, paisePerHour: 950 } });
    out.push({ forItem: m.name, quantity: m.quantity, recipeKey: recipe.key, recipeName: recipe.name, art: recipe.category, time: recipe.time, difficulty: recipe.difficulty, servings, homePaise: home.complete ? home.totalPaise : null, homeComplete: home.complete, missingPrices: home.missingPrices, itemPaise: m.linePaise, cheaperAtHome: home.complete && m.linePaise != null ? home.totalPaise < m.linePaise : null });
  }
  const videos = await knownVideos(out.map((c) => index.byKey.get(c.recipeKey)), 'any');
  for (const c of out) c.video = videos[c.recipeKey] || null;
  const allCovered = out.length === matches.length && out.every((c) => c.homePaise != null);
  const homeTotal = allCovered ? out.reduce((s, c) => s + c.homePaise, 0) : null;
  return {
    items: out,
    homeTotalPaise: homeTotal,
    vsFinal: homeTotal != null && finalPaise ? cookVsOrderMaths(finalPaise, homeTotal) : null,
    note: 'Homemade cost = estimated value of ingredients used (reference prices, not live) + cooking gas/power. Servings per portion are estimates.',
    subtotalPaise: subtotalPaise ?? null,
  };
}

/* ---------------- history (signed-in users, opt-in) ---------------- */

export async function saveScan(user, body) {
  const count = await BillScan.countDocuments({ userId: user._id });
  if (count >= 50) await BillScan.findOneAndDelete({ userId: user._id }, { sort: { createdAt: 1 } }); // keep the latest 50
  const doc = await BillScan.create({ userId: user._id, ...body });
  return { scan: doc.toJSON() };
}
export async function listScans(user) {
  return { scans: await BillScan.find({ userId: user._id }).sort({ createdAt: -1 }).limit(50).lean() };
}
export async function deleteScan(user, id) {
  const r = await BillScan.deleteOne({ _id: id, userId: user._id });
  if (!r.deletedCount) throw notFound('Scan not found');
  return { ok: true };
}
export async function clearScans(user) {
  const r = await BillScan.deleteMany({ userId: user._id });
  return { ok: true, deleted: r.deletedCount };
}

export const _test = { matchItem, EXTRA_KEYS };
