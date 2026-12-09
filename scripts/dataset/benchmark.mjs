// Measure real API latency against the running backend (no invented numbers).
//   node scripts/dataset/benchmark.mjs [--base http://localhost:5000/api] [--rounds 3] [--out datasets/india/performance_<label>.json] [--label medium]
// Uses localities from the seeded database across many states; reports p50/p95/max per endpoint.
import { writeFileSync } from 'node:fs';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const BASE = opt('--base', 'http://localhost:5000/api');
const ROUNDS = Number(opt('--rounds', 3));
const LABEL = opt('--label', 'run');
const DELAY = Number(opt('--delay', 550)); // ms between requests: stays under the API's own rate limits (search: 120/min)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = opt('--out', `datasets/india/performance_${LABEL}.json`);

const PLACES = [ // [label, lat, lng] city centres (GeoNames) across regions
  ['Mumbai', 19.07283, 72.88261], ['Delhi', 28.65195, 77.23149], ['Bengaluru', 12.97194, 77.59369], ['Hyderabad', 17.38405, 78.45636],
  ['Chennai', 13.08784, 80.27847], ['Kolkata', 22.56263, 88.36304], ['Pune', 18.51957, 73.85535], ['Ahmedabad', 23.02579, 72.58727],
  ['Jaipur', 26.91962, 75.78781], ['Lucknow', 26.83928, 80.92313], ['Patna', 25.59408, 85.13563], ['Guwahati', 26.1844, 91.7458],
  ['Bhubaneswar', 20.27241, 85.83385], ['Kochi', 9.93988, 76.26022], ['Indore', 22.71792, 75.8333], ['Chandigarh', 30.73629, 76.7884],
  ['Navi Mumbai (demo)', 19.033, 73.0297], ['Leh', 34.16504, 77.58402], ['Port Blair', 11.66613, 92.74635], ['Rural Kerala (no coverage)', 10.8505, 76.2711],
];
const QUERIES = ['biryani', 'paneer butter masala', 'dosa', 'momos', 'pizza', 'chai', 'biriyani', 'बिरयानी', 'இட்லி', 'thali'];

async function time(path) {
  await sleep(DELAY);
  const t = performance.now();
  const r = await fetch(BASE + path);
  const body = await r.json().catch(() => ({}));
  return { ms: performance.now() - t, status: r.status, body };
}
const stats = (xs) => { const s = [...xs].sort((a, b) => a - b); const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))]; return { n: s.length, p50: +q(0.5).toFixed(1), p95: +q(0.95).toFixed(1), max: +s[s.length - 1].toFixed(1), mean: +(s.reduce((a, b) => a + b, 0) / s.length).toFixed(1) }; };

const res = { search: [], searchBrowse: [], deals: [], nearby: [], locationSearch: [], states: [], cities: [] };
const errors = [];
const coverage = {};
for (let round = 0; round < ROUNDS; round++) {
  for (const [label, lat, lng] of PLACES) {
    for (const q of QUERIES) {
      const r = await time(`/foods/search?q=${encodeURIComponent(q)}&lat=${lat}&lng=${lng}&limit=20`);
      if (r.status !== 200) errors.push({ path: 'search', label, q, status: r.status }); else res.search.push(r.ms);
      if (round === 0 && q === 'biryani') coverage[label] = { outletsInRange: r.body.coverage?.outletsInRange ?? null, available: r.body.coverage?.available ?? null, biryaniResults: r.body.total };
    }
    for (const [k, p] of [['searchBrowse', `/foods/search?lat=${lat}&lng=${lng}&limit=20`], ['deals', `/deals?lat=${lat}&lng=${lng}&budget=250&limit=24`], ['nearby', `/restaurants/nearby?lat=${lat}&lng=${lng}&radiusKm=7`]]) {
      const r = await time(p);
      if (r.status !== 200) errors.push({ path: k, label, status: r.status }); else res[k].push(r.ms);
    }
  }
  for (const q of ['andheri', 'koramangala', '560034', '110001', 'salt lake', 'guwahati', 'nerul', 'hazratganj', 'mylapore', 'navi']) {
    const r = await time(`/location/search?q=${encodeURIComponent(q)}`);
    if (r.status !== 200) errors.push({ path: 'location/search', q, status: r.status }); else res.locationSearch.push(r.ms);
  }
  res.states.push((await time('/location/states')).ms);
  for (const s of ['MH', 'KA', 'UP', 'AS', 'LA']) res.cities.push((await time(`/location/cities?stateId=${s}`)).ms);
}
const out = { label: LABEL, base: BASE, measuredAt: new Date().toISOString(), rounds: ROUNDS, delayMs: DELAY, note: 'Wall-clock latency measured from this machine to the local dev server (includes AI-service search calls). Single client, sequential requests.', endpoints: Object.fromEntries(Object.entries(res).map(([k, v]) => [k, v.length ? stats(v) : null])), errors, coverage };
writeFileSync(OUT, JSON.stringify(out, null, 1));
console.log(JSON.stringify(out.endpoints, null, 1));
console.log('errors', errors.length, 'coverage', JSON.stringify(coverage));
