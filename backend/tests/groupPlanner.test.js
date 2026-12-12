import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planGroupMeal, evaluatePlan, coverDP, dietAllows, dishRole, servingHalves, exclusionWords, dishMentions, validateDiets } from '../src/algorithms/groupPlanner.js';
import { optimizeCoupons } from '../src/algorithms/coupons.js';
import { allocate, equalSplit, customSplit, itemSplit, splitBill } from '../src/algorithms/split.js';

const dishes = JSON.parse(readFileSync(new URL('../../datasets/simulated/dishes.json', import.meta.url), 'utf8'));
const byId = new Map(dishes.map((d) => [d.dishId, d]));
const P = ['swiggy', 'zomato', 'toing'];

// Synthetic market: 3 restaurants. Prices = referencePriceRs × platform factor. R2 is missing on zomato.
const FACTOR = { swiggy: 1.1, zomato: 1.05, toing: 1 };
const FEES = { swiggy: { d: 3000, p: 1000 }, zomato: { d: 2500, p: 1200 }, toing: { d: 2000, p: 0 } };
const ETA = { swiggy: 30, zomato: 35, toing: 45 };
const MENUS = {
  R1: ['D001', 'D007', 'D008', 'D011', 'D015', 'D046', 'D049', 'D058', 'D026'], // biryani + pizza place
  R2: ['D013', 'D016', 'D017', 'D019', 'D059', 'D047', 'D051'], // pizza + burgers
  R3: ['D028', 'D029', 'D030', 'D032', 'D052', 'D053', 'D046'], // north indian (curries + naan)
};
const absent = new Set(['R2|zomato']);
function market(menus = MENUS) {
  const restaurants = new Map();
  for (const [rid, ids] of Object.entries(menus)) {
    const m = new Map();
    for (const id of ids) {
      const plats = P.filter((p) => !absent.has(`${rid}|${p}`));
      m.set(id, { minPaise: Math.round(byId.get(id).referencePriceRs * 100 * Math.min(...plats.map((p) => FACTOR[p]))), platforms: plats });
    }
    restaurants.set(rid, { restaurantId: rid, name: `Rest ${rid}`, distanceKm: 2, dishes: m });
  }
  const priceOrder = (rid, pid, items) => {
    if (absent.has(`${rid}|${pid}`)) return null;
    if (items.some((i) => !menus[rid].includes(i.dishId))) return { unavailable: true, missing: items.filter((i) => !menus[rid].includes(i.dishId)).map((i) => i.dishId) };
    const lines = items.map((i) => ({ dishId: i.dishId, unitPricePaise: Math.round(byId.get(i.dishId).referencePriceRs * 100 * FACTOR[pid]), quantity: i.quantity, packagingPaise: 0 }));
    const r = optimizeCoupons({ items: lines, charges: { deliveryFeePaise: FEES[pid].d, platformFeePaise: FEES[pid].p, smallOrderFeePaise: 0, smallOrderThresholdPaise: 0, taxRatePct: 5 } }, [], { platformId: pid, restaurantId: rid });
    return { bill: r.finalBill, coupon: r.best, etaMinutes: ETA[pid], rating: 4.2, dataType: 'simulated', lines };
  };
  return { restaurants, priceOrder, platformIds: P, dishes };
}
const req = (o) => ({ size: 4, diets: { veg: 0, nonveg: 0, vegan: 0, jain: 0, none: 4 }, budgetPaise: 80000, cards: [], members: [], maxEta: null, optimizeFor: 'value', ...o });
const plan = (o, menus) => planGroupMeal({ ...market(menus), request: req(o) });
const servingsOf = (items) => items.reduce((s, i) => s + (dishRole(byId.get(i.dishId)) === 'main' ? (servingHalves(byId.get(i.dishId)) / 2) * i.quantity : 0), 0);

test('diet facts: strict vegan/jain, roles and serving estimates', () => {
  assert.equal(dietAllows('veg', byId.get('D001')), false);
  assert.equal(dietAllows('veg', byId.get('D009')), false, 'egg is not vegetarian');
  assert.equal(dietAllows('vegan', byId.get('D007')), false, 'veg is not assumed vegan');
  assert.equal(dietAllows('jain', byId.get('D007')), false, 'nothing is assumed Jain');
  assert.equal(dishRole(byId.get('D032')), 'bread');
  assert.equal(dishRole(byId.get('D055')), 'side');
  assert.equal(dishRole(byId.get('D056')), 'main');
  assert.equal(servingHalves(byId.get('D011')), 4);
  assert.equal(servingHalves(byId.get('D002')), 1);
  assert.equal(validateDiets(4, { veg: 2, nonveg: 1, vegan: 0, jain: 0, none: 1 }), null);
  assert.match(validateDiets(4, { veg: 3, nonveg: 2, vegan: 0, jain: 0, none: 0 }), /add up to 5/);
});

test('coverDP finds the brute-force optimum', () => {
  const units = [
    { cost: 250, halves: 2, veg: false },
    { cost: 300, halves: 4, veg: true },
    { cost: 180, halves: 2, veg: true },
    { cost: 90, halves: 1, veg: false },
  ];
  for (const [nv, nt] of [[0, 8], [4, 8], [2, 6], [6, 6], [0, 3]]) {
    const r = coverDP(units, nv, nt, { capped: false });
    let best = Infinity;
    for (let a = 0; a <= 8; a++) for (let b = 0; b <= 4; b++) for (let c = 0; c <= 8; c++) for (let d = 0; d <= 8; d++) {
      const v = b * 4 + c * 2;
      const t = a * 2 + b * 4 + c * 2 + d;
      if (v >= nv && t >= nt) best = Math.min(best, a * 250 + b * 300 + c * 180 + d * 90);
    }
    assert.equal(r.cost, best, `need ${nv}/${nt}`);
    const got = r.counts.reduce((s, k, i) => s + k * units[i].cost, 0);
    assert.equal(got, best);
  }
});

for (const [size, budget] of [[2, 30000], [4, 80000], [10, 200000]]) {
  test(`${size} people with ₹${budget / 100}: valid plan within budget and enough servings`, () => {
    const out = plan({ size, budgetPaise: budget, diets: { veg: 0, nonveg: 0, vegan: 0, jain: 0, none: size } });
    assert.ok(out.plans.length >= 1, JSON.stringify(out.conflicts));
    for (const p of out.plans) {
      assert.ok(p.evaluation.chosen.totalPaise <= budget);
      assert.ok(servingsOf(p.items) >= size);
      assert.equal(p.evaluation.chosen.perPersonPaise, Math.ceil(p.evaluation.chosen.totalPaise / size));
    }
    assert.deepEqual(out.plans.flatMap((p) => p.labels).sort(), ['Best Overall Value', 'Fastest Delivery', 'Lowest Total Price']);
  });
}

test('mixed veg / non-veg group: enough vegetarian servings', () => {
  const out = plan({ size: 5, budgetPaise: 150000, diets: { veg: 3, nonveg: 2, vegan: 0, jain: 0, none: 0 } });
  assert.ok(out.plans.length);
  for (const p of out.plans) {
    const veg = p.items.filter((i) => dietAllows('veg', byId.get(i.dishId)) && dishRole(byId.get(i.dishId)) === 'main').reduce((s, i) => s + (servingHalves(byId.get(i.dishId)) / 2) * i.quantity, 0);
    assert.ok(veg >= 3, `veg servings ${veg}`);
    assert.ok(p.servings.enough);
  }
});

test('all-vegetarian group never gets a non-veg or egg dish', () => {
  const out = plan({ size: 4, budgetPaise: 150000, diets: { veg: 4, nonveg: 0, vegan: 0, jain: 0, none: 0 }, cards: ['desserts'], includeDrinks: true });
  assert.ok(out.plans.length);
  for (const p of out.plans) for (const i of p.items) assert.ok(dietAllows('veg', byId.get(i.dishId)), i.name);
});

test('vegan / Jain members: reported as a conflict, never silently served', () => {
  const out = plan({ size: 4, diets: { veg: 1, nonveg: 1, vegan: 1, jain: 1, none: 0 } });
  assert.equal(out.plans.length, 0);
  assert.ok(out.conflicts.some((c) => c.type === 'diet' && /vegan/i.test(c.message)));
  assert.ok(out.conflicts.some((c) => c.type === 'diet' && /jain/i.test(c.message)));
});

test('insufficient budget: no plan, explains the minimum and suggests a budget', () => {
  const out = plan({ size: 10, budgetPaise: 30000 });
  assert.equal(out.plans.length, 0);
  const b = out.conflicts.find((c) => c.type === 'budget');
  assert.ok(b, JSON.stringify(out.conflicts));
  assert.ok(b.minimumPaise > 30000);
  assert.ok(b.suggestedBudgetPaise >= b.minimumPaise);
});

test('member preferences are satisfied and conflicting ones are explained', () => {
  const members = [
    { name: 'A', diet: 'none', preferredFood: 'pizza', matchDishIds: ['D011', 'D013', 'D015', 'D016'] },
    { name: 'B', diet: 'none', preferredFood: 'chicken biryani', matchDishIds: ['D001', 'D003'] },
    { name: 'C', diet: 'veg', preferredFood: 'chicken biryani', matchDishIds: ['D001'] },
    { name: 'D', diet: 'none', spice: 'spicy' },
  ];
  const out = plan({ size: 4, budgetPaise: 150000, diets: { veg: 1, nonveg: 0, vegan: 0, jain: 0, none: 3 }, members, optimizeFor: 'satisfaction' });
  assert.ok(out.plans.length);
  const best = out.plans[0];
  const names = best.items.map((i) => i.name).join(', ');
  assert.ok(/pizza/i.test(names), names);
  assert.ok(/biryani/i.test(names), names);
  assert.ok(out.conflicts.some((c) => c.type === 'preference' && /C asked for chicken biryani/.test(c.message)));
  assert.ok(!best.items.some((i) => i.forMembers.includes(2) && !dietAllows('veg', byId.get(i.dishId))), 'vegetarian member never assigned a non-veg pick');
});

test('allergy words exclude dishes but the plan carries an unverified warning', () => {
  assert.ok(exclusionWords('dairy').includes('paneer'));
  assert.ok(dishMentions(byId.get('D008'), exclusionWords('paneer')));
  const out = plan({ size: 3, budgetPaise: 150000, diets: { veg: 0, nonveg: 0, vegan: 0, jain: 0, none: 3 }, members: [{ name: 'A', allergies: 'dairy' }] });
  for (const p of out.plans) for (const i of p.items) assert.ok(!dishMentions(byId.get(i.dishId), exclusionWords('dairy')), i.name);
  assert.ok(out.notes.some((n) => /no verified allergen data/i.test(n)));
});

test('missing platform pricing: platform marked unavailable, never priced', () => {
  const m = market();
  const ev = evaluatePlan({ items: [{ restaurantId: 'R2', dishId: 'D017', quantity: 2 }], dishes, restaurants: m.restaurants, priceOrder: m.priceOrder, platformIds: P, request: req({ size: 2 }) });
  const z = ev.evaluation.platforms.find((p) => p.platformId === 'zomato');
  assert.equal(z.feasible, false);
  assert.ok(ev.evaluation.platforms.filter((p) => p.feasible).length === 2);
});

test('unavailable dish on a platform is reported', () => {
  const m = market();
  const ev = evaluatePlan({ items: [{ restaurantId: 'R1', dishId: 'D099', quantity: 1 }], dishes, restaurants: m.restaurants, priceOrder: m.priceOrder, platformIds: P, request: req({ size: 2 }) });
  assert.equal(ev.valid, false);
  assert.ok(ev.violations.some((v) => /No platform/.test(v)));
});

test('max delivery time is a hard constraint when estimates exist', () => {
  const out = plan({ size: 2, budgetPaise: 100000, maxEta: 20 });
  assert.equal(out.plans.length, 0);
  assert.ok(out.conflicts.some((c) => c.type === 'delivery'));
  const ok = plan({ size: 2, budgetPaise: 100000, maxEta: 30 });
  for (const p of ok.plans) assert.ok(p.evaluation.chosen.etaMinutes <= 30);
});

test('single platform only never returns a multi-platform plan', () => {
  const out = plan({ size: 4, budgetPaise: 200000, singlePlatformOnly: true, members: [{ name: 'A', matchDishIds: ['D019'], preferredFood: 'burger' }, { name: 'B', matchDishIds: ['D029'], preferredFood: 'butter chicken' }] });
  for (const p of out.plans) assert.equal(p.evaluation.chosen.type, 'single');
});

test('split methods add up exactly, including rounding', () => {
  assert.deepEqual(allocate(100, [1, 1, 1]), [34, 33, 33]);
  assert.equal(allocate(-100, [1, 1, 1]).reduce((a, b) => a + b, 0), -100);
  const e = equalSplit(80001, 3);
  assert.equal(e.amounts.reduce((a, b) => a + b, 0), 80001);
  const capped = equalSplit(90000, 3, [10000, null, null]);
  assert.deepEqual(capped.amounts, [10000, 40000, 40000]);
  const c = customSplit(1000, [400, 300]);
  assert.equal(c.unallocatedPaise, 300);
  assert.equal(c.balanced, false);
  const it = itemSplit(100000, [{ amountPaise: 30000, assignees: [0] }, { amountPaise: 45000, assignees: [1, 2] }, { amountPaise: 9000, assignees: [] }], 3);
  assert.equal(it.amounts.reduce((a, b) => a + b, 0), 100000);
  assert.deepEqual(it.foodPaise, [33000, 25500, 25500]); // own item + a third of the unassigned 9000
  assert.equal(it.sharedTotalPaise, 16000); // fees/taxes net of discounts, split equally
  assert.deepEqual(it.amounts, [33000 + 5334, 25500 + 5333, 25500 + 5333]);
  const s = splitBill({ method: 'equal', totalPaise: 1001, size: 4 });
  assert.equal(s.allocatedPaise, 1001);
  assert.equal(s.roundingAdjustmentPaise, 1);
});

test('dietAllows reads the catalogue flags isVegan / isJain (unknown is never assumed)', () => {
  const poha = { foodType: 'veg', isVegan: true, isJain: null };
  const kheer = { foodType: 'veg', isVegan: false, isJain: true };
  const paneer = { foodType: 'veg', isVegan: null, isJain: null };
  assert.equal(dietAllows('vegan', poha), true);
  assert.equal(dietAllows('jain', kheer), true);
  assert.equal(dietAllows('vegan', paneer), false);
  assert.equal(dietAllows('jain', paneer), false);
  assert.equal(dietAllows('jain', poha), false);
  assert.equal(dietAllows('vegan', { foodType: 'vegan' }), true); // legacy field still honoured
});
