// Cashback vs instant discounts, and offer stacking (pure functions, no database).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeBill, couponCashback, couponDiscount } from '../src/algorithms/bill.js';
import { optimizeCoupons } from '../src/algorithms/coupons.js';

const charges = { deliveryFeePaise: 3000, platformFeePaise: 1000, smallOrderFeePaise: 0, smallOrderThresholdPaise: 0, taxRatePct: 5 };
const items = [{ unitPricePaise: 30000, quantity: 1, packagingPaise: 0 }];
const wallet = { code: 'DEMO-WALLET-SWI', platformId: 'swiggy', discountType: 'cashback', value: 10, minOrderPaise: 19900, maxDiscountPaise: 5000, paymentMethod: 'wallet' };
const flat = { code: 'FLAT40', platformId: 'swiggy', discountType: 'flat', value: 4000, minOrderPaise: 0 };

test('cashback is reported separately and never lowers the payable amount', () => {
  const base = computeBill({ items, charges });
  const withCb = computeBill({ items, charges, coupon: wallet });
  assert.equal(withCb.finalPaise, base.finalPaise);
  assert.equal(withCb.discountPaise, 0);
  assert.equal(withCb.cashbackPaise, 3000); // 10% of 300
  assert.equal(withCb.couponCode, 'DEMO-WALLET-SWI');
  assert.equal(base.cashbackPaise, 0);
  assert.equal(couponDiscount(wallet, 30000, 3000, items), 0);
});

test('cashback respects the cap and the minimum order', () => {
  assert.equal(couponCashback(wallet, 90000), 5000); // 10% of 900 capped at 50
  assert.equal(couponCashback(wallet, 15000), 0); // below Rs 199
  assert.equal(couponCashback(flat, 90000), 0); // not a cashback offer
});

test('optimiser: best instant coupon and best cashback are separate; not combinable unless both are stackable', () => {
  const r = optimizeCoupons({ items, charges }, [wallet, flat], { platformId: 'swiggy', user: { paymentMethod: 'wallet' } });
  assert.equal(r.best.code, 'FLAT40');
  assert.equal(r.bestCashback.code, 'DEMO-WALLET-SWI');
  assert.equal(r.bestCashback.cashbackPaise, 3000);
  assert.equal(r.bestCashback.combinableWithBest, false);
  assert.equal(r.finalBill.finalPaise, r.baseline.finalPaise - 4000); // the cashback is not deducted
  const cbEntry = r.evaluated.find((e) => e.code === 'DEMO-WALLET-SWI');
  assert.equal(cbEntry.savingsPaise, 0);
  const both = optimizeCoupons({ items, charges }, [{ ...wallet, stackable: true }, { ...flat, stackable: true }], { platformId: 'swiggy', user: { paymentMethod: 'wallet' } });
  assert.equal(both.bestCashback.combinableWithBest, true);
});

test('cashback needs its payment method; without it there is no bestCashback', () => {
  const r = optimizeCoupons({ items, charges }, [wallet], { platformId: 'swiggy', user: { paymentMethod: 'upi' } });
  assert.equal(r.bestCashback, null);
  assert.match(r.evaluated[0].reasons.join(), /wallet/);
});

test('an offer past its expiry is never applied, even if its stored status is still active', () => {
  const old = { ...flat, code: 'OLD', status: 'active', expiresAt: '2026-11-30T12:00:00Z' };
  const r = optimizeCoupons({ items, charges }, [old], { platformId: 'swiggy', now: new Date('2026-12-12T00:00:00Z'), user: {} });
  assert.equal(r.best, null);
  assert.match(r.evaluated[0].reasons.join(), /expired/);
  const marked = optimizeCoupons({ items, charges }, [{ ...old, status: 'expired', expiresAt: null }], { platformId: 'swiggy', user: {} });
  assert.match(marked.evaluated[0].reasons.join(), /coupon is expired/);
});
