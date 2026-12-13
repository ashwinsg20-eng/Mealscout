// API integration tests: Express + real MongoDB (in-memory via mongodb-memory-server).
// Run:  npm run test:api      (first run downloads a MongoDB binary, ~100 MB)
// The AI service is intentionally NOT running -> verifies the deterministic fallback path.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

let mongod, server, base, mongoose;
const skip = await import('mongodb-memory-server').then(() => false).catch(() => 'run npm install first');

// ---- tiny cookie-aware client ----
class Client {
  constructor() {
    this.cookies = {};
  }
  async req(method, path, body, { csrf = true, raw = false } = {}) {
    const headers = { 'content-type': 'application/json' };
    const cookie = Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; ');
    if (cookie) headers.cookie = cookie;
    if (csrf && this.cookies.ms_csrf) headers['x-csrf-token'] = this.cookies.ms_csrf;
    const res = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    for (const sc of res.headers.getSetCookie?.() || []) {
      const [kv] = sc.split(';');
      const [k, ...v] = kv.split('=');
      const val = v.join('=');
      if (!val || /Expires=Thu, 01 Jan 1970/i.test(sc)) delete this.cookies[k];
      else this.cookies[k] = val;
    }
    const data = raw ? await res.text() : await res.json().catch(() => null);
    return { status: res.status, data };
  }
  get = (p, o) => this.req('GET', p, null, o);
  post = (p, b, o) => this.req('POST', p, b, o);
  put = (p, b, o) => this.req('PUT', p, b, o);
  del = (p, b, o) => this.req('DELETE', p, b, o);
}

const row = (o) => ({
  Record_ID: o.id, Platform: o.p, Restaurant_ID: o.r, Restaurant_Name: o.rn || 'Test Biryani', Outlet_Name: `${o.rn || 'Test Biryani'} - Nerul`, Dish_ID: o.d, Dish_Name: o.dn,
  Category: 'biryani', Cuisine: 'Hyderabadi', Food_Type: o.ft || 'non-veg', Portion_Size: 'regular', Quantity: 1, Base_Price: o.price, Packaging_Fee: o.pack ?? 10,
  Rating: o.rating ?? 4.2, Total_Reviews: 100, City: 'Navi Mumbai', Locality: 'Nerul', PIN_Code: '400706', Latitude: o.lat ?? 19.034, Longitude: o.lng ?? 73.03,
  Availability: 'available', Data_Source: 'test', Data_Type: 'simulated', Collected_At: '2026-11-30T10:00:00Z',
});

before(async () => {
  if (skip) return;
  const mms = await import('mongodb-memory-server');
  const MongoMemoryServer = mms.MongoMemoryServer ?? mms.default.MongoMemoryServer;
  mongod = await MongoMemoryServer.create();
  Object.assign(process.env, {
    NODE_ENV: 'test', MONGODB_URI: mongod.getUri('mealscout-test'), JWT_ACCESS_SECRET: 'test-secret-'.repeat(4), DATA_ENCRYPTION_KEY: 'test-enc-key-'.repeat(4),
    AI_SERVICE_URL: 'http://127.0.0.1:9', FRONTEND_ORIGINS: 'http://localhost:5173', DATA_MODE: 'demo', ENABLE_JOBS: 'false',
    GOOGLE_CLIENT_ID: 'test-client.apps.googleusercontent.com',
  });
  mongoose = (await import('mongoose')).default;
  const { connectDB } = await import('../src/config/db.js');
  await connectDB(process.env.MONGODB_URI);
  const C = await import('../src/models/catalog.js');
  await Promise.all([C.Restaurant.syncIndexes(), C.Locality.syncIndexes()]);
  await C.Locality.create({ locality: 'Nerul', city: 'Navi Mumbai', pinCode: '400706', location: { type: 'Point', coordinates: [73.0297, 19.033] } });
  for (const p of ['swiggy', 'zomato', 'toing']) {
    await C.Platform.create({ platformId: p, name: p });
    await C.ChargeRule.create({ platformId: p, deliveryBasePaise: 3000, deliveryPerKmPaise: 500, platformFeePaise: p === 'toing' ? 0 : 1000, smallOrderFeePaise: 0, smallOrderThresholdPaise: 0, taxRatePct: 5, maxServiceKm: 8, dataType: 'simulated' });
  }
  await C.Dish.create([
    { dishId: 'D001', canonicalName: 'Chicken Dum Biryani', normalizedName: 'chicken dum biryani', category: 'biryani', cuisine: 'Hyderabadi', foodType: 'non-veg' },
    { dishId: 'D007', canonicalName: 'Veg Dum Biryani', normalizedName: 'veg dum biryani', category: 'biryani', cuisine: 'Hyderabadi', foodType: 'veg' },
    { dishId: 'D003', canonicalName: 'Hyderabadi Chicken Biryani', normalizedName: 'hyderabadi chicken biryani', category: 'biryani', cuisine: 'Hyderabadi', foodType: 'non-veg' },
  ]);
  const { importListingRows } = await import('../src/services/importService.js');
  const r = await importListingRows([
    row({ id: 's1', p: 'swiggy', r: 'R1', d: 'D001', dn: 'Chicken Dum Biryani', price: 249 }),
    row({ id: 'z1', p: 'zomato', r: 'R1', d: 'D001', dn: 'Chkn Dum Biriyani', price: 239 }),
    row({ id: 't1', p: 'toing', r: 'R1', d: 'D001', dn: 'Chicken Dum Biryani', price: 219, pack: 0 }),
    row({ id: 's2', p: 'swiggy', r: 'R2', rn: 'Other Kitchen', d: 'D003', dn: 'Hyderabadi Chicken Biryani', price: 269, lat: 19.04, lng: 73.02 }),
    row({ id: 's3', p: 'swiggy', r: 'R1', d: 'D007', dn: 'Veg Dum Biryani', ft: 'veg', price: 199 }),
    { ...row({ id: 'bad', p: 'unknownapp', r: 'R1', d: 'D001', dn: 'x', price: 10 }) },
    { ...row({ id: 'evil', p: 'swiggy', r: 'R1', d: 'D001', dn: '=HYPERLINK("http://x")', price: 10 }) },
  ]);
  assert.equal(r.accepted, 5);
  assert.equal(r.rejected, 2);
  await C.Coupon.create({ code: 'DEMO-FLAT30', platformId: 'swiggy', discountType: 'flat', value: 3000, minOrderPaise: 19900, expiresAt: new Date(Date.now() + 864e5), dataType: 'simulated', verificationStatus: 'simulated' });
  const { createApp } = await import('../src/app.js');
  const { loadCatalog } = await import('../src/services/catalogService.js');
  await loadCatalog({ syncAI: false });
  server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  if (skip) return;
  server?.close();
  await mongoose?.disconnect();
  await mongod?.stop();
});

const loc = { locality: 'Nerul' };

test('health & ready', { skip }, async () => {
  const c = new Client();
  assert.equal((await c.get('/health')).status, 200);
  const r = await c.get('/ready');
  assert.equal(r.status, 200);
  assert.match(r.data.aiService, /fallback/);
});

test('search requires location; typo-tolerant search works via fallback', { skip }, async () => {
  const c = new Client();
  assert.equal((await c.get('/foods/search?q=biryani')).status, 400);
  const r = await c.get('/foods/search?q=chiken%20biryani&locality=Nerul');
  assert.equal(r.status, 200);
  assert.ok(r.data.results.length >= 1);
  assert.equal(r.data.results[0].dishId, 'D001');
  assert.equal(r.data.dataMode, 'demo');
  const veg = await c.get('/foods/search?q=biryani&locality=Nerul&diet=veg');
  assert.ok(veg.data.results.every((x) => x.foodType === 'veg'));
});

test('compare: complete bills, badges, exact vs equivalent, veg never matched', { skip }, async () => {
  const c = new Client();
  const r = await c.post('/compare', { dishId: 'D001', restaurantId: 'R1', location: loc, quantity: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const ranked = r.data.ranked;
  assert.equal(ranked.length, 3);
  assert.ok(ranked.every((o) => o.matchType === 'exact'));
  assert.ok(ranked.every((o) => o.bill.finalPaise === o.finalPaise && o.bill.complete));
  const cheapest = ranked.find((o) => o.badges.includes('cheapest'));
  assert.equal(cheapest.platformId, 'toing');
  assert.ok(r.data.summary.maxSavingsPaise > 0);
  assert.ok(r.data.explanation.text.length > 20);
  assert.ok(r.data.alternatives.every((a) => a.foodType === 'non-veg'));
  assert.match(r.data.disclaimer, /SIMULATED/);
});

test('coupon optimizer applies eligible coupon and recomputes server-side', { skip }, async () => {
  const c = new Client();
  const cmp = await c.post('/compare', { dishId: 'D001', restaurantId: 'R1', location: loc, quantity: 1 });
  const sw = cmp.data.ranked.find((o) => o.platformId === 'swiggy');
  const r = await c.post('/coupons/optimize', { listingId: sw.listingId, quantity: 1, location: loc });
  assert.equal(r.status, 200);
  assert.equal(r.data.best.code, 'DEMO-FLAT30');
  assert.equal(r.data.baseline.finalPaise - r.data.finalBill.finalPaise, 3000);
});

test('smart cart returns single-platform and split plans', { skip }, async () => {
  const c = new Client();
  const r = await c.post('/compare/cart', { items: [{ dishId: 'D001', restaurantId: 'R1', quantity: 2 }, { dishId: 'D003', restaurantId: 'R2', quantity: 1 }], location: loc });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.ok(r.data.split.totalPaise > 0);
  assert.ok(['split', 'single'].includes(r.data.recommendation.plan));
});

test('URL resolver: allowlisted domains only, never fetches (SSRF-safe)', { skip }, async () => {
  const c = new Client();
  assert.equal((await c.post('/foods/resolve-url', { url: 'http://169.254.169.254/latest/meta-data' })).status, 400);
  assert.equal((await c.post('/foods/resolve-url', { url: 'https://swiggy.com.evil.example/x' })).status, 400);
  const ok = await c.post('/foods/resolve-url', { url: 'https://www.swiggy.com/restaurants/test-biryani-nerul/dish/chicken-dum-biryani' });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.platformId, 'swiggy');
});

test('auth: register (generic), login, CSRF required, profile, refresh rotation + reuse detection, logout', { skip }, async () => {
  const c = new Client();
  await c.get('/auth/csrf');
  const weak = await c.post('/auth/register', { name: 'Asha', email: 'asha@example.com', password: 'password123', acceptTerms: true });
  assert.equal(weak.status, 400);
  const reg = await c.post('/auth/register', { name: 'Asha', email: 'asha@example.com', password: 'Tandoori-Night-42', acceptTerms: true });
  assert.equal(reg.status, 202);
  const dup = await c.post('/auth/register', { name: 'Asha', email: 'asha@example.com', password: 'Tandoori-Night-42', acceptTerms: true });
  assert.equal(dup.status, 202);
  assert.equal(dup.data.message, reg.data.message); // no enumeration
  const bad = await c.post('/auth/login', { email: 'asha@example.com', password: 'wrong-pass-1' });
  assert.equal(bad.status, 401);
  const nouser = await c.post('/auth/login', { email: 'nobody@example.com', password: 'wrong-pass-1' });
  assert.equal(nouser.data.error.message, bad.data.error.message);
  const ok = await c.post('/auth/login', { email: 'asha@example.com', password: 'Tandoori-Night-42', remember: true });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.user.email, 'asha@example.com');
  assert.equal(ok.data.user.passwordHash, undefined);
  assert.equal((await c.get('/auth/profile')).status, 200);
  // CSRF: authenticated write without header is rejected
  assert.equal((await c.put('/users/preferences', { diet: 'veg' }, { csrf: false })).status, 403);
  assert.equal((await c.put('/users/preferences', { diet: 'veg' })).status, 200);
  // mass assignment: role is not a preference
  await c.put('/users/preferences', { role: 'admin' });
  assert.equal((await c.get('/auth/profile')).data.user.role, 'user');
  // refresh rotation
  const oldRt = c.cookies.ms_rt;
  assert.equal((await c.post('/auth/refresh')).status, 200);
  assert.notEqual(c.cookies.ms_rt, oldRt);
  const attacker = new Client();
  attacker.cookies = { ms_rt: oldRt, ms_csrf: c.cookies.ms_csrf };
  assert.equal((await attacker.post('/auth/refresh')).status, 401); // reuse detected -> family revoked
  assert.equal((await c.post('/auth/refresh')).status, 401); // legit session also revoked
});

test('authorization: guests blocked, cross-user access blocked, admin RBAC, NoSQL injection', { skip }, async () => {
  const guest = new Client();
  assert.equal((await guest.get('/users/favorites')).status, 401);
  assert.equal((await guest.get('/admin/analytics')).status, 401);
  const inj = await guest.post('/auth/login', { email: { $ne: null }, password: { $ne: null } });
  assert.equal(inj.status, 400);

  const a = new Client();
  const b = new Client();
  for (const [cl, email] of [[a, 'a@example.com'], [b, 'b@example.com']]) {
    await cl.get('/auth/csrf');
    await cl.post('/auth/register', { name: 'User', email, password: 'Masala-Dosa-77', acceptTerms: true });
    assert.equal((await cl.post('/auth/login', { email, password: 'Masala-Dosa-77' })).status, 200);
  }
  const fav = await a.post('/users/favorites', { type: 'dish', refId: 'D001', label: 'Biryani' });
  assert.equal(fav.status, 201);
  assert.equal((await b.del(`/users/favorites/${fav.data.favorite._id}`)).status, 404);
  assert.equal((await a.get('/users/favorites')).data.favorites.length, 1);
  assert.equal((await a.get('/admin/analytics')).status, 403);
});

test('alerts trigger on a new observation (admin demo simulation) + Meal Lens analytics', { skip }, async () => {
  const { User } = await import('../src/models/user.js');
  const admin = new Client();
  await admin.get('/auth/csrf');
  await admin.post('/auth/register', { name: 'Admin', email: 'admin@example.com', password: 'Paneer-Tikka-99', acceptTerms: true });
  await User.updateOne({ email: 'admin@example.com' }, { $set: { role: 'admin' } });
  assert.equal((await admin.post('/auth/login', { email: 'admin@example.com', password: 'Paneer-Tikka-99' })).status, 200);

  const cmp = await admin.post('/compare', { dishId: 'D001', restaurantId: 'R1', location: loc });
  const sw = cmp.data.ranked.find((o) => o.platformId === 'swiggy');
  const al = await admin.post('/alerts', { menuListingId: sw.listingId, targetPricePaise: 23000 });
  assert.equal(al.status, 201);
  const sim = await admin.post('/admin/observations/simulate', { listingId: sw.listingId, changePct: -20 });
  assert.equal(sim.status, 200, JSON.stringify(sim.data));
  assert.ok(sim.data.alerts.triggered >= 1);
  const n = await admin.get('/notifications');
  assert.ok(n.data.notifications.some((x) => x.type === 'price_alert'));
  const hist = await admin.get(`/prices/history?listingId=${sw.listingId}&days=all`);
  assert.ok(hist.data.observations.length >= 2);
  assert.equal(hist.data.deal.label, 'insufficient_data');

  assert.equal((await admin.post('/expenses', { orderedAt: new Date(Date.now() - 5 * 864e5).toISOString(), platformId: 'swiggy', restaurantName: 'Test Biryani', totalPaise: 27900, feesPaise: 4000, discountPaise: 3000, items: [{ name: 'Chicken Dum Biryani', quantity: 1 }] })).status, 201);
  const an = await admin.get('/expenses/analytics?months=12');
  assert.equal(an.data.totals.totalPaise, 27900);
  assert.equal(an.data.totals.confirmedSavingsPaise, 3000);
  const st = await admin.get('/admin/analytics');
  assert.equal(st.status, 200);
  assert.ok(st.data.counts.listings >= 5);
});

test('bill scanner API: upload checks, confirmation required, compare, history auth + isolation', { skip }, async () => {
  const guest = new Client();
  await guest.get('/auth/csrf');
  // upload: content is sniffed, not trusted from the MIME type
  const fd = new FormData();
  fd.append('image', new Blob(['not really a png, just text'], { type: 'image/png' }), 'x.png');
  const up = await fetch(base + '/bills/ocr', { method: 'POST', body: fd, headers: { cookie: `ms_csrf=${guest.cookies.ms_csrf}`, 'x-csrf-token': guest.cookies.ms_csrf } });
  assert.ok([400, 415].includes(up.status), String(up.status));

  const bill = { platformId: 'zomato', restaurantName: 'Test Biryani', items: [{ name: 'Chicken Dum Biryani', quantity: 1, linePaise: 30000 }], subtotalPaise: 30000, deliveryPaise: 4000, platformFeePaise: 1000, packagingPaise: null, taxPaise: 1500, otherPaise: null, discountPaise: null, finalPaise: 36500 };
  const v = await guest.post('/bills/validate', { bill });
  assert.equal(v.status, 200);
  assert.equal(v.data.reconciliation.ok, true);
  assert.equal(v.data.breakdown.additionalPaise, 6500);
  // never compares an unconfirmed bill
  assert.equal((await guest.post('/bills/compare', { bill, location: loc })).status, 400);
  const cmp = await guest.post('/bills/compare', { bill, confirmed: true, location: loc });
  assert.equal(cmp.status, 200, JSON.stringify(cmp.data));
  assert.equal(cmp.data.matches[0].matchType, 'exact');
  assert.ok(cmp.data.options.every((o) => o.items.length === 1 && o.finalPaise > 0)); // whole basket, real engine bills
  if (cmp.data.savings.cheaper) assert.equal(cmp.data.savings.savingsPaise, 36500 - cmp.data.savings.alternative.finalPaise);
  assert.match(cmp.data.labels.alternatives, /simulated/i);

  // history: account only, strict schema, per-user isolation
  assert.equal((await guest.get('/bills/history')).status, 401);
  const a = new Client();
  const b = new Client();
  for (const [cl, email] of [[a, 'bill-a@example.com'], [b, 'bill-b@example.com']]) {
    await cl.get('/auth/csrf');
    await cl.post('/auth/register', { name: 'User', email, password: 'Masala-Dosa-77', acceptTerms: true });
    assert.equal((await cl.post('/auth/login', { email, password: 'Masala-Dosa-77' })).status, 200);
  }
  const summary = { source: 'ocr', platformId: 'zomato', restaurantName: 'Test Biryani', items: bill.items, subtotalPaise: 30000, additionalPaise: 6500, discountPaise: null, finalPaise: 36500, charges: { deliveryPaise: 4000, platformFeePaise: 1000, packagingPaise: null, taxPaise: 1500, otherPaise: null }, best: null, savingsPaise: 0, savingsPct: 0, healthScore: null, healthLabel: null };
  assert.equal((await a.post('/bills/history', { ...summary, screenshot: 'data:image/png;base64,AAAA' })).status, 400); // no images accepted
  const saved = await a.post('/bills/history', summary);
  assert.equal(saved.status, 201, JSON.stringify(saved.data));
  assert.equal(saved.data.scan.charges.deliveryPaise, 4000);
  await a.post('/bills/history', summary);
  assert.equal((await b.get('/bills/history')).data.scans.length, 0);
  assert.equal((await b.del(`/bills/history/${saved.data.scan._id}`)).status, 404);
  assert.equal((await a.del(`/bills/history/${saved.data.scan._id}`)).status, 200);
  assert.equal((await a.get('/bills/history')).data.scans.length, 1);
  assert.equal((await a.del('/bills/history')).data.deleted, 1);
  assert.equal((await a.get('/bills/history')).data.scans.length, 0);
});

test('India dataset: location lists, coverage flag (no distant substitution), native-script search, Jain filter, admin dataset tools', { skip }, async () => {
  const C = await import('../src/models/catalog.js');
  await C.GeoState.create({ stateId: 'MH', name: 'Maharashtra', kind: 'state', cities: 1, localities: 1, districts: 1 });
  await C.GeoCity.create({ cityId: 'C1', name: 'Navi Mumbai', nameLower: 'navi mumbai', stateId: 'MH', state: 'Maharashtra', location: { type: 'Point', coordinates: [73.0158, 19.0368] }, population: 2600000, tier: 'tier1', radiusKm: 20, restaurants: 2 });
  await C.Dish.updateOne({ dishId: 'D007' }, { $set: { aliases: [{ lang: 'hi', text: 'वेज दम बिरयानी', source: 'editorial-transliteration' }], isJain: null, isVegan: false } });
  const { reloadCatalog } = await import('../src/services/catalogService.js');
  await reloadCatalog();
  const g = new Client();
  const st = await g.get('/location/states');
  assert.equal(st.status, 200);
  assert.equal(st.data.states[0].restaurants, 2);
  const cities = await g.get('/location/cities?stateId=MH');
  assert.equal(cities.data.cities[0].name, 'Navi Mumbai');
  const ls = await g.get('/location/search?q=ner');
  assert.ok(ls.data.results.some((r) => r.locality === 'Nerul'), JSON.stringify(ls.data));
  const pin = await g.get('/location/search?q=400706');
  assert.equal(pin.data.results[0].pinCode, '400706');

  // far from every outlet (Leh): empty results + honest coverage info, never another city's outlets
  const far = await g.get('/foods/search?q=biryani&lat=34.165&lng=77.584');
  assert.equal(far.status, 200);
  assert.equal(far.data.total, 0);
  assert.equal(far.data.coverage.available, false);
  assert.ok(far.data.coverage.nearestDistanceKm > 1000);
  const near = await g.get('/foods/search?q=biryani&lat=19.033&lng=73.0297');
  assert.equal(near.data.coverage.available, true);

  // Hindi query matched through the dish's native-script alias (AI service is off -> JS fallback)
  const hi = await g.get(`/foods/search?q=${encodeURIComponent('बिरयानी')}&lat=19.033&lng=73.0297`);
  assert.ok(hi.data.results.some((r) => r.dishId === 'D007'), JSON.stringify(hi.data.results.map((r) => r.dishId)));
  // Jain filter: unknown status is not presented as Jain
  const jain = await g.get('/foods/search?q=biryani&diet=jain&lat=19.033&lng=73.0297');
  assert.equal(jain.status, 200, JSON.stringify(jain.data));
  assert.equal(jain.data.total, 0);

  // admin dataset tools: RBAC, stats from the DB, disable a dish, export CSV
  assert.equal((await g.get('/admin/dataset/stats')).status, 401);
  const admin = new Client();
  await admin.get('/auth/csrf');
  assert.equal((await admin.post('/auth/login', { email: 'admin@example.com', password: 'Paneer-Tikka-99' })).status, 200);
  const stats = await admin.get('/admin/dataset/stats');
  assert.equal(stats.status, 200);
  assert.equal(stats.data.counts.dishes, 3);
  assert.equal(stats.data.integrity.listingsWithUnknownDish, 0);
  assert.equal((await admin.req('PATCH', '/admin/dataset/dishes/D007', { disabled: true })).status, 200);
  const after = await g.get('/foods/search?q=veg%20biryani&lat=19.033&lng=73.0297');
  assert.ok(!after.data.results.some((r) => r.dishId === 'D007'));
  assert.equal((await admin.req('PATCH', '/admin/dataset/dishes/D007', { disabled: false })).status, 200);
  assert.equal((await admin.req('PATCH', '/admin/dataset/dishes/D007', { disabled: 'yes' })).status, 400);
  const csv = await admin.get('/admin/dataset/export?collection=dishes', { raw: true });
  assert.equal(csv.status, 200);
  assert.match(csv.data, /^dishId,canonicalName/);
  assert.match(csv.data, /D007,Veg Dum Biryani/);
});

test('Google sign-in: verified tokens only, auto-register, linking, pre-hijack reset, mismatch refused', { skip }, async () => {
  const AID = 'test-client.apps.googleusercontent.com';
  const authCtl = await import('../src/controllers/authController.js');
  const { User } = await import('../src/models/user.js');
  const realVerify = authCtl.googleVerifier.verify;
  // fake tokens "tok:<json>" stand in for Google-signed ID tokens; anything else is rejected like a bad signature
  authCtl.googleVerifier.verify = async (t) => {
    if (!t.startsWith('tok:')) throw new Error('bad signature');
    return JSON.parse(t.slice(4));
  };
  const tok = (o) => 'tok:' + JSON.stringify({ iss: 'https://accounts.google.com', aud: AID, email_verified: true, ...o });
  const google = async (cl, credential) => cl.post('/auth/google', { credential });
  try {
    const cfg = await new Client().get('/auth/google/config');
    assert.deepEqual(cfg.data, { enabled: true, clientId: AID });

    // forged / wrong audience / wrong issuer / unverified email are all refused
    const c = new Client();
    await c.get('/auth/csrf');
    assert.equal((await google(c, 'not-a-google-token-at-all-xxxxx')).status, 401);
    assert.equal((await google(c, tok({ sub: 'g-1', email: 'new@gmail.com', aud: 'someone-else.apps.googleusercontent.com' }))).status, 401);
    assert.equal((await google(c, tok({ sub: 'g-1', email: 'new@gmail.com', iss: 'https://evil.example' }))).status, 401);
    assert.equal((await google(c, tok({ sub: 'g-1', email: 'new@gmail.com', email_verified: false }))).status, 401);
    assert.equal(await User.countDocuments({ email: 'new@gmail.com' }), 0);

    // new person -> account created, verified, signed in (session cookie works)
    const first = await google(c, tok({ sub: 'g-1', email: 'New@Gmail.com', name: 'Neha G' }));
    assert.equal(first.status, 200);
    assert.equal(first.data.user.email, 'new@gmail.com');
    assert.equal(first.data.user.provider, 'google');
    assert.equal(first.data.user.emailVerified, true);
    assert.equal((await c.get('/auth/profile')).data.user.email, 'new@gmail.com');
    // returning -> same account, no duplicate
    const c2 = new Client();
    await c2.get('/auth/csrf');
    assert.equal((await google(c2, tok({ sub: 'g-1', email: 'new@gmail.com' }))).data.user.id, first.data.user.id);
    assert.equal(await User.countDocuments({ email: 'new@gmail.com' }), 1);
    // a Google-only account has no password to guess
    assert.equal((await c2.post('/auth/login', { email: 'new@gmail.com', password: 'Anything-123' })).status, 401);

    // existing VERIFIED password account -> linked, password keeps working
    const v = new Client();
    await v.get('/auth/csrf');
    await v.post('/auth/register', { name: 'Vik', email: 'vik@gmail.com', password: 'Butter-Naan-55', acceptTerms: true });
    await User.updateOne({ email: 'vik@gmail.com' }, { $set: { emailVerified: true } });
    const linked = await google(v, tok({ sub: 'g-2', email: 'vik@gmail.com' }));
    assert.equal(linked.status, 200);
    assert.equal(linked.data.user.provider, 'local');
    const v2 = new Client();
    await v2.get('/auth/csrf');
    assert.equal((await v2.post('/auth/login', { email: 'vik@gmail.com', password: 'Butter-Naan-55' })).status, 200);

    // UNVERIFIED account pre-registered by someone else -> Google owner gets it; squatter's password + session die
    const squatter = new Client();
    await squatter.get('/auth/csrf');
    await squatter.post('/auth/register', { name: 'Squatter', email: 'victim@gmail.com', password: 'Squat-Pass-999', acceptTerms: true });
    assert.equal((await squatter.post('/auth/login', { email: 'victim@gmail.com', password: 'Squat-Pass-999' })).status, 200);
    const victim = new Client();
    await victim.get('/auth/csrf');
    const claimed = await google(victim, tok({ sub: 'g-3', email: 'victim@gmail.com' }));
    assert.equal(claimed.status, 200);
    assert.equal(claimed.data.user.emailVerified, true);
    const s3 = new Client();
    await s3.get('/auth/csrf');
    assert.equal((await s3.post('/auth/login', { email: 'victim@gmail.com', password: 'Squat-Pass-999' })).status, 401);
    assert.equal((await squatter.post('/auth/refresh')).status, 401); // old session revoked

    // same email, different Google identity -> refused, not merged
    const other = new Client();
    await other.get('/auth/csrf');
    const clash = await google(other, tok({ sub: 'g-OTHER', email: 'vik@gmail.com' }));
    assert.equal(clash.status, 409);
    assert.equal(clash.data.error.code, 'GOOGLE_ACCOUNT_MISMATCH');

    // suspended account cannot sign in with Google
    await User.updateOne({ email: 'new@gmail.com' }, { $set: { status: 'suspended' } });
    assert.equal((await google(c2, tok({ sub: 'g-1', email: 'new@gmail.com' }))).status, 401);
  } finally {
    authCtl.googleVerifier.verify = realVerify;
  }
  // the real verifier rejects a malformed token without calling Google
  await assert.rejects(authCtl.googleVerifier.verify('a.b.c'));
});
