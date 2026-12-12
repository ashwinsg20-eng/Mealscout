// Smart Bill Scanner: parser, reconciliation, health score, portion matching, image sniffing.
// OCR rows in fixtures-ocr-rows.json are REAL RapidOCR output for synthetic, invented bills.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseBill, amountsIn, reconcile, misreadSuggestions, redact, flatten } from '../src/algorithms/billParser.js';
import { billHealthScore } from '../src/algorithms/billScore.js';
import { sniffImage, statedPortion, breakdown } from '../src/services/billService.js';

const FX = JSON.parse(readFileSync(new URL('./fixtures-ocr-rows.json', import.meta.url), 'utf8'));
const row = (...cells) => ({ text: cells.join('  '), score: 0.95, cells: cells.map((t) => ({ text: t, score: 0.95 })) });
const v = (b, k) => b.charges[k].value;

test('amounts: ₹ / Rs / misread ₹, decimals, minus, units and FREE', () => {
  assert.deepEqual(amountsIn('₹1,234.50').map((a) => a.paise), [123450]);
  assert.deepEqual(amountsIn('Rs. 46').map((a) => a.paise), [4600]);
  assert.deepEqual(amountsIn('Z46').map((a) => a.paise), [4600]); // ₹ read as Z
  assert.equal(amountsIn('-₹120')[0].negative, true);
  assert.equal(amountsIn('− ₹40')[0].negative, true);
  assert.deepEqual(amountsIn('Delivery Fee | 4.2 kms').map((a) => a.paise), []); // distance, not money
  assert.deepEqual(amountsIn('48,35').map((a) => a.paise), [4835]); // decimal comma
  assert.deepEqual(amountsIn('₹1,23,456').map((a) => a.paise), [12345600]); // Indian grouping
  assert.deepEqual(amountsIn('2O9').map((a) => a.paise), [20900]); // O read for 0
  assert.equal(amountsIn('FREE')[0].paise, 0);
});

test('Swiggy multi-item bill with coupon (real OCR rows): items, charges, final, reconciles', () => {
  const { bill, reconciliation } = parseBill(FX.swiggy);
  assert.equal(bill.platform.id, 'swiggy');
  assert.equal(bill.restaurant.value, 'Konkan Kitchen - Nerul');
  assert.deepEqual(bill.items.map((i) => [i.name, i.quantity, i.linePaise]), [['Chicken Dum Biryani', 2, 59800], ['Paneer Butter Masala', 1, 28900]]);
  assert.equal(v(bill, 'subtotalPaise'), 88700);
  assert.equal(v(bill, 'deliveryPaise'), 4600); // "4.2 kms" ignored
  assert.equal(v(bill, 'platformFeePaise'), 1000);
  assert.equal(v(bill, 'packagingPaise'), 3000);
  assert.equal(v(bill, 'taxPaise'), 4835);
  assert.equal(v(bill, 'discountPaise'), 12000);
  assert.equal(v(bill, 'finalPaise'), 90135);
  assert.equal(v(bill, 'otherPaise'), null); // unknown, not zero
  assert.equal(reconciliation.ok, true);
  assert.equal(reconciliation.additionalPaise, 13435);
  assert.equal(reconciliation.additionalPct, 14.9);
});

test('Zomato blurry JPEG (real OCR rows): prefix quantity, order id ignored, Grand Total', () => {
  const { bill, reconciliation } = parseBill(FX.zomato_blurry);
  assert.equal(bill.platform.id, 'zomato');
  assert.equal(bill.restaurant.value, 'Box Bowl Desi');
  assert.deepEqual(bill.items.map((i) => [i.name, i.quantity, i.linePaise]), [['Veg Dum Biryani', 1, 24900]]);
  assert.equal(v(bill, 'finalPaise'), 32345);
  assert.ok(bill.ignoredPersonalRows >= 1); // "Order #ZM… · Delivered"
  assert.equal(reconciliation.ok, true);
});

test('EatClub quantity column, EatSure FREE delivery + sub-brand restaurant, Toing camera photo', () => {
  const ec = parseBill(FX.eatclub);
  assert.deepEqual(ec.bill.items.map((i) => [i.name, i.quantity, i.linePaise]), [['Masala Dosa', 2, 23800], ['Cold Coffee', 1, 12900]]);
  assert.equal(ec.reconciliation.ok, true);
  const es = parseBill(FX.eatsure);
  assert.equal(es.bill.platform.id, 'eatsure');
  assert.equal(es.bill.restaurant.value, 'Behrouz Biryani');
  assert.equal(v(es.bill, 'deliveryPaise'), 0); // "FREE" is a known zero
  assert.equal(v(es.bill, 'platformFeePaise'), 1200); // Handling fee
  assert.equal(v(es.bill, 'packagingPaise'), null);
  assert.equal(es.reconciliation.ok, true);
  const tp = parseBill(FX.toing_photo);
  assert.equal(tp.bill.platform.id, 'toing');
  assert.deepEqual(tp.bill.items.map((i) => [i.name, i.quantity]), [['Vada Pav', 3]]);
  assert.equal(tp.reconciliation.ok, true);
});

test('CGST + SGST are summed, negative fee becomes a discount, "You saved" is not double-counted', () => {
  const { bill, reconciliation } = parseBill([
    row('Pizza Hub'), row('Margherita Pizza (Medium) x 1', '₹299'), row('Item Total', '₹299'), row('Delivery fee', '₹40'), row('Delivery discount', '-₹40'),
    row('CGST', '₹7.48'), row('SGST', '₹7.48'), row('You saved ₹40 on this order'), row('To Pay', '₹313.96'),
  ]);
  assert.equal(v(bill, 'taxPaise'), 1496);
  assert.equal(v(bill, 'discountPaise'), 4000);
  assert.equal(reconciliation.ok, true);
  assert.equal(bill.platform, null);
  assert.match(bill.notes.join(' '), /platform/i);
});

test('personal data rows are ignored and redacted; never become items or the restaurant', () => {
  const { bill } = parseBill([
    row('Swiggy'), row('Delivered to Home'), row('Flat 12, Palm Beach Road, Sector 19'), row('Call +91 98765 43210'), row('Paid via UPI ending 4321'),
    row('Spice Route'), row('Paneer Tikka x 1', '₹220'), row('Item Total', '₹220'), row('To Pay', '₹250'),
  ]);
  assert.equal(bill.restaurant.value, 'Spice Route');
  assert.deepEqual(bill.items.map((i) => i.name), ['Paneer Tikka']);
  assert.ok(bill.ignoredPersonalRows >= 3);
  assert.equal(redact('Call 9876543210 or a@b.com, Order ID: XY12345, PIN 400706'), 'Call [phone] or [redacted], Order [id], PIN [pin]');
});

test('reconciliation flags inconsistencies and unknowns instead of guessing', () => {
  const r = reconcile({ items: [{ name: 'A', quantity: 1, linePaise: 20000 }], subtotalPaise: 20000, deliveryPaise: 3000, finalPaise: 26000 });
  assert.equal(r.ok, false);
  assert.match(r.checks.find((c) => c.id === 'total').message, /₹30\.00 of the final amount is not explained/);
  assert.ok(r.unknownFields.includes('taxPaise'));
  const r2 = reconcile({ items: [{ name: 'A', quantity: 1, linePaise: 20000 }], subtotalPaise: null, finalPaise: null });
  assert.equal(r2.subtotalSource, 'items');
  assert.equal(r2.checks.find((c) => c.id === 'total').ok, null);
});

test('₹-read-as-7 misread is only SUGGESTED, and only when it makes the bill add up', () => {
  const b = { items: [{ name: 'Thali', quantity: 1, linePaise: 19900 }], subtotalPaise: 19900, deliveryPaise: 74600 /* "₹46" read as "746" */, taxPaise: 995, finalPaise: 25495 };
  const s = misreadSuggestions(b);
  assert.deepEqual(s.map((x) => [x.path, x.to]), [['deliveryPaise', 4600]]);
  assert.equal(b.deliveryPaise, 74600, 'the bill itself is never modified');
  assert.deepEqual(misreadSuggestions({ ...b, deliveryPaise: 4600 }), []);
});

test('health score: transparent weights, needs price + charges, bands', () => {
  const s = billHealthScore({ finalPaise: 32345, subtotalPaise: 24900, additionalPaise: 7445, discountPaise: null, cheapestComparablePaise: 21495 });
  assert.equal(s.available, true);
  assert.deepEqual(s.parts, { price: 33, charges: 42 }); // 21495/32345 = 0.665 → 33; 23% extra → 42
  assert.equal(s.score, Math.round((33.07 * 0.5 + 42.46 * 0.35) / 0.85));
  assert.equal(s.label, 'Better alternatives available');
  const best = billHealthScore({ finalPaise: 30000, subtotalPaise: 28000, additionalPaise: 2000, discountPaise: 5600, cheapestComparablePaise: 31000 });
  assert.equal(best.label, 'Excellent value');
  assert.equal(billHealthScore({ finalPaise: 30000, subtotalPaise: 28000, additionalPaise: 2000, cheapestComparablePaise: null }).available, false);
});

test('portion on the bill must match the dataset portion; image types are sniffed by content', () => {
  assert.deepEqual(statedPortion('Mutton Biryani (Half)').allowed, ['half']);
  assert.deepEqual(statedPortion('Veg Momos 8 pcs').allowed, ['8 pcs']);
  assert.equal(statedPortion('Masala Dosa'), null);
  assert.equal(sniffImage(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])), 'image/png');
  assert.equal(sniffImage(Buffer.from('RIFF\0\0\0\0WEBPVP8 ')), 'image/webp');
  assert.equal(sniffImage(Buffer.from('<?php echo 1; ?>')), null);
});

test('breakdown: discount kept separate from positive segments; unknown segments listed', () => {
  const { bill } = parseBill(FX.swiggy);
  const bd = breakdown(flatten(bill));
  assert.equal(bd.discountPaise, 12000);
  assert.equal(bd.grossPaise, 88700 + 4600 + 1000 + 3000 + 4835);
  assert.ok(bd.segments.every((s) => s.paise == null || s.paise >= 0));
  assert.deepEqual(bd.unknown, ['other']);
});

test('payment line never becomes an amount from card digits; used as final only as a flagged fallback', () => {
  const { bill } = parseBill([row('Cafe Uno'), row('Cold Coffee x 1', '₹129'), row('Item Total', '₹129'), row('Paid via UPI ending 4321', '₹150')]);
  assert.equal(v(bill, 'finalPaise'), 15000);
  assert.ok(bill.charges.finalPaise.confidence < 0.8);
  assert.match(bill.notes.join(' '), /payment line/);
});

test('item rows: quantity and price in the same cell, struck-through prices, numeric dish names', () => {
  const one = (text) => parseBill([{ text, score: 0.95 }, { text: 'Grand Total ₹999', score: 0.95 }]).bill.items[0];
  const pick = (i) => ({ name: i.name, quantity: i.quantity, assumed: i.quantityAssumed, linePaise: i.linePaise });
  assert.deepEqual(pick(one('Paneer Butter Masala x 1 ₹240')), { name: 'Paneer Butter Masala', quantity: 1, assumed: false, linePaise: 24000 });
  assert.deepEqual(pick(one('Paneer Tikka 2 ₹480')), { name: 'Paneer Tikka', quantity: 2, assumed: false, linePaise: 48000 });
  assert.deepEqual(pick(one('2 x Masala Dosa ₹180')), { name: 'Masala Dosa', quantity: 2, assumed: false, linePaise: 18000 });
  assert.deepEqual(pick(one('Veg Biryani ₹300 ₹250')), { name: 'Veg Biryani', quantity: 1, assumed: true, linePaise: 25000 }); // struck-through price dropped
  assert.deepEqual(pick(one('Chicken 65 ₹220')), { name: 'Chicken 65', quantity: 1, assumed: true, linePaise: 22000 }); // dish name, not a quantity
});
