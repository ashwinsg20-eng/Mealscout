// Explainable recommendations. The deterministic template is the source of truth; an LLM (via the
// AI service) may only REPHRASE structured facts computed here. It never receives raw user data
// and never computes prices.
import { formatINR } from '../algorithms/money.js';
import { explain as aiExplain } from './aiClient.js';

const PLATFORM = { swiggy: 'Swiggy', zomato: 'Zomato', eatclub: 'EatClub', eatsure: 'EatSure', toing: 'Toing', direct: 'Direct from restaurant' };
export const platformName = (id) => PLATFORM[id] || id;

export function templateExplanation(ref, summary, ranked, { quantity = 1, mode = 'best' } = {}) {
  if (!ranked.length) return `No available listings of ${ref.canonicalName} were found near this location.`;
  const lines = [];
  const b = summary.bestOverall;
  const c = summary.cheapest;
  const qty = quantity > 1 ? `${quantity} × ` : '';
  if (b) {
    const o = ranked.find((x) => x.listingId === b.listingId);
    lines.push(
      `Best overall for ${qty}${ref.canonicalName}: ${platformName(b.platformId)} from ${b.outletName} at ${formatINR(b.finalPaise)} final payable` +
        (o?.bill ? ` (food ${formatINR(o.bill.subtotalPaise)}, delivery ${formatINR(o.bill.deliveryPaise)}, fees/taxes ${formatINR((o.bill.platformFeePaise ?? 0) + (o.bill.packagingPaise ?? 0) + (o.bill.taxPaise ?? 0) + (o.bill.smallOrderFeePaise ?? 0))}${o.bill.discountPaise ? `, coupon −${formatINR(o.bill.discountPaise)}` : ''})` : '') +
        `, rated ${b.rating ?? 'n/a'}★, about ${b.etaMinutes} min (estimated).`,
    );
  }
  if (c && (!b || c.listingId !== b.listingId)) {
    lines.push(`Cheapest complete bill: ${platformName(c.platformId)} (${c.outletName}) at ${formatINR(c.finalPaise)}${c.coupon ? ` with ${c.coupon}` : ''}.`);
  }
  if (summary.fastest && summary.fastest.listingId !== b?.listingId) lines.push(`Fastest: ${platformName(summary.fastest.platformId)} (~${summary.fastest.etaMinutes} min).`);
  if (summary.maxSavingsPaise > 0) lines.push(`Choosing well saves up to ${formatINR(summary.maxSavingsPaise)} versus the most expensive option shown.`);
  if (summary.incompleteCount) lines.push(`${summary.incompleteCount} option(s) have unknown charges and are marked "estimated".`);
  lines.push(`Ranking mode: ${mode}. Score = 50% price + 25% rating + 25% delivery time unless you changed the weights.`);
  return lines.join(' ');
}

export async function explainComparison(ref, summary, ranked, opts) {
  const text = templateExplanation(ref, summary, ranked, opts);
  const facts = {
    dish: ref.canonicalName,
    quantity: opts.quantity,
    best_overall: summary.bestOverall,
    cheapest: summary.cheapest,
    fastest: summary.fastest,
    highest_rated: summary.highestRated,
    max_savings_paise: summary.maxSavingsPaise,
    estimated_options: summary.incompleteCount,
    template: text,
  };
  const ai = await aiExplain(facts).catch(() => null);
  return { text: ai?.text || text, source: ai?.source || 'template', template: text };
}
