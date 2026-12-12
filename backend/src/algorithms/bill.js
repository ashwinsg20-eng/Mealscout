// Final bill engine. Deterministic, integer paise. The LLM never does this arithmetic.
//
// Final payable = food subtotal + delivery + platform + packaging + applicable taxes
//                 + small-order fee + other charges − eligible discounts      (never < 0)
//
// Convention: a charge of 0 means "not charged"; null/undefined means UNKNOWN.
// Unknown charges make the bill `estimated` (complete=false) so it is never
// shown as the confirmed cheapest option.

/**
 * @param {object} input
 * @param {{unitPricePaise:number, quantity?:number, packagingPaise?:number|null}[]} input.items
 * @param {object} input.charges
 * @param {object|null} [input.coupon]  normalised coupon: {code, discountType, value, maxDiscountPaise, minOrderPaise}
 */
export function computeBill({ items, charges = {}, coupon = null }) {
  if (!Array.isArray(items) || items.length === 0) throw new Error('bill requires at least one item');
  const missing = [];
  let subtotal = 0;
  let packaging = 0;
  let packagingUnknown = false;
  for (const it of items) {
    const qty = it.quantity ?? 1;
    if (!Number.isInteger(qty) || qty < 1 || qty > 50) throw new Error('quantity must be an integer 1..50');
    if (!Number.isInteger(it.unitPricePaise) || it.unitPricePaise < 0) throw new Error('unitPricePaise must be a non-negative integer');
    subtotal += it.unitPricePaise * qty;
    if (it.packagingPaise === null || it.packagingPaise === undefined) packagingUnknown = true;
    else packaging += it.packagingPaise * qty;
  }
  if (packagingUnknown) missing.push('packaging');

  const val = (name, v) => {
    if (v === null || v === undefined) {
      missing.push(name);
      return null;
    }
    return Math.max(0, Math.round(v));
  };

  // Delivery (free-delivery threshold handled by caller's rule; here we accept the resolved fee)
  const delivery = val('delivery', charges.deliveryFeePaise);
  const platform = val('platform', charges.platformFeePaise);
  const other = charges.otherChargesPaise === undefined ? 0 : val('other', charges.otherChargesPaise);

  // Small-order fee
  let smallOrder = 0;
  if (charges.smallOrderFeePaise === null || charges.smallOrderThresholdPaise === null) {
    missing.push('smallOrder');
    smallOrder = null;
  } else if (charges.smallOrderFeePaise && charges.smallOrderThresholdPaise && subtotal < charges.smallOrderThresholdPaise) {
    smallOrder = charges.smallOrderFeePaise;
  }

  // Taxes (on food + packaging; GST on fees is assumed included in the fee as displayed)
  let tax;
  if (charges.taxAmountPaise !== undefined && charges.taxAmountPaise !== null) tax = Math.round(charges.taxAmountPaise);
  else if (charges.pricesIncludeTax) tax = 0;
  else if (charges.taxRatePct !== undefined && charges.taxRatePct !== null) {
    tax = Math.round(((subtotal + packaging) * charges.taxRatePct) / 100);
  } else {
    tax = null;
    missing.push('tax');
  }

  // Discount. Cashback is credited after the order, so it is reported separately and never lowers finalPaise.
  let discount = 0;
  let couponApplied = null;
  let cashback = 0;
  if (coupon && coupon.discountType === 'cashback') {
    cashback = couponCashback(coupon, subtotal);
    couponApplied = cashback > 0 ? coupon.code : null;
  } else if (coupon) {
    const d = couponDiscount(coupon, subtotal, delivery ?? 0, items);
    discount = d;
    couponApplied = d > 0 ? coupon.code : null;
  }

  const parts = [subtotal, delivery, platform, packagingUnknown ? null : packaging, tax, smallOrder, other];
  const known = parts.reduce((s, v) => s + (v ?? 0), 0);
  const final = Math.max(0, known - discount);

  return {
    subtotalPaise: subtotal,
    deliveryPaise: delivery,
    platformFeePaise: platform,
    packagingPaise: packagingUnknown ? null : packaging,
    taxPaise: tax,
    smallOrderFeePaise: smallOrder,
    otherChargesPaise: other,
    discountPaise: discount,
    couponCode: couponApplied,
    finalPaise: final,
    cashbackPaise: cashback, // credited later by the platform; NOT included in finalPaise
    complete: missing.length === 0,
    status: missing.length === 0 ? 'complete' : 'estimated',
    missing,
  };
}

/** Discount (paise) produced by a coupon on a given subtotal; does NOT check eligibility.
 *  bogo  = buy one get one: the cheaper unit of every pair is free (units sorted by price, every 2nd one free).
 *  combo = flat `value` off when at least `minItems` (default 2) units are ordered together. */
export function couponDiscount(coupon, subtotalPaise, deliveryPaise, items = []) {
  if (!coupon) return 0;
  if (coupon.minOrderPaise && subtotalPaise < coupon.minOrderPaise) return 0;
  let d = 0;
  switch (coupon.discountType) {
    case 'percentage':
      d = Math.floor((subtotalPaise * coupon.value) / 100);
      break;
    case 'flat':
      d = coupon.value;
      break;
    case 'free_delivery':
      d = deliveryPaise;
      break;
    case 'bogo': {
      const units = items.flatMap((it) => Array(it.quantity ?? 1).fill(it.unitPricePaise)).sort((a, b) => b - a);
      d = units.reduce((sum, p, i) => (i % 2 === 1 ? sum + p : sum), 0);
      break;
    }
    case 'combo': {
      const n = items.reduce((sum, it) => sum + (it.quantity ?? 1), 0);
      d = n >= (coupon.minItems || 2) ? coupon.value : 0;
      break;
    }
    case 'cashback': // credited after the order - see couponCashback(); never an immediate discount
    default:
      d = 0;
  }
  if (coupon.maxDiscountPaise !== null && coupon.maxDiscountPaise !== undefined) d = Math.min(d, coupon.maxDiscountPaise);
  // A food discount can never exceed the food subtotal (no negative item totals)
  if (coupon.discountType !== 'free_delivery') d = Math.min(d, subtotalPaise);
  return Math.max(0, d);
}

/** Cashback (paise) a 'cashback' coupon would credit after the order: `value` % of the food subtotal, capped by
 *  maxDiscountPaise. Does NOT check eligibility and is never subtracted from the payable amount. */
export function couponCashback(coupon, subtotalPaise) {
  if (!coupon || coupon.discountType !== 'cashback') return 0;
  if (coupon.minOrderPaise && subtotalPaise < coupon.minOrderPaise) return 0;
  let c = Math.floor((subtotalPaise * coupon.value) / 100);
  if (coupon.maxDiscountPaise !== null && coupon.maxDiscountPaise !== undefined) c = Math.min(c, coupon.maxDiscountPaise);
  return Math.max(0, c);
}
