// India dataset: discount types, multilingual matching and dish filters (pure functions, no database).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeBill, couponDiscount } from '../src/algorithms/bill.js';
import { optimizeCoupons } from '../src/algorithms/coupons.js';
import { hasNativeScript, nativeSimilarity, normaliseScript } from '../src/algorithms/textMatch.js';
import { dishMatchesFilters, queryConflict } from '../src/services/comparisonService.js';

const charges = { deliveryFeePaise: 3000, platformFeePaise: 1000, smallOrderFeePaise: 0, smallOrderThresholdPaise: 0, taxRatePct: 5 };

test('BOGO: the cheaper unit of every pair is free; needs 2 units', () => {
  const items = [{ unitPricePaise: 20000, quantity: 1, packagingPaise: 0 }, { unitPricePaise: 15000, quantity: 2, packagingPaise: 0 }];
  // units 200,150,150 -> every 2nd free: 150
  assert.equal(couponDiscount({ discountType: 'bogo', value: 0 }, 50000, 3000, items), 15000);
  const one = optimizeCoupons({ items: [{ unitPricePaise: 20000, quantity: 1, packagingPaise: 0 }], charges }, [{ code: 'B', platformId: 'swiggy', discountType: 'bogo', value: 0 }], { platformId: 'swiggy', user: {} });
  assert.equal(one.best, null);
  assert.match(one.evaluated[0].reasons.join(), /at least 2 items/);
});

test('combo: flat value only when minItems units are ordered together, never below zero', () => {
  const c = { code: 'C', platformId: 'zomato', discountType: 'combo', value: 3000, minItems: 2 };
  const two = computeBill({ items: [{ unitPricePaise: 10000, quantity: 2, packagingPaise: 0 }], charges, coupon: c });
  assert.equal(two.discountPaise, 3000);
  const r = optimizeCoupons({ items: [{ unitPricePaise: 10000, quantity: 1, packagingPaise: 0 }], charges }, [c], { platformId: 'zomato', user: {} });
  assert.equal(r.best, null);
  assert.equal(couponDiscount({ discountType: 'combo', value: 999999 }, 1000, 0, [{ unitPricePaise: 500, quantity: 2 }]), 1000);
});

test('expired and not-yet-started festival offers are never applied; offerKind is reported', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  const coupons = [
    { code: 'X1', platformId: 'swiggy', discountType: 'percentage', value: 20, expiresAt: '2026-12-01T00:00:00Z', offerKind: 'festival' },
    { code: 'X2', platformId: 'swiggy', discountType: 'percentage', value: 20, startsAt: '2026-12-20T00:00:00Z', expiresAt: '2026-12-26T00:00:00Z', offerKind: 'festival', campaign: 'Christmas' },
  ];
  const r = optimizeCoupons({ items: [{ unitPricePaise: 30000, quantity: 1, packagingPaise: 0 }], charges }, coupons, { platformId: 'swiggy', now, user: {} });
  assert.equal(r.best, null);
  assert.deepEqual(r.evaluated.map((e) => e.reasons[0]), ['expired', 'not started yet']);
  assert.equal(r.evaluated[1].campaign, 'Christmas');
});

test('native-script matching keeps vowel signs and matches Hindi / Tamil names', () => {
  assert.equal(hasNativeScript('बिरयानी'), true);
  assert.equal(hasNativeScript('biryani'), false);
  assert.equal(normaliseScript('चिकन  बिरयानी!'), 'चिकन बिरयानी');
  assert.ok(nativeSimilarity('बिरयानी', 'चिकन बिरयानी') >= 0.9);
  assert.ok(nativeSimilarity('இட்லி', 'இட்லி') === 1);
  assert.ok(nativeSimilarity('डोसा', 'चिकन बिरयानी') < 0.5);
});

test('dish filters only act on data that exists (unknown Jain status is not shown as Jain)', () => {
  const dal = { foodType: 'veg', isVegan: false, isJain: null, spiceLevel: 1, allergens: ['milk'], category: 'north indian', categories: ['dal'] };
  const chikki = { foodType: 'veg', isVegan: true, isJain: true, spiceLevel: 0, allergens: ['peanut'], category: 'desserts' };
  assert.equal(dishMatchesFilters(dal, { diet: 'jain' }), false);
  assert.equal(dishMatchesFilters(chikki, { diet: 'jain' }), true);
  assert.equal(dishMatchesFilters(dal, { diet: 'vegan' }), false);
  assert.equal(dishMatchesFilters(chikki, { excludeAllergens: ['peanut'] }), false);
  assert.equal(dishMatchesFilters(dal, { maxSpice: 0 }), false);
  assert.equal(dishMatchesFilters(dal, { category: 'dal' }), true);
  assert.equal(dishMatchesFilters(dal, { maxCalories: 500 }), false, 'no nutrition data -> not claimed to fit a calorie limit');
});

test('search guard: a query naming a diet/protein never gets a conflicting dish as a direct match', () => {
  const byId = new Map([
    ['A', { dishId: 'A', canonicalName: 'Chicken Dum Biryani', foodType: 'non-veg' }],
    ['B', { dishId: 'B', canonicalName: 'Paneer Biryani', foodType: 'veg' }],
    ['C', { dishId: 'C', canonicalName: 'Mutton Biryani', foodType: 'non-veg' }],
    ['D', { dishId: 'D', canonicalName: 'Veg Dum Biryani', foodType: 'veg' }],
  ]);
  const chicken = queryConflict('chiken biryani', byId);
  assert.deepEqual(['A', 'B', 'C', 'D'].map(chicken), [false, true, true, true]);
  const veg = queryConflict('veg biryani', byId);
  assert.deepEqual(['A', 'B', 'C', 'D'].map(veg), [true, false, true, false]);
  const plain = queryConflict('biryani', byId);
  assert.deepEqual(['A', 'B', 'C', 'D'].map(plain), [false, false, false, false]);
});
