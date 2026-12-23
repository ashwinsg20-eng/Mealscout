// Tools the AI assistant can call. Each one is a thin, read-only wrapper over an existing MealScout service, so the
// model only ever sees data from MealScout's own database and never queries anything directly. Every input is
// validated with zod before use (the model's tool input is untrusted), and results are compact JSON.
import { z } from 'zod';
import { env } from '../../config/env.js';
import { nearbyDeals, compareDish } from '../comparisonService.js';
import { searchDishes } from '../aiClient.js';
import { getCatalog } from '../catalogService.js';
import { resolveLocation } from '../locationService.js';
import { listRecipes, getRecipe, homemadeCost, cookVsOrder, recommend } from '../recipeService.js';
import { recipeSteps } from '../../data/recipeSteps.js';
import { Coupon } from '../../models/catalog.js';
import { adapters } from '../../integrations/index.js';
import { MOOD_IDS } from '../../algorithms/moods.js';

const PLATFORM_IDS = ['swiggy', 'zomato', 'eatclub', 'eatsure', 'toing', 'direct'];
const PLATFORM_NAMES = { swiggy: 'Swiggy', zomato: 'Zomato', eatclub: 'EatClub', eatsure: 'EatSure', toing: 'Toing', direct: 'Direct from restaurant' };
const PLATFORM_HOSTS = { swiggy: 'swiggy.com', zomato: 'zomato.com', eatclub: 'eatclub.in', eatsure: 'eatsure.com', toing: 'toing.in' };
const rupees = (paise) => (paise == null ? null : Math.round(paise) / 100);

/** A link is passed on only when it is https and on that platform's own domain. */
export function safeOrderUrl(url, platformId) {
  if (!url) return null;
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    const want = PLATFORM_HOSTS[platformId];
    return u.protocol === 'https:' && want && (host === want || host.endsWith('.' + want)) ? u.href : null;
  } catch {
    return null;
  }
}

/** Where the data came from, in words the model can repeat to the user. */
const sourceLabel = (dataType) =>
  ({ live: 'live platform data', licensed: 'licensed data', curated: 'curated observation', user_provided: 'user-provided', simulated: 'simulated sample data (not real)' })[dataType] || 'MealScout data';

/** Card shown under the assistant's reply (built only from database rows). */
function foodCard(d) {
  return {
    kind: 'food',
    listingId: d.listingId,
    dishId: d.dishId,
    restaurantId: d.restaurantId,
    dishName: d.dishName,
    restaurantName: d.outletName || d.restaurantName,
    platformId: d.platformId,
    finalPaise: d.finalPaise,
    rating: d.rating ?? null,
    etaMinutes: d.etaMinutes ?? null,
    foodType: d.foodType || null,
    coupon: d.coupon || null,
    couponSavesPaise: d.savingsPaise || 0,
    orderUrl: safeOrderUrl(d.orderUrl, d.platformId),
    collectedAt: d.collectedAt || null,
    dataType: d.dataType || null,
    estimated: d.complete === false,
  };
}

/** The model-facing view of a food result: short keys, rupees, provenance. */
function foodFact(d, i) {
  return {
    ref: i + 1,
    dish: d.dishName,
    restaurant: d.outletName || d.restaurantName,
    locality: d.locality || undefined,
    platform: PLATFORM_NAMES[d.platformId] || d.platformId,
    final_price_rupees: rupees(d.finalPaise),
    price_is_estimate: d.complete === false || undefined,
    quantity: d.quantity > 1 ? d.quantity : undefined,
    rating: d.rating ?? 'not rated',
    delivery_minutes_estimate: d.etaMinutes ?? undefined,
    food_type: d.foodType || undefined,
    distance_km: d.distanceKm ?? undefined,
    best_coupon: d.coupon ? { code: d.coupon, saves_rupees: rupees(d.savingsPaise) } : undefined,
    cheaper_than_dearest_app_by_rupees: d.savingsVsDearestPaise ? rupees(d.savingsVsDearestPaise) : undefined,
    source: sourceLabel(d.dataType),
    price_collected: d.collectedAt ? new Date(d.collectedAt).toISOString().slice(0, 10) : undefined,
  };
}

const NO_LOCATION = { error: 'no_location', message: 'The user has not set a delivery location in MealScout. Ask them to set it with the location button at the top of the page (or tell you their area), then try again.' };

async function originFrom(ctx, area) {
  if (area) {
    try {
      return await resolveLocation({ locality: area });
    } catch {
      return null;
    }
  }
  if (ctx.origin !== undefined) return ctx.origin;
  try {
    ctx.origin = ctx.location && (ctx.location.lat != null || ctx.location.locality || ctx.location.pin) ? await resolveLocation(ctx.location) : null;
  } catch {
    ctx.origin = null;
  }
  return ctx.origin;
}

// ------------------------------------------------------------------------------------------------ definitions
const area = z.string().trim().min(2).max(80).optional();
const searchFoodInput = z.object({
  area,
  query: z.string().trim().max(80).optional(),
  category: z.string().trim().toLowerCase().max(40).optional(),
  diet: z.enum(['veg', 'non-veg', 'egg', 'any']).optional(),
  max_price_rupees: z.number().positive().max(20000).optional(),
  mood: z.enum(MOOD_IDS).optional(),
  sort: z.enum(['price', 'rating', 'fastest', 'value']).optional(),
  free_delivery: z.boolean().optional(),
  meal_for_two: z.boolean().optional(),
  limit: z.number().int().min(1).max(8).optional(),
});
const compareInput = z.object({ area, dish: z.string().trim().min(2).max(80), quantity: z.number().int().min(1).max(10).optional() });
const offersInput = z.object({ platform: z.enum(PLATFORM_IDS).optional(), payment_method: z.string().trim().max(30).optional() });
const recipesInput = z.object({
  query: z.string().trim().max(80).optional(),
  ingredients: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  diet: z.enum(['veg', 'non-veg', 'egg', 'vegan', 'jain', 'any']).optional(),
  max_minutes: z.number().int().min(5).max(240).optional(),
});
const recipeInput = z.object({ area, recipe: z.string().trim().min(2).max(80), servings: z.number().int().min(1).max(20).optional() });

export const TOOL_DEFINITIONS = [
  {
    name: 'search_food',
    description:
      "Find dishes the user can order near their selected delivery location, from MealScout's price database across Swiggy, Zomato, EatClub, EatSure and Toing. Each result has the full payable price (item + delivery + fees + taxes − best eligible coupon), rating, delivery estimate, best coupon and data source. Use it for any request to find, suggest or recommend food to order, for budgets ('under 200'), diets, moods and cravings. Returns an empty list when MealScout has no matching data: then say so, never make results up.",
    input_schema: {
      type: 'object',
      properties: {
        area: { type: 'string', description: 'Only when the user names a place in the chat: that locality or city, in English. Otherwise omit it and their saved location is used.' },
        query: { type: 'string', description: 'Dish or food words in English, e.g. "chicken biryani", "paneer", "dosa". Translate Hindi/Hinglish to English dish names. Only real food names: for words like healthy, dinner, cheap or tasty leave this out and use mood, category or sort. Omit for a general browse.' },
        category: { type: 'string', description: 'Optional category: biryani, pizza, burgers, chinese, north indian, south indian, rolls, desserts, thali, momos, sandwiches, snacks, beverages, healthy food, breakfast, fast food.' },
        diet: { type: 'string', enum: ['veg', 'non-veg', 'egg', 'any'] },
        max_price_rupees: { type: 'number', description: 'Upper limit for the full payable price in rupees.' },
        mood: { type: 'string', enum: MOOD_IDS, description: 'Use for vague cravings: spicy, healthy, sweet, quick, hungry.' },
        sort: { type: 'string', enum: ['price', 'rating', 'fastest', 'value'], description: 'price = cheapest first (default when a budget or "cheap" is mentioned), value = rating per rupee.' },
        free_delivery: { type: 'boolean' },
        meal_for_two: { type: 'boolean' },
        limit: { type: 'integer', minimum: 1, maximum: 8, description: 'How many results (default 5).' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'compare_dish_prices',
    description:
      'Compare one specific dish across all delivery apps near the user: the full payable price on each app at each restaurant, which app is cheapest, fastest and best rated, and the biggest price gap. Use for "where is X cheapest", "compare Swiggy and Zomato for X", or "why is X dearer on one app".',
    input_schema: {
      type: 'object',
      properties: { area: { type: 'string', description: 'Only when the user names a place in the chat: that locality or city, in English. Otherwise omit it and their saved location is used.' }, dish: { type: 'string', description: 'Dish name in English, e.g. "chicken biryani".' }, quantity: { type: 'integer', minimum: 1, maximum: 10 } },
      required: ['dish'],
      additionalProperties: false,
    },
  },
  {
    name: 'find_offers',
    description: "List currently active coupon codes and payment offers (cards, UPI, wallets) stored in MealScout, with their conditions. Cashback offers are credited after the order and are not a price reduction. Never invent codes: only codes returned here exist.",
    input_schema: {
      type: 'object',
      properties: { platform: { type: 'string', enum: PLATFORM_IDS }, payment_method: { type: 'string', description: 'Optional filter, e.g. "upi", "card", "wallet".' } },
      additionalProperties: false,
    },
  },
  {
    name: 'find_recipes',
    description:
      "Search MealScout's home recipe collection. Give `ingredients` when the user lists what they have at home (best matches first, with what is missing); otherwise give `query` (dish, cuisine or style such as \"healthy\" or \"quick\"). Returns recipe names, time, diet and cost hints.",
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        ingredients: { type: 'array', items: { type: 'string' }, description: 'Ingredients the user has, in English, e.g. ["potato", "onion", "rice"].' },
        diet: { type: 'string', enum: ['veg', 'non-veg', 'egg', 'vegan', 'jain', 'any'] },
        max_minutes: { type: 'integer', minimum: 5, maximum: 240 },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_recipe',
    description: 'Full recipe from MealScout: ingredients with quantities for the requested servings, step-by-step method, total time and the estimated ingredient cost (reference prices, not live).',
    input_schema: {
      type: 'object',
      properties: { recipe: { type: 'string', description: 'Recipe key or name from find_recipes, e.g. "poha".' }, servings: { type: 'integer', minimum: 1, maximum: 20 } },
      required: ['recipe'],
      additionalProperties: false,
    },
  },
  {
    name: 'cook_vs_order',
    description: 'Compare the estimated cost of cooking a dish at home with the cheapest delivery price near the user for the same number of servings.',
    input_schema: {
      type: 'object',
      properties: { area: { type: 'string', description: 'Only when the user names a place in the chat: that locality or city, in English. Otherwise omit it and their saved location is used.' }, recipe: { type: 'string', description: 'Dish or recipe name, e.g. "pizza".' }, servings: { type: 'integer', minimum: 1, maximum: 20 } },
      required: ['recipe'],
      additionalProperties: false,
    },
  },
];

export const TOOL_STATUS = {
  search_food: 'Searching food near you',
  compare_dish_prices: 'Comparing prices across apps',
  find_offers: 'Checking coupons and offers',
  find_recipes: 'Looking through recipes',
  get_recipe: 'Opening the recipe',
  cook_vs_order: 'Working out cook vs order',
};

// ------------------------------------------------------------------------------------------------ implementations
async function searchFood(input, ctx) {
  const origin = await originFrom(ctx, input.area);
  if (!origin && input.area) return { result: { error: 'area_not_found', message: `MealScout does not know the area "${input.area}". Ask for a nearby locality, city or PIN code, or suggest the location button.` } };
  if (!origin) return { result: NO_LOCATION };
  const catalog = await getCatalog();
  const category = input.category && catalog.some((d) => d.category === input.category) ? input.category : undefined;
  const r = await nearbyDeals({
    origin,
    q: input.query || undefined,
    category,
    diet: input.diet && input.diet !== 'any' ? input.diet : undefined,
    budgetPaise: input.max_price_rupees ? Math.round(input.max_price_rupees * 100) : undefined,
    mood: input.mood,
    sort: input.sort || (input.max_price_rupees ? 'price' : 'value'),
    freeDelivery: input.free_delivery || undefined,
    mealForTwo: input.meal_for_two || undefined,
    limit: input.limit || 5,
    user: ctx.user,
  });
  const deals = r.deals;
  return {
    result: {
      location: origin.label,
      allergens: 'unknown: MealScout has no allergen data for restaurant dishes',
      results: deals.map(foodFact),
      ...(deals.length ? {} : { note: r.coverage?.available === false ? r.coverage.message : 'No listing in MealScout matches this near the user right now.' }),
    },
    cards: deals.map(foodCard),
  };
}

async function compareDishPrices(input, ctx) {
  const origin = await originFrom(ctx, input.area);
  if (!origin && input.area) return { result: { error: 'area_not_found', message: `MealScout does not know the area "${input.area}". Ask for a nearby locality, city or PIN code, or suggest the location button.` } };
  if (!origin) return { result: NO_LOCATION };
  const catalog = await getCatalog();
  const top = (await searchDishes(input.dish, catalog, { topK: 3 }))[0];
  if (!top || top.score < 0.7) return { result: { error: 'dish_not_found', message: `MealScout's dish catalogue has nothing that matches "${input.dish}".` } };
  const c = await compareDish({ dishId: top.id, origin, quantity: input.quantity || 1, user: ctx.user, includeAlternatives: false });
  const ranked = c.ranked.filter((o) => o.available !== false).slice(0, 8);
  const byPlatform = {};
  for (const o of c.ranked) {
    if (o.available === false) continue;
    const p = PLATFORM_NAMES[o.platformId] || o.platformId;
    if (!byPlatform[p] || o.finalPaise < byPlatform[p].cheapest_rupees * 100) byPlatform[p] = { cheapest_rupees: rupees(o.finalPaise), at: o.outletName || o.restaurantName };
  }
  const s = c.summary;
  const brief = (o) => (o ? `${o.outletName || o.restaurantName} on ${PLATFORM_NAMES[o.platformId] || o.platformId}, ₹${rupees(o.finalPaise)}` : null);
  return {
    result: {
      dish: c.reference.name,
      food_type: c.reference.foodType,
      location: origin.label,
      search_radius_km: c.radiusKm,
      ...(c.widened ? { distance_note: `Nothing within ${c.requestedRadiusKm} km has this dish, so these are the nearest outlets that do, up to ${c.radiusKm} km away. Tell the user they are further than usual; do not call them nearby.` } : {}),
      options_found: s.optionCount,
      cheapest: brief(s.cheapest),
      fastest: brief(s.fastest),
      highest_rated: brief(s.highestRated),
      biggest_price_gap_rupees: s.optionCount > 1 ? rupees(s.maxSavingsPaise) : undefined,
      cheapest_per_app: byPlatform,
      options: ranked.map((o, i) => ({ ...foodFact({ ...o, dishName: o.dishName, coupon: o.bestCoupon?.code, savingsPaise: o.bestCoupon?.savingsPaise, foodType: c.reference.foodType }, i), match: o.matchType })),
      price_breakdown_example: ranked[0] ? { item: rupees(ranked[0].bill.subtotalPaise), delivery: rupees(ranked[0].bill.deliveryPaise), platform_fee: rupees(ranked[0].bill.platformFeePaise), packaging: ranked[0].bill.packagingPaise == null ? 'unknown' : rupees(ranked[0].bill.packagingPaise), taxes: rupees(ranked[0].bill.taxPaise), discount: rupees(ranked[0].bill.discountPaise) } : undefined,
      ...(s.optionCount ? {} : { note: 'No app lists this dish near the user in MealScout right now.' }),
    },
    cards: ranked.slice(0, 6).map((o) => foodCard({ ...o, dishName: c.reference.name, coupon: o.bestCoupon?.code, savingsPaise: o.bestCoupon?.savingsPaise, foodType: c.reference.foodType })),
  };
}

async function findOffers(input) {
  const now = new Date();
  const allowed = adapters[0]?.allowedDataTypes() || ['curated', 'licensed', 'user_provided', 'live'];
  const q = { status: 'active', disabled: { $ne: true }, dataType: { $in: allowed }, $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] };
  if (input.platform) q.platformId = input.platform;
  if (input.payment_method) q.paymentMethod = new RegExp(`^${input.payment_method.replace(/[^a-z]/gi, '')}`, 'i');
  const rows = await Coupon.find(q).sort({ updatedAt: -1 }).limit(15).lean();
  return {
    result: {
      offers: rows.map((c) => ({
        code: c.code,
        platform: PLATFORM_NAMES[c.platformId] || c.platformId,
        type: c.discountType,
        value: c.discountType === 'percentage' || c.discountType === 'cashback' ? `${c.value}%` : c.discountType === 'flat' || c.discountType === 'combo' ? `₹${rupees(c.value)}` : undefined,
        max_discount_rupees: rupees(c.maxDiscountPaise) ?? undefined,
        min_order_rupees: rupees(c.minOrderPaise) || undefined,
        payment_method: c.paymentMethod || undefined,
        cashback_credited_later: c.discountType === 'cashback' || undefined,
        first_order_only: c.firstOrderOnly || undefined,
        membership_required: c.membershipRequired || undefined,
        restaurant_specific: c.eligibleRestaurantIds?.length ? true : undefined,
        expires: c.expiresAt ? new Date(c.expiresAt).toISOString().slice(0, 10) : undefined,
        description: c.description || undefined,
        source: sourceLabel(c.dataType),
      })),
      ...(rows.length ? {} : { note: 'MealScout has no active coupons or payment offers stored for this right now.' }),
    },
  };
}

function recipeFact(r, extra = {}) {
  return { key: r.key, name: r.name, cuisine: r.cuisine, diet: r.diet, total_minutes: r.time ?? undefined, difficulty: r.difficulty || undefined, ...extra };
}
const recipeCard = (r) => ({ kind: 'recipe', key: r.key, name: r.name, cuisine: r.cuisine, diet: r.diet, time: r.time ?? null });

async function findRecipes(input) {
  const diet = input.diet === 'non-veg' ? 'nonveg' : input.diet === 'any' ? undefined : input.diet;
  if (input.ingredients?.length) {
    const r = await recommend({ ingredients: input.ingredients, diet: input.diet && input.diet !== 'non-veg' ? input.diet : 'any', maxTime: input.max_minutes || null, servings: 2 });
    const list = r.recipes.filter((x) => input.diet !== 'non-veg' || x.recipe.diet === 'non-veg').slice(0, 6);
    return {
      result: {
        recognised_ingredients: r.recognised.map((i) => i.name),
        not_recognised: r.unrecognised?.length ? r.unrecognised : undefined,
        recipes: list.map((x) => recipeFact(x.recipe, { missing_ingredients: (x.missing || []).slice(0, 6) })),
        ...(list.length ? {} : { note: r.summary }),
      },
      cards: list.map((x) => recipeCard(x.recipe)),
    };
  }
  const r = await listRecipes({ q: input.query || '', diet, limit: 8 });
  const list = r.recipes.filter((x) => x.hasRecipe && (!input.max_minutes || (x.time != null && x.time <= input.max_minutes))).slice(0, 6);
  return {
    result: { recipes: list.map((x) => recipeFact(x)), ...(list.length ? {} : { note: 'No recipe in MealScout matches this.' }) },
    cards: list.map(recipeCard),
  };
}

async function recipeKeyFor(name) {
  const slug = name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  try {
    await getRecipe(slug);
    return slug;
  } catch {
    const r = await listRecipes({ q: name, limit: 3 });
    return r.recipes.find((x) => x.hasRecipe)?.key || null;
  }
}

async function getRecipeTool(input) {
  const key = await recipeKeyFor(input.recipe);
  if (!key) return { result: { error: 'recipe_not_found', message: `MealScout has no recipe for "${input.recipe}".` } };
  const servings = input.servings || 2;
  const { recipe } = await getRecipe(key);
  const cost = await homemadeCost(key, { servings }).catch(() => null);
  const steps = recipeSteps(key);
  return {
    result: {
      name: recipe.name,
      servings,
      diet: recipe.diet,
      total_minutes: recipe.time ?? undefined,
      prep_minutes: steps?.prepMinutes ?? undefined,
      cook_minutes: steps?.cookMinutes ?? undefined,
      ingredients: (cost?.lines || []).map((l) => ({ name: l.name, quantity: l.qtyLabel })),
      steps: steps?.steps || undefined,
      estimated_cost_rupees: cost ? { total: rupees(cost.totalPaise), per_serving: rupees(cost.perServingPaise), complete: cost.complete, basis: 'MealScout reference prices for typical Indian retail, not live grocery prices' } : undefined,
      recipe_page: `/recipes/${key}`,
      note: recipe.note || undefined,
    },
    cards: [recipeCard({ ...recipe, key })],
  };
}

async function cookVsOrderTool(input, ctx) {
  const key = await recipeKeyFor(input.recipe);
  if (!key) return { result: { error: 'recipe_not_found', message: `MealScout has no recipe for "${input.recipe}" to price at home.` } };
  const origin = await originFrom(ctx, input.area);
  if (!origin && input.area) return { result: { error: 'area_not_found', message: `MealScout does not know the area "${input.area}". Ask for a nearby locality, city or PIN code, or suggest the location button.` } };
  const servings = input.servings || 2;
  if (!origin) {
    const cost = await homemadeCost(key, { servings });
    return { result: { recipe: key, servings, home_cost_rupees: rupees(cost.totalPaise), online: null, note: 'No delivery location set, so only the home-cooking estimate is available.' } };
  }
  const r = await cookVsOrder(key, { servings }, { origin, user: ctx.user });
  return {
    result: {
      dish: r.name,
      servings,
      home_cost_rupees: rupees(r.home.totalPaise),
      home_cost_complete: r.home.complete,
      cheapest_online: r.online ? { rupees: rupees(r.online.finalPaise), platform: PLATFORM_NAMES[r.online.platformId] || r.online.platformId, restaurant: r.online.outletName || r.online.restaurantName, quantity: r.online.quantity, source: env.DATA_MODE === 'demo' ? sourceLabel('simulated') : 'MealScout data' } : null,
      cheaper: r.cheaper || undefined,
      savings_rupees: r.savingsPaise != null ? rupees(r.savingsPaise) : undefined,
      notes: r.notes,
      basis: 'Home cost: reference ingredient prices (estimates). Online: full payable price from MealScout data.',
    },
    cards: [recipeCard({ key, name: r.name, time: r.time })],
  };
}

const IMPL = {
  search_food: [searchFoodInput, searchFood],
  compare_dish_prices: [compareInput, compareDishPrices],
  find_offers: [offersInput, findOffers],
  find_recipes: [recipesInput, findRecipes],
  get_recipe: [recipeInput, getRecipeTool],
  cook_vs_order: [recipeInput, cookVsOrderTool],
};

/**
 * Run one tool call. Never throws: a failure becomes an error result the model can explain.
 * @returns {Promise<{ content: string, isError?: boolean, cards?: object[] }>}
 */
export async function runTool(name, rawInput, ctx) {
  const impl = IMPL[name];
  if (!impl) return { content: JSON.stringify({ error: 'unknown_tool' }), isError: true };
  const parsed = impl[0].safeParse(rawInput ?? {});
  if (!parsed.success) return { content: JSON.stringify({ error: 'invalid_input', issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).slice(0, 5) }), isError: true };
  try {
    const { result, cards } = await impl[1](parsed.data, ctx);
    return { content: JSON.stringify(result), cards };
  } catch (e) {
    if (!env.isTest) console.error(`assistant tool ${name} failed:`, e?.message);
    return { content: JSON.stringify({ error: 'lookup_failed', message: e?.status === 404 ? e.message : 'MealScout could not complete this lookup right now.' }), isError: true };
  }
}
