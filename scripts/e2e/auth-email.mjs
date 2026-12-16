#!/usr/bin/env node
// The whole email sign-up flow in a real browser, on desktop and phone sizes, as a person would do it: register, find
// the account in MongoDB, open the link from the email, sign in, reload, sign out, wrong password, duplicate sign-up,
// unverified account, expired link, password reset, mail server outage.
//
// It starts its own backend (port 5098), website (port 4198), throw-away database and local mail catcher, so neither the
// running app nor its data is touched, and no email leaves this computer. Needs MongoDB on 127.0.0.1:27017.
// It proves the code; delivery to a real inbox is checked with: npm --prefix backend run test-email -- --to <you>
//
//   node scripts/e2e/auth-email.mjs [--shots <dir>]
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checks, launch, sleep } from './lib/browser.mjs';
import { linkIn, mailCatcher } from './lib/mail-catcher.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const i = process.argv.indexOf('--shots');
const shots = i > 0 ? process.argv[i + 1] : null;
if (shots) mkdirSync(shots, { recursive: true });
const BASE = 'http://localhost:4198';
const DB = `mongodb://127.0.0.1:27017/mealscout_e2e_${Date.now()}`;
const mongoose = (await import(pathToFileURL(path.join(root, 'backend/node_modules/mongoose/index.js')).href)).default;
const { ok, finish } = checks();
const mail = await mailCatcher();

const up = async (url) => {
  for (let n = 0; n < 120; n++) {
    if (await fetch(url).then((r) => r.ok, () => false)) return;
    await sleep(250);
  }
  throw new Error(`${url} did not start`);
};
let api;
const stopApi = async () => {
  if (!api || api.exitCode !== null) return;
  const gone = new Promise((r) => api.once('exit', r));
  api.kill();
  await gone;
};
// a fresh backend per screen size also starts with fresh rate limits
const startApi = async () => {
  await stopApi();
  api = spawn(process.execPath, ['src/server.js'], {
    cwd: path.join(root, 'backend'), stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, NODE_ENV: 'development', PORT: '5098', MONGODB_URI: DB, APP_URL: `${BASE}/`, FRONTEND_ORIGINS: BASE, ENABLE_JOBS: 'false', GEMINI_API_KEY: '', JWT_ACCESS_SECRET: randomBytes(32).toString('hex'), DATA_ENCRYPTION_KEY: randomBytes(32).toString('hex'), SMTP_HOST: '127.0.0.1', SMTP_PORT: String(mail.port), SMTP_USER: '', SMTP_PASS: '', EMAIL_FROM: 'MealScout <e2e@mealscout.local>' },
  });
  await up('http://127.0.0.1:5098/api/health');
};
const web = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--port', '4198'], { cwd: path.join(root, 'frontend'), stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, VITE_API_PROXY: 'http://127.0.0.1:5098' } });

let b;
try {
  await startApi();
  await up(BASE);
  await mongoose.connect(DB);
  const users = mongoose.connection.collection('users');
  const tokens = mongoose.connection.collection('authtokens');

  for (const size of ['desktop', 'phone']) {
    console.log(`\n— ${size} —`);
    if (size === 'phone') await startApi();
    b = await launch(BASE);
    await b.size(size);
    const email = `asha.${size}.${Date.now()}@mailbox-e2e.in`;
    const pw = 'Mango-Lassi-31';
    const snap = (n) => shots && b.shot(path.join(shots, `${size}-${n}.png`));
    const signedIn = () => b.run(`fetch('/api/auth/profile').then((r) => r.status === 200)`);
    const register = async (address, password = pw, confirm = password) => {
      await b.open('/register');
      await b.type('#name', 'Asha Test');
      await b.type('#email', address);
      await b.type('#pw', password);
      await b.type('#pw2', confirm);
      await b.click('input[type=checkbox]');
      await b.click('button', /^Create account/);
    };
    const login = async (address, password) => {
      await b.open('/login');
      await b.type('#email', address);
      await b.type('#pw', password);
      await b.click('button', /^Sign in/);
    };
    const signOut = async () => {
      await b.open('/');
      await b.click(size === 'phone' ? 'button[aria-label="Open menu"]' : 'header button[aria-expanded]', size === 'phone' ? null : /account/i);
      await b.click('button', /sign out/i);
      await b.wait(`fetch('/api/auth/profile').then((r) => r.status === 401)`);
    };

    await register(email, pw, 'Something-Else-9');
    ok('different passwords: told so, nothing sent', (await b.wait(`/not the same/i.test(document.body.innerText)`)) && !mail.inbox.some((m) => m.to.includes(email)));

    let n = mail.inbox.length;
    await register(email);
    ok('register: "Check your inbox" is shown', await b.wait(`/check your inbox/i.test(document.body.innerText)`), await b.text());
    await snap('1-check-inbox');
    const row = await users.findOne({ email });
    ok('account saved in MongoDB: hashed password, not verified', /^\$2[aby]\$12\$/.test(row?.passwordHash || '') && row.emailVerified === false);
    ok('not signed in before verifying', !(await signedIn()));
    const first = await mail.next(email, n);
    const link = linkIn(first, 'verify-email');
    ok('the verification email arrived with a link to this website', link?.startsWith(`${BASE}/verify-email?token=`), link);

    await login(email, pw);
    ok('unverified: sign-in explains it and offers the link again', (await b.wait(`/not verified yet/i.test(document.body.innerText) && /send the link again/i.test(document.body.innerText)`)) && !(await signedIn()));
    await snap('2-unverified');

    await b.open(link);
    ok('opening the link verifies and signs in (same browser)', (await b.wait(`/email verified/i.test(document.body.innerText)`)) && (await signedIn()), await b.text());
    ok('MongoDB now says verified', (await users.findOne({ email })).emailVerified === true);
    await snap('3-verified');
    await b.reload();
    ok('reloading the link page is not an error', !/not valid|expired|already used/i.test(await b.text()), await b.url());

    await signOut();
    ok('sign out works', !(await signedIn()));
    await login(email, 'Wrong-Pass-11');
    ok('wrong password: clear error, not signed in', (await b.wait(`/wrong email or password/i.test(document.body.innerText)`)) && !(await signedIn()));
    await login(email, pw);
    ok('sign in with the new account', (await b.wait(`location.pathname !== '/login'`)) && (await signedIn()));
    await b.reload();
    ok('still signed in after a reload', await signedIn());
    await b.send('Network.deleteCookies', { name: 'ms_at', url: BASE });
    await b.open('/dashboard');
    ok('still signed in when the 15-minute access cookie has expired', (await b.wait(`location.pathname === '/dashboard' && /asha/i.test(document.body.innerText)`)), await b.url());
    for (const name of ['ms_at', 'ms_csrf']) await b.send('Network.deleteCookies', { name, url: BASE });
    await b.open('/profile');
    ok('still signed in after the browser was closed and opened again', (await b.wait(`location.pathname === '/profile'`)) && (await signedIn()), await b.url());

    await signOut();
    n = mail.inbox.length;
    await register(email, 'Another-Pass-55');
    const dup = await mail.next(email, n);
    ok('duplicate sign-up: the owner gets an "already have an account" email', /already have/i.test(dup?.subject || ''), dup?.subject);
    ok('duplicate sign-up: still one account', (await users.countDocuments({ email })) === 1);
    await login(email, 'Another-Pass-55');
    ok('duplicate sign-up did not change the password', (await b.wait(`/wrong email or password/i.test(document.body.innerText)`)) && !(await signedIn()));

    // expired link, then a new one from that page
    const late = `late.${email}`;
    n = mail.inbox.length;
    await register(late);
    const oldLink = linkIn(await mail.next(late, n), 'verify-email');
    const lateId = (await users.findOne({ email: late }))._id;
    await tokens.updateOne({ userId: lateId }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await b.open(oldLink);
    ok('expired link: says so and offers a new one', await b.wait(`/expired/i.test(document.body.innerText) && !!document.querySelector('#email')`));
    await snap('4-expired');
    await b.open('/verify-email?token=not-a-real-token-not-a-real-token');
    ok('made-up link: refused', await b.wait(`/not valid/i.test(document.body.innerText)`));
    console.log('  (waiting a minute: one verification email per minute)');
    await sleep(61000);
    n = mail.inbox.length;
    await b.type('#email', late);
    await b.click('button', /send the link again/i);
    const fresh = linkIn(await mail.next(late, n), 'verify-email');
    await b.open(fresh || '/verify-email');
    ok('the new link works', (await b.wait(`/email verified/i.test(document.body.innerText)`)) && (await signedIn()));
    await signOut();

    // password reset
    n = mail.inbox.length;
    await b.open('/login');
    await b.click('a', /forgot password/i);
    await b.type('#email', email);
    await b.click('button', /send reset link/i);
    const reset = linkIn(await mail.next(email, n), 'reset-password');
    ok('forgot password: the email arrived', reset?.startsWith(BASE));
    await b.open(reset || '/reset-password');
    await b.type('#pw', 'New-Kulfi-2027');
    await b.type('#pw2', 'New-Kulfi-2027');
    await b.click('button', /update password/i);
    ok('reset: back on the sign-in page with a message', await b.wait(`location.pathname === '/login' && /password updated/i.test(document.body.innerText)`));
    await snap('5-reset-done');
    await login(email, pw);
    ok('the old password no longer works', (await b.wait(`/wrong email or password/i.test(document.body.innerText)`)) && !(await signedIn()));
    await login(email, 'New-Kulfi-2027');
    ok('the new password works', (await b.wait(`location.pathname !== '/login'`)) && (await signedIn()));
    await signOut();
    await b.open('/dashboard');
    const gate = await b.url();
    await b.type('#email', email);
    await b.type('#pw', 'New-Kulfi-2027');
    await b.click('button', /^Sign in/);
    ok('a private page asks to sign in and then opens', gate.startsWith('/login?next=') && (await b.wait(`location.pathname === '/dashboard'`)), `${gate} -> ${await b.url()}`);
    await signOut();

    // an account made with Google has no password: the profile offers to set one, then email sign-in works too
    await login(email, 'New-Kulfi-2027');
    await b.wait(`location.pathname !== '/login'`);
    await users.updateOne({ email }, { $set: { passwordHash: null, provider: 'google', googleId: `e2e-${size}` } });
    await b.open('/profile#security');
    ok('Google account: "Set a password" without asking for a current one', (await b.wait(`/set a password/i.test(document.body.innerText)`)) && !(await b.run(`!!document.querySelector('[aria-label="Current password"]')`)));
    await b.type('[aria-label="New password"]', 'Saffron-Rice-64');
    await snap('6-set-password');
    await b.click('button', /^Set password/);
    ok('Google account: password saved', await b.wait(`/password set/i.test(document.body.innerText) && /change password/i.test(document.body.innerText)`));
    await signOut();
    await login(email, 'Saffron-Rice-64');
    ok('Google account: can now sign in with email too', (await b.wait(`location.pathname !== '/login'`)) && (await signedIn()));
    await signOut();

    // mail server down: never claims that something was sent
    mail.state.refuse = true;
    const seen = b.errors.length;
    await register(`down.${email}`);
    ok('mail server down: says nothing was sent', (await b.wait(`/could not send/i.test(document.body.innerText)`)) && !/check your inbox/i.test(await b.text()), await b.text());
    mail.state.refuse = false;
    await sleep(300);
    b.errors.splice(seen);
    ok('no page errors', !b.errors.length, b.errors.join(' | '));
    await b.close();
    b = null;
  }
} catch (e) {
  ok('the run finished', false, e.stack);
  if (b) console.log('  page:', await b.url().catch(() => '?'), (await b.text().catch(() => '')).slice(0, 400));
} finally {
  await b?.close();
  if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await stopApi();
  web.kill();
  mail.close();
}
finish();
