// LIVE end-to-end workflow tests: real MongoDB data, real Python AI / OCR service, real HTTP.
// Not part of `npm test` (that suite uses an in-memory DB). Start the stack first, then:
//   npm run test:live                       (from backend/)
// Optional admin checks: set LIVE_ADMIN_EMAIL and LIVE_ADMIN_PASSWORD for an existing admin account.
// The suite creates one throwaway user (e2e-<time>@example.test) and deletes it again at the end.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import { mkdtempSync } from 'node:fs';

const API = process.env.LIVE_API || 'http://localhost:5000/api';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const NERUL = { locality: 'Nerul' };
const GPS = { lat: 19.033, lng: 73.0297, radiusKm: 7 }; // what the app sends after the location picker

/** Minimal browser-like client: cookie jar + double-submit CSRF header, like the React app. */
function client() {
  const jar = new Map();
  return async function call(method, p, body, { headers: extra = {} } = {}) {
    const headers = { Accept: 'application/json', ...extra };
    const isForm = body instanceof FormData;
    if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
    if (jar.size) headers.Cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    if (!['GET', 'HEAD'].includes(method) && jar.get('ms_csrf')) headers['X-CSRF-Token'] = decodeURIComponent(jar.get('ms_csrf'));
    const res = await fetch(API + p, { method, headers, body: body === undefined ? undefined : isForm ? body : JSON.stringify(body) });
    for (const c of res.headers.getSetCookie?.() || []) {
      const [kv] = c.split(';');
      const i = kv.indexOf('=');
      const k = kv.slice(0, i);
      const v = kv.slice(i + 1);
      if (v && !/expires=Thu, 01 Jan 1970/i.test(c)) jar.set(k, v);
      else jar.delete(k);
    }
    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
    return { status: res.status, data, headers: res.headers };
  };
}
const guest = client();
const sumBill = (b) => b.subtotalPaise + b.deliveryPaise + b.platformFeePaise + b.packagingPaise + b.taxPaise + b.smallOrderFeePaise + b.otherChargesPaise - b.discountPaise;
const OFFICIAL = { swiggy: 'swiggy.com', zomato: 'zomato.com', eatclub: 'eatclub.in', eatsure: 'eatsure.com', toing: 'toing.in' };

// ---------------------------------------------------------------- 0. stack is up
test('stack: API ready, MongoDB up, AI service up', async () => {
  const r = await guest('GET', '/ready');
  assert.equal(r.status, 200, `API not reachable at ${API}: start the stack (start-mealscout.ps1)`);
  assert.equal(r.data.database, 'up');
  assert.equal(r.data.aiService, 'up');
});

// ---------------------------------------------------------------- 2. search & comparison
test('search: typo correction, Hindi script, restaurant name, location-specific results', async () => {
  const typo = await guest('GET', `/foods/search?q=${encodeURIComponent('chiken biryani')}&locality=Nerul&limit=10`);
  assert.equal(typo.status, 200);
  assert.ok(typo.data.results.length > 0);
  assert.match(typo.data.results[0].dishName, /chicken/i);
  assert.equal(typo.data.dataMode, 'demo');
  assert.ok(typo.data.disclaimer, 'simulated-data disclaimer present');

  const hindi = await guest('GET', `/foods/search?q=${encodeURIComponent('पनीर बटर मसाला')}&locality=Nerul&limit=5`);
  assert.equal(hindi.status, 200);
  assert.match(hindi.data.results[0].dishName, /paneer butter masala/i);

  const resto = await guest('GET', `/foods/search?q=${encodeURIComponent('Biryani Bay')}&locality=Nerul&limit=10`);
  assert.ok(resto.data.results.some((x) => x.restaurantName === 'Biryani Bay'));

  const delhi = await guest('GET', '/foods/search?q=biryani&lat=28.6139&lng=77.209&limit=10');
  assert.equal(delhi.status, 200);
  const nerulIds = new Set(typo.data.results.map((x) => x.restaurantId));
  assert.ok(delhi.data.results.every((x) => !nerulIds.has(x.restaurantId)), 'a different city returns different outlets');
});

test('search: suggestions (English + Hindi) and categories', async () => {
  const s = await guest('GET', '/foods/suggestions?q=bir');
  assert.ok(s.data.suggestions.some((x) => /biryani/i.test(x.label)));
  const h = await guest('GET', `/foods/suggestions?q=${encodeURIComponent('पनीर')}`);
  assert.ok(h.data.suggestions.length > 0);
  const c = await guest('GET', '/foods/categories');
  assert.ok(c.data.categories.length >= 8);
});

test('search: veg / non-veg / vegan / Jain filters return only matching dishes', async () => {
  const get = async (diet) => (await guest('GET', `/foods/search?q=&locality=Nerul&diet=${diet}&limit=60`)).data.results;
  const veg = await get('veg');
  assert.ok(veg.length && veg.every((x) => x.foodType === 'veg' || x.foodType === 'vegan'));
  const nonveg = await get('non-veg');
  assert.ok(nonveg.length && nonveg.every((x) => x.foodType === 'non-veg'));
  const vegan = await get('vegan');
  assert.ok(vegan.length && vegan.every((x) => x.isVegan === true || x.foodType === 'vegan'));
  const jain = await get('jain');
  assert.ok(jain.length && jain.every((x) => x.isJain === true));
});

test('search: price sort is ascending by final payable amount', async () => {
  const r = await guest('GET', '/foods/search?q=biryani&locality=Nerul&sort=final&limit=20');
  const finals = r.data.results.map((x) => x.bestFinalPaise).filter((x) => x != null);
  assert.ok(finals.length > 3);
  assert.deepEqual(finals, [...finals].sort((a, b) => a - b));
});

test('compare: every bill adds up (item + delivery + fees + packaging + tax − discount), official links, simulated label', async () => {
  const r = await guest('POST', '/compare', { dishId: 'D002', location: NERUL });
  assert.equal(r.status, 200);
  assert.ok(r.data.ranked.length >= 2);
  for (const o of r.data.ranked.filter((x) => x.bill?.complete)) {
    assert.equal(sumBill(o.bill), o.bill.finalPaise, `bill arithmetic for ${o.platformId}`);
    if (o.bestCoupon) {
      assert.ok(o.bill.finalPaise <= o.baselineBill.finalPaise, 'a coupon never makes the bill dearer');
      assert.equal(o.bill.couponCode, o.bestCoupon.code);
    }
  }
  assert.equal(r.data.dataMode, 'demo');
  const p = await guest('GET', '/platforms');
  for (const pl of p.data.platforms || p.data) {
    if ((pl.platformId || pl.id) === 'direct') continue; // local restaurants on no app have no official website
    const url = pl.website || pl.url;
    assert.ok(url && new URL(url).hostname.endsWith(OFFICIAL[pl.platformId || pl.id]), `official domain for ${pl.platformId}`);
  }
});

test('compare: the user radius from the location picker is honoured', async () => {
  const near = await guest('POST', '/compare', { dishId: 'D002', location: { ...GPS, radiusKm: 3 } });
  const far = await guest('POST', '/compare', { dishId: 'D002', location: { ...GPS, radiusKm: 15 } });
  assert.equal(near.status, 200);
  assert.equal(near.data.radiusKm, 3);
  assert.equal(far.data.radiusKm, 15);
  assert.ok(far.data.ranked.length >= near.data.ranked.length);
});

// ---------------------------------------------------------------- 3. Smart Budget Finder
test('budget finder: every meal fits the final payable budget; counts grow with the budget', async () => {
  let prev = -1;
  for (const budget of [100, 200, 400, 1000]) {
    const r = await guest('GET', `/deals?lat=${GPS.lat}&lng=${GPS.lng}&radiusKm=7&budget=${budget}&limit=60`);
    assert.equal(r.status, 200);
    assert.ok(r.data.deals.every((d) => d.finalPaise <= budget * 100), `nothing over ₹${budget}`);
    assert.ok(r.data.deals.every((d) => d.dataType === 'simulated'));
    assert.ok(r.data.deals.length >= prev, 'more budget never means fewer meals');
    prev = r.data.deals.length;
  }
  const veg = await guest('GET', `/deals?locality=Nerul&budget=300&diet=veg&limit=60`);
  assert.ok(veg.data.deals.every((d) => d.foodType === 'veg' || d.foodType === 'vegan'));
});

// ---------------------------------------------------------------- 4. Group planner
test('group planner: plan within budget, diets respected, equal + custom split add up', async () => {
  const r = await guest('POST', '/group/plan', { size: 4, diets: { veg: 2, nonveg: 2, vegan: 0, jain: 0, none: 0 }, budgetPaise: 150000, location: GPS });
  assert.equal(r.status, 200);
  const best = r.data.plans[0];
  assert.ok(best && best.valid);
  assert.ok(best.evaluation.chosen.totalPaise <= 150000);
  assert.ok(best.servings.vegNeeded <= best.servings.veg);

  const vegan = await guest('POST', '/group/plan', { size: 4, diets: { veg: 0, nonveg: 2, vegan: 2, jain: 0, none: 0 }, budgetPaise: 150000, location: NERUL });
  assert.ok(vegan.data.plans.length > 0, 'verified vegan dishes are found (isVegan flag)');

  const tight = await guest('POST', '/group/plan', { size: 10, diets: { veg: 5, nonveg: 5, vegan: 0, jain: 0, none: 0 }, budgetPaise: 10000, location: NERUL });
  assert.equal(tight.status, 200);
  assert.ok(tight.data.conflicts.some((c) => c.type === 'budget' && c.message && c.suggestion), 'explains why no plan fits');

  const eq = await guest('POST', '/group/split', { method: 'equal', totalPaise: 100000, size: 3 });
  assert.equal(eq.data.amounts.reduce((a, b) => a + b, 0), 100000);
  const cu = await guest('POST', '/group/split', { method: 'custom', totalPaise: 100000, size: 3, customAmounts: [50000, 30000, 20000] });
  assert.equal(cu.data.balanced, true);
});

// ---------------------------------------------------------------- 5. Bill scanner (real local OCR)
let billsDir = null;
function syntheticBills() {
  if (billsDir) return billsDir;
  const py = path.join(ROOT, 'ai-service', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  if (!existsSync(py)) return null;
  billsDir = mkdtempSync(path.join(os.tmpdir(), 'ms-bills-'));
  execFileSync(py, ['-I', path.join(ROOT, 'ai-service', 'tests', 'fixtures', 'make_bills.py'), billsDir], { stdio: 'ignore' });
  return billsDir;
}
const upload = (file, type, name) => {
  const fd = new FormData();
  fd.append('image', new Blob([file], { type }), name);
  return fd;
};

test('bill scanner: OCR → parse → confirm → compare, with simulated-savings label', async (t) => {
  const dir = syntheticBills();
  if (!dir) return t.skip('ai-service venv missing');
  const ocr = await guest('POST', '/bills/ocr', upload(readFileSync(path.join(dir, 'swiggy_multi_coupon.png')), 'image/png', 'bill.png'));
  assert.equal(ocr.status, 200, JSON.stringify(ocr.data).slice(0, 300));
  assert.equal(ocr.data.ocr.local, true, 'OCR runs locally');
  const parsed = await guest('POST', '/bills/parse', { rows: ocr.data.rows });
  const bill = parsed.data.bill;
  assert.equal(bill.platform.id, 'swiggy');
  assert.match(bill.restaurant.value, /Konkan Kitchen/);
  const names = bill.items.map((i) => `${i.name} x${i.quantity}`);
  assert.ok(names.includes('Chicken Dum Biryani x2'), names.join(', '));
  assert.ok(names.includes('Paneer Butter Masala x1'), names.join(', '));
  assert.equal(bill.charges.finalPaise.value, 90135);

  const confirmed = { platformId: 'swiggy', restaurantName: bill.restaurant.value, items: bill.items.map(({ name, quantity, linePaise }) => ({ name, quantity, linePaise })), finalPaise: 90135 };
  const unconfirmed = await guest('POST', '/bills/compare', { bill: confirmed, location: GPS });
  assert.equal(unconfirmed.status, 400, 'user must confirm the extracted bill first');
  const cmp = await guest('POST', '/bills/compare', { bill: confirmed, confirmed: true, location: GPS });
  assert.equal(cmp.status, 200, JSON.stringify(cmp.data).slice(0, 300));
  assert.equal(cmp.data.dataMode, 'demo');
});

test('bill scanner: blurry photo still reads; invalid / spoofed files are rejected; personal data redacted', async (t) => {
  const dir = syntheticBills();
  if (!dir) return t.skip('ai-service venv missing');
  const blurry = await guest('POST', '/bills/ocr', upload(readFileSync(path.join(dir, 'zomato_blurry.jpg')), 'image/jpeg', 'b.jpg'));
  assert.ok([200, 422].includes(blurry.status), `blurry handled (got ${blurry.status})`);
  const txt = await guest('POST', '/bills/ocr', upload(Buffer.from('not an image'), 'text/plain', 'x.txt'));
  assert.equal(txt.status, 400);
  const spoof = await guest('POST', '/bills/ocr', upload(Buffer.from('<script>alert(1)</script>'), 'image/png', 'x.png'));
  assert.equal(spoof.status, 400, 'content is checked by magic bytes, not the declared type');
  const parsed = await guest('POST', '/bills/parse', { rows: [{ text: 'Deliver to Flat 12, Call 9876543210' }, { text: 'Order ID #ABC123456' }, { text: 'Veg Thali ₹180' }, { text: 'Grand Total ₹200' }] });
  const dump = JSON.stringify(parsed.data);
  assert.ok(!dump.includes('9876543210') && !dump.includes('ABC123456'), 'phone and order id never echoed back');
});

// ---------------------------------------------------------------- 6. Cook Yourself
test('cook yourself: search, ingredient recommendations with missing items, detail, videos in 3 languages, cost, cook-vs-order', async () => {
  const list = await guest('GET', '/recipes?q=paneer&limit=5');
  assert.ok(list.data.recipes.length > 0);
  const ing = await guest('GET', '/recipes/ingredients');
  assert.ok(ing.data.ingredients.length > 20);
  const k = await guest('POST', '/recipes/kitchen', { ingredients: ['paneer', 'onion'], diet: 'veg', allergies: 'peanut' });
  assert.equal(k.status, 200);
  assert.ok(k.data.recipes.length > 0);
  assert.ok(k.data.recipes.some((x) => x.missing.length > 0), 'missing ingredients are identified');
  assert.match(k.data.allergyNote, /check labels/i, 'never guarantees allergen safety');
  const withRecipe = k.data.recipes.find((x) => x.recipe.hasRecipe);
  const d = await guest('GET', `/recipes/${withRecipe.key}`);
  assert.ok(d.data.recipe.ingredients.length > 0);
  for (const lang of ['en', 'hi', 'mr']) {
    const v = await guest('GET', `/recipes/${withRecipe.key}/video?lang=${lang}`);
    assert.equal(v.status, 200);
    assert.match(new URL(v.data.video.url).hostname, /(^|\.)youtube\.com$/);
  }
  const cost = await guest('POST', `/recipes/${withRecipe.key}/cost`, { servings: 4 });
  assert.equal(cost.data.servings, 4);
  assert.ok(cost.data.totalPaise > 0 && cost.data.estimated);
  const cvo = await guest('POST', '/recipes/paneer-butter-masala/cook-vs-order', { servings: 2, location: GPS });
  assert.equal(cvo.status, 200, 'cook-vs-order accepts the app location (with radius)');
});

// ---------------------------------------------------------------- 7. Smart cart
test('smart cart: basket compared across platforms; split plan never costs more than the best single platform', async () => {
  const s = (await guest('GET', '/foods/search?q=&locality=Nerul&limit=20')).data.results;
  const a = s[0];
  const b = s.find((x) => x.restaurantId !== a.restaurantId);
  const r = await guest('POST', '/compare/cart', { items: [{ dishId: a.dishId, restaurantId: a.restaurantId, quantity: 2 }, { dishId: b.dishId, restaurantId: b.restaurantId, quantity: 1 }], location: GPS });
  assert.equal(r.status, 200);
  assert.ok(r.data.recommendation);
  if (r.data.split && r.data.bestSinglePlatform) assert.ok(r.data.split.totalPaise <= r.data.bestSinglePlatform.totalPaise + 1);
});

// ---------------------------------------------------------------- 8. Auth, profile, privacy
const alice = client();
const bob = client();
const stamp = Date.now();
const A = { name: 'E2E Alice', email: `e2e-a-${stamp}@example.test`, password: 'Corr3ct-Horse-Battery!' };
const Bm = { name: 'E2E Bob', email: `e2e-b-${stamp}@example.test`, password: 'An0ther-Long-Passphrase!' };

test('auth: register, duplicate email does not create or overwrite, login, session, profile, logout', async () => {
  await alice('GET', '/auth/csrf');
  if ((await guest('GET', '/auth/config')).data.emailEnabled) {
    // Email is on: sign-up would send real messages, so create the two throwaway accounts directly, already verified.
    execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'e2e', 'create-test-users.mjs')], { env: { ...process.env, TEST_USERS: JSON.stringify([A, Bm]) } });
  } else {
    assert.equal((await alice('POST', '/auth/register', { ...A, acceptTerms: true })).status, 201);
    const dup = await guest('POST', '/auth/register', { ...A, password: 'Different-Pass-123!', acceptTerms: true });
    assert.equal(dup.status, 409, 'a duplicate is refused with a clear message');
    await client()('POST', '/auth/register', { ...Bm, acceptTerms: true });
  }
  const wrong = await client()('POST', '/auth/login', { email: A.email, password: 'Different-Pass-123!' });
  assert.equal(wrong.status, 401, 'duplicate registration did not change the password');
  const weak = await guest('POST', '/auth/register', { name: 'Weak', email: `weak-${stamp}@example.test`, password: 'password', acceptTerms: true });
  assert.equal(weak.status, 400);
  const login = await alice('POST', '/auth/login', { email: A.email, password: A.password, remember: true });
  assert.equal(login.status, 200);
  assert.equal(login.data.user.passwordHash, undefined, 'hash never returned');
  const prof = await alice('GET', '/auth/profile');
  assert.equal(prof.status, 200);
  assert.equal(prof.data.user.email, A.email);
  const refreshed = await alice('POST', '/auth/refresh');
  assert.equal(refreshed.status, 200, 'session persists via refresh token');
  await bob('GET', '/auth/csrf');
  assert.equal((await bob('POST', '/auth/login', { email: Bm.email, password: Bm.password })).status, 200);
});

test('profile: dietary preference (incl. Jain), favourites, saved locations, history; users isolated', async () => {
  const pref = await alice('PUT', '/users/preferences', { diet: 'jain', cuisines: ['Gujarati'] });
  assert.equal(pref.status, 200, JSON.stringify(pref.data).slice(0, 200));
  assert.equal((await alice('GET', '/users/preferences')).data.preferences.diet, 'jain');
  const fav = await alice('POST', '/users/favorites', { type: 'dish', refId: 'D002', label: 'Chicken Dum Biryani' });
  assert.ok([200, 201].includes(fav.status));
  const favId = fav.data.favorite?._id || fav.data._id;
  const loc = await alice('POST', '/users/locations', { label: 'Home', lat: 19.033, lng: 73.0297, locality: 'Nerul', pinCode: '400706', isDefault: true });
  assert.ok([200, 201].includes(loc.status));
  await alice('GET', `/foods/search?q=biryani&locality=Nerul`);
  const hist = await alice('GET', '/users/history');
  assert.equal(hist.status, 200);

  // Bob can neither read nor delete Alice's data
  const bobFavs = await bob('GET', '/users/favorites');
  assert.ok(!JSON.stringify(bobFavs.data).includes('D002'));
  const steal = await bob('DELETE', `/users/favorites/${favId}`);
  assert.ok([403, 404].includes(steal.status));
  assert.ok(JSON.stringify((await alice('GET', '/users/favorites')).data).includes('D002'), 'Alice still has her favourite');
  // guests are blocked; admin routes need the admin role
  assert.equal((await guest('GET', '/users/favorites')).status, 401);
  assert.equal((await alice('GET', '/admin/dataset/stats')).status, 403);
  assert.equal((await guest('GET', '/admin/dataset/stats')).status, 401);
});

test('security: NoSQL operator injection, CSRF, CORS and rate-limit headers', async () => {
  const inj = await guest('POST', '/auth/login', { email: { $ne: null }, password: { $ne: null } });
  assert.equal(inj.status, 400);
  const noCsrf = await fetch(API + '/users/favorites', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: 'ms_at=x' }, body: '{}' });
  assert.equal(noCsrf.status, 403);
  const evil = await fetch(API + '/health', { headers: { Origin: 'https://evil.example' } });
  assert.notEqual(evil.headers.get('access-control-allow-origin'), 'https://evil.example');
  const origin = process.env.LIVE_ORIGIN || 'http://localhost:5173'; // the website's own origin (FRONTEND_ORIGINS)
  const ok = await fetch(API + '/health', { headers: { Origin: origin } });
  assert.equal(ok.headers.get('access-control-allow-origin'), origin);
  const rl = await fetch(API + '/foods/categories');
  assert.ok(rl.headers.get('ratelimit') || rl.headers.get('ratelimit-policy'), 'rate-limit headers present');
});

// ---------------------------------------------------------------- 9. Location
test('location: states, cities, search, reverse geocode (GPS), serviceability', async () => {
  assert.equal((await guest('GET', '/location/states')).data.states.length, 36);
  assert.ok((await guest('GET', '/location/cities?stateId=MH&limit=5')).data.cities.length > 0);
  assert.ok((await guest('GET', '/location/search?q=vashi')).data.results.length > 0);
  const rev = await guest('POST', '/location/reverse-geocode', { lat: 19.033, lng: 73.0297 });
  assert.equal(rev.data.result.locality, 'Nerul');
  const svc = await guest('GET', '/location/serviceability?locality=Nerul');
  assert.equal(svc.status, 200);
});

// ---------------------------------------------------------------- 10. Admin (optional: needs an existing admin)
test('admin: dashboard, users, restaurants, menu, coupons, datasets, import preview (needs LIVE_ADMIN_EMAIL / LIVE_ADMIN_PASSWORD)', async (t) => {
  if (!process.env.LIVE_ADMIN_EMAIL) return t.skip('no admin credentials provided (see scripts/e2e/with-temp-admin.mjs)');
  const adm = client();
  await adm('GET', '/auth/csrf');
  let login = await adm('POST', '/auth/login', { email: process.env.LIVE_ADMIN_EMAIL, password: process.env.LIVE_ADMIN_PASSWORD });
  assert.equal(login.status, 200, 'admin can sign in');
  if (login.data.twoFactorRequired) {
    // production admins must use 2FA: a wrong code is refused, the right one (LIVE_ADMIN_TOTP) lets the admin in
    assert.ok(process.env.LIVE_ADMIN_TOTP, 'this admin has 2FA on: set LIVE_ADMIN_TOTP (see scripts/e2e/with-temp-admin.mjs)');
    const { authenticator } = (await import('otplib')).default;
    const code = authenticator.generate(process.env.LIVE_ADMIN_TOTP);
    const wrong = String((Number(code) + 1) % 1e6).padStart(6, '0');
    assert.equal((await adm('POST', '/auth/2fa/login', { challengeToken: login.data.challengeToken, code: wrong })).status, 401, 'a wrong 2FA code is refused');
    login = await adm('POST', '/auth/2fa/login', { challengeToken: login.data.challengeToken, code });
    assert.equal(login.status, 200, 'admin passes 2FA');
  }
  const me = (await adm('GET', '/auth/profile')).data.user;
  assert.equal(me.role, 'admin');

  // dashboard: every admin read endpoint answers
  for (const p of ADMIN_READS) assert.equal((await adm('GET', p)).status, 200, `admin can read ${p}`);
  const stats = (await adm('GET', '/admin/dataset/stats')).data;
  assert.ok(JSON.stringify(stats).length > 200, 'dataset statistics are populated');

  // datasets: dish search and CSV export
  const dishes = await adm('GET', '/admin/dataset/dishes?q=biryani');
  assert.equal(dishes.status, 200);
  assert.match(JSON.stringify(dishes.data), /biryani/i, 'dish search finds biryani');
  const exp = await adm('GET', '/admin/dataset/export?collection=dishes&format=csv&limit=5');
  assert.equal(exp.status, 200);
  assert.ok(String(exp.data).split('\n').filter(Boolean).length >= 2, 'CSV export has a header and rows');

  // user management: suspend ends the user's session and blocks sign-in; reactivate restores it; no self-suspension
  const users = (await adm('GET', '/admin/users?limit=100')).data.users;
  const bobRow = users.find((u) => u.email === Bm.email);
  assert.ok(bobRow?.id, 'test user listed for the admin (with its id)');
  assert.equal(bobRow.passwordHash, undefined, 'password hashes are never listed');
  const b2 = client();
  await b2('GET', '/auth/csrf');
  assert.equal((await b2('POST', '/auth/login', { email: Bm.email, password: Bm.password })).status, 200);
  assert.equal((await adm('PUT', `/admin/users/${bobRow.id}/status`, { status: 'suspended' })).status, 200);
  assert.equal((await b2('GET', '/auth/profile')).status, 401, 'suspension ends the existing session');
  assert.equal((await client()('POST', '/auth/login', { email: Bm.email, password: Bm.password })).status, 401, 'suspended user cannot sign in');
  assert.equal((await adm('PUT', `/admin/users/${bobRow.id}/status`, { status: 'active' })).status, 200);
  const b3 = client();
  await b3('GET', '/auth/csrf');
  assert.equal((await b3('POST', '/auth/login', { email: Bm.email, password: Bm.password })).status, 200, 'reactivated user can sign in');
  await b3('POST', '/auth/logout');
  assert.equal((await adm('PUT', `/admin/users/${me.id}/status`, { status: 'suspended' })).status, 400, 'an admin cannot suspend themself');

  // restaurant management: create, find, disable / enable, refuse unconfirmed delete, delete (test data only)
  const rid = `E2E-R-${stamp}`;
  const rest = { restaurantId: rid, name: `E2E Test Kitchen ${stamp}`, locality: 'Nerul', city: 'Navi Mumbai', lat: 19.033, lng: 73.0297, foodType: 'veg', dataType: 'simulated' };
  assert.equal((await adm('POST', '/admin/restaurants', rest)).status, 200, 'restaurant created');
  assert.ok((await adm('GET', `/admin/restaurants?q=${encodeURIComponent(rest.name)}`)).data.restaurants.some((r) => r.restaurantId === rid), 'new restaurant is listed');
  assert.equal((await adm('PATCH', `/admin/dataset/restaurants/${rid}`, { disabled: true })).status, 200, 'restaurant disabled');
  assert.equal((await adm('PATCH', `/admin/dataset/restaurants/${rid}`, { disabled: false })).status, 200, 'restaurant re-enabled');
  assert.equal((await adm('DELETE', `/admin/restaurants/${rid}`)).status, 400, 'delete needs ?confirm=yes');
  assert.equal((await adm('DELETE', `/admin/restaurants/${rid}?confirm=yes`)).status, 200, 'restaurant deleted');
  assert.ok(!(await adm('GET', `/admin/restaurants?q=${encodeURIComponent(rest.name)}`)).data.restaurants.length, 'deleted restaurant is gone');

  // coupon management: create (paused, simulated: never offered to users), edit, list, delete
  const coupon = { code: `E2E-${stamp}`, platformId: 'swiggy', discountType: 'flat', value: 5000, minOrderPaise: 0, status: 'paused', verificationStatus: 'simulated', dataType: 'simulated', expiresAt: new Date(Date.now() + 86400000).toISOString(), description: 'automated admin test' };
  const created = await adm('POST', '/admin/coupons', coupon);
  assert.equal(created.status, 201, JSON.stringify(created.data).slice(0, 200));
  const cid = created.data.coupon._id;
  assert.equal((await adm('PUT', `/admin/coupons/${cid}`, { ...coupon, description: 'automated admin test (edited)' })).status, 200, 'coupon edited');
  assert.ok((await adm('GET', '/admin/coupons')).data.coupons.some((c) => c._id === cid && c.description.endsWith('(edited)')), 'edit is saved');
  assert.equal((await adm('DELETE', `/admin/coupons/${cid}`)).status, 400, 'delete needs ?confirm=yes');
  assert.equal((await adm('DELETE', `/admin/coupons/${cid}?confirm=yes`)).status, 200, 'coupon deleted');
  assert.ok(!(await adm('GET', '/admin/coupons')).data.coupons.some((c) => c._id === cid), 'deleted coupon is gone');

  // menu management: listing visible; invalid edits are rejected before anything is written
  const menu = (await adm('GET', '/admin/menu?limit=1')).data;
  assert.ok(menu.total > 0 && menu.listings.length === 1, 'menu listings are listed');
  assert.equal((await adm('PUT', `/admin/menu/${menu.listings[0]._id}`, { pricePaise: -5 })).status, 400, 'invalid price rejected');

  // data import: preview (dry run, the default) validates rows and writes no listings
  const sample = readFileSync(path.join(ROOT, 'datasets', 'simulated', 'listings.csv'), 'utf8').split(/\r?\n/).slice(0, 3).join('\n');
  const form = new FormData();
  form.append('file', new Blob([sample], { type: 'text/csv' }), 'e2e-preview.csv');
  const preview = await adm('POST', '/admin/import', form);
  assert.equal(preview.status, 200, JSON.stringify(preview.data).slice(0, 200));
  assert.equal((await adm('GET', '/admin/menu?limit=1')).data.total, menu.total, 'preview wrote no listings');

  await adm('POST', '/auth/logout');
  assert.equal((await adm('GET', '/admin/dataset/stats')).status, 401, 'admin routes closed again after logout');
});

const ADMIN_READS = ['/admin/analytics', '/admin/coupons', '/admin/data-status', '/admin/dataset/dishes', '/admin/dataset/stats', '/admin/import-logs', '/admin/integration-status', '/admin/menu', '/admin/restaurants', '/admin/security-logs', '/admin/users'];
const ADMIN_WRITES = [['POST', '/admin/coupons'], ['POST', '/admin/import'], ['POST', '/admin/observations/simulate'], ['POST', '/admin/restaurants'], ['PUT', '/admin/users/000000000000000000000000/status'], ['DELETE', '/admin/restaurants/000000000000000000000000']];

test('admin access control: guests get 401 and signed-in normal users get 403 on every admin route', async () => {
  for (const p of ADMIN_READS) assert.equal((await client()('GET', p)).status, 401, `guest ${p}`);
  const user = client();
  await user('GET', '/auth/csrf');
  assert.equal((await user('POST', '/auth/login', { email: A.email, password: A.password })).status, 200);
  assert.equal((await user('GET', '/auth/profile')).data.user.role, 'user', 'self-registration never grants admin');
  for (const p of ADMIN_READS) assert.equal((await user('GET', p)).status, 403, `normal user ${p}`);
  for (const [m, p] of ADMIN_WRITES) assert.equal((await user(m, p, {})).status, 403, `normal user ${m} ${p}`);
  const sneaky = await user('PUT', '/users/preferences', { diet: 'veg', role: 'admin' });
  assert.notEqual((await user('GET', '/auth/profile')).data.user.role, 'admin', `profile update cannot escalate role (status ${sneaky.status})`);
});

test('auth: logout ends the session (protected routes return 401 afterwards)', async () => {
  assert.equal((await bob('POST', '/auth/logout')).status, 200);
  assert.equal((await bob('GET', '/auth/profile')).status, 401);
  assert.equal((await bob('GET', '/users/favorites')).status, 401);
});

// ---------------------------------------------------------------- cleanup: delete the throwaway accounts
after(async () => {
  await bob('GET', '/auth/csrf').catch(() => {});
  await bob('POST', '/auth/login', { email: Bm.email, password: Bm.password }).catch(() => {});
  for (const [c, u] of [[alice, A], [bob, Bm]]) {
    await c('DELETE', '/users/account', { password: u.password }).catch(() => {});
  }
  const gone = await client()('POST', '/auth/login', { email: A.email, password: A.password });
  if (gone.status !== 401) console.warn('cleanup: test user may still exist', A.email);
});
