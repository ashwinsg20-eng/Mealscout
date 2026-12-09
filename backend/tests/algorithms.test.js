// Unit tests for pure algorithms. Uses Node's built-in test runner (no install needed):
//   node --test tests/algorithms.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeBill, couponDiscount } from '../src/algorithms/bill.js';
import { optimizeCoupons, checkEligibility } from '../src/algorithms/coupons.js';
import { rankOptions, normaliseWeights } from '../src/algorithms/ranking.js';
import { haversineKm, estimateEtaMinutes, serviceability, deliveryFeeFromRule, isValidIndianPin } from '../src/algorithms/geo.js';
import { normalise, tokenSetRatio, classifyPair, querySimilarity } from '../src/algorithms/textMatch.js';
import { classifyDeal } from '../src/algorithms/dealIntel.js';
import { optimizeCart } from '../src/algorithms/cart.js';
import { rupeesToPaise, formatINR } from '../src/algorithms/money.js';

const rs = (x) => x * 100;
const NOW = '2026-12-01T12:00:00Z';

// ---------------- bill engine ----------------
test('spec illustrative demo: base + charges − discount = final', () => {
  const cases = [
    ['swiggy', 249, 60, 30, 279],
    ['zomato', 239, 70, 20, 289],
    ['eatclub', 229, 30, 20, 239],
    ['eatsure', 259, 40, 30, 269],
    ['toing', 219, 35, 15, 239],
  ];
  for (const [, base, charges, disc, final] of cases) {
    const b = computeBill({
      items: [{ unitPricePaise: rs(base), quantity: 1, packagingPaise: 0 }],
      charges: { deliveryFeePaise: rs(charges), platformFeePaise: 0, taxAmountPaise: 0, smallOrderFeePaise: 0, smallOrderThresholdPaise: 0 },
      coupon: { code: 'X', discountType: 'flat', value: rs(disc) },
    });
    assert.equal(b.finalPaise, rs(final));
    assert.equal(b.complete, true);
  }
});

test('bill: quantities, packaging, tax %, small-order fee', () => {
  const b = computeBill({
    items: [{ unitPricePaise: rs(60), quantity: 2, packagingPaise: rs(10) }],
    charges: { deliveryFeePaise: rs(25), platformFeePaise: rs(10), taxRatePct: 5, smallOrderFeePaise: rs(25), smallOrderThresholdPaise: rs(149) },
  });
  assert.equal(b.subtotalPaise, rs(120));
  assert.equal(b.packagingPaise, rs(20));
  assert.equal(b.taxPaise, 700); // 5% of 140
  assert.equal(b.smallOrderFeePaise, rs(25));
  assert.equal(b.finalPaise, rs(120 + 20 + 25 + 10 + 25) + 700);
});

test('bill: unknown charge -> estimated, not complete', () => {
  const b = computeBill({ items: [{ unitPricePaise: rs(100), packagingPaise: null }], charges: { deliveryFeePaise: null, platformFeePaise: 0, taxRatePct: 5, smallOrderFeePaise: 0, smallOrderThresholdPaise: 0 } });
  assert.equal(b.complete, false);
  assert.equal(b.status, 'estimated');
  assert.deepEqual(b.missing.sort(), ['delivery', 'packaging']);
});

test('bill: tax-inclusive prices are not taxed again', () => {
  const b = computeBill({ items: [{ unitPricePaise: rs(100), packagingPaise: 0 }], charges: { deliveryFeePaise: 0, platformFeePaise: 0, pricesIncludeTax: true, smallOrderFeePaise: 0, smallOrderThresholdPaise: 0 } });
  assert.equal(b.taxPaise, 0);
  assert.equal(b.finalPaise, rs(100));
});

test('bill: never negative, discount capped at subtotal', () => {
  const b = computeBill({ items: [{ unitPricePaise: rs(50), packagingPaise: 0 }], charges: { deliveryFeePaise: 0, platformFeePaise: 0, taxAmountPaise: 0, smallOrderFeePaise: 0, smallOrderThresholdPaise: 0 }, coupon: { code: 'BIG', discountType: 'flat', value: rs(500) } });
  assert.equal(b.discountPaise, rs(50));
  assert.equal(b.finalPaise, 0);
});

test('bill: rejects invalid quantity', () => {
  assert.throws(() => computeBill({ items: [{ unitPricePaise: 100, quantity: 0 }] }));
  assert.throws(() => computeBill({ items: [{ unitPricePaise: 1.5, quantity: 1 }] }));
});

test('couponDiscount: percentage with cap and minimum', () => {
  const c = { discountType: 'percentage', value: 60, maxDiscountPaise: rs(120), minOrderPaise: rs(159) };
  assert.equal(couponDiscount(c, rs(150), 0), 0); // below minimum
  assert.equal(couponDiscount(c, rs(160), 0), 9600); // 60% of 160
  assert.equal(couponDiscount(c, rs(400), 0), rs(120)); // capped
  assert.equal(couponDiscount({ discountType: 'free_delivery' }, rs(100), rs(40)), rs(40));
});

// ---------------- coupons ----------------
const baseCoupon = { platformId: 'swiggy', status: 'active', startsAt: '2026-01-01T00:00:00Z', expiresAt: '2027-01-01T00:00:00Z' };
test('eligibility: expiry, platform, first order, membership, payment', () => {
  const ctx = { platformId: 'swiggy', restaurantId: 'R1', subtotalPaise: rs(300), now: NOW, user: {} };
  assert.equal(checkEligibility({ ...baseCoupon, expiresAt: '2026-11-30T00:00:00Z' }, ctx).eligible, false);
  assert.equal(checkEligibility({ ...baseCoupon, platformId: 'zomato' }, ctx).eligible, false);
  assert.equal(checkEligibility({ ...baseCoupon, firstOrderOnly: true }, ctx).eligible, false);
  assert.equal(checkEligibility({ ...baseCoupon, firstOrderOnly: true }, { ...ctx, user: { firstOrderPlatforms: ['swiggy'] } }).eligible, true);
  assert.equal(checkEligibility({ ...baseCoupon, membershipRequired: true }, ctx).eligible, false);
  assert.equal(checkEligibility({ ...baseCoupon, paymentMethod: 'upi' }, { ...ctx, user: { paymentMethod: 'upi' } }).eligible, true);
  assert.equal(checkEligibility({ ...baseCoupon, eligibleRestaurantIds: ['R9'] }, ctx).eligible, false);
});

test('optimizeCoupons picks the lowest final total', () => {
  const billInput = { items: [{ unitPricePaise: rs(300), packagingPaise: 0 }], charges: { deliveryFeePaise: rs(40), platformFeePaise: rs(10), taxAmountPaise: 0, smallOrderFeePaise: 0, smallOrderThresholdPaise: 0 } };
  const coupons = [
    { ...baseCoupon, code: 'FLAT30', discountType: 'flat', value: rs(30) },
    { ...baseCoupon, code: 'PCT20', discountType: 'percentage', value: 20, maxDiscountPaise: rs(50) },
    { ...baseCoupon, code: 'FREEDEL', discountType: 'free_delivery', value: 0 },
    { ...baseCoupon, code: 'OLD', discountType: 'flat', value: rs(200), expiresAt: '2020-01-01T00:00:00Z' },
  ];
  const r = optimizeCoupons(billInput, coupons, { platformId: 'swiggy', restaurantId: 'R1', now: NOW, user: {} });
  assert.equal(r.best.code, 'PCT20');
  assert.equal(r.best.savingsPaise, rs(50));
  assert.equal(r.finalBill.finalPaise, rs(300 + 40 + 10 - 50));
  assert.equal(r.evaluated.find((e) => e.code === 'OLD').eligible, false);
});

test('optimizeCoupons with no eligible coupon returns baseline', () => {
  const r = optimizeCoupons({ items: [{ unitPricePaise: rs(100), packagingPaise: 0 }], charges: { deliveryFeePaise: 0, platformFeePaise: 0, taxAmountPaise: 0, smallOrderFeePaise: 0, smallOrderThresholdPaise: 0 } }, [], { platformId: 'swiggy', now: NOW });
  assert.equal(r.best, null);
  assert.equal(r.finalBill.finalPaise, rs(100));
});

// ---------------- ranking ----------------
test('ranking: 0.5/0.25/0.25 weights and badges', () => {
  const opts = [
    { id: 'a', finalPaise: rs(279), rating: 4.2, etaMinutes: 30, complete: true, matchType: 'exact' },
    { id: 'b', finalPaise: rs(239), rating: 3.9, etaMinutes: 40, complete: true, matchType: 'exact' },
    { id: 'c', finalPaise: rs(289), rating: 4.6, etaMinutes: 25, complete: true, matchType: 'exact' },
  ];
  const r = rankOptions(opts);
  const by = Object.fromEntries(r.ranked.map((o) => [o.id, o]));
  assert.ok(by.b.badges.includes('cheapest'));
  assert.ok(by.c.badges.includes('fastest'));
  assert.ok(by.c.badges.includes('highest_rated'));
  // b: price 1, rating 0, eta 0  => 0.5 ; c: price 0, rating 1, eta 1 => 0.5 ; a: 0.2*.5 + .4286*.25 + .6667*.25
  assert.equal(by.b.score, 0.5);
  assert.equal(by.c.score, 0.5);
  assert.equal(r.ranked.filter((o) => o.badges.includes('best_overall')).length, 1);
  assert.equal(by.c.savingsVsMaxPaise, 0);
  assert.equal(by.b.savingsVsMaxPaise, rs(50));
});

test('ranking: estimated bill never gets "cheapest"; uncertain matches excluded', () => {
  const r = rankOptions([
    { id: 'est', finalPaise: rs(100), rating: 4, etaMinutes: 30, complete: false, matchType: 'exact' },
    { id: 'ok', finalPaise: rs(150), rating: 4, etaMinutes: 30, complete: true, matchType: 'exact' },
    { id: 'unc', finalPaise: rs(50), rating: 4, etaMinutes: 30, complete: true, matchType: 'uncertain' },
  ]);
  assert.ok(!r.ranked.find((o) => o.id === 'est').badges.includes('cheapest'));
  assert.ok(r.ranked.find((o) => o.id === 'ok').badges.includes('cheapest'));
  assert.equal(r.excluded[0].id, 'unc');
});

test('ranking: equal values and missing rating handled', () => {
  const r = rankOptions([
    { id: 'x', finalPaise: rs(100), rating: null, etaMinutes: 30, complete: true },
    { id: 'y', finalPaise: rs(100), rating: 4, etaMinutes: 30, complete: true },
  ]);
  assert.deepEqual(r.ranked[0].id, 'y');
  assert.deepEqual(r.ranked.find((o) => o.id === 'x').missingMetrics, ['rating']);
  assert.deepEqual(normaliseWeights({ price: 2, rating: 1, delivery: 1 }), { price: 0.5, rating: 0.25, delivery: 0.25 });
});

// ---------------- geo ----------------
test('haversine: Vashi -> Nerul ≈ 6 km', () => {
  const d = haversineKm(19.0771, 72.9986, 19.033, 73.0297);
  assert.ok(d > 5.5 && d < 6.2, `got ${d}`);
  assert.equal(haversineKm(19, 73, 19, 73), 0);
  assert.throws(() => haversineKm('a', 1, 2, 3));
});

test('serviceability distinguishes proximity from confirmation', () => {
  assert.equal(serviceability(3, 8).status, 'estimated');
  assert.equal(serviceability(9, 8).status, 'not_serviceable');
  assert.equal(serviceability(3, 8, { confirmedByPlatform: true }).status, 'confirmed');
  assert.equal(serviceability(3, null).status, 'unknown');
});

test('delivery fee from rule & ETA estimate & PIN', () => {
  const rule = { deliveryBasePaise: 2500, deliveryPerKmPaise: 800, freeDeliveryAbovePaise: 29900 };
  assert.equal(deliveryFeeFromRule(rule, 1, rs(100)), 2500);
  assert.equal(deliveryFeeFromRule(rule, 4.5, rs(100)), 4500);
  assert.equal(deliveryFeeFromRule(rule, 4.5, rs(300)), 0);
  assert.equal(deliveryFeeFromRule({ deliveryBasePaise: null }, 1, 0), null);
  assert.equal(estimateEtaMinutes(15, 3), 15 + 10 + 5);
  assert.ok(isValidIndianPin('400706'));
  assert.ok(!isValidIndianPin('012345'));
});

// ---------------- text matching ----------------
test('normalise handles typos/abbreviations', () => {
  assert.equal(normalise('Chiken Biriyani [Bestseller]'), 'chicken biryani');
  assert.ok(tokenSetRatio('Chkn Dum Biryani', 'Chicken Dum Biryani') > 0.95);
  assert.ok(querySimilarity('chiken biryani', 'Chicken Dum Biryani') > 0.8);
  assert.ok(querySimilarity('pizza', 'Chicken Dum Biryani') < 0.5);
});

test('classifyPair guards: veg vs non-veg, half vs full, burger vs combo', () => {
  const ref = { name: 'Chicken Dum Biryani', foodType: 'non-veg', portionSize: 'regular', isCombo: false, dishId: 'D1', restaurantId: 'R1', category: 'biryani' };
  assert.equal(classifyPair(ref, { ...ref, platform: 'zomato' }).matchType, 'exact');
  assert.equal(classifyPair(ref, { ...ref, restaurantId: 'R2' }).matchType, 'equivalent');
  assert.equal(classifyPair(ref, { name: 'Veg Dum Biryani', foodType: 'veg', category: 'biryani' }).matchType, 'non_match');
  assert.equal(classifyPair(ref, { name: 'Chicken Dum Biryani (Half)', foodType: 'non-veg', portionSize: 'half', category: 'biryani', dishId: 'D2' }).matchType, 'similar');
  const burger = { name: 'Chicken Burger', foodType: 'non-veg', isCombo: false, category: 'burgers' };
  assert.equal(classifyPair(burger, { name: 'Crispy Chicken Burger Meal', foodType: 'non-veg', isCombo: true, category: 'burgers' }).matchType, 'similar');
  assert.equal(classifyPair(ref, { name: 'Hyderabadi Chicken Biryani', foodType: 'non-veg', category: 'biryani', dishId: 'D3' }).matchType !== 'exact', true);
});

// ---------------- deal intelligence ----------------
test('deal intelligence thresholds', () => {
  const hist = [200, 210, 220, 230, 240, 250, 260, 270, 280, 290].map(rs);
  assert.equal(classifyDeal(rs(200), hist).label, 'excellent');
  assert.equal(classifyDeal(rs(235), hist).label, 'good');
  assert.equal(classifyDeal(rs(255), hist).label, 'average');
  assert.equal(classifyDeal(rs(300), hist).label, 'higher_than_usual');
  assert.equal(classifyDeal(rs(250), hist.slice(0, 5)).label, 'insufficient_data');
});

// ---------------- cart ----------------
test('cart: split plan beats single platform when cheaper; unavailable handled', () => {
  const charges = { deliveryFeePaise: rs(30), platformFeePaise: rs(10), taxAmountPaise: 0, smallOrderFeePaise: 0, smallOrderThresholdPaise: 0 };
  const groups = [
    { restaurantId: 'R1', restaurantName: 'A', platforms: {
      swiggy: { available: true, items: [{ unitPricePaise: rs(200), quantity: 1, packagingPaise: 0 }], charges, coupons: [] },
      zomato: { available: true, items: [{ unitPricePaise: rs(250), quantity: 1, packagingPaise: 0 }], charges, coupons: [] } } },
    { restaurantId: 'R2', restaurantName: 'B', platforms: {
      swiggy: { available: true, items: [{ unitPricePaise: rs(300), quantity: 1, packagingPaise: 0 }], charges, coupons: [] },
      zomato: { available: true, items: [{ unitPricePaise: rs(220), quantity: 1, packagingPaise: 0 }], charges, coupons: [] } } },
  ];
  const r = optimizeCart(groups, { now: NOW });
  assert.equal(r.split.totalPaise, rs(240 + 260));
  assert.equal(r.recommendation.plan, 'split');
  assert.equal(r.bestSinglePlatform.platformId, "zomato");
  assert.equal(r.bestSinglePlatform.totalPaise, rs(290 + 260));
  assert.equal(r.recommendation.savingsPaise, rs(50));
  groups[1].platforms.swiggy.available = false;
  const r2 = optimizeCart(groups, { now: NOW });
  assert.equal(r2.singlePlatform.find((s) => s.platformId === 'swiggy').feasible, false);
});

test('money helpers', () => {
  assert.equal(rupeesToPaise('249.50'), 24950);
  assert.equal(rupeesToPaise(''), null);
  assert.equal(formatINR(24900), '₹249');
});
