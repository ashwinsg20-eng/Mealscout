#!/usr/bin/env node
// Main navigation in a real browser on phone, tablet and desktop sizes, signed out and signed in: the logo, Home,
// Discover, Cook Yourself and Scout from every major page and from inside themselves, Back/Forward with scroll position.
// Runs against the running app with a temporary account, deleted again at the end. It is made through the sign-up page,
// or directly when email is switched on (sign-up would send a real message).
//
//   node scripts/e2e/navigation.mjs [--base http://localhost:5173] [--only phone] [--scout]
//   --scout also sends one real question to Scout (uses one request of the free Gemini quota)
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checks, launch, sleep } from './lib/browser.mjs';

const arg = (k, d) => (process.argv.includes(`--${k}`) ? process.argv[process.argv.indexOf(`--${k}`) + 1] : d);
const BASE = arg('base', 'http://localhost:5173');
const only = arg('only', null);
const SCOUT = process.argv.includes('--scout');
const LOCATION = { label: 'Nerul, Navi Mumbai', locality: 'Nerul', lat: 19.033, lng: 73.0297, radiusKm: 7, city: 'Navi Mumbai', pinCode: '400706' };
const { ok, finish } = checks();

for (const size of only ? [only] : ['desktop', 'tablet', 'phone']) {
  console.log(`\n— ${size} —`);
  const b = await launch(BASE);
  let account = null;
  try {
    await b.size(size);
    await b.open('/about');
    await b.run(`localStorage.setItem('ms_location', ${JSON.stringify(JSON.stringify(LOCATION))})`);
    const y = () => b.run('Math.round(scrollY)');
    const top = () => b.wait('scrollY < 3', 4000);
    const at = (url) => b.wait(`location.pathname + location.search === ${JSON.stringify(url)}`, 8000);
    const noReload = () => b.run('window.__same = true');
    const same = () => b.run('window.__same === true');
    const down = async (px) => {
      await b.run(`window.scrollTo({ top: ${px}, behavior: 'instant' })`);
      await sleep(250);
    };
    const nav = size === 'desktop' ? 'header nav' : 'nav[aria-label="Mobile"]';
    const tab = (t) => b.click(`${nav} a`, new RegExp(t, 'i'));
    const logo = () => b.click('header a[aria-label="MealScout home"]');
    const active = () => b.run(`[...document.querySelectorAll('${nav} a[aria-current="page"]')].map((e) => (e.innerText || e.getAttribute('aria-label')).trim()).join()`);

    const recipe = await b.run(`fetch('/api/recipes?limit=1').then((r) => r.json()).then((d) => { const r = (d.recipes || d.items || d.results || [])[0]; return r.slug || r.id || r._id; })`);
    const PAGES = ['/deals?tab=discover', '/deals?tab=cook', `/recipes/${recipe}`, '/compare/D002', '/search?q=biryani', '/cart', '/cart/items', '/group-planner', '/assistant', '/about', '/login', '/register', '/forgot-password', '/verify-email', '/no-such-page'];

    const logoEverywhere = async (pages, who) => {
      const bad = [];
      for (const p of pages) {
        await b.open(p);
        if ((await b.url()).startsWith('/login') && !p.startsWith('/login')) { bad.push(`${p} needs sign-in`); continue; }
        await down(900);
        await noReload();
        try {
          await logo();
          if (!(await at('/'))) bad.push(`${p} -> ${await b.url()}`);
          else if (!(await top())) bad.push(`${p}: home opened at ${await y()}`);
          else if (!(await same())) bad.push(`${p}: full reload`);
          else if (!(await b.wait(`(() => { const r = document.querySelector('h1')?.getBoundingClientRect(); return r && r.top >= 0 && r.top < innerHeight; })()`, 4000))) bad.push(`${p}: hero not visible`);
        } catch (e) {
          bad.push(`${p}: ${e.message}`);
        }
      }
      ok(`logo opens the top of Home from ${pages.length} pages (${who})`, !bad.length, bad.join(' | '));
    };
    await logoEverywhere(PAGES, 'signed out');

    await b.open('/');
    await down(1800);
    await noReload();
    const was = await y();
    await logo();
    ok('logo on scrolled Home goes back to the top', was > 1000 && (await top()) && (await same()), `${was} -> ${await y()}`);
    await down(1800);
    await tab('^\\s*home');
    ok('Home on scrolled Home goes back to the top', await top(), String(await y()));
    if (size !== 'desktop') {
      await down(1200);
      await b.click('button[aria-label="Open menu"]');
      await b.wait(`!!document.querySelector('[role=dialog]')`);
      await b.click('[role=dialog] a[aria-label="MealScout home"]');
      ok('logo in the phone menu closes it and goes to the top', (await b.wait(`!document.querySelector('[role=dialog]')`, 3000)) && (await top()));
      await b.click('button[aria-label="Open menu"]');
      await b.click('[role=dialog] a', /^\s*cook yourself/i);
      ok('a phone-menu link closes the menu and opens the page', (await at('/deals?tab=cook')) && (await b.wait(`!document.querySelector('[role=dialog]')`, 3000)));
    }

    // Discover
    const D = '/deals?tab=discover';
    for (const from of ['/compare/D002', '/search?q=biryani', `/recipes/${recipe}`, '/cart/items']) {
      await b.open(from);
      await down(600);
      await noReload();
      await tab('discover');
      ok(`Discover from ${from.replace(String(recipe), ':id')}`, (await at(D)) && (await top()) && (await same()) && /discover/i.test(await active()), `${await b.url()} y=${await y()} active=${await active()}`);
    }
    await b.open(`${D}&budget=150&sort=rating&veg=veg`);
    await down(700);
    const filtered = await b.url();
    await tab('discover');
    ok('Discover inside Discover clears filters and goes to the top', filtered !== D && (await at(D)) && (await top()), `${filtered} -> ${await b.url()} y=${await y()}`);
    await b.settle();
    await down(700);
    const h0 = await b.run('history.length');
    await tab('discover');
    ok('clicking Discover again still acts, without extra history', (await top()) && (await b.run('history.length')) === h0);

    // Cook Yourself
    const C = '/deals?tab=cook';
    await b.open(C);
    const search = `[...document.querySelectorAll('main input')].find((e) => /search|recipe|dish/i.test((e.placeholder || '') + (e.getAttribute('aria-label') || '')))`;
    await b.run(`(() => { const e = ${search}; e.focus(); })()`);
    await b.send('Input.insertText', { text: 'paneer' });
    await b.wait(`(sessionStorage.getItem('ms_cook_filters_v1') || '').includes('paneer')`, 4000);
    await b.settle();
    await b.click('main a[href^="/recipes/"]');
    const opened = await b.wait(`location.pathname.startsWith('/recipes/')`, 6000);
    await b.settle();
    await b.run('history.back()');
    const kept = await b.wait(`${search}?.value === 'paneer'`, 6000);
    ok('Back from a recipe keeps the recipe search', opened && kept, `opened=${opened} kept=${kept}`);
    await b.click('main a[href^="/recipes/"]');
    await b.wait(`location.pathname.startsWith('/recipes/')`, 6000);
    await down(500);
    await noReload();
    await tab('cook');
    ok('Cook from a recipe page: landing page, search cleared, top', (await at(C)) && (await top()) && (await b.wait(`${search}?.value === ''`, 5000)) && (await same()) && /cook/i.test(await active()), `${await b.url()} y=${await y()}`);
    await b.run(`(() => { const e = ${search}; e.focus(); })()`);
    await b.send('Input.insertText', { text: 'dal' });
    await sleep(600);
    await tab('cook');
    ok('Cook inside Cook clears the search', (await b.wait(`${search}?.value === ''`, 5000)) && (await top()));

    // Back / Forward with scroll position
    await b.open('/');
    await b.settle();
    await down(1500);
    const homeY = await y();
    await tab('discover');
    await at(D);
    await b.settle();
    await down(800);
    const discY = await y();
    const food = await b.run(`(() => { const a = [...document.querySelectorAll('main a[href^="/compare/"]')].find((e) => { const r = e.getBoundingClientRect(); return r.top > 120 && r.bottom < innerHeight - 100 && r.width; }); a?.click(); return a?.getAttribute('href'); })()`);
    const foodTop = food && (await b.wait(`location.pathname.startsWith('/compare/')`, 5000)) && (await top());
    await b.settle();
    await b.run('history.back()');
    ok('food page opens at its top; Back returns to the same place in Discover', foodTop && (await at(D)) && (await b.wait(`Math.abs(scrollY - ${discY}) < 60`, 6000)), `food=${food} was ${discY}, now ${await y()}`);
    await b.settle();
    await b.run('history.back()');
    ok('Back again returns to the same place on Home', (await at('/')) && (await b.wait(`Math.abs(scrollY - ${homeY}) < 60`, 6000)), `was ${homeY}, now ${await y()}`);
    await b.run('history.forward()');
    ok('Forward works', (await at(D)) && (await b.wait(`Math.abs(scrollY - ${discY}) < 60`, 6000)), `${await b.url()} y=${await y()}`);
    await b.settle();
    await b.reload();
    ok('a reload stays on the page and place', (await at(D)) && (await b.wait(`Math.abs(scrollY - ${discY}) < 60`, 6000)), `y=${await y()}`);

    await b.open('/about');
    await sleep(600);
    ok('an address opened directly starts at the top', (await y()) === 0, `y=${await y()}`);

    // between all sections
    await b.open('/');
    const round = [];
    for (const [t, url] of [['cook', C], ['scout', '/assistant']]) {
      await tab(t);
      if (!(await at(url))) round.push(`${t}: ${await b.url()}`);
    }
    if (size === 'desktop') {
      await tab('discover');
      if (!(await at(D))) round.push('discover');
    } else await logo(); // Scout fills the phone screen, the tabs are replaced by its own header
    await sleep(300);
    await tab('^\\s*home');
    if (!(await at('/'))) round.push('home');
    ok('moving between all sections', !round.length, round.join(' | '));

    // signed in (also the sign-up flow of a server without email)
    const email = `nav.${size}.${Date.now()}@example.test`;
    const password = 'Mango-Lassi-31';
    const emailOn = await b.run(`fetch('/api/auth/config').then((r) => r.json()).then((d) => d.emailEnabled)`);
    if (emailOn) {
      execFileSync(process.execPath, [fileURLToPath(new URL('create-test-users.mjs', import.meta.url))], { env: { ...process.env, TEST_USERS: JSON.stringify([{ name: 'Asha Test', email, password }]) } });
      await sleep(4000); // node --watch may restart the API after its modules were read
      await b.open('/login');
      await b.type('#email', email);
      await b.type('#pw', password);
      await b.click('button', /^Sign in/);
    } else {
      await b.open('/register');
      await b.type('#name', 'Asha Test');
      await b.type('#email', email);
      await b.type('#pw', password);
      await b.type('#pw2', password);
      await b.click('input[type=checkbox]');
      await b.click('button', /^Create account/);
    }
    const me = () => b.run(`fetch('/api/auth/profile').then((r) => r.ok ? r.json() : null).then((d) => d?.user?.email || null)`);
    await b.wait(`!['/register', '/login'].includes(location.pathname)`, 10000);
    if ((await me()) === email) account = { password };
    ok(emailOn ? 'sign-in works' : 'sign-up without an email service signs in at once and mentions no email', account && !/verification|inbox/i.test(await b.text()), (await b.text()).slice(0, 200));
    if (account) {
      await logoEverywhere(['/dashboard', '/profile', '/compare/D002', `/recipes/${recipe}`], 'signed in');
      await b.open('/profile#security');
      ok('an address with #section opens at that section', await b.wait(`Math.abs(document.getElementById('security').getBoundingClientRect().top) < 160`, 4000));
      ok('still signed in afterwards', (await me()) === email);
      if (SCOUT) {
        await b.open('/assistant');
        await b.wait(`!!document.querySelector('#chat-input') && !document.querySelector('#chat-input').disabled`);
        await b.type('#chat-input', 'Suggest one easy dal recipe in one short sentence.');
        await b.click('button', /send/i);
        const chat = await b.wait(`sessionStorage.getItem('ms_scout_chat')`, 60000);
        await logo();
        await at('/');
        await tab('scout');
        await at('/assistant');
        ok('Scout: leaving and coming back continues the same chat', chat && (await b.wait(`/one easy dal recipe/i.test(document.querySelector('main').innerText)`, 8000)));
        await b.reload();
        ok('Scout: the chat is still open after a reload', await b.wait(`/one easy dal recipe/i.test(document.querySelector('main').innerText)`, 8000));
        const count = await b.run(`fetch('/api/assistant/conversations').then((r) => r.json()).then((d) => d.conversations.length)`);
        ok('Scout: exactly one conversation, none created or deleted by navigating', count === 1, String(count));
      }
    }
    ok('no page errors', !b.errors.length, [...new Set(b.errors)].join(' | '));
  } catch (e) {
    ok('the run finished', false, `${e.stack}\n  at ${await b.url().catch(() => '?')}: ${(await b.text().catch(() => '')).slice(0, 700)}`);
  }
  if (account) {
    const gone = await b.run(`(async () => { await fetch('/api/auth/csrf'); const t = decodeURIComponent(document.cookie.match(/ms_csrf=([^;]+)/)[1]); const r = await fetch('/api/users/account', { method: 'DELETE', headers: { 'content-type': 'application/json', 'x-csrf-token': t }, body: JSON.stringify({ password: ${JSON.stringify(account.password)}, confirm: 'DELETE' }) }); return r.status; })()`).catch((e) => e.message);
    ok('temporary account deleted', gone === 200, String(gone));
  }
  await b.close();
}
finish();
