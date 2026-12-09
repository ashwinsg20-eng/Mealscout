// Smart cart optimisation.
// Model: every (restaurant, platform) pair is a SEPARATE order with its own fees and its own
// single best coupon. Orders for different restaurants are independent, so:
//   * single-platform plan: sum of per-restaurant optimal bills on that platform
//     (only if EVERY item is available there – no silent substitutions)
//   * split plan: for each restaurant independently pick the cheapest platform.
// Because restaurant groups are independent, the split result is the EXACT optimum under
// this model (no combinatorial search needed).
// Known limitation: per-user coupon usage limits ACROSS several orders on the same platform
// (e.g. a first-order coupon used twice) are not modelled; the UI flags coupons as conditional.

import { optimizeCoupons } from './coupons.js';

/**
 * @param {{restaurantId:string, restaurantName?:string, platforms: Record<string, {items:object[], charges:object, coupons:object[], available:boolean, missingItems?:string[]}>}[]} groups
 * @param {object} ctx  { now, user }
 */
export function optimizeCart(groups, ctx = {}) {
  const platformIds = [...new Set(groups.flatMap((g) => Object.keys(g.platforms)))];
  const perGroup = groups.map((g) => {
    const options = {};
    for (const [pid, p] of Object.entries(g.platforms)) {
      if (!p.available) {
        options[pid] = { available: false, missingItems: p.missingItems || [] };
        continue;
      }
      const r = optimizeCoupons({ items: p.items, charges: p.charges }, p.coupons, { platformId: pid, restaurantId: g.restaurantId, now: ctx.now, user: ctx.user });
      options[pid] = { available: true, bill: r.finalBill, coupon: r.best };
    }
    return { restaurantId: g.restaurantId, restaurantName: g.restaurantName, options };
  });

  const singlePlatform = platformIds.map((pid) => {
    const missing = perGroup.filter((g) => !g.options[pid]?.available).map((g) => g.restaurantName || g.restaurantId);
    if (missing.length) return { platformId: pid, feasible: false, reason: `not available for: ${missing.join(', ')}` };
    const orders = perGroup.map((g) => ({ restaurantId: g.restaurantId, restaurantName: g.restaurantName, platformId: pid, ...g.options[pid] }));
    return {
      platformId: pid,
      feasible: true,
      orders,
      totalPaise: orders.reduce((s, o) => s + o.bill.finalPaise, 0),
      complete: orders.every((o) => o.bill.complete),
    };
  });
  const feasible = singlePlatform.filter((s) => s.feasible).sort((a, b) => a.totalPaise - b.totalPaise);

  let split = null;
  const splitOrders = [];
  let splitPossible = true;
  for (const g of perGroup) {
    const avail = Object.entries(g.options).filter(([, o]) => o.available);
    if (!avail.length) {
      splitPossible = false;
      break;
    }
    avail.sort(([, a], [, b]) => a.bill.finalPaise - b.bill.finalPaise);
    const [pid, best] = avail[0];
    splitOrders.push({ restaurantId: g.restaurantId, restaurantName: g.restaurantName, platformId: pid, ...best });
  }
  if (splitPossible) {
    split = {
      orders: splitOrders,
      totalPaise: splitOrders.reduce((s, o) => s + o.bill.finalPaise, 0),
      platformsUsed: [...new Set(splitOrders.map((o) => o.platformId))],
      complete: splitOrders.every((o) => o.bill.complete),
    };
  }
  const bestSingle = feasible[0] || null;
  return {
    singlePlatform,
    bestSinglePlatform: bestSingle,
    split,
    recommendation:
      split && bestSingle
        ? split.totalPaise < bestSingle.totalPaise
          ? { plan: 'split', savingsPaise: bestSingle.totalPaise - split.totalPaise }
          : { plan: 'single', platformId: bestSingle.platformId, savingsPaise: 0 }
        : split
          ? { plan: 'split', savingsPaise: 0 }
          : { plan: 'none', reason: 'some items are unavailable on every platform' },
    method: 'exact per-restaurant decomposition',
  };
}
