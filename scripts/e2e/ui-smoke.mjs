#!/usr/bin/env node
// Real-browser UI smoke test (no extra npm dependencies): drives the installed Chrome/Edge through the
// DevTools protocol. Visits every main page at phone / tablet / desktop sizes in light and dark mode and
// fails on JS errors, failed API calls, horizontal overflow or missing key content. Also clicks through
// the Smart Budget Finder and checks the PWA (manifest, service worker, offline app shell).
//
//   node scripts/e2e/ui-smoke.mjs                       # app at http://localhost:5173 (dev)
//   node scripts/e2e/ui-smoke.mjs --base http://localhost:4173 --pwa   # production preview + PWA checks
//   options: --shots <dir> to save screenshots, --chrome <path>, --flows-only (skip the page matrix),
//            --bills <dir> to also drive the Bill Scanner with synthetic bills from
//            ai-service/tests/fixtures/make_bills.py (file picker, OCR, review, confirm, compare, drag & drop),
//            --admin / --admin-only to sign in as LIVE_ADMIN_EMAIL / LIVE_ADMIN_PASSWORD and open every admin tab
//            (use scripts/e2e/with-temp-admin.mjs to run it with a temporary admin account)
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const BASE = arg('base', 'http://localhost:5173');
const SHOTS = arg('shots', null);
const PWA_ONLY = process.argv.includes('--pwa-only');
const PWA = PWA_ONLY || process.argv.includes('--pwa');
const ADMIN_ONLY = process.argv.includes('--admin-only');
const ADMIN = ADMIN_ONLY || process.argv.includes('--admin');
const CHROME =
  arg('chrome') ||
  process.env.CHROME_PATH ||
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find(existsSync);
if (!CHROME) throw new Error('Chrome/Edge not found: pass --chrome <path>');
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LOCATION = { label: 'Nerul, Navi Mumbai', locality: 'Nerul', lat: 19.033, lng: 73.0297, radiusKm: 7, city: 'Navi Mumbai', pinCode: '400706' };
const VIEWPORTS = [
  ['phone', 390, 844, true],
  ['tablet', 820, 1180, true],
  ['desktop', 1366, 900, false],
];
const PAGES = [
  ['/', /budget/i],
  ['/deals', /deal|meal/i],
  ['/deals?tab=cook', /cook it yourself/i],
  ['/search?q=chiken%20biryani', /biryani/i],
  ['/compare/D002', /biryani/i],
  ['/cart', /bill|scan/i],
  ['/cart/items', /cart/i],
  ['/group-planner', /group/i],
  ['/assistant', /assistant|ask/i],
  ['/login', /sign in/i],
  ['/register', /account|register/i],
  ['/about', /mealscout/i],
];

// ---------------------------------------------------------------- tiny CDP client
const port = 9300 + Math.floor(Math.random() * 400);
const profile = mkdtempSync(join(tmpdir(), 'ms-ui-'));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
let targets = [];
for (let i = 0; i < 60 && !targets.some((t) => t.type === 'page'); i++) {
  await sleep(250);
  targets = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).catch(() => []);
}
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0;
const pending = new Map();
const listeners = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m);
    pending.delete(m.id);
  } else if (m.method) listeners.forEach((l) => l(m));
});
// If Chrome exits or stops answering, fail loudly instead of waiting forever on a reply.
let closing = false;
const fail = (why) => {
  if (closing) return;
  console.error(`✖ browser: ${why}`);
  process.exit(2);
};
ws.addEventListener('close', () => fail('Chrome closed the DevTools connection (it exited or crashed)'));
chrome.on('exit', (code) => fail(`Chrome exited (code ${code})`));
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++seq;
    const timer = setTimeout(() => fail(`no reply to ${method} within 90 s`), 90_000);
    pending.set(id, (m) => {
      clearTimeout(timer);
      m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result);
    });
    ws.send(JSON.stringify({ id, method, params }));
  });
const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;

// errors seen while a page is open
let problems = [];
const reqUrls = new Map();
listeners.push((m) => {
  // the browser reports Content-Security-Policy blocks through the Log domain, not the page console
  if (m.method === 'Log.entryAdded' && /Content Security Policy|Refused to (load|execute|apply|connect|frame)/i.test(m.params.entry.text)) problems.push(`CSP: ${m.params.entry.text.slice(0, 200)}`);
  if (m.method === 'Runtime.exceptionThrown') problems.push(`JS exception: ${m.params.exceptionDetails.exception?.description?.split('\n')[0] || m.params.exceptionDetails.text}`);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push(`console.error: ${m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200)}`);
  if (m.method === 'Network.requestWillBeSent') reqUrls.set(m.params.requestId, m.params.request.url);
  if (m.method === 'Network.responseReceived') {
    const { url, status } = m.params.response;
    // 401 = signed-out user hitting an account endpoint (expected); everything else >= 400 is a bug
    if (url.includes('/api/') && status >= 400 && status !== 401) problems.push(`API ${status}: ${url.replace(BASE, '')}`);
  }
  if (m.method === 'Network.loadingFailed' && !m.params.canceled) {
    const url = reqUrls.get(m.params.requestId) || '';
    if (url.startsWith(BASE)) problems.push(`network failed: ${url.replace(BASE, '')} (${m.params.errorText})`);
  }
});
await send('Page.enable');
await send('Runtime.enable');
await send('Log.enable');
await send('Network.enable');

async function open(path, { settle = 2500 } = {}) {
  await send('Page.navigate', { url: BASE + path });
  await sleep(settle);
  // wait until the app has rendered something and no skeletons are spinning
  for (let i = 0; i < 20; i++) {
    const busy = await evaluate(`document.querySelectorAll('[aria-busy="true"], .animate-pulse').length`);
    if (!busy) break;
    await sleep(300);
  }
}

const failures = [];
const record = (label, list) => {
  const uniq = [...new Set(list)];
  if (uniq.length) failures.push(`${label}\n    - ${uniq.join('\n    - ')}`);
  console.log(`${uniq.length ? '✗' : '✓'} ${label}${uniq.length ? `  (${uniq.length} problem${uniq.length > 1 ? 's' : ''})` : ''}`);
};

// seed the saved location once (same origin), like a returning user
await send('Page.navigate', { url: BASE + '/about' });
await sleep(1500);
await evaluate(`localStorage.setItem('ms_location', ${JSON.stringify(JSON.stringify(LOCATION))}); true`);

// ---------------------------------------------------------------- 1. every page × viewport × theme
const FLOWS_ONLY = process.argv.includes('--flows-only');
for (const theme of PWA_ONLY || FLOWS_ONLY || ADMIN_ONLY ? [] : ['light', 'dark']) {
  await evaluate(`localStorage.setItem('ms_theme', '${theme}'); true`);
  for (const [vp, w, h, mobile] of VIEWPORTS) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
    await send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] });
    for (const [path, expect] of PAGES) {
      problems = [];
      await open(path);
      const s = await evaluate(`(() => ({
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        text: document.body.innerText.slice(0, 20000),
        dark: document.documentElement.classList.contains('dark'),
        bottomNav: !!document.querySelector('nav[aria-label="Mobile"]') && getComputedStyle(document.querySelector('nav[aria-label="Mobile"]')).display !== 'none',
      }))()`);
      if (s.overflow > 1) problems.push(`horizontal overflow of ${s.overflow}px`);
      if (!expect.test(s.text)) problems.push(`expected content ${expect} not found`);
      if (/\bundefined\b|\bNaN\b|\[object Object\]/.test(s.text)) problems.push(`placeholder text on page: ${s.text.match(/.{0,40}(\bundefined\b|\bNaN\b|\[object Object\]).{0,40}/)?.[0]}`);
      if (s.dark !== (theme === 'dark')) problems.push(`theme is not ${theme}`);
      // Scout uses the whole screen on phones: no bottom tabs there, but the message box and the menu must be on screen.
      if (vp !== 'desktop' && path === '/assistant') {
        const ok = await evaluate(`(() => { const on = (q) => { const r = document.querySelector(q)?.getBoundingClientRect(); return !!r && r.height > 0 && r.top >= 0 && r.bottom <= innerHeight + 1; }; return on('#chat-input') && on('button[aria-label="Open menu"]'); })()`);
        if (!ok) problems.push('chat: message box or menu button not on screen');
      } else if (vp !== 'desktop' && !s.bottomNav) problems.push('bottom navigation missing on mobile/tablet');
      if (vp === 'desktop' && s.bottomNav) problems.push('bottom navigation shown on desktop');
      if (SHOTS) {
        const shot = await send('Page.captureScreenshot', { format: 'png' });
        writeFileSync(join(SHOTS, `${theme}-${vp}-${path.replace(/[^a-z0-9]+/gi, '_') || 'home'}.png`), Buffer.from(shot.data, 'base64'));
      }
      record(`${theme.padEnd(5)} ${vp.padEnd(7)} ${path}`, problems);
    }
  }
}

// ---------------------------------------------------------------- 2. Smart Budget Finder (click-through)
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
if (!PWA_ONLY && !ADMIN_ONLY) {
problems = [];
await open('/');
let status = '';
for (let i = 0; i < 20 && !/fit|No meals/.test(status); i++) {
  status = await evaluate(`document.querySelector('#budget-h')?.closest('section')?.querySelector('[aria-live]')?.innerText || ''`);
  await sleep(300);
}
if (!/meals? near .* fit|No meals fit/.test(status)) problems.push(`budget status not a result: "${status}"`);
// move the slider to ₹150 like a user (input + change events), then wait for the new count
await evaluate(`(() => { const el = document.getElementById('ms-budget'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, '150'); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
await sleep(2500);
const readout = await evaluate(`document.querySelector('output[for="ms-budget"]')?.textContent`);
if (readout !== '₹150') problems.push(`slider readout is "${readout}", expected ₹150`);
await evaluate(`[...document.querySelectorAll('button')].find((b) => /Find meals for me/.test(b.innerText)).click(); true`);
await sleep(2500);
const url = await evaluate('location.pathname + location.search');
if (!/^\/deals\?/.test(url) || !/[?&]budget=150(&|$)/.test(url)) problems.push(`Find meals navigated to ${url}`);
if (!(await evaluate(`document.querySelectorAll('a[href^="/compare/"]').length`))) problems.push('no meals are shown for the ₹150 budget');
const priced = await evaluate(`[...document.body.innerText.matchAll(/₹\\s?([\\d,]+(?:\\.\\d+)?)/g)].length`);
if (!priced) problems.push('no priced meals on the results page');
record('budget finder: count, slider, "Find meals for me" → results', problems);

// ---------------------------------------------------------------- helpers for click-throughs
const clickText = (re, sel = 'button, a') => evaluate(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((b) => ${re}.test(b.innerText || b.getAttribute('aria-label') || '') && !b.disabled); if (el) el.click(); return !!el; })()`);
const waitFor = async (expr, ms = 15000) => {
  for (let t = 0; t < ms; t += 300) {
    if (await evaluate(expr)) return true;
    await sleep(300);
  }
  return false;
};
const cartState = () => evaluate(`JSON.parse(localStorage.getItem('ms_cart') || '[]').map((i) => i.dishName + ' x' + i.quantity)`);

// ---------------------------------------------------------------- 3. Smart Cart (click-through)
problems = [];
await evaluate(`localStorage.removeItem('ms_cart'); true`);
await open('/compare/D002');
// each kitchen's first app: open its details sheet, add the dish, close the sheet (two different restaurants)
for (const n of [0, 1]) {
  await evaluate(`(() => { const s = [...document.querySelectorAll('section[aria-labelledby^="o-"]')][${n}]; [...(s?.querySelectorAll('button') || [])].find((b) => b.offsetParent && /Coupons and more/.test(b.innerText))?.click(); return true; })()`);
  await sleep(500);
  await clickText('/Add to smart cart/');
  await evaluate(`document.querySelector('[role="dialog"] button[aria-label="Close"]')?.click(); true`);
  await sleep(400);
}
let cart = await cartState();
if (cart.length < 2) problems.push(`expected ≥2 cart lines from two outlets, got ${JSON.stringify(cart)}`);
await open('/cart/items');
await evaluate(`document.querySelector('button[aria-label="Increase"]').click(); true`);
await sleep(300);
cart = await cartState();
const firstQty = Number(cart[0]?.split(' x').pop());
if (firstQty < 2) problems.push(`increase did not raise quantity: ${JSON.stringify(cart)}`);
await evaluate(`document.querySelector('button[aria-label="Decrease"]').click(); true`);
await sleep(300);
if (Number((await cartState())[0]?.split(' x').pop()) !== firstQty - 1) problems.push('decrease did not lower quantity');
await clickText('/Compare basket across platforms/');
const planShown = await waitFor(`/Best plan|Single-platform totals/.test(document.body.innerText) && /₹/.test(document.body.innerText)`);
if (!planShown) problems.push('basket comparison did not show a plan with prices');
await open('/cart/items'); // reload: the cart is saved in this browser
if ((await cartState()).length < 2) problems.push('cart not kept after reload');
const before = (await cartState()).length;
await evaluate(`document.querySelector('button[aria-label^="Remove "]').click(); true`);
await sleep(300);
if ((await cartState()).length !== before - 1) problems.push('remove did not delete the line');
await clickText('/^Clear$/');
await sleep(300);
if ((await cartState()).length !== 0 || !/smart cart is empty/i.test(await evaluate('document.body.innerText'))) problems.push('clear did not empty the cart');
record('smart cart: add from compare, +/−, compare basket, saved on reload, remove, clear', problems);

// ---------------------------------------------------------------- 4. Cook Yourself: ingredients (click-through)
problems = [];
await open('/deals?tab=cook');
const chipsBefore = await evaluate(`document.querySelectorAll('[aria-label="Your ingredients"] button[aria-label^="Remove"]').length`);
await evaluate(`(() => { const i = document.getElementById('ka-input'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, 'paneer'); i.dispatchEvent(new Event('input', { bubbles: true })); i.form.requestSubmit(); return true; })()`);
await sleep(400);
const chipsAfter = await evaluate(`document.querySelectorAll('[aria-label="Your ingredients"] button[aria-label^="Remove"]').length`);
if (chipsAfter !== chipsBefore + 1) problems.push(`adding "paneer" changed chips ${chipsBefore} → ${chipsAfter}`);
await evaluate(`document.querySelector('[aria-label="Your ingredients"] button[aria-label^="Remove"]').click(); true`);
await sleep(300);
if ((await evaluate(`document.querySelectorAll('[aria-label="Your ingredients"] button[aria-label^="Remove"]').length`)) !== chipsAfter - 1) problems.push('removing an ingredient did not work');
await clickText('/Suggest what to cook/');
if (!(await waitFor(`/You could prepare|You have/.test(document.body.innerText)`, 20000))) problems.push('no recipe suggestions after "Suggest what to cook"');
record('cook yourself: add / remove ingredients, suggestions', problems);

// ---------------------------------------------------------------- 5. Bill Scanner: file upload + drag & drop (needs --bills <dir>)
const BILLS = arg('bills', null);
if (BILLS) {
  problems = [];
  const { readFileSync } = await import('node:fs');
  await open('/cart');
  await send('DOM.enable');
  const { root } = await send('DOM.getDocument', { depth: -1 });
  const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: 'input[type="file"]:not([capture])' });
  await send('DOM.setFileInputFiles', { nodeId, files: [join(BILLS, 'swiggy_multi_coupon.png')] });
  if (!(await waitFor(`!!document.querySelector('img[alt="Preview of your uploaded bill"]')`))) problems.push('file picker: no preview');
  await clickText('/Scan Bill/');
  if (!(await waitFor(`/These details match my bill/.test(document.body.innerText)`, 45000))) problems.push('OCR did not reach the review step');
  const values = await evaluate(`[...document.querySelectorAll('input')].map((i) => i.value).join(' | ')`);
  if (!/Chicken Dum Biryani/.test(values)) problems.push(`review form missing extracted item: ${values.slice(0, 200)}`);
  if (await evaluate(`[...document.querySelectorAll('button')].find((b) => /Compare across 5 platforms/.test(b.innerText)).disabled === false`)) problems.push('compare enabled before the user confirmed');
  await evaluate(`[...document.querySelectorAll('input[type="checkbox"]')].find((c) => /match my bill/.test(c.closest('label')?.innerText || '')).click(); true`);
  await clickText('/Compare across 5 platforms/');
  if (!(await waitFor(`/simulated/i.test(document.body.innerText) && /₹/.test(document.body.innerText) && !/These details match my bill/.test(document.body.innerText)`, 45000))) problems.push('no comparison result after confirming');
  if (!(await waitFor(`/Cheapest deal for each dish/.test(document.body.innerText) && /Lowest cost/i.test(document.body.innerText)`, 10000))) problems.push('no per-dish cheapest deals in the bill result');
  if (SHOTS) {
    await evaluate(`document.getElementById('bs-item-deals')?.scrollIntoView({ block: 'start', behavior: 'instant' }); true`);
    await new Promise((r) => setTimeout(r, 800));
    writeFileSync(join(SHOTS, 'bill-item-deals.png'), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  }
  // drag & drop a second bill onto the drop zone
  await open('/cart');
  const b64 = readFileSync(join(BILLS, 'zomato_single.png')).toString('base64');
  await evaluate(`(() => { const bytes = Uint8Array.from(atob(${JSON.stringify(b64)}), (c) => c.charCodeAt(0)); const f = new File([bytes], 'zomato.png', { type: 'image/png' }); const dt = new DataTransfer(); dt.items.add(f); const zone = document.querySelector('.ms-bs-drop'); zone.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt })); zone.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })); return true; })()`);
  if (!(await waitFor(`!!document.querySelector('img[alt="Preview of your uploaded bill"]')`))) problems.push('drag & drop: no preview');
  // an invalid file is refused before upload
  await open('/cart');
  await evaluate(`(() => { const f = new File(['these are notes, not a bill screenshot'], 'notes.txt', { type: 'text/plain' }); const dt = new DataTransfer(); dt.items.add(f); document.querySelector('.ms-bs-drop').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })); return true; })()`);
  await sleep(800);
  if (await evaluate(`!!document.querySelector('img[alt="Preview of your uploaded bill"]')`)) problems.push('a .txt file was accepted');
  if (!(await evaluate(`/Unsupported file\\. Upload a JPG/.test(document.body.innerText)`))) problems.push('no "Unsupported file" message for the invalid file');
  record('bill scanner: pick file → OCR → review → confirm → compare; drag & drop; invalid file refused', problems);
}
}

// ---------------------------------------------------------------- 6. Admin dashboard (opt-in: --admin / --admin-only)
if (ADMIN) {
  const email = process.env.LIVE_ADMIN_EMAIL;
  const password = process.env.LIVE_ADMIN_PASSWORD;
  const until = async (expr, ms = 15000) => {
    for (let t = 0; t < ms; t += 300) {
      if (await evaluate(expr)) return true;
      await sleep(300);
    }
    return false;
  };
  await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 900, deviceScaleFactor: 1, mobile: false });
  problems = [];
  if (!email || !password) problems.push('no admin credentials: set LIVE_ADMIN_EMAIL / LIVE_ADMIN_PASSWORD');
  else {
    await open('/admin');
    if (!(await until(`location.pathname === '/login'`))) problems.push('signed-out visit to /admin did not go to sign-in');
    const fill = (id, v) => evaluate(`(() => { const el = document.getElementById(${JSON.stringify(id)}); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(v)}); el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await fill('email', email);
    await fill('pw', password);
    await evaluate(`document.getElementById('pw').form.requestSubmit()`);
    // production admins have 2FA: type the current code from LIVE_ADMIN_TOTP when the page asks for it
    if (process.env.LIVE_ADMIN_TOTP && (await until(`!!document.getElementById('code')`, 8000))) {
      const { authenticator } = (await import(new URL('../../backend/node_modules/otplib/index.js', import.meta.url).href)).default;
      await fill('code', authenticator.generate(process.env.LIVE_ADMIN_TOTP));
      await evaluate(`document.getElementById('code').form.requestSubmit()`);
    }
    if (!(await until(`location.pathname === '/admin' && !!document.querySelector('[role=tablist]')`))) problems.push(`after sign-in expected /admin with tabs, got ${await evaluate('location.pathname')}`);
    for (const tab of ['analytics', 'dataset', 'import', 'coupons', 'menu', 'users', 'logs', 'integrations']) {
      await evaluate(`[...document.querySelectorAll('[role=tab]')].find((b) => b.innerText.trim().toLowerCase() === ${JSON.stringify(tab)})?.click()`);
      const shown = await until(`[...document.querySelectorAll('[role=tab]')].find((b) => b.innerText.trim().toLowerCase() === ${JSON.stringify(tab)})?.getAttribute('aria-selected') === 'true' && !document.querySelector('[aria-busy="true"], .animate-pulse, .ms-skel')`);
      if (!shown) problems.push(`tab "${tab}" did not finish loading`);
      // analytics and dataset statistics take 1-2 s to compute: wait for real content, not a fixed delay
      if (!(await until(`(document.querySelector('main')?.innerText.length || 0) >= 150 && !/^\s*Loading/i.test(document.querySelector('[role=tablist]')?.nextElementSibling?.innerText || '')`))) problems.push(`tab "${tab}" looks empty`);
    }
    await evaluate(`fetch('/api/auth/logout', { method: 'POST', credentials: 'include', headers: { 'X-CSRF-Token': decodeURIComponent((document.cookie.match(/ms_csrf=([^;]+)/) || [])[1] || '') } }).then((r) => r.status)`);
    await open('/admin');
    if (!(await until(`location.pathname === '/login'`))) problems.push('after sign-out /admin was still reachable');
  }
  record('admin dashboard: guest redirected; sign-in; analytics, dataset, import, coupons, menu, users, logs, integrations tabs; sign-out closes /admin', problems);
}

// ---------------------------------------------------------------- 3. PWA (needs the production build: vite preview)
if (PWA) {
  problems = [];
  const man = await fetch(BASE + '/manifest.webmanifest').then((r) => r.json()).catch(() => null);
  if (!man) problems.push('manifest not served');
  else {
    if (man.display !== 'standalone') problems.push('manifest display is not standalone');
    for (const size of ['192x192', '512x512']) if (!man.icons?.some((i) => i.sizes === size)) problems.push(`manifest icon ${size} missing`);
    for (const i of man.icons || []) if (!(await fetch(BASE + i.src)).ok) problems.push(`icon ${i.src} not served`);
  }
  await open('/');
  let sw = false;
  for (let i = 0; i < 20 && !sw; i++) {
    sw = await evaluate(`navigator.serviceWorker.getRegistration().then((r) => !!(r && r.active))`);
    await sleep(500);
  }
  if (!sw) problems.push('service worker did not activate');
  await open('/deals'); // warm the cache with the route chunks
  await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await send('Page.reload', { ignoreCache: false });
  await sleep(3000);
  const offlineText = await evaluate(`document.body.innerText`);
  if (!/MealScout/.test(offlineText)) problems.push('offline reload did not show the app shell');
  if (!/Cannot reach the MealScout server/.test(offlineText)) problems.push('offline banner not shown when the API is unreachable');
  await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  // offline problems from the network layer are expected here
  problems = problems.filter((p) => !p.startsWith('network failed') && !p.startsWith('API 503'));
  record('PWA: manifest + icons, service worker, offline app shell + banner', problems);
}

ws.close();
closing = true;
chrome.kill();
await sleep(300);
try {
  rmSync(profile, { recursive: true, force: true });
} catch {
  /* Chrome may still hold files briefly */
}
console.log(`\n${failures.length ? `${failures.length} check(s) FAILED` : 'All UI checks passed'}`);
if (failures.length) {
  console.log('\n' + failures.join('\n'));
  process.exit(1);
}
