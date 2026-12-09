// One-off curation of recipe videos for Cook Yourself (run manually: node scripts/curate-recipe-videos.mjs).
// Source: Hebbar's Kitchen recipe pages (a vegetarian cooking channel that embeds its own YouTube
// video on each recipe page). For each vegetarian recipe we read the first matching recipe pages,
// take the embedded YouTube id, and KEEP IT ONLY IF YouTube's public oEmbed endpoint confirms the
// video exists AND its title names the dish (same relevance rule as the live ranking, ≥ 0.75).
// Nothing is invented: id, title, channel and thumbnail all come from YouTube's oEmbed response.
import { writeFileSync } from 'node:fs';
import { RECIPES, INGREDIENTS } from '../src/data/recipes.js';
import { buildRecipeIndex } from '../src/algorithms/recipes.js';
import { relevanceOf } from '../src/services/youtubeService.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = async (url) => {
  const r = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(20000) });
  return r.ok ? r.text() : '';
};
// Manual review (8 Dec 2026): passed the automatic checks but show a different item than the dish.
const REVIEW_REJECT = {
  zZW15JalKRw: 'Manchurian fried rice (a combined dish), not veg Manchurian',
  ENCfpz2k5GQ: 'kulcha, not butter naan',
  DpGFT9lbGj0: 'mayonnaise sandwich, not a veg grilled sandwich',
  rEEOHdlVWLg: '"toffee" samosa shape variant, not a classic samosa',
  sKgZ9ErYQa4: 'dal fry + jeera rice combo meal',
};
const index = buildRecipeIndex({ recipes: RECIPES, ingredients: INGREDIENTS });
const out = [];
const today = new Date().toISOString().slice(0, 10);
for (const r of index.list.filter((x) => x.diet === 'veg')) {
  const q = r.name.replace(/\([^)]*\)/g, '').trim();
  const search = await get(`https://hebbarskitchen.com/?s=${encodeURIComponent(q)}`);
  const posts = [...new Set([...search.matchAll(/<h3 class="entry-title td-module-title"><a href="(https:\/\/hebbarskitchen\.com\/[a-z0-9-]+\/)"/g)].map((m) => m[1]))].slice(0, 3);
  let picked = null;
  for (const p of posts) {
    await sleep(600);
    const html = await get(p);
    const id = /data-id="([\w-]{11})"/.exec(html)?.[1] || /youtube\.com\/embed\/([\w-]{11})/.exec(html)?.[1];
    if (!id || REVIEW_REJECT[id]) continue;
    await sleep(300);
    const o = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`, { signal: AbortSignal.timeout(10000) });
    if (o.status !== 200) continue;
    const j = await o.json();
    const rel = relevanceOf(j.title, r);
    if (rel >= 0.75) {
      picked = { key: r.key, videoId: id, title: j.title, channelTitle: j.author_name, thumbnailUrl: j.thumbnail_url, lang: 'en', verifiedAt: today, sourcePage: p };
      break;
    }
    console.log(`  skip ${r.key}: "${j.title}" (relevance ${rel.toFixed(2)})`);
  }
  console.log(picked ? `OK   ${r.key} → ${picked.videoId} "${picked.title}"` : `none ${r.key}`);
  if (picked) out.push(picked);
  await sleep(600);
}
const body = `// Curated recipe videos (generated ${today} by scripts/curate-recipe-videos.mjs). Each entry was\n// verified against YouTube's public oEmbed endpoint: id, title, channel and thumbnail are copied\n// from YouTube. Narration is English (captions/text overlays), so they apply to 'any' and 'en'.\nexport const CURATED_VIDEOS = ${JSON.stringify(out, null, 2)};\n`;
writeFileSync(new URL('../src/data/recipeVideos.js', import.meta.url), body);
console.log(`\n${out.length} curated videos written.`);
