// "Find Best Coupon": evaluate every coupon, recompute the full bill for each eligible
// one, and choose the lowest final amount. One coupon per order (no stacking) unless a
// coupon explicitly sets `stackable` (none of the demo coupons do).

import { computeBill } from './bill.js';

/**
 * @param {object} coupon  DB coupon document (money in paise)
 * @param {object} ctx     { platformId, restaurantId, subtotalPaise, now, user }
 *   user: { firstOrderPlatforms?: string[], memberships?: string[], paymentMethod?: string }
 */
export function checkEligibility(coupon, ctx) {
  const reasons = [];
  const now = ctx.now ? new Date(ctx.now) : new Date();
  const user = ctx.user || {};
  if (coupon.status && coupon.status !== 'active') reasons.push(`coupon is ${coupon.status}`);
  if (coupon.platformId !== ctx.platformId) reasons.push('different platform');
  if (coupon.startsAt && new Date(coupon.startsAt) > now) reasons.push('not started yet');
  if (coupon.expiresAt && new Date(coupon.expiresAt) <= now) reasons.push('expired');
  if (coupon.eligibleRestaurantIds?.length && !coupon.eligibleRestaurantIds.includes(ctx.restaurantId)) {
    reasons.push('not valid at this restaurant');
  }
  if (coupon.minOrderPaise && ctx.subtotalPaise < coupon.minOrderPaise) {
    reasons.push(`minimum order ₹${coupon.minOrderPaise / 100}`);
  }
  if (coupon.firstOrderOnly && !(user.firstOrderPlatforms || []).includes(ctx.platformId)) {
    reasons.push('first order only');
  }
  if (coupon.membershipRequired && !(user.memberships || []).includes(ctx.platformId)) {
    reasons.push('membership required');
  }
  if (coupon.paymentMethod && user.paymentMethod !== coupon.paymentMethod) {
    reasons.push(`requires payment via ${coupon.paymentMethod}`);
  }
  if (ctx.units !== undefined) {
    if (coupon.discountType === 'bogo' && ctx.units < 2) reasons.push('buy-one-get-one needs at least 2 items');
    if (coupon.discountType === 'combo' && ctx.units < (coupon.minItems || 2)) reasons.push(`combo needs at least ${coupon.minItems || 2} items`);
  }
  return { eligible: reasons.length === 0, reasons };
}

/**
 * @param {object} billInput  { items, charges } as accepted by computeBill
 * @param {object[]} coupons
 * @param {object} ctx        { platformId, restaurantId, now, user }
 */
export function optimizeCoupons(billInput, coupons, ctx) {
  const baseline = computeBill(billInput);
  const subtotalPaise = baseline.subtotalPaise;
  const units = (billInput.items || []).reduce((n, it) => n + (it.quantity ?? 1), 0);
  const evaluated = [];
  for (const c of coupons || []) {
    const elig = checkEligibility(c, { ...ctx, subtotalPaise, units });
    const entry = {
      code: c.code,
      description: c.description,
      discountType: c.discountType,
      offerKind: c.offerKind || null,
      campaign: c.campaign || null,
      verificationStatus: c.verificationStatus || 'unverified',
      conditional: Boolean(c.paymentMethod || c.membershipRequired || c.firstOrderOnly),
      eligible: elig.eligible,
      reasons: elig.reasons,
    };
    if (elig.eligible) {
      const bill = computeBill({ ...billInput, coupon: c });
      entry.finalPaise = bill.finalPaise;
      entry.savingsPaise = baseline.finalPaise - bill.finalPaise;
      entry.cashbackPaise = bill.cashbackPaise || 0; // credited later; not part of savingsPaise / finalPaise
      entry.stackable = Boolean(c.stackable);
      entry.bill = bill;
    }
    evaluated.push(entry);
  }
  const eligible = evaluated.filter((e) => e.eligible && e.savingsPaise > 0);
  eligible.sort((a, b) => a.finalPaise - b.finalPaise || b.savingsPaise - a.savingsPaise || a.code.localeCompare(b.code));
  const best = eligible[0] || null;
  // Cashback is shown separately from the payable amount. One offer per order, so a cashback offer is an
  // alternative to `best`, combinable with it only when BOTH offers' terms say so (stackable).
  const cash = evaluated.filter((e) => e.eligible && e.cashbackPaise > 0).sort((a, b) => b.cashbackPaise - a.cashbackPaise || a.code.localeCompare(b.code))[0];
  const bestCashback = cash
    ? { code: cash.code, description: cash.description, cashbackPaise: cash.cashbackPaise, conditional: cash.conditional, verificationStatus: cash.verificationStatus,
        combinableWithBest: Boolean(best && cash.stackable && best.stackable) }
    : null;
  return {
    baseline,
    best: best ? { code: best.code, description: best.description, savingsPaise: best.savingsPaise, finalPaise: best.finalPaise, conditional: best.conditional, verificationStatus: best.verificationStatus } : null,
    bestCashback,
    finalBill: best ? best.bill : baseline,
    evaluated: evaluated.map(({ bill, ...rest }) => rest),
  };
}
