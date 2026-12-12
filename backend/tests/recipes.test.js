// Cook It Yourself: recipe index, diet facts, search, cost, Cook vs Order maths, kitchen matching
// and the YouTube finder (ranking, quota, missing key, deleted video) with a fake fetch and an
// in-memory cache: no network and no API key needed.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RECIPES, INGREDIENTS, KITCHEN_CHIPS } from '../src/data/recipes.js';
import { buildRecipeIndex, normName, dietFacts, filterRecipes, costRecipe, cookVsOrderMaths, servingsPerOrderUnit, matchKitchen, resolveIngredientWords } from '../src/algorithms/recipes.js';
import { RecipeVideo } from '../src/models/recipe.js';
import { scoreVideo, resolveVideo, knownVideos, relevanceOf, __setFetch, __setApiKey, __resetState, apiStatus, searchUrl, buildQuery } from '../src/services/youtubeService.js';
import { CURATED_VIDEOS } from '../src/data/recipeVideos.js';

const dishes = JSON.parse(readFileSync(new URL('../../datasets/simulated/dishes.json', import.meta.url), 'utf8'));
const index = buildRecipeIndex({ recipes: RECIPES, ingredients: INGREDIENTS, dishes });
const R = (k) => index.byKey.get(k);

test('every dataset dish gets exactly one card; equivalent names are merged, variants kept', () => {
  assert.equal(index.unmatched.length, 0, `unmatched: ${index.unmatched}`);
  const mapped = index.list.flatMap((r) => r.dishIds.map((d) => d.dishId));
  assert.equal(new Set(mapped).size, dishes.length);
  assert.deepEqual(R('chicken-dum-biryani').dishIds.map((d) => d.dishId).sort(), ['D001', 'D002', 'D003', 'D010']); // half / Hyderabadi / combo merged
  assert.deepEqual(R('margherita-pizza').dishIds.map((d) => d.dishId).sort(), ['D011', 'D012']); // medium + regular
  assert.ok(R('veg-dum-biryani') && R('paneer-biryani') && R('mutton-biryani')); // genuinely different variants stay
  assert.equal(normName('Chicken Biryani Combo with Coke'), 'chicken biryani');
  assert.equal(normName('Idli Sambar (2 pcs)'), 'idli sambar');
});

test('diet derived from ingredients matches the dataset food type for every mapped dish', () => {
  for (const r of index.list) for (const d of r.dishIds) assert.equal(r.diet, d.foodType === 'non-veg' ? 'non-veg' : d.foodType, `${r.key} vs ${d.name}`);
  assert.equal(dietFacts(R('paneer-butter-masala'), INGREDIENTS).vegan, false); // dairy
  assert.equal(R('vada-pav').vegan, null); // store pav: not confirmed
  assert.equal(R('poha').jain, false); // onion, potato
  assert.equal(R('jeera-rice').jain, true);
});

test('search: name, alias, regional name, ingredient and typo; vegan filter never assumes', () => {
  const keys = (q, f = {}) => filterRecipes(index.list, { q, ...f }, INGREDIENTS).map((r) => r.key);
  assert.equal(keys('chicken biryani')[0], 'chicken-dum-biryani');
  assert.equal(keys('chiken biriyani')[0], 'chicken-dum-biryani');
  assert.equal(keys('kanda poha')[0], 'poha');
  assert.ok(keys('वडा पाव').includes('vada-pav'));
  assert.ok(keys('paneer').includes('paneer-butter-masala'));
  assert.deepEqual(keys('zzzz'), []);
  for (const k of keys('', { diet: 'veg' })) assert.equal(R(k).diet, 'veg');
  for (const k of keys('', { diet: 'vegan' })) assert.equal(R(k).vegan, true);
  for (const k of keys('', { tag: 'quick' })) assert.ok(R(k).time <= 20);
  assert.ok(keys('', { tag: 'street' }).includes('vada-pav'));
});

test('homemade cost: consumed value vs amount to spend, servings scale, missing prices flagged', () => {
  const c2 = costRecipe(R('paneer-butter-masala'), INGREDIENTS, { servings: 2, energy: { include: false } });
  const paneer = c2.lines.find((l) => l.id === 'paneer');
  assert.equal(paneer.qty, 200);
  assert.equal(paneer.consumedPaise, 9000); // 200 g of a 200 g ₹90 pack
  assert.equal(c2.consumedPaise, c2.lines.reduce((s, l) => s + l.consumedPaise, 0));
  assert.ok(c2.spendPaise >= c2.consumedPaise); // whole packs
  const c4 = costRecipe(R('paneer-butter-masala'), INGREDIENTS, { servings: 4, have: ['paneer'], energy: { include: false } });
  assert.equal(c4.lines.find((l) => l.id === 'paneer').qty, 400);
  assert.equal(c4.lines.find((l) => l.id === 'paneer').spendPaise, 0); // already at home
  assert.ok(c4.lines.find((l) => l.id === 'paneer').consumedPaise === 18000); // still counted as consumed
  const withEnergy = costRecipe(R('paneer-butter-masala'), INGREDIENTS, { servings: 2, energy: { include: true, paisePerHour: 1200 } });
  assert.equal(withEnergy.energyPaise, Math.round((35 / 60) * 1200));
  const user = costRecipe(R('paneer-butter-masala'), INGREDIENTS, { servings: 2, prices: { paneer: 12000 }, energy: { include: false } });
  assert.equal(user.lines.find((l) => l.id === 'paneer').priceSource, 'user');
  assert.equal(user.lines.find((l) => l.id === 'paneer').consumedPaise, 12000);
  const bir = costRecipe(R('chicken-dum-biryani'), INGREDIENTS, { servings: 2 });
  assert.equal(bir.complete, false);
  assert.deepEqual(bir.missingPrices, ['Saffron']);
  assert.equal(bir.lines.find((l) => l.id === 'saffron').consumedPaise, null); // never guessed
});

test('Cook vs Order maths, equal servings and honest "online is cheaper"', () => {
  assert.deepEqual(cookVsOrderMaths(29900, 12000), { savingsPaise: 17900, savingsPct: 59.9, cheaper: 'home' });
  assert.deepEqual(cookVsOrderMaths(10000, 15000), { savingsPaise: -5000, savingsPct: -50, cheaper: 'online' });
  assert.equal(servingsPerOrderUnit('half', 'biryani'), 0.5);
  assert.equal(servingsPerOrderUnit('medium', 'pizza'), 2);
  assert.equal(servingsPerOrderUnit('8 pcs', 'momos'), 2);
  assert.equal(servingsPerOrderUnit('2 pcs', 'snacks'), 1);
});

test('kitchen assistant: coverage, Hindi words, strict diet, allergies, time and budget', () => {
  const { ids, unknown } = resolveIngredientWords(['aloo', 'pyaz', 'Tomatoes', 'xyzzy'], INGREDIENTS, KITCHEN_CHIPS);
  assert.ok(ids.includes('potato') && ids.includes('onion') && ids.includes('tomato'));
  assert.deepEqual(unknown, ['xyzzy']);
  const m = matchKitchen(index, INGREDIENTS, { have: ['potato', 'onion', 'tomato'] });
  assert.ok(m.results.length > 0);
  assert.ok(m.results.slice(0, 3).some((r) => r.key === 'aloo-sabzi'));
  for (const r of m.results) assert.ok(r.matchPct >= 25 && r.have.length > 0);
  const veg = matchKitchen(index, INGREDIENTS, { have: ['chicken', 'onion', 'tomato'], diet: 'veg' });
  for (const r of veg.results) assert.equal(R(r.key).diet, 'veg');
  const nut = matchKitchen(index, INGREDIENTS, { have: ['paneer', 'tomato', 'butter'], allergies: 'nuts, gluten' });
  for (const r of nut.results) assert.ok(!R(r.key).allergens.includes('nuts') && !R(r.key).allergens.includes('gluten'), r.key);
  assert.ok(!nut.results.some((r) => r.key === 'paneer-butter-masala')); // cashews
  const quick = matchKitchen(index, INGREDIENTS, { have: ['egg', 'onion'], maxTime: 15 });
  for (const r of quick.results) assert.ok(R(r.key).time <= 15);
  const budget = matchKitchen(index, INGREDIENTS, { have: ['potato'], budgetPaise: 1000 });
  for (const r of budget.results) assert.ok(!r.extraSpendKnown || r.extraSpendPaise <= 1000);
  const jain = matchKitchen(index, INGREDIENTS, { have: ['milk', 'sugar', 'cocoa'], diet: 'jain' });
  for (const r of jain.results) assert.equal(R(r.key).jain, true);
});

/* ---------------- YouTube finder ---------------- */

const mem = new Map();
const keyOf = (q) => `${q.dishKey}|${q.lang}`;
RecipeVideo.findOne = (q) => ({ lean: async () => mem.get(keyOf(q)) || null });
RecipeVideo.find = (q) => ({ lean: async () => [...mem.values()].filter((r) => q.dishKey.$in.includes(r.dishKey) && r.lang === q.lang) });
RecipeVideo.findOneAndUpdate = async (q, u) => {
  const row = { ...(mem.get(keyOf(q)) || {}), ...u.$set };
  mem.set(keyOf(q), row);
  return row;
};
beforeEach(() => {
  mem.clear();
  __resetState();
  __setApiKey('');
  __setFetch(null);
});

const vid = (id, title, { views = 1_000_000, likes = 30_000, comments = 1000, duration = 'PT12M', lang, live = 'none', privacy = 'public', channel = 'Test Kitchen' } = {}) => ({
  id,
  snippet: { title, channelTitle: channel, defaultAudioLanguage: lang, liveBroadcastContent: live, thumbnails: { high: { url: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` } } },
  contentDetails: { duration },
  statistics: { viewCount: views == null ? undefined : String(views), likeCount: likes == null ? undefined : String(likes), commentCount: String(comments) },
  status: { privacyStatus: privacy },
});
function fakeYouTube(items, { searchStatus = 200, searchError } = {}) {
  const calls = [];
  __setFetch(async (url) => {
    const u = new URL(String(url));
    calls.push(u.pathname + (u.searchParams.get('q') ? `?q=${u.searchParams.get('q')}` : ''));
    if (u.pathname.endsWith('/search')) {
      if (searchStatus !== 200) return { ok: false, status: searchStatus, json: async () => ({ error: { errors: [{ reason: searchError }] } }) };
      return { ok: true, status: 200, json: async () => ({ items: items.map((v) => ({ id: { videoId: v.id } })) }) };
    }
    if (u.pathname.endsWith('/videos')) {
      const ids = u.searchParams.get('id').split(',');
      return { ok: true, status: 200, json: async () => ({ items: items.filter((v) => ids.includes(v.id)) }) };
    }
    if (u.pathname === '/oembed') return { ok: false, status: 404, json: async () => ({}) };
    throw new Error(`unexpected ${u}`);
  });
  return calls;
}

test('ranking: 40/20/15/15/10, tutorials over reviews/shorts, veg never matches meat, missing stats handled', () => {
  const r = R('paneer-butter-masala');
  const good = scoreVideo(vid('aaaaaaaaaaa', 'Paneer Butter Masala Recipe | restaurant style'), r, 'any');
  assert.equal(good.eligible, true);
  assert.equal(good.parts.relevance, 1);
  const expected = 0.4 * 1 + 0.2 * good.parts.popularity + 0.15 * good.parts.engagement + 0.15 * 1 + 0.1 * 1;
  assert.ok(Math.abs(good.score - expected) < 1e-3);
  assert.equal(scoreVideo(vid('bbbbbbbbbbb', 'Paneer Butter Masala review at famous restaurant'), r, 'any').eligible, false);
  assert.equal(scoreVideo(vid('ccccccccccc', 'Paneer Butter Masala recipe #shorts', { duration: 'PT45S' }), r, 'any').eligible, false);
  assert.equal(relevanceOf('Chicken Biryani Recipe', R('veg-dum-biryani')), 0);
  assert.ok(relevanceOf('Eggless chocolate brownie recipe | no egg', R('chocolate-brownie')) > 0.6);
  assert.ok(relevanceOf('chutney for mysore masala dosa', R('mysore-masala-dosa')) < 0.6); // a side, not the dish
  const hidden = scoreVideo(vid('ddddddddddd', 'Paneer Butter Masala recipe', { views: null, likes: null }), r, 'any');
  assert.deepEqual(hidden.parts.missing, ['views', 'likes']);
  assert.equal(hidden.parts.popularity, 0);
  assert.equal(hidden.parts.engagement, 0.5);
  const hi = scoreVideo(vid('eeeeeeeeeee', 'Paneer Butter Masala recipe in Hindi', { lang: 'hi' }), r, 'hi');
  const en = scoreVideo(vid('fffffffffff', 'Paneer Butter Masala recipe', { lang: 'en' }), r, 'hi');
  assert.ok(hi.parts.language > en.parts.language);
  assert.match(buildQuery(R('chicken-dum-biryani'), 'hi'), /Chicken Dum Biryani recipe step by step homemade Hindi/);
});

test('API key present: picks the best eligible video, caches it, second request uses cache', async () => {
  __setApiKey('test-key');
  const calls = fakeYouTube([
    vid('reviewvid01', 'Vada Pav review | Mumbai food vlog', { views: 9_000_000 }),
    vid('tutorial001', 'Vada Pav recipe | Mumbai street style batata vada', { views: 2_000_000 }),
    vid('tutorial002', 'Vada pav recipe easy', { views: 5000, likes: 50, comments: 5 }),
  ]);
  const v = await resolveVideo(R('vada-pav'), 'any');
  assert.equal(v.status, 'video');
  assert.equal(v.videoId, 'tutorial001');
  assert.equal(v.url, 'https://www.youtube.com/watch?v=tutorial001');
  assert.equal(v.label, 'Watch Recipe');
  const n = calls.length;
  const again = await resolveVideo(R('vada-pav'), 'any');
  assert.equal(again.videoId, 'tutorial001');
  assert.equal(calls.length, n, 'served from cache, no new API call');
  assert.equal((await knownVideos([R('vada-pav')], 'any'))['vada-pav'].videoId, 'tutorial001');
});

test('quota exceeded: falls back to curated / search link and pauses API calls', async () => {
  __setApiKey('test-key');
  const calls = fakeYouTube([], { searchStatus: 403, searchError: 'quotaExceeded' });
  const v = await resolveVideo(R('chicken-dum-biryani'), 'hi');
  assert.equal(v.status, 'search');
  assert.equal(v.label, 'Find recipe on YouTube');
  assert.equal(v.url, searchUrl(R('chicken-dum-biryani'), 'hi'));
  assert.match(v.note, /quota/i);
  assert.equal(apiStatus().available, false);
  assert.equal(apiStatus().reason, 'quota_exceeded');
  const n = calls.length;
  await resolveVideo(R('masala-dosa'), 'hi');
  assert.equal(calls.filter((c) => c.includes('/search')).length, calls.slice(0, n).filter((c) => c.includes('/search')).length, 'no new search while cooling down');
});

test('missing API key: curated video when one exists, labelled search link otherwise', async () => {
  fakeYouTube([]); // oEmbed returns 404 here, but the no-key path for non-curated dishes must not call YouTube
  assert.equal(apiStatus().configured, false);
  const v = await resolveVideo(R('chicken-dum-biryani'), 'any');
  assert.equal(v.status, 'search');
  assert.ok(v.url.startsWith('https://www.youtube.com/results?search_query='));
  assert.notEqual(v.url, 'https://www.youtube.com/');
});

test('deleted curated video (oEmbed 404) → marked unavailable → labelled search fallback', async () => {
  const curated = CURATED_VIDEOS[0];
  assert.ok(curated, 'curated list is not empty');
  fakeYouTube([]); // oEmbed → 404
  const v = await resolveVideo(R(curated.key), 'any');
  assert.equal(v.status, 'search');
  assert.match(v.note, /no longer available/);
  assert.equal(mem.get(`${curated.key}|any`).status, 'unavailable');
  assert.equal((await knownVideos([R(curated.key)], 'any'))[curated.key].status, 'search');
});

test('curated video still on YouTube (oEmbed 200) → direct watch URL', async () => {
  const curated = CURATED_VIDEOS[0];
  __setFetch(async (url) => {
    assert.ok(String(url).startsWith('https://www.youtube.com/oembed'));
    return { ok: true, status: 200, json: async () => ({ title: curated.title, author_name: curated.channelTitle, thumbnail_url: curated.thumbnailUrl }) };
  });
  const v = await resolveVideo(R(curated.key), 'any');
  assert.equal(v.status, 'video');
  assert.equal(v.url, `https://www.youtube.com/watch?v=${curated.videoId}`);
  // curated videos are English; a Hindi preference without an API key gets a Hindi search link
  const hi = await resolveVideo(R(curated.key), 'hi');
  assert.equal(hi.status, 'search');
  assert.match(decodeURIComponent(hi.url), /Hindi/);
});
