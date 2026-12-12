import { platformFor, readPage } from '../adapters/index.js';

const $ = (id) => document.getElementById(id);
const NAMES = { swiggy: 'Swiggy', zomato: 'Zomato', eatclub: 'EatClub', eatsure: 'EatSure', toing: 'Toing' };
const inr = (p) => '₹' + (p / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const text = (el, s) => ((el.textContent = s), el);

async function settings() {
  const s = await chrome.storage.sync.get(['apiBase', 'appBase', 'locality']);
  return { apiBase: s.apiBase || 'http://localhost:5000', appBase: s.appBase || 'http://localhost:5173', locality: s.locality || '' };
}

async function api(base, path, opts = {}) {
  // credentials: 'omit' -> the extension acts as a guest; no session cookies or tokens are stored here.
  const r = await fetch(base + '/api' + path, { ...opts, credentials: 'omit', headers: { 'content-type': 'application/json' } });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data?.error?.message || `Request failed (${r.status})`);
  return data;
}

(async function init() {
  const cfg = await settings();
  $('open').href = cfg.appBase;
  $('loc').value = cfg.locality;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const pid = tab?.url ? platformFor(new URL(tab.url).hostname) : null;
  if (!pid) {
    text($('page'), 'This page is not a supported food delivery site. Search manually below.');
  } else {
    try {
      const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readPage });
      const guess = result.selection || result.h1 || result.ogTitle || result.title;
      text($('page'), `Detected ${NAMES[pid]} page. Check the dish name below, then compare.`);
      $('q').value = (guess || '').replace(/\|.*$/, '').replace(/order online.*$/i, '').trim().slice(0, 80);
    } catch {
      text($('page'), `Detected ${NAMES[pid]}. Couldn't read the page; type the dish below.`);
    }
  }

  $('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = $('q').value.trim();
    const loc = $('loc').value.trim();
    await chrome.storage.sync.set({ locality: loc });
    const status = $('status');
    const list = $('results');
    list.replaceChildren();
    text(status, 'Comparing…');
    const locParam = /^[1-9]\d{5}$/.test(loc) ? { pin: loc } : { locality: loc };
    try {
      const s = await api(cfg.apiBase, '/foods/search?' + new URLSearchParams({ q, ...locParam, limit: '5', sort: 'final' }));
      if (!s.results.length) return text(status, 'No matches nearby. Try another spelling or locality.');
      text(status, s.dataMode === 'demo' ? 'Demo data: prices are simulated.' : '');
      if (s.dataMode === 'demo') status.className = 'warn';
      s.results.forEach((r, i) => {
        const li = document.createElement('li');
        if (i === 0) li.className = 'best';
        const price = text(document.createElement('span'), inr(r.bestFinalPaise));
        price.className = 'price';
        const name = text(document.createElement('div'), r.dishName);
        name.style.fontWeight = '600';
        const meta = text(document.createElement('div'), `${r.outletName} · ${NAMES[r.cheapestPlatform]} · ${r.rating ?? '–'}★ · ~${r.etaMinutes} min`);
        meta.className = 'muted';
        const link = document.createElement('a');
        link.href = `${cfg.appBase}/compare/${encodeURIComponent(r.dishId)}?restaurantId=${encodeURIComponent(r.restaurantId)}`;
        link.target = '_blank';
        link.rel = 'noopener';
        text(link, 'Full bill, coupons & history ↗');
        li.append(price, name, meta);
        if (r.savingsPaise > 0) li.append(text(Object.assign(document.createElement('span'), { className: 'tag' }), `Save up to ${inr(r.savingsPaise)}`), document.createElement('br'));
        li.append(link);
        list.append(li);
      });
    } catch (err) {
      text(status, err.message === 'Failed to fetch' ? 'Cannot reach MealScout. Check the API URL in Settings.' : err.message);
    }
  });
})();
