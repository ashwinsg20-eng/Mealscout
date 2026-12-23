// Cook It Yourself: recipe cards, details, homemade cost, Cook vs Order and the AI Kitchen
// Assistant. Recipes come from src/data/recipes.js, mapped onto the live dish catalogue so every
// unique dataset dish gets exactly one card.
import { RECIPES, INGREDIENTS, KITCHEN_CHIPS, ENERGY_DEFAULT_PAISE_PER_HOUR } from '../data/recipes.js';
import { recipeSteps } from '../data/recipeSteps.js';
import { buildRecipeIndex, filterRecipes, costRecipe, cookVsOrderMaths, servingsPerOrderUnit, matchKitchen, resolveIngredientWords, KITCHEN_WEIGHTS, QUICK_MAX_MIN } from '../algorithms/recipes.js';
import { getCatalog } from './catalogService.js';
import { compareDish, disclaimer } from './comparisonService.js';
import { knownVideos, resolveVideo, apiStatus, VIDEO_WEIGHTS } from './youtubeService.js';
import { notFound } from '../utils/http.js';
import { env } from '../config/env.js';

let cache = { index: null, builtAt: 0, catalogSize: -1 };
export async function recipeIndex() {
  const dishes = await getCatalog();
  if (!cache.index || cache.catalogSize !== dishes.length || Date.now() - cache.builtAt > 10 * 60_000) {
    cache = { index: buildRecipeIndex({ recipes: RECIPES, ingredients: INGREDIENTS, dishes }), builtAt: Date.now(), catalogSize: dishes.length };
  }
  return cache.index;
}
async function getRecipeOr404(key) {
  const r = (await recipeIndex()).byKey.get(key);
  if (!r) throw notFound('Recipe not found');
  return r;
}

const ART = new Set(['biryani', 'pizza', 'burgers', 'momos', 'south indian', 'rolls', 'thali', 'desserts', 'beverages', 'chinese', 'sandwiches', 'snacks', 'fast food', 'healthy food', 'north indian', 'breakfast']);
function card(r, video) {
  const online = r.dishIds.filter((d) => !d.isCombo);
  return {
    key: r.key,
    name: r.name,
    cuisine: r.cuisine,
    category: r.category,
    art: ART.has(r.category) ? r.category : r.category === 'pasta' ? 'fast food' : 'thali',
    diet: r.diet,
    vegan: r.vegan,
    jain: r.jain,
    allergens: r.allergens,
    time: r.time,
    difficulty: r.difficulty,
    meal: r.meal || [],
    tags: r.tags,
    hasRecipe: r.hasRecipe,
    home: Boolean(r.home),
    orderable: online.length > 0,
    video,
  };
}

export async function listRecipes({ q = '', diet, tag, category, lang = 'any', page = 1, limit = 12 }) {
  const index = await recipeIndex();
  const all = filterRecipes(index.list, { q, diet, tag, category }, INGREDIENTS);
  const start = (page - 1) * limit;
  const slice = all.slice(start, start + limit);
  const videos = await knownVideos(slice, lang);
  const categories = [...new Map(index.list.map((r) => [r.category, { category: r.category, art: card(r).art }])).values()];
  return {
    recipes: slice.map((r) => card(r, videos[r.key])),
    total: all.length,
    page,
    limit,
    hasMore: start + limit < all.length,
    categories,
    youtube: apiStatus(),
    notes: {
      diet: 'Vegetarian / non-vegetarian / egg, vegan and Jain labels are derived from each recipe’s own ingredient list. Vegan and Jain filters include a recipe only when every ingredient is confirmed (store bread, sauces and spice mixes can vary).',
      quick: `Quick = ${QUICK_MAX_MIN} minutes or less of active cooking (soaking, fermenting and freezing excluded).`,
    },
  };
}

function ingredientView(id) {
  const i = INGREDIENTS[id];
  return { id, name: i.name, unit: i.unit, packQty: i.packQty, packPricePaise: i.packPricePaise, priceSource: i.packPricePaise == null ? 'missing' : 'estimate', allergens: i.allergens, pantry: i.flags.includes('P') };
}

export async function getRecipe(key, { lang = 'any' } = {}) {
  const r = await getRecipeOr404(key);
  const videos = await knownVideos([r], lang);
  return {
    recipe: {
      ...card(r, videos[r.key]),
      aliases: r.aliases,
      regional: r.regional,
      note: r.note || null,
      method: recipeSteps(r.key),
      ingredients: r.ings.map(([id, perServing]) => ({ ...ingredientView(id), perServing })),
      dataset: r.dishIds.map((d) => ({ dishId: d.dishId, name: d.name, portionSize: d.portionSize, isCombo: d.isCombo })),
    },
    energyDefaultPaisePerHour: ENERGY_DEFAULT_PAISE_PER_HOUR,
    priceNote: 'Ingredient prices are MealScout reference estimates (typical Indian retail, Dec 2026), not live grocery prices. Edit any price to match your shop.',
  };
}

export async function recipeVideo(key, lang = 'any') {
  const r = await getRecipeOr404(key);
  return { key, lang, video: await resolveVideo(r, lang), youtube: apiStatus() };
}

export async function homemadeCost(key, body) {
  const r = await getRecipeOr404(key);
  if (!r.hasRecipe) throw notFound('No ingredient list for this dish yet');
  return { key, ...costRecipe(r, INGREDIENTS, normaliseCostInput(body)) };
}

function normaliseCostInput(b = {}) {
  return {
    servings: b.servings ?? 2,
    prices: b.prices || {},
    have: b.have || [],
    extraPaise: b.extraPaise || 0,
    energy: { include: b.includeEnergy !== false, paisePerHour: b.energyPaisePerHour ?? ENERGY_DEFAULT_PAISE_PER_HOUR },
  };
}

/**
 * Cook vs Order for the SAME number of servings. Online side: every dataset variant of this dish
 * (combos excluded), quantity = ⌈servings ÷ servings-per-unit⌉, full final bill from the existing
 * comparison engine; the cheapest complete, available option wins. Nothing is priced where no
 * platform lists the dish.
 */
export async function cookVsOrder(key, body, { origin, radiusKm, user }) {
  const r = await getRecipeOr404(key);
  if (!r.hasRecipe) throw notFound('No ingredient list for this dish yet');
  const input = normaliseCostInput(body);
  const home = costRecipe(r, INGREDIENTS, input);
  const variants = r.dishIds.filter((d) => !d.isCombo);
  let best = null;
  const checked = [];
  for (const v of variants) {
    const per = servingsPerOrderUnit(v.portionSize, r.category);
    const quantity = Math.min(50, Math.max(1, Math.ceil(input.servings / per - 1e-9)));
    const cmp = await compareDish({ dishId: v.dishId, origin, ...(radiusKm ? { radiusKm } : {}), quantity, user, includeAlternatives: false, widen: false });
    const options = cmp.ranked.filter((o) => o.available && o.complete);
    const cheapest = options.sort((a, b) => a.finalPaise - b.finalPaise)[0];
    checked.push({ dishId: v.dishId, name: v.name, quantity, servingsPerUnit: per, options: options.length });
    if (cheapest && (!best || cheapest.finalPaise < best.option.finalPaise)) best = { option: cheapest, variant: v, quantity, per };
  }
  let online = null;
  if (best) {
    const o = best.option;
    const b = o.bill;
    online = {
      dishId: best.variant.dishId,
      dishName: best.variant.name,
      platformId: o.platformId,
      restaurantName: o.restaurantName,
      outletName: o.outletName,
      quantity: best.quantity,
      servingsPerUnit: best.per,
      servingsCovered: +(best.quantity * best.per).toFixed(2),
      foodPaise: b.subtotalPaise,
      deliveryPaise: b.deliveryPaise,
      platformFeePaise: b.platformFeePaise,
      packagingPaise: b.packagingPaise,
      taxPaise: b.taxPaise,
      smallOrderFeePaise: b.smallOrderFeePaise,
      otherChargesPaise: b.otherChargesPaise,
      discountPaise: b.discountPaise,
      coupon: o.bestCoupon?.code || null,
      finalPaise: o.finalPaise,
      etaMinutes: o.etaMinutes,
      dataType: o.dataType,
      orderUrl: o.orderUrl || null,
    };
  }
  const comparable = Boolean(online) && home.complete;
  const maths = online ? cookVsOrderMaths(online.finalPaise, home.totalPaise) : null;
  const notes = [];
  if (!variants.length) notes.push(r.home ? 'This is a home recipe: no restaurant on MealScout lists it, so there is no online price to compare.' : 'Only a combo of this dish is listed online, so a like-for-like comparison is not possible.');
  else if (!online) notes.push('No platform near this location lists this dish right now, so no online price is shown.');
  if (online && online.servingsCovered > input.servings) notes.push(`Online portions are sold whole: ${online.quantity} × ${online.dishName} covers about ${online.servingsCovered} servings for your ${input.servings}.`);
  if (!home.complete) notes.push(`Add a price for ${home.missingPrices.join(', ')} to complete the homemade cost; savings are not calculated until then.`);
  notes.push('Online servings per portion are estimates from the portion label.');
  return {
    key,
    name: r.name,
    servings: input.servings,
    time: r.time,
    home,
    online,
    comparable,
    savingsPaise: comparable ? maths.savingsPaise : null,
    savingsPct: comparable ? maths.savingsPct : null,
    cheaper: comparable ? maths.cheaper : null,
    checked,
    notes,
    labels: { home: 'Estimated ingredient cost (reference prices, not live)', online: env.DATA_MODE === 'demo' ? 'Simulated delivery price (development data)' : 'Platform price' },
    disclaimer: disclaimer(),
  };
}

export async function ingredientCatalog() {
  return {
    ingredients: Object.keys(INGREDIENTS).map(ingredientView),
    chips: KITCHEN_CHIPS.map(([label, ids]) => ({ label, ids })),
  };
}

export async function recommend(body) {
  const index = await recipeIndex();
  const resolved = resolveIngredientWords([...(body.ingredients || [])], INGREDIENTS, KITCHEN_CHIPS);
  const ids = [...new Set([...resolved.ids, ...(body.ingredientIds || []).filter((id) => INGREDIENTS[id])])];
  const m = matchKitchen(index, INGREDIENTS, { have: ids, diet: body.diet || 'any', maxTime: body.maxTime || null, servings: body.servings || 2, cuisine: body.cuisine || '', budgetPaise: body.budgetPaise ?? null, allergies: body.allergies || '', pantry: body.pantry !== false });
  const recipes = m.results.map((x) => ({ ...x, recipe: card(index.byKey.get(x.key)) }));
  const videos = await knownVideos(recipes.map((x) => index.byKey.get(x.key)), body.lang || 'any');
  for (const x of recipes) x.recipe.video = videos[x.key];
  const haveNames = ids.filter((id) => !INGREDIENTS[id].flags.includes('P')).map((id) => INGREDIENTS[id].name.toLowerCase());
  const top = recipes.slice(0, 3).map((x) => x.recipe.name);
  const list = (a) => (a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
  const summary = !ids.length ? 'Add a few ingredients you have at home.' : top.length ? `You have ${list(haveNames.slice(0, 4))}. You could prepare ${list(top)}.` : 'No recipe in MealScout’s recipe database matches these ingredients and filters yet.';
  return {
    summary,
    recognised: ids.map((id) => ({ id, name: INGREDIENTS[id].name })),
    unrecognised: resolved.unknown,
    recipes,
    excluded: m.excluded,
    allergyTags: m.allergyTags,
    method: { weights: KITCHEN_WEIGHTS, formula: 'score = 0.6·coverage + 0.15·timeFit + 0.15·costFit + 0.1·cuisineFit; coverage weights each non-pantry ingredient by 1 + 3 × its share of the recipe cost' },
    allergyNote: m.allergyTags.length || (body.allergies || '').trim() ? 'Recipes containing the listed allergens were removed using MealScout’s ingredient lists. Packaged ingredients can still contain traces: always check labels.' : null,
  };
}

export const youtubeWeights = VIDEO_WEIGHTS;
