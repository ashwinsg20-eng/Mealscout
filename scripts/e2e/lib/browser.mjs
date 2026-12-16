// Drives the installed Chrome/Edge through the DevTools protocol (no npm dependencies).
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHROMES = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
export const VIEWPORTS = { phone: [390, 844, true], tablet: [820, 1180, true], desktop: [1366, 900, false] };

export async function launch(base) {
  const chrome = CHROMES.find((p) => p && existsSync(p));
  if (!chrome) throw new Error('Chrome/Edge not found: set CHROME_PATH');
  const port = 9700 + Math.floor(Math.random() * 250);
  const profile = mkdtempSync(join(tmpdir(), 'ms-e2e-'));
  const proc = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  let page;
  for (let i = 0; i < 60 && !page; i++) {
    await sleep(250);
    page = (await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).catch(() => [])).find((t) => t.type === 'page');
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  let seq = 0;
  const pending = new Map();
  const errors = [];
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id) pending.get(m.id)?.(m);
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0] || m.params.exceptionDetails.text);
    else if (m.method === 'Network.responseReceived' && m.params.response.status >= 500 && m.params.response.url.startsWith(base)) errors.push(`${m.params.response.status} ${m.params.response.url.replace(base, '')}`);
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, (m) => (pending.delete(id), m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
      ws.send(JSON.stringify({ id, method, params }));
    });
  const run = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  for (const d of ['Page', 'Runtime', 'Network']) await send(`${d}.enable`);

  const b = {
    send, run, errors,
    async size(name) {
      const [width, height, mobile] = VIEWPORTS[name];
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
      await send('Emulation.setTouchEmulationEnabled', { enabled: mobile });
    },
    /** Waits until the JS expression is truthy; resolves to its value, or false after `ms`. */
    async wait(expr, ms = 12000) {
      for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) {
        const v = await run(expr).catch(() => false);
        if (v) return v;
      }
      return false;
    },
    /** Waits until no skeleton is shown and the page height stops changing. */
    async settle() {
      let last = -1;
      for (let i = 0, still = 0; i < 80 && still < 4; i++) {
        const h = await run(`document.readyState === 'complete' && !document.querySelector('[aria-busy="true"], .animate-pulse') ? document.documentElement.scrollHeight : -1`).catch(() => -1);
        still = h > 0 && h === last ? still + 1 : 0;
        last = h;
        await sleep(120);
      }
    },
    async open(path) {
      await send('Page.navigate', { url: path.startsWith('http') ? path : base + path });
      await sleep(300);
      await b.settle();
    },
    async reload() {
      await send('Page.reload');
      await sleep(500);
      await b.settle();
    },
    /** A real mouse click on the first visible element matching the selector (and text). */
    async click(selector, text = null) {
      const find = `(() => { const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => { const r = e.getBoundingClientRect(); return r.width && r.height && getComputedStyle(e).visibility !== 'hidden' && !e.disabled ${text ? `&& ${text}.test((e.innerText || '') + ' ' + (e.getAttribute('aria-label') || ''))` : ''}; }); if (!el) return null; let r = el.getBoundingClientRect(); if (r.top < 0 || r.bottom > innerHeight) { el.scrollIntoView({ block: 'center', behavior: 'instant' }); r = el.getBoundingClientRect(); } const x = r.left + r.width / 2, y = r.top + r.height / 2; const hit = document.elementFromPoint(x, y); return { x, y, covered: !(hit && (el.contains(hit) || hit.contains(el))) && (hit?.outerHTML || '').slice(0, 120) }; })()`;
      let at = await b.wait(find, 8000);
      for (let i = 0; at?.covered && i < 15; i++) {
        await b.run(`document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({ block: 'center', behavior: 'instant' })`); // out from under the header
        await sleep(200); // something is still moving (smooth scrolling, a closing menu)
        at = await b.wait(find, 2000);
      }
      if (!at) throw new Error(`nothing to click: ${selector} ${text || ''}`);
      if (at.covered) throw new Error(`covered: ${selector} ${text || ''} by ${at.covered}`);
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1 });
      await sleep(150);
    },
    async type(selector, value) {
      if (!(await b.wait(`!!document.querySelector(${JSON.stringify(selector)})`))) throw new Error(`no field ${selector}`);
      await run(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); e.focus(); e.select?.(); })()`);
      await send('Input.insertText', { text: value });
    },
    text: () => run('document.body.innerText'),
    url: () => run('location.pathname + location.search'),
    async shot(file) {
      const r = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(file, Buffer.from(r.data, 'base64'));
    },
    async close() {
      await send('Browser.close').catch(() => {});
      await sleep(800);
      proc.kill();
      try {
        rmSync(profile, { recursive: true, force: true });
      } catch {
        /* Windows may hold the profile a little longer */
      }
    },
  };
  return b;
}

/** Counts and prints results; `finish()` sets the exit code. */
export function checks() {
  let bad = 0;
  let n = 0;
  return {
    ok(label, pass, detail = '') {
      n++;
      if (!pass) bad++;
      console.log(`${pass ? '✓' : '✗'} ${label}${pass || !detail ? '' : `  -> ${detail}`}`);
    },
    finish() {
      console.log(`\n${n - bad}/${n} checks passed`);
      process.exitCode = bad ? 1 : 0;
    },
  };
}
