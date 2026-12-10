#!/usr/bin/env node
// Real-browser UI smoke test (no extra npm dependencies): drives the installed Chrome/Edge through the
// DevTools protocol. Visits every main page at phone / tablet / desktop sizes in light and dark mode and
// fails on JS errors, failed API calls, horizontal overflow or missing key content. Also clicks through
// the Smart Budget Finder and checks the PWA (manifest, service worker, offline app shell).
//
//   node scripts/e2e/ui-smoke.mjs                       # app at http://localhost:5173 (dev)
//   node scripts/e2e/ui-smoke.mjs --base http://localhost:4173 --pwa   # production preview + PWA checks
//   options: --shots <dir> to save screenshots, --chrome <path>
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
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
    ws.send(JSON.stringify({ id, method, params }));
  });
const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result.value;

// errors seen while a page is open
let problems = [];
const reqUrls = new Map();
listeners.push((m) => {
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
for (const theme of PWA_ONLY ? [] : ['light', 'dark']) {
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
      if (vp !== 'desktop' && !s.bottomNav) problems.push('bottom navigation missing on mobile/tablet');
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
if (!PWA_ONLY) {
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
if (url !== '/deals?budget=150') problems.push(`Find meals navigated to ${url}`);
const priced = await evaluate(`[...document.body.innerText.matchAll(/₹\\s?([\\d,]+(?:\\.\\d+)?)/g)].length`);
if (!priced) problems.push('no priced meals on the results page');
record('budget finder: count, slider, "Find meals for me" → results', problems);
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
