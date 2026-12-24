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
    if (Client.ip) headers['x-forwarded-for'] = Client.ip; // rate limits are per address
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
    AI_SHARED_SECRET: 'ai-secret-for-tests', CRON_SECRET: 'cron-secret-for-tests',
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

test('auth: register without an email service, login, CSRF required, profile, refresh rotation + reuse detection, logout', { skip }, async () => {
  const c = new Client();
  await c.get('/auth/csrf');
  const weak = await c.post('/auth/register', { name: 'Asha', email: 'asha@example.com', password: 'password123', acceptTerms: true });
  assert.equal(weak.status, 400);
  const reg = await c.post('/auth/register', { name: 'Asha', email: 'asha@example.com', password: 'Tandoori-Night-42', acceptTerms: true });
  assert.equal(reg.status, 201);
  assert.equal(reg.data.status, 'signed_in'); // no email service: the account works at once
  assert.ok(!/email|link/i.test(reg.data.message || ''), 'never claims that an email was sent');
  assert.equal((await c.get('/auth/profile')).data.user.emailVerified, false);
  const dup = await new Client().post('/auth/register', { name: 'Asha', email: 'asha@example.com', password: 'Other-Night-4242', acceptTerms: true });
  assert.equal(dup.status, 409);
  assert.equal(dup.data.error.code, 'EMAIL_TAKEN');
  for (const [p, body] of [['forgot-password', { email: 'asha@example.com' }], ['resend-verification', { email: 'asha@example.com' }]]) {
    const r = await new Client().post(`/auth/${p}`, body);
    assert.equal(r.status, 503, `${p} says that no email can be sent`);
    assert.equal(r.data.error.code, 'EMAIL_OFF');
  }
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
  // a second tab that sent the token replaced a moment ago is renewed, not signed out
  const { Session } = await import('../src/models/user.js');
  const tab2 = new Client();
  tab2.cookies = { ms_rt: oldRt, ms_csrf: c.cookies.ms_csrf };
  assert.equal((await tab2.post('/auth/refresh')).status, 200);
  assert.equal((await c.post('/auth/refresh')).status, 200);
  // the same token later is a stolen one
  await Session.updateMany({}, { $set: { lastUsedAt: new Date(Date.now() - 60_000) } });
  const attacker = new Client();
  attacker.cookies = { ms_rt: oldRt, ms_csrf: c.cookies.ms_csrf };
  assert.equal((await attacker.post('/auth/refresh')).status, 401); // reuse detected -> family revoked
  assert.equal((await c.post('/auth/refresh')).status, 401); // legit session also revoked
});

test('auth with an email service: verification, resend, expiry, duplicates, reset, honest failures', { skip }, async () => {
  const { mailer, resetMailCooldown } = await import('../src/services/mailer.js');
  const { User, AuthToken } = await import('../src/models/user.js');
  const inbox = [];
  let down = false;
  const fail = () => Promise.reject(Object.assign(new Error('down'), { code: 'ECONNECTION' }));
  mailer.transport = { sendMail: async (m) => (down ? fail() : (inbox.push(m), { accepted: [m.to], rejected: [] })), verify: () => (down ? fail() : Promise.resolve(true)) };
  Client.ip = '203.0.113.7';
  const token = (m) => m.text.match(/token=([\w-]+)/)[1];
  const reg = (cl, o = {}) => cl.post('/auth/register', { name: 'Ria', email: 'ria@inbox.in', password: 'Mango-Lassi-31', acceptTerms: true, ...o });
  try {
    // undeliverable address
    assert.equal((await reg(new Client(), { email: 'x@example.test' })).status, 400);
    // sending fails: say so, and let the person try again
    down = true;
    const failed = await reg(new Client());
    assert.equal(failed.status, 503);
    assert.equal(failed.data.error.code, 'EMAIL_NOT_SENT');
    down = false;
    // sign up: not signed in, a real message went out, no password stored in clear
    const c = new Client();
    const r = await reg(c);
    assert.equal(r.status, 202);
    assert.equal(r.data.status, 'verify_email');
    assert.equal(inbox.length, 1);
    assert.equal(inbox[0].to, 'ria@inbox.in');
    assert.ok(inbox[0].html.includes(token(inbox[0])));
    assert.equal((await c.get('/auth/profile')).status, 401);
    const db = await User.findOne({ email: 'ria@inbox.in' }).select('+passwordHash');
    assert.match(db.passwordHash, /^\$2[aby]\$12\$/);
    // unverified: right password is told what to do, wrong password learns nothing
    const unv = await c.post('/auth/login', { email: 'ria@inbox.in', password: 'Mango-Lassi-31' });
    assert.equal(unv.status, 403);
    assert.equal(unv.data.error.code, 'EMAIL_NOT_VERIFIED');
    assert.equal((await c.post('/auth/login', { email: 'ria@inbox.in', password: 'Wrong-Pass-11' })).status, 401);
    // resend: at most one a minute, and the newest link replaces the old one
    const first = token(inbox[0]);
    await c.post('/auth/resend-verification', { email: 'ria@inbox.in' });
    assert.equal(inbox.length, 1);
    resetMailCooldown();
    assert.equal((await c.post('/auth/resend-verification', { email: 'ria@inbox.in' })).status, 202);
    assert.equal(inbox.length, 2);
    assert.equal((await c.post('/auth/verify-email', { token: first })).data.error.code, 'LINK_INVALID');
    // expired link
    const second = token(inbox[1]);
    await AuthToken.updateOne({ purpose: 'verify_email', userId: db._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    assert.equal((await c.post('/auth/verify-email', { token: second })).data.error.code, 'LINK_EXPIRED');
    assert.equal((await User.findById(db._id)).emailVerified, false);
    // same browser: verified and signed in; opening the link twice is not an error
    resetMailCooldown();
    await c.post('/auth/resend-verification', { email: 'ria@inbox.in' });
    const third = token(inbox[2]);
    const ok = await c.post('/auth/verify-email', { token: third });
    assert.equal(ok.data.status, 'signed_in');
    assert.equal((await c.get('/auth/profile')).data.user.emailVerified, true);
    assert.equal((await new Client().post('/auth/verify-email', { token: third })).data.status, 'already_verified');
    // sign out and in again
    assert.equal((await c.post('/auth/logout')).status, 200);
    assert.equal((await c.get('/auth/profile')).status, 401);
    assert.equal((await c.post('/auth/login', { email: 'ria@inbox.in', password: 'Mango-Lassi-31' })).status, 200);
    // another browser: the link verifies but does not sign in
    await reg(new Client(), { email: 'dev@inbox.in' });
    const other = new Client();
    assert.equal((await other.post('/auth/verify-email', { token: token(inbox.at(-1)) })).data.status, 'verified');
    assert.equal((await other.get('/auth/profile')).status, 401);
    // a stranger who signs up with the same unverified address cannot put their password behind the owner's link;
    // the browser that asked for the link may still correct its own password
    const owner = new Client();
    const own = { email: 'mia@inbox.in' };
    await reg(owner, own);
    const sentBefore = inbox.length;
    assert.equal((await reg(new Client(), { ...own, password: 'Stranger-Pass-77' })).status, 202);
    assert.equal(inbox.length, sentBefore);
    await reg(owner, { ...own, password: 'Corrected-Pass-88' });
    await new Client().post('/auth/verify-email', { token: token(inbox.at(-1)) });
    Client.ip = '203.0.113.8';
    const canSignIn = async (password) => (await new Client().post('/auth/login', { ...own, password })).status;
    assert.equal(await canSignIn('Stranger-Pass-77'), 401);
    assert.equal(await canSignIn('Corrected-Pass-88'), 200);
    // duplicate: same answer as a new address, nothing changes, the owner gets an explanation
    resetMailCooldown();
    const dup = await reg(new Client(), { password: 'Hijack-Pass-77' });
    assert.equal(dup.status, r.status);
    assert.equal(dup.data.message, r.data.message);
    assert.match(inbox.at(-1).subject, /already have/);
    assert.equal((await new Client().post('/auth/login', { email: 'ria@inbox.in', password: 'Hijack-Pass-77' })).status, 401);
    // reset: unknown and known addresses get the same answer; the link works once and ends old sessions
    const n = inbox.length;
    const unknown = await new Client().post('/auth/forgot-password', { email: 'nobody@inbox.in' });
    assert.equal(inbox.length, n);
    const known = await new Client().post('/auth/forgot-password', { email: 'ria@inbox.in' });
    assert.deepEqual([known.status, known.data.message], [unknown.status, unknown.data.message]);
    const rt = token(inbox.at(-1));
    assert.equal((await new Client().post('/auth/reset-password', { token: rt, password: 'New-Kulfi-2027' })).status, 200);
    assert.equal((await new Client().post('/auth/reset-password', { token: rt, password: 'Again-Kulfi-2027' })).status, 400);
    assert.equal((await c.post('/auth/refresh')).status, 401);
    assert.equal((await new Client().post('/auth/login', { email: 'ria@inbox.in', password: 'Mango-Lassi-31' })).status, 401);
    assert.equal((await new Client().post('/auth/login', { email: 'ria@inbox.in', password: 'New-Kulfi-2027' })).status, 200);
  } finally {
    Client.ip = null;
    mailer.transport = null;
  }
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

test('account deletion: export covers everything, then bills, group details and feedback are no longer tied to the person', { skip }, async () => {
  const { BillScan } = await import('../src/models/billScan.js');
  const { GroupSession } = await import('../src/models/group.js');
  const { Feedback } = await import('../src/models/activity.js');
  const { User } = await import('../src/models/user.js');
  const mk = async (email) => {
    const cl = new Client();
    await cl.get('/auth/csrf');
    await cl.post('/auth/register', { name: 'Leaver', email, password: 'Masala-Dosa-77', acceptTerms: true });
    assert.equal((await cl.post('/auth/login', { email, password: 'Masala-Dosa-77' })).status, 200);
    return { cl, id: (await User.findOne({ email }))._id };
  };
  const a = await mk('leaver@example.com');
  const b = await mk('stayer@example.com');
  const member = (memberId, userId, name, role) => ({ memberId, userId, name, role, allergies: 'peanut' });
  const group = (sessionId, ownerId, members) => GroupSession.create({ sessionId, ownerId, size: 4, budgetPaise: 100000, inviteTokenHash: `${sessionId}-t`, joinCodeHash: `${sessionId}-c`, location: { locality: 'Vashi' }, members, split: { method: 'equal', allocations: members.map((m) => ({ memberId: m.memberId, name: m.name, amountPaise: 100 })) } });
  await group('g-alone', a.id, [member('a1', a.id, 'Leaver', 'owner')]);
  await group('g-owned-0123456789', a.id, [member('a2', a.id, 'Leaver', 'owner'), member('b2', b.id, 'Stayer', 'member')]);
  await group('g-joined', b.id, [member('b3', b.id, 'Stayer', 'owner'), member('a3', a.id, 'Leaver', 'member')]);
  await BillScan.create([{ userId: a.id, source: 'manual' }, { userId: b.id, source: 'manual' }]);
  await Feedback.create({ userId: a.id, message: 'nice' });

  const ex = (await a.cl.get('/users/export')).data;
  assert.equal(ex.billScans.length, 1);
  assert.equal(ex.groups.length, 3);
  assert.equal(ex.feedback.length, 1);
  assert.ok(!JSON.stringify(ex).includes('Stayer')); // never other people's details

  const gone = await a.cl.del('/users/account', { password: 'Masala-Dosa-77' });
  assert.equal(gone.status, 200, JSON.stringify(gone.data));
  assert.equal(await User.countDocuments({ _id: a.id }), 0);
  assert.equal(await BillScan.countDocuments({ userId: a.id }), 0);
  assert.equal(await BillScan.countDocuments({ userId: b.id }), 1);
  assert.equal(await Feedback.countDocuments({ userId: a.id }), 0);
  assert.equal(await GroupSession.countDocuments({ sessionId: 'g-alone' }), 0);
  const left = await GroupSession.find({ sessionId: /^g-/ }).lean();
  assert.equal(left.length, 2);
  assert.ok(!JSON.stringify(left).includes('Leaver'));
  const owned = left.find((s) => s.sessionId === 'g-owned-0123456789');
  assert.equal(owned.status, 'closed');
  assert.equal(owned.location?.locality, undefined);
  assert.equal(owned.members.find((m) => m.memberId === 'a2').allergies, '');
  assert.equal(owned.members.find((m) => m.memberId === 'b2').allergies, 'peanut');
  assert.equal((await b.cl.get('/groups/g-owned-0123456789')).status, 200); // the others still see their plan
  assert.equal(left.find((s) => s.sessionId === 'g-joined').members.length, 1);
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
    assert.equal(claimed.data.passwordCleared, true); // the page tells the person
    assert.equal(claimed.data.user.hasPassword, false);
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

// ---------------------------------------------------------------------------------------------------- AI assistant
// Gemini's network call is replaced by a script that yields the same JSON chunks, so these tests check MealScout's
// side: the tool loop, grounding, SSE, persistence, ownership, quota handling and errors. They use no API quota.
function fakeGemini(script) {
  const calls = [];
  const run = async function* run({ model, body }) {
    calls.push(JSON.parse(JSON.stringify({ model, body })));
    const step = script.shift();
    if (!step) throw new Error('fake script exhausted');
    if (step.throw) throw step.throw;
    const chunk = (parts, finishReason) => ({ candidates: [{ content: { role: 'model', parts }, ...(finishReason ? { finishReason } : {}) }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } });
    for (const part of (step.text || '').match(/[\s\S]{1,12}/g) || []) yield chunk([{ text: part }]);
    for (const [i, t] of (step.tools || []).entries()) yield chunk([{ functionCall: { id: `c${calls.length}_${i}`, name: t.name, args: t.args }, ...(i === 0 ? { thoughtSignature: 'sig' } : {}) }]);
    yield chunk([{ text: '' }], step.finish || 'STOP');
  };
  return { calls, run };
}

const sse = (raw) =>
  raw
    .split('\n\n')
    .filter((b) => b.startsWith('event: '))
    .map((b) => {
      const [ev, data] = b.split('\n');
      return { event: ev.slice(7), data: JSON.parse(data.slice(6)) };
    });
const shown = (events) => events.reduce((t, e) => (e.event === 'delta' ? t + e.data.text : e.event === 'reset' ? e.data.text : t), '');

test('AI assistant: unavailable without a key, no canned fallback', { skip }, async () => {
  const { env } = await import('../src/config/env.js');
  const { setAssistantTransport } = await import('../src/services/assistant/engine.js');
  setAssistantTransport(undefined);
  env.GEMINI_API_KEY = ''; // never let a developer's real key reach the test suite
  const c = new Client();
  const s = await c.get('/assistant/status');
  assert.equal(s.status, 200);
  assert.equal(s.data.available, false);
  const r = await c.post('/assistant/chat', { message: 'hi' });
  assert.equal(r.status, 503);
  assert.equal(r.data.error.code, 'AI_UNAVAILABLE');
});

test('AI assistant: chat streams, calls MealScout tools, saves history, isolates owners', { skip }, async () => {
  const { setAssistantTransport } = await import('../src/services/assistant/engine.js');
  const { GeminiError } = await import('../src/services/assistant/gemini.js');
  const fake = fakeGemini([
    { tools: [{ name: 'search_food', args: { query: 'chicken biryani', sort: 'price' } }, { name: 'find_offers', args: {} }] },
    { text: 'The cheapest is on **Toing**. These are sample prices.' },
    { text: 'Namaste! Aur kuch?' },
    { tools: [{ name: 'search_food', args: { max_price_rupees: 'cheap' } }] }, // invalid input -> error result
    { text: 'Sorry, that search failed.' },
    { throw: new GeminiError('down', { status: 503, kind: 'overloaded' }) },
    { throw: new GeminiError('down', { status: 503, kind: 'overloaded' }) },
  ]);
  setAssistantTransport(fake.run);
  try {
    const c = new Client();
    assert.equal((await c.get('/assistant/status')).data.available, true);
    assert.equal((await c.post('/assistant/chat', { message: 'x'.repeat(2001) })).status, 400);
    assert.equal((await c.post('/assistant/chat', { message: 'hi', conversationId: 'not-an-id' })).status, 400);
    assert.equal((await c.post('/assistant/chat', { message: 'hi', extra: 1 })).status, 400);

    // turn 1: two tools in one round, answered with data from the database
    const r1 = await c.post('/assistant/chat', { message: 'cheapest chicken biryani?', location: { locality: 'Nerul', label: 'Nerul, Navi Mumbai' } }, { raw: true });
    const ev1 = sse(r1.data);
    assert.ok(ev1.some((e) => e.event === 'status' && /Searching/.test(e.data.text)));
    const cards = ev1.find((e) => e.event === 'cards').data.cards;
    assert.ok(cards.length >= 1 && cards.every((x) => x.kind === 'food' && x.finalPaise > 0));
    const done1 = ev1.find((e) => e.event === 'done').data;
    assert.equal(shown(ev1), done1.message.text);
    assert.equal(done1.title, 'cheapest chicken biryani?');
    const id = done1.conversationId;
    const first = fake.calls[0].body;
    assert.equal(fake.calls[0].model, 'gemini-3.5-flash-lite');
    assert.match(first.systemInstruction.parts[0].text, /Never state a restaurant name, price/);
    assert.match(first.contents[0].parts[0].text, /Delivery location: Nerul, Navi Mumbai[\s\S]*simulated/);
    assert.equal(first.tools[0].functionDeclarations.length, 6);
    const [toolCall, toolResult] = fake.calls[1].body.contents.slice(-2);
    assert.equal(toolCall.parts[0].thoughtSignature, 'sig', 'signatures go back unchanged');
    assert.deepEqual(toolResult.parts.map((p) => p.functionResponse.name), ['search_food', 'find_offers']);
    assert.equal(toolResult.parts[0].functionResponse.id, toolCall.parts[0].functionCall.id);
    assert.match(JSON.stringify(toolResult), /Test Biryani/);
    assert.match(JSON.stringify(toolResult), /simulated sample data/);

    // turn 2 continues the conversation
    const r2 = await c.post('/assistant/chat', { message: 'thanks', conversationId: id }, { raw: true });
    assert.equal(sse(r2.data).find((e) => e.event === 'done').data.conversationId, id);
    assert.equal(fake.calls[2].body.contents.length, 5);

    // turn 3: invalid tool input reaches the model as an error result; turn 1 is now sent without its tool data
    const r3 = await c.post('/assistant/chat', { message: 'something cheap', conversationId: id }, { raw: true });
    assert.ok(sse(r3.data).some((e) => e.event === 'done'));
    assert.match(JSON.stringify(fake.calls[4].body.contents.at(-1)), /invalid_input/);
    assert.equal(JSON.stringify(fake.calls[3].body.contents).includes('functionResponse'), false);
    assert.match(JSON.stringify(fake.calls[3].body.contents), /cheapest is on \*\*Toing/);

    // turn 4: both models down -> retryable error event, nothing saved
    const r4 = await c.post('/assistant/chat', { message: 'more?', conversationId: id }, { raw: true });
    const err = sse(r4.data).find((e) => e.event === 'error').data;
    assert.equal(err.code, 'AI_BUSY');
    assert.equal(err.retryable, true);

    const convo = await c.get(`/assistant/conversations/${id}`);
    assert.equal(convo.data.conversation.messages.length, 6);
    assert.ok(convo.data.conversation.messages[1].cards.length >= 1);
    assert.equal(convo.data.conversation.messages.some((m) => /more\?/.test(m.text)), false);
    assert.equal(JSON.stringify(convo.data).includes('functionCall'), false, 'the browser never receives the model transcript');

    // another browser cannot see, continue or delete it
    const other = new Client();
    assert.equal((await other.get('/assistant/conversations')).data.conversations.length, 0);
    assert.equal((await other.get(`/assistant/conversations/${id}`)).status, 404);
    assert.equal((await other.del(`/assistant/conversations/${id}`)).status, 404);
    fake.calls.length = 0;
    assert.equal((await other.post('/assistant/chat', { message: 'hi', conversationId: id })).status, 404);
    assert.equal(fake.calls.length, 0, 'the model is never called for a foreign conversation');

    assert.equal((await c.del(`/assistant/conversations/${id}`)).status, 200);
    assert.equal((await c.get(`/assistant/conversations/${id}`)).status, 404);
  } finally {
    setAssistantTransport(undefined);
  }
});

test('AI assistant: invented prices and coupon codes are never shown', { skip }, async () => {
  const { setAssistantTransport } = await import('../src/services/assistant/engine.js');
  const bad = { text: 'Biryani usually costs around ₹149 near you, and the code SAVE70 works well on most orders today.' };
  const ask = async () => sse((await new Client().post('/assistant/chat', { message: 'biryani price?' }, { raw: true })).data);
  try {
    const fixed = fakeGemini([bad, { text: 'I need your location to look up real prices.' }]);
    setAssistantTransport(fixed.run);
    const ok = await ask();
    assert.equal(shown(ok), 'I need your location to look up real prices.');
    assert.equal(ok.some((e) => e.event === 'delta' && /149|SAVE70/.test(e.data.text)), false);
    assert.match(JSON.stringify(fixed.calls[1].body.contents.at(-1)), /₹149, SAVE70/);

    setAssistantTransport(fakeGemini([bad, bad]).run);
    const refused = await ask();
    assert.equal(refused.find((e) => e.event === 'error').data.code, 'AI_UNVERIFIED');
    assert.equal(refused.some((e) => e.event === 'done'), false);

    // a stream that breaks off is restarted on the other model, without leaving half a sentence behind
    const { GeminiError } = await import('../src/services/assistant/gemini.js');
    let n = 0;
    setAssistantTransport(async function* cut() {
      n += 1;
      if (n === 1) {
        yield { candidates: [{ content: { parts: [{ text: 'This is the beginning of a sentence that never gets to' }] } }] };
        throw new GeminiError('down', { status: 503, kind: 'overloaded' });
      }
      yield { candidates: [{ content: { parts: [{ text: 'A complete answer.' }] }, finishReason: 'STOP' }] };
    });
    assert.equal(shown(await ask()), 'A complete answer.');
  } finally {
    setAssistantTransport(undefined);
  }
});

test('AI assistant: free-quota handling (second model, daily limit, app cap)', { skip }, async () => {
  const { env } = await import('../src/config/env.js');
  const { setAssistantTransport, nextQuotaReset, quotaDay } = await import('../src/services/assistant/engine.js');
  const { classifyError } = await import('../src/services/assistant/gemini.js');
  const { AssistantUsage } = await import('../src/models/assistant.js');
  const body = (id) => ({ error: { code: 429, message: 'quota', status: 'RESOURCE_EXHAUSTED', details: [{ violations: [{ quotaId: id }] }, { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '0.01s' }] } });
  const daily = () => classifyError(429, body('GenerateRequestsPerDayPerProjectPerModel-FreeTier'));
  const minute = () => classifyError(429, body('GenerateRequestsPerMinutePerProjectPerModel-FreeTier'));
  assert.equal(daily().kind, 'daily');
  assert.equal(minute().kind, 'rate');
  assert.equal(minute().retryAfterMs, 10);
  assert.equal(classifyError(400, { error: { message: 'API key not valid' } }).kind, 'auth');
  // midnight Pacific: 08:00 UTC in winter, 07:00 UTC in summer
  assert.equal(nextQuotaReset(new Date('2026-12-16T10:00:00Z')).toISOString(), '2026-12-17T08:00:00.000Z');
  assert.equal(nextQuotaReset(new Date('2026-07-16T10:00:00Z')).toISOString(), '2026-07-17T07:00:00.000Z');
  assert.equal(quotaDay(new Date('2026-12-16T07:59:00Z')), '2026-12-15');

  const ask = async () => sse((await new Client().post('/assistant/chat', { message: 'hi' }, { raw: true })).data);
  const cap = env.ASSISTANT_DAILY_REQUESTS;
  try {
    // a per-minute limit that clears at once is waited out; a daily limit moves to the second free model and stays there
    const fake = fakeGemini([{ throw: minute() }, { text: 'Hello one' }, { throw: daily() }, { text: 'Hello two' }, { text: 'Hello three' }, { throw: daily() }]);
    setAssistantTransport(fake.run);
    assert.equal(shown(await ask()), 'Hello one');
    assert.equal(shown(await ask()), 'Hello two');
    assert.equal(shown(await ask()), 'Hello three');
    const out = (await ask()).find((e) => e.event === 'error').data;
    assert.equal(out.code, 'AI_QUOTA');
    assert.equal(out.retryable, false);
    assert.match(out.message, /IST/);
    const [a, b] = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
    assert.deepEqual(fake.calls.map((x) => x.model), [a, a, a, b, b, b]);
    await ask();
    assert.equal(fake.calls.length, 6, 'no request is sent once both quotas are known to be used up');

    // our own app-wide cap stops before Google's limit
    const capped = fakeGemini([]);
    setAssistantTransport(capped.run);
    env.ASSISTANT_DAILY_REQUESTS = 1;
    assert.equal((await ask()).find((e) => e.event === 'error').data.code, 'AI_QUOTA');
    assert.equal(capped.calls.length, 0);
  } finally {
    env.ASSISTANT_DAILY_REQUESTS = cap;
    setAssistantTransport(undefined);
    await AssistantUsage.deleteMany({});
  }
});

test('AI assistant grounding: supported, derived and invented amounts', { skip }, async () => {
  const { Facts, unsupported, claimsAllergenFree } = await import('../src/services/assistant/grounding.js');
  const f = new Facts();
  f.addTool({ results: [{ final_price_rupees: 177.45, rating: 4.7, delivery_minutes_estimate: 27, best_coupon: { code: 'DEMO-TG15', saves_rupees: 15 } }, { final_price_rupees: 208.95 }] });
  f.addUser('2 logon ke liye 500 ke andar');
  assert.deepEqual(unsupported('₹177.45 vs ₹209: save ₹31.50. Budget ₹500, yaani ₹250 each. Code DEMO-TG15 saves ₹15.', f), []);
  assert.deepEqual(unsupported('Only ₹27!', f), ['₹27']); // 27 is minutes, not a price
  assert.deepEqual(unsupported('लगभग 120 रुपये', f), ['₹120']);
  assert.deepEqual(unsupported('Rs 150-200 mein mil jayega', f), ['₹150', '₹200']);
  assert.deepEqual(unsupported('Use coupon FLAT50', f), ['FLAT50']);
  for (const s of ['These veg snacks are peanut-free.', 'veg snacks jo peanuts-free hain', 'It has no nuts, enjoy!', 'यह मूंगफली मुक्त है।']) assert.equal(claimsAllergenFree(s), true, s);
  for (const s of ["I can't confirm these are peanut-free.", 'Please ask the restaurant if it is nut-free.', 'Got it: vegetarian, no peanuts.', 'You can make poha without peanuts.', 'peanuts-free hai ya nahi, restaurant se puch lein']) assert.equal(claimsAllergenFree(s), false, s);
  assert.deepEqual(unsupported('This is nut-free.', f), []);
  f.addUser('I have a peanut allergy');
  assert.equal(unsupported('This is nut-free.', f).length, 1);
  const { replyLanguage } = await import('../src/services/assistant/prompt.js');
  assert.match(replyLanguage('Where is chicken biryani cheapest?'), /^English/);
  assert.match(replyLanguage('order the cheapest masala dosa for me'), /^English/);
  assert.match(replyLanguage('sabse sasta biryani kahan hai'), /^Hinglish/);
  assert.match(replyLanguage('पोहा कैसे बनाऊँ'), /Devanagari/);
});

test('AI assistant tools: every tool answers from MealScout data; links are platform-only', { skip }, async () => {
  const { runTool, safeOrderUrl } = await import('../src/services/assistant/tools.js');
  const ctx = { location: { locality: 'Nerul' }, user: null };
  const j = async (name, input, c = ctx) => {
    const r = await runTool(name, input, c);
    return { ...r, data: JSON.parse(r.content) };
  };
  const cmp = await j('compare_dish_prices', { dish: 'chicken dum biryani' });
  assert.ok(!cmp.isError, cmp.content);
  assert.match(cmp.content, /Toing/);
  const offers = await j('find_offers', { platform: 'swiggy' });
  assert.match(offers.content, /DEMO-FLAT30/);
  const recipe = await j('get_recipe', { recipe: 'poha', servings: 2 });
  assert.ok(!recipe.isError, recipe.content);
  assert.ok(recipe.content.includes('Rinse the poha'));
  assert.equal(recipe.data.prep_minutes, 5);
  assert.equal(recipe.cards[0].kind, 'recipe');
  const byIngredients = await j('find_recipes', { ingredients: ['potato', 'onion'] });
  assert.ok(!byIngredients.isError && byIngredients.cards.length >= 1);
  const cvo = await j('cook_vs_order', { recipe: 'chicken dum biryani', servings: 1 });
  assert.ok(!cvo.isError, cvo.content);
  const noLoc = await j('search_food', { query: 'biryani' }, { location: null, user: null });
  assert.equal(noLoc.data.error, 'no_location'); // a normal result telling the model to ask for the location
  const named = await j('search_food', { query: 'biryani', area: 'Nerul' }, { location: null, user: null });
  assert.ok(named.data.results.length >= 1, 'an area typed in the chat works without a saved location');
  assert.equal((await j('search_food', { query: 'biryani', area: 'Zzyzxville' }, { location: null, user: null })).data.error, 'area_not_found');
  assert.equal((await j('nope', {})).isError, true);
  assert.equal(safeOrderUrl('https://www.swiggy.com/restaurants/x', 'swiggy'), 'https://www.swiggy.com/restaurants/x');
  assert.equal(safeOrderUrl('https://evil.example/swiggy.com', 'swiggy'), null);
  assert.equal(safeOrderUrl('http://www.swiggy.com/x', 'swiggy'), null);
  assert.equal(safeOrderUrl('javascript:alert(1)', 'zomato'), null);
});

// 7.4 km north of the Nerul fixtures: nothing within the default 7 km, so the comparison widens to 12 km, and the
// outlets found are still inside the test apps' 8 km delivery radius.
const far = { lat: 19.1, lng: 73.035 };

test('compare widens to the nearest outlets when none in range list the dish, and says so', { skip }, async () => {
  const c = new Client();
  const r = await c.post('/compare', { dishId: 'D001', location: far, quantity: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.widened, true);
  assert.equal(r.data.requestedRadiusKm, 7);
  assert.equal(r.data.radiusKm, 12);
  assert.ok(r.data.ranked.length >= 3, JSON.stringify(r.data.excluded?.map((o) => o.excludedReason)));
  const d = r.data.outlets.map((g) => g.distanceKm);
  assert.deepEqual(d, [...d].sort((a, b) => a - b), 'outlets are nearest first');
  const near = await c.post('/compare', { dishId: 'D001', location: loc, quantity: 1 });
  assert.equal(near.data.widened, false);
  assert.equal(near.data.radiusKm, 7);
});

test('compare does not widen into outlets that cannot deliver: it answers for the radius asked for', { skip }, async () => {
  // ~30 km away: the outlets lie inside the widest step but beyond every app's delivery radius
  const r = await new Client().post('/compare', { dishId: 'D001', location: { lat: 19.3, lng: 73.03 }, quantity: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.ranked.length, 0);
  assert.equal(r.data.widened, false);
  assert.equal(r.data.radiusKm, 7);
});

test('compare widens past outlets whose dish is out of stock', { skip }, async () => {
  const C = await import('../src/models/catalog.js');
  const { importListingRows } = await import('../src/services/importService.js');
  // an out-of-stock D001 at R5 right at the far point, an in-stock D001 at R1 7.4 km away
  await importListingRows([{ ...row({ id: 'oos', p: 'zomato', r: 'R5', rn: 'Sold Out Kitchen', d: 'D001', dn: 'Chicken Dum Biryani', price: 229, lat: 19.1, lng: 73.035 }), Availability: 'unavailable' }]);
  const r = await new Client().post('/compare', { dishId: 'D001', location: far, quantity: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.widened, true);
  assert.ok(r.data.ranked.some((o) => o.restaurantId === 'R1' && o.available));
  await C.MenuListing.deleteMany({ restaurantId: 'R5' });
  await C.PlatformListing.deleteMany({ restaurantId: 'R5' });
  await C.Restaurant.deleteMany({ restaurantId: 'R5' });
});

test('search widens to the nearest matches when nothing in range matches', { skip }, async () => {
  const c = new Client();
  // Chicken Dum Biryani is only sold at R1 (7.4 km); R2 (6.7 km) sells a different chicken biryani
  const r = await c.get(`/foods/search?q=chicken%20dum%20biryani&lat=${far.lat}&lng=${far.lng}`);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.widened, true);
  assert.equal(r.data.requestedRadiusKm, 7);
  assert.ok(r.data.results.some((x) => x.dishId === 'D001' && x.matchType === 'match'));
  const near = await c.get('/foods/search?q=chicken%20dum%20biryani&locality=Nerul');
  assert.ok(!near.data.widened);
});

test('bill scanner: cheapest deal for each dish, even when no single restaurant sells the whole bill', { skip }, async () => {
  const c = new Client();
  await c.get('/auth/csrf');
  const mk = (items, finalPaise) => ({ platformId: 'swiggy', restaurantName: 'Elsewhere', items, subtotalPaise: null, deliveryPaise: null, platformFeePaise: null, packagingPaise: null, taxPaise: null, otherPaise: null, discountPaise: null, finalPaise });
  // Nerul: R1 sells Chicken Dum Biryani on three apps; cheapest delivered first, one deal per restaurant
  const one = await c.post('/bills/compare', { bill: mk([{ name: 'Chicken Dum Biryani', quantity: 2, linePaise: 60000 }], 70000), confirmed: true, location: loc });
  assert.equal(one.status, 200, JSON.stringify(one.data));
  const d = one.data.itemDeals[0];
  assert.equal(d.forItem, 'Chicken Dum Biryani');
  assert.equal(d.widened, false);
  assert.ok(d.deals.length >= 1 && d.deals.every((x) => x.exact && x.dishId === 'D001'));
  assert.equal(new Set(d.deals.map((x) => x.restaurantId)).size, d.deals.length);
  const top = d.deals[0];
  assert.equal(top.finalPaise, Math.min(...one.data.options.filter((o) => o.restaurantId === top.restaurantId).map((o) => o.finalPaise)));
  assert.equal(top.itemSavingsPaise, 60000 - top.itemPaise);
  assert.equal(one.data.itemDealsTotalPaise, top.finalPaise);

  // 7.4 km north: only a similar biryani (R2) is within 7 km, so the exact dish is found by widening to 12 km
  const wide = await c.post('/bills/compare', { bill: mk([{ name: 'Chicken Dum Biryani', quantity: 1, linePaise: 30000 }], 36000), confirmed: true, location: far });
  assert.equal(wide.status, 200, JSON.stringify(wide.data));
  const w = wide.data.itemDeals[0];
  assert.equal(w.widened, true);
  assert.equal(w.radiusKm, 12);
  assert.ok(w.deals[0].exact && w.deals[0].restaurantId === 'R1');

  // an unknown dish gets no deals; the known one still does, and the whole-bill total is withheld
  const mixed = await c.post('/bills/compare', { bill: mk([{ name: 'Chicken Dum Biryani', quantity: 1, linePaise: 30000 }, { name: 'Zzqx Unknown Dish', quantity: 1, linePaise: 10000 }], 45000), confirmed: true, location: loc });
  assert.equal(mixed.status, 200, JSON.stringify(mixed.data));
  assert.equal(mixed.data.itemDeals[1].matchType, 'none');
  assert.equal(mixed.data.itemDeals[1].deals.length, 0);
  assert.ok(mixed.data.itemDeals[0].deals.length >= 1);
  assert.equal(mixed.data.itemDealsTotalPaise, null);
});

test('internal endpoints: AI catalogue and cron jobs need their secret, and answer 404 without it', { skip }, async () => {
  const get = (path, headers = {}) => fetch(base + path, { headers }).then(async (r) => ({ status: r.status, data: await r.json().catch(() => null) }));
  assert.equal((await get('/internal/ai-catalog')).status, 404);
  assert.equal((await get('/internal/ai-catalog', { 'x-ai-secret': 'wrong' })).status, 404);
  const cat = await get('/internal/ai-catalog', { 'x-ai-secret': 'ai-secret-for-tests' });
  assert.equal(cat.status, 200);
  assert.ok(cat.data.items.some((i) => i.id === 'D001' && i.name === 'Chicken Dum Biryani' && Array.isArray(i.aliases)));
  assert.equal((await get('/internal/cron/alerts')).status, 404);
  assert.equal((await get('/internal/cron/alerts', { authorization: 'Bearer nope' })).status, 404);
  const alerts = await get('/internal/cron/alerts', { authorization: 'Bearer cron-secret-for-tests' });
  assert.equal(alerts.status, 200, JSON.stringify(alerts.data));
  const maint = await get('/internal/cron/maintenance', { authorization: 'Bearer cron-secret-for-tests' });
  assert.equal(maint.status, 200, JSON.stringify(maint.data));
});

test('direct channel: a local restaurant on no app is compared, with no rating and no order link', { skip }, async () => {
  const C = await import('../src/models/catalog.js');
  await C.Platform.create({ platformId: 'direct', name: 'Direct from restaurant' });
  await C.ChargeRule.create({ platformId: 'direct', deliveryBasePaise: 2000, deliveryPerKmPaise: 1000, platformFeePaise: 0, smallOrderFeePaise: 0, smallOrderThresholdPaise: 0, taxRatePct: 5, maxServiceKm: 3, dataType: 'simulated' });
  const { importListingRows } = await import('../src/services/importService.js');
  const imp = await importListingRows([{ ...row({ id: 'd1', p: 'direct', r: 'R9', rn: 'Gali Biryani Ghar', d: 'D001', dn: 'Chicken Dum Biryani', price: 199, pack: 0 }), Rating: '', Total_Reviews: '' }]);
  assert.equal(imp.accepted, 1, JSON.stringify(imp.rejects));
  const r = await new Client().post('/compare', { dishId: 'D001', location: loc, quantity: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const d = r.data.ranked.find((o) => o.platformId === 'direct');
  assert.ok(d, 'direct option is ranked');
  assert.equal(d.rating, null);
  assert.ok(!d.orderUrl);
  assert.ok(d.missingMetrics.includes('rating'));
  assert.ok(r.data.summary.platformsCovered.includes('direct'));
});

test('a covered MealScout locality wins over a same-name gazetteer place elsewhere in India', { skip }, async () => {
  const C = await import('../src/models/catalog.js');
  await C.Locality.create([
    { locality: 'Kalyan', nameLower: 'kalyan', city: 'Patiala', state: 'Punjab', pinCode: '147005', localityId: 'IN-147005-kalyan', cityId: 'C1', coordinateQuality: 'matched', datasetTag: 'india-v1', location: { type: 'Point', coordinates: [76.3516, 30.2803] } },
    // the India seed can $set a GeoNames localityId onto a demo locality; it still counts as MealScout's own
    { locality: 'Kalyan', nameLower: 'kalyan', city: 'Kalyan', pinCode: '421301', localityId: 'IN-421301-kalyan', location: { type: 'Point', coordinates: [73.1355, 19.2437] } },
    { locality: 'Divad', nameLower: 'divad', city: 'Koregaon', pinCode: '415509', localityId: 'IN-415509-divad', cityId: 'C2', coordinateQuality: 'matched', datasetTag: 'india-v1', location: { type: 'Point', coordinates: [74.1735, 17.6661] } },
    { locality: 'Diva', nameLower: 'diva', city: 'Thane', pinCode: '400612', location: { type: 'Point', coordinates: [73.0435, 19.1876] } },
  ]);
  const { resolveLocation } = await import('../src/services/locationService.js');
  assert.equal((await resolveLocation({ locality: 'Kalyan' })).city, 'Kalyan');
  assert.equal((await resolveLocation({ locality: 'Diva' })).locality, 'Diva');
  assert.equal((await resolveLocation({ locality: 'Kalyan, Patiala' })).city, 'Patiala', 'naming the city still picks that one');
});
