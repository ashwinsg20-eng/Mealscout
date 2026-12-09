// AI assistant: natural language -> VALIDATED structured parameters -> ALLOWLISTED backend
// functions -> grounded reply built only from returned records. No arbitrary DB queries.
import { z } from 'zod';
import { parseQuery } from './aiClient.js';
import { Locality } from '../models/catalog.js';
import { getCatalog } from './catalogService.js';
import { searchDishes } from './aiClient.js';
import { nearbyDeals, compareDish } from './comparisonService.js';
import { resolveLocation } from './locationService.js';
import { formatINR } from '../algorithms/money.js';
import { platformName } from './explanationService.js';

const ParsedSchema = z.object({
  intent: z.enum(['find_deals', 'compare_dish', 'unknown']).default('find_deals'),
  dish: z.string().max(80).nullable().optional(),
  category: z.string().max(40).nullable().optional(),
  budget_rupees: z.number().positive().max(100000).nullable().optional(),
  party_size: z.number().int().min(1).max(20).nullable().optional(),
  diet: z.enum(['veg', 'non-veg', 'egg', 'any']).nullable().optional(),
  locality: z.string().max(60).nullable().optional(),
  meal_time: z.string().max(20).nullable().optional(),
});

const WORD_NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, couple: 2 };
// keyword -> catalogue category
const CATEGORIES = {
  biryani: 'biryani', pizza: 'pizza', burger: 'burgers', chinese: 'chinese', noodles: 'chinese', 'north indian': 'north indian',
  'south indian': 'south indian', dosa: 'south indian', roll: 'rolls', sandwich: 'sandwiches', momo: 'momos', dessert: 'desserts',
  sweet: 'desserts', coffee: 'beverages', drink: 'beverages', thali: 'thali', snack: 'snacks', healthy: 'healthy food',
  'fast food': 'fast food', fries: 'fast food', breakfast: 'breakfast',
};

/** Deterministic parser used when the AI service/LLM is unavailable. */
export async function ruleParse(text) {
  const t = text.toLowerCase();
  const out = { intent: 'find_deals', dish: null, category: null, budget_rupees: null, party_size: null, diet: null, locality: null, meal_time: null };
  const b = t.match(/(?:under|below|within|budget(?: of)?|less than|upto|up to|₹|rs\.?|inr)\s*₹?\s*(\d{2,5})/) || t.match(/(\d{2,5})\s*(?:rs|rupees|₹|inr)/);
  if (b) out.budget_rupees = Number(b[1]);
  const p = t.match(/for\s+(\d+|one|two|three|four|five|six|couple)\b/) || t.match(/(\d+)\s+(?:people|persons|ppl)/);
  if (p) out.party_size = Number(p[1]) || WORD_NUM[p[1]] || null;
  if (/\b(non[- ]?veg|chicken|mutton|meat|fish)\b/.test(t)) out.diet = 'non-veg';
  else if (/\b(veg|vegetarian|jain)\b/.test(t)) out.diet = 'veg';
  out.meal_time = (t.match(/\b(breakfast|lunch|dinner|snack)\b/) || [])[1] || null;
  const locs = await Locality.find({}, { locality: 1 }).lean();
  const hit = locs.find((l) => t.includes(l.locality.toLowerCase()));
  if (hit) out.locality = hit.locality;
  const kw = Object.keys(CATEGORIES).find((k) => t.includes(k));
  if (kw) out.category = CATEGORIES[kw];
  if (/\b(compare|cheapest|price of)\b/.test(t)) {
    out.intent = 'compare_dish';
    out.dish =
      t
        .replace(/\b(compare|cheapest|price of|prices?|show|find|me|the|a|an|please|across|platforms?)\b/g, ' ')
        .replace(/\b(near|in|at|around)\s+\w+/g, ' ')
        .replace(/\b(for|under|below|within)\s+(\w+)/g, ' ')
        .replace(/[^a-z ]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim() || null;
  }
  return out;
}

export async function chat({ message, location, user }) {
  const text = String(message || '').slice(0, 500);
  const aiParsed = await parseQuery(text).catch(() => null);
  const raw = aiParsed?.parsed ?? (await ruleParse(text));
  const v = ParsedSchema.safeParse(raw);
  const parsed = v.success ? v.data : await ruleParse(text);
  const parser = aiParsed?.parsed && v.success ? aiParsed.source || 'ai' : 'rules';

  let origin;
  try {
    origin = parsed.locality ? await resolveLocation({ locality: parsed.locality }) : await resolveLocation(location || {});
  } catch {
    return { reply: 'Tell me where to deliver – e.g. "near Vashi" – or set your location at the top of the page.', parsed, parser, results: [] };
  }
  const party = parsed.party_size || 1;
  const budgetPaise = parsed.budget_rupees ? parsed.budget_rupees * 100 : null;

  // Allowlisted function 1: compare a specific dish
  const catalog = await getCatalog();
  const dishQuery = parsed.dish || null;
  if (parsed.intent === 'compare_dish' && dishQuery) {
    const top = (await searchDishes(dishQuery, catalog, { topK: 1 }))[0];
    if (top && top.score >= 0.75) {
      const c = await compareDish({ dishId: top.id, origin, quantity: party, user, includeAlternatives: false });
      const b = c.summary.bestOverall;
      return {
        reply: b ? `${c.explanation.text}` : `I couldn't find ${c.reference.name} near ${origin.label}.`,
        parsed,
        parser,
        action: { fn: 'compare_dish', dishId: top.id },
        results: c.ranked.slice(0, 5).map(toCard),
        location: origin,
      };
    }
  }
  // Allowlisted function 2: deals within budget (for the party)
  const category = parsed.category && catalog.some((d) => d.category === parsed.category) ? parsed.category : null;
  const deals = await nearbyDeals({ origin, budgetPaise: budgetPaise ? Math.floor(budgetPaise) : null, category, diet: parsed.diet && parsed.diet !== 'any' ? parsed.diet : null, mealForTwo: party === 2, user, limit: 30 });
  let list = deals.deals;
  if (party > 2 && budgetPaise) list = list.filter((d) => d.finalPaise * Math.ceil(party / 2) <= budgetPaise);
  list = list.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || a.finalPaise - b.finalPaise).slice(0, 5);
  const where = origin.label;
  if (!list.length) {
    return { reply: `I couldn't find options${budgetPaise ? ` under ${formatINR(budgetPaise)}` : ''}${category ? ` for ${category}` : ''} near ${where}. Try a higher budget or another category.`, parsed, parser, results: [], location: origin };
  }
  const head = `Here are ${list.length} options${party > 1 ? ` for ${party}` : ''}${budgetPaise ? ` under ${formatINR(budgetPaise)}` : ''}${parsed.diet && parsed.diet !== 'any' ? ` (${parsed.diet})` : ''} near ${where}, best rated first.`;
  const lines = list.map((d, i) => `${i + 1}. ${d.quantity > 1 ? `${d.quantity} × ` : ''}${d.dishName} from ${d.outletName} on ${platformName(d.platformId)}: ${formatINR(d.finalPaise)} final (${d.rating ?? 'n/a'}★, ~${d.etaMinutes} min${d.coupon ? `, with ${d.coupon}` : ''}).`);
  return {
    reply: [head, ...lines, deals.dataMode === 'demo' ? '(Demo data – simulated prices.)' : ''].filter(Boolean).join('\n'),
    parsed,
    parser,
    action: { fn: 'find_deals' },
    results: list,
    location: origin,
  };
}

const toCard = (o) => ({ listingId: o.listingId, platformId: o.platformId, dishName: o.dishName, outletName: o.outletName, finalPaise: o.finalPaise, rating: o.rating, etaMinutes: o.etaMinutes, coupon: o.bestCoupon?.code || null, restaurantId: o.restaurantId, dishId: o.dishId });
