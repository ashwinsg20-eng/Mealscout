#!/usr/bin/env node
// Runs admin tests without anyone typing or sharing a password: creates a TEMPORARY admin account with a random
// password that is never printed or written to disk, passes it to the given commands as LIVE_ADMIN_EMAIL /
// LIVE_ADMIN_PASSWORD (environment of the child processes only), then deletes the account and its data.
//
//   node scripts/e2e/with-temp-admin.mjs "npm --prefix backend run test:live" "node scripts/e2e/ui-smoke.mjs --admin-only"
//
// Needs the stack running (start-mealscout.ps1). Development use only: refuses to run with NODE_ENV=production.
// Cleanup: the account is removed through the app's own "delete account" API (same cascade a user gets),
// import-preview log entries it created are removed, and any leftover E2E-* test coupons / restaurants are deleted.
// Security audit-log entries are kept on purpose (they are the append-only record of what happened).
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const commands = process.argv.slice(2);
if (!commands.length) {
  console.error('Usage: node scripts/e2e/with-temp-admin.mjs "<command>" ["<command>" ...]');
  process.exit(2);
}

const childEnv = { ...process.env }; // before backend/.env is loaded: test commands must not inherit its secrets
process.chdir(path.join(root, 'backend')); // backend/.env is read relative to here
const { env } = await import(pathToUrl('backend/src/config/env.js'));
if (env.isProd) throw new Error('Refusing to create a temporary admin with NODE_ENV=production');
const { connectDB, disconnectDB } = await import(pathToUrl('backend/src/config/db.js'));
const { User } = await import(pathToUrl('backend/src/models/user.js'));
const { hashPassword } = await import(pathToUrl('backend/src/security/password.js'));
const mongoose = (await import(pathToUrl('backend/node_modules/mongoose/index.js'))).default;

const API = process.env.LIVE_API || `http://localhost:${env.PORT}/api`;
const email = `temp-admin-${Date.now()}@example.test`;
const password = `Tmp-${randomBytes(24).toString('base64url')}-9a`; // random, never printed

await connectDB(env.MONGODB_URI);
const admin = await User.create({ name: 'Temporary Test Admin', email, passwordHash: await hashPassword(password), role: 'admin', emailVerified: true });
console.log(`Temporary admin created (${email}); password is random and not shown.`);

// Loading backend modules here updates their last-access time on Windows, which can make the dev API's
// `node --watch` restart a moment later. Let any such restart happen and finish before the tests start.
await new Promise((r) => setTimeout(r, 5000));
for (let i = 0; i < 60; i++) {
  const ok = await fetch(`${API}/ready`).then((r) => r.ok, () => false);
  if (ok) break;
  await new Promise((r) => setTimeout(r, 1000));
}

// Production only lets an admin in with two-factor authentication on. Against an https API the temporary admin
// enrols through the app's own flow (sign in, start setup, confirm a code); its TOTP secret goes to the test
// commands as LIVE_ADMIN_TOTP (their environment only, never printed).
let totpSecret = '';
if (API.startsWith('https://') || process.env.TEMP_ADMIN_2FA === '1') {
  const { authenticator } = (await import(pathToUrl('backend/node_modules/otplib/index.js'))).default;
  const jar = new Map();
  const call = async (method, p, body) => {
    const headers = { 'Content-Type': 'application/json' };
    if (jar.size) headers.Cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    if (method !== 'GET' && jar.get('ms_csrf')) headers['X-CSRF-Token'] = decodeURIComponent(jar.get('ms_csrf'));
    const res = await fetch(API + p, { method, headers, body: body ? JSON.stringify(body) : undefined });
    for (const c of res.headers.getSetCookie?.() || []) {
      const kv = c.split(';')[0];
      const i = kv.indexOf('=');
      if (kv.slice(i + 1)) jar.set(kv.slice(0, i), kv.slice(i + 1));
    }
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
  await call('GET', '/auth/csrf');
  const login = await call('POST', '/auth/login', { email, password });
  const setup = login.status === 200 ? await call('POST', '/auth/2fa/setup') : login;
  const on = setup.status === 200 ? await call('POST', '/auth/2fa/enable', { code: authenticator.generate(setup.data.secret) }) : setup;
  if (on.status !== 200) console.error(`Could not enable 2FA for the temporary admin (HTTP ${on.status}); admin tests will fail.`);
  else {
    totpSecret = setup.data.secret;
    console.log('Two-factor authentication enabled for the temporary admin.');
  }
  await call('POST', '/auth/logout');
}

let failed = 0;
try {
  for (const cmd of commands) {
    console.log(`\n$ ${cmd}`);
    const r = spawnSync(cmd, { cwd: root, shell: true, stdio: 'inherit', env: { ...childEnv, LIVE_ADMIN_EMAIL: email, LIVE_ADMIN_PASSWORD: password, ...(totpSecret ? { LIVE_ADMIN_TOTP: totpSecret } : {}) } });
    if (r.status !== 0) failed++;
  }
} finally {
  // 1) delete through the app (sessions, tokens, favourites, history ... the full account-deletion cascade)
  let deletedViaApi = false;
  try {
    const jar = new Map();
    const call = async (method, p, body) => {
      const headers = { 'Content-Type': 'application/json' };
      if (jar.size) headers.Cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
      if (method !== 'GET' && jar.get('ms_csrf')) headers['X-CSRF-Token'] = decodeURIComponent(jar.get('ms_csrf'));
      const res = await fetch(API + p, { method, headers, body: body ? JSON.stringify(body) : undefined });
      for (const c of res.headers.getSetCookie()) {
        const [kv] = c.split(';');
        const i = kv.indexOf('=');
        if (kv.slice(i + 1)) jar.set(kv.slice(0, i), kv.slice(i + 1));
      }
      return res.status;
    };
    await call('GET', '/auth/csrf');
    if ((await call('POST', '/auth/login', { email, password })) === 200) deletedViaApi = [200, 204].includes(await call('DELETE', '/users/account', { password }));
  } catch {
    /* fall through to the direct delete */
  }
  // The app refuses to delete the last admin account (a safety rule), which a temporary admin usually is.
  // Then do the same cascade directly: every per-user collection, then the user.
  const db = mongoose.connection.db;
  if (!deletedViaApi) {
    for (const c of ['sessions', 'authtokens', 'savedlocations', 'favorites', 'searchhistories', 'alerts', 'notifications', 'expenses', 'budgets', 'billscans']) {
      await db.collection(c).deleteMany({ userId: admin._id });
    }
    await User.deleteOne({ _id: admin._id });
  }
  // 2) test artefacts the account created or that a failed run may have left behind
  const logs = await db.collection('importlogs').deleteMany({ adminId: admin._id });
  const coupons = await db.collection('coupons').deleteMany({ code: /^E2E-\d+$/ });
  const rests = await db.collection('restaurants').find({ restaurantId: /^E2E-R-\d+$/ }, { projection: { restaurantId: 1 } }).toArray();
  for (const r of rests) {
    await db.collection('menulistings').deleteMany({ restaurantId: r.restaurantId });
    await db.collection('platformlistings').deleteMany({ restaurantId: r.restaurantId });
  }
  await db.collection('restaurants').deleteMany({ restaurantId: /^E2E-R-\d+$/ });
  const left = await User.countDocuments({ _id: admin._id });
  console.log(`\nTemporary admin ${left ? 'NOT deleted (check manually!)' : `deleted (${deletedViaApi ? 'via the app' : 'directly'})`}; removed ${logs.deletedCount} import-preview log(s), ${coupons.deletedCount} leftover test coupon(s), ${rests.length} leftover test restaurant(s).`);
  await disconnectDB();
}
process.exit(failed ? 1 : 0);

function pathToUrl(rel) {
  return new URL(`file:///${path.join(root, rel).replace(/\\/g, '/')}`).href;
}
