// Smart YouTube Recipe Finder.
//
// Order of preference for a (dish, language):
//   1. fresh MongoDB cache (RecipeVideo)
//   2. YouTube Data API v3 (server-side key only): search.list → videos.list → transparent ranking
//   3. curated, manually verified videos (src/data/recipeVideos.js), re-checked via YouTube oEmbed
//   4. stale cache, if the API is unavailable (quota / key / network)
//   5. a clearly labelled search-results link ("Find recipe on YouTube")
// Video ids, titles, channels and statistics are only ever copied from YouTube responses.
import { env } from '../config/env.js';
import { RecipeVideo } from '../models/recipe.js';
import { CURATED_VIDEOS } from '../data/recipeVideos.js';
import { normName, tokens } from '../algorithms/recipes.js';

export const LANGS = { any: '', en: 'English', hi: 'Hindi', mr: 'Marathi' };
export const VIDEO_WEIGHTS = Object.freeze({ relevance: 0.4, popularity: 0.2, engagement: 0.15, language: 0.15, tutorial: 0.1 });
export const CACHE_TTL_MS = 7 * 24 * 3600_000; // refresh video metadata weekly
export const NEGATIVE_TTL_MS = 24 * 3600_000; // retry "nothing suitable" after a day
const MIN_RELEVANCE = 0.6;

let fetchImpl = (...a) => fetch(...a);
/** Tests inject a fake fetch (no network, no key needed). */
export function __setFetch(f) {
  fetchImpl = f || ((...a) => fetch(...a));
}
let keyOverride;
export function __setApiKey(k) {
  keyOverride = k;
}
const apiKey = () => (keyOverride !== undefined ? keyOverride : env.YOUTUBE_API_KEY) || '';

// Quota / key problems pause API calls (YouTube quota resets at midnight Pacific time).
const state = { cooldownUntil: 0, reason: null, calls: { search: 0, videos: 0, oembed: 0 } };
export function apiStatus() {
  const configured = Boolean(apiKey());
  const coolingDown = state.cooldownUntil > Date.now();
  return { configured, available: configured && !coolingDown, reason: !configured ? 'no_key' : coolingDown ? state.reason : null, retryAfter: coolingDown ? new Date(state.cooldownUntil).toISOString() : null, calls: { ...state.calls } };
}
export function __resetState() {
  state.cooldownUntil = 0;
  state.reason = null;
  state.calls = { search: 0, videos: 0, oembed: 0 };
}
function nextPacificMidnight(now = Date.now()) {
  // Pacific midnight ≈ 08:00 UTC (07:00 in summer); use 08:00 UTC, which is never early.
  const d = new Date(now);
  const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 8, 0, 0);
  return t > now ? t : t + 24 * 3600_000;
}

/* ---------------- queries & links ---------------- */

export function buildQuery(recipe, lang) {
  return [recipe.name, 'recipe step by step homemade', LANGS[lang] || ''].join(' ').replace(/\s+/g, ' ').trim();
}
export function searchUrl(recipe, lang) {
  const q = [recipe.name, 'recipe', LANGS[lang] || ''].join(' ').replace(/\s+/g, ' ').trim();
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
}
export const watchUrl = (id) => `https://www.youtube.com/watch?v=${id}`;

export function parseIsoDuration(s) {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(String(s || ''));
  if (!m) return null;
  return (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0);
}

/* ---------------- ranking ---------------- */

const TUTORIAL_POS = /\b(recipe|how to make|how to cook|step by step|homemade|home made|at home|easy|kaise banaye|kaise banate|banane ka tarika|banane ki vidhi|vidhi|tarika)\b|रेसिपी|विधि|कैसे बनाएं|बनाने|पाककृती|कृती/i;
const TUTORIAL_NEG = /\b(mukbang|eating challenge|challenge|review|vlog|asmr|food tour|reaction|prank|trailer|tasting|taste test|street food tour|food vlog|unboxing|ad|advertisement|promo)\b/i;
const MEAT_WORDS = /\b(chicken|mutton|egg|eggs|fish|prawn|prawns|keema|lamb|beef|pork|anda|murgh|gosht)\b|चिकन|मटन|अंडा/i;
const DEVANAGARI = /[ऀ-ॿ]/;

// Words that mean the video is about a DIFFERENT item than the dish (a side, a sauce, another dish
// made from it). They halve relevance unless the dish's own name contains them.
const OTHER_ITEM = ['chutney', 'sauce', 'premix', 'paste', 'powder', 'mix', 'cake', 'shake', 'milkshake', 'vada', 'pakora', 'cutlet', 'bite', 'puff', 'sandwich', 'pizza', 'momo', 'dosa', 'idli', 'pulao', 'biryani', 'salad', 'thalipeeth', 'paratha', 'roll', 'burger', 'noodle', 'combo', 'semiya', 'vermicelli', 'bread', 'ladoo', 'halwa'];
function oneTypo(a, b) {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 6 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/** 0–1: how well a video title names this dish (whole words; one typo allowed for long words). */
// Titles are tokenised plainly (NOT with the dish-name normaliser, which drops "combo …" / "with …").
const titleTokens = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9ऀ-ॿ]+/g, ' ').split(' ').filter(Boolean).map((w) => (w.length > 4 && w.endsWith('es') && !w.endsWith('ses') ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));

export function relevanceOf(title, recipe) {
  const tt = titleTokens(title);
  if (!tt.length) return 0;
  // a vegetarian dish must not match a meat video ("Veg Biryani" ≠ "Chicken Biryani")
  if (recipe.diet === 'veg' && MEAT_WORDS.test(String(title).replace(/\b(no|without|eggless)\s+eggs?\b/gi, ''))) return 0;
  const names = [recipe.name.replace(/\([^)]*\)/g, ''), ...(recipe.aliases || []), ...(recipe.regional || [])];
  let best = 0;
  for (const n of names) {
    const nt = tokens(n);
    if (!nt.length) continue;
    const hit = nt.filter((t) => tt.some((x) => oneTypo(x, t))).length;
    best = Math.max(best, hit / nt.length);
  }
  if (DEVANAGARI.test(title)) for (const r of recipe.regional || []) if (DEVANAGARI.test(r) && title.includes(r)) best = 1;
  const own = new Set(names.flatMap((n) => tokens(n)));
  if (OTHER_ITEM.some((w) => tt.includes(w) && !own.has(w))) best *= 0.5;
  return best;
}

function languageOf(v) {
  const audio = (v.snippet?.defaultAudioLanguage || v.snippet?.defaultLanguage || '').toLowerCase();
  const text = `${v.snippet?.title || ''} ${v.snippet?.description?.slice(0, 300) || ''}`;
  if (audio.startsWith('mr') || /marathi|मराठी/i.test(text)) return 'mr';
  if (audio.startsWith('hi') || /\bhindi\b|हिंदी|हिन्दी/i.test(text)) return 'hi';
  if (audio.startsWith('en')) return 'en';
  if (DEVANAGARI.test(text)) return 'hi?';
  return 'en?';
}
function languageFit(detected, lang) {
  if (!lang || lang === 'any') return 1;
  if (detected === lang) return 1;
  if (detected === `${lang}?`) return 0.7;
  if (lang === 'mr' && detected === 'hi?') return 0.35; // Devanagari but not marked Marathi
  return 0.1;
}

/** Score one videos.list item. Missing statistics are handled explicitly (see parts.missing). */
export function scoreVideo(v, recipe, lang) {
  const title = v.snippet?.title || '';
  const durationSec = parseIsoDuration(v.contentDetails?.duration);
  const stats = v.statistics || {};
  const views = stats.viewCount != null ? Number(stats.viewCount) : null;
  const likes = stats.likeCount != null ? Number(stats.likeCount) : null;
  const comments = stats.commentCount != null ? Number(stats.commentCount) : null;
  const missing = [];
  const relevance = relevanceOf(title, recipe);
  const popularity = views == null ? (missing.push('views'), 0) : Math.min(1, Math.log10(views + 1) / 7); // 10M views → 1
  let engagement;
  if (views == null || views === 0 || likes == null) {
    if (likes == null) missing.push('likes');
    engagement = 0.5; // neutral when hidden: never rewarded or punished for hiding counts
  } else engagement = Math.min(1, (likes + 2 * (comments || 0)) / views / 0.05); // 5% → 1
  const detected = languageOf(v);
  const language = languageFit(detected, lang);
  const text = `${title} ${(v.snippet?.tags || []).slice(0, 15).join(' ')}`;
  const negative = TUTORIAL_NEG.test(title);
  const tutorial = negative ? 0 : TUTORIAL_POS.test(text) ? 1 : 0.5;
  const reasons = [];
  if (relevance < MIN_RELEVANCE) reasons.push('title does not name this dish');
  if (negative) reasons.push('looks like a review / vlog / eating video, not a tutorial');
  if (durationSec != null && durationSec < 90) reasons.push('shorter than 90 s (Shorts are not full tutorials)');
  if (durationSec != null && durationSec > 90 * 60) reasons.push('longer than 90 min (likely a live stream)');
  if (v.status && v.status.privacyStatus && v.status.privacyStatus !== 'public') reasons.push('not public');
  if (v.snippet?.liveBroadcastContent && v.snippet.liveBroadcastContent !== 'none') reasons.push('live or upcoming broadcast');
  const parts = { relevance: +relevance.toFixed(3), popularity: +popularity.toFixed(3), engagement: +engagement.toFixed(3), language: +language.toFixed(3), tutorial, missing };
  const score = VIDEO_WEIGHTS.relevance * relevance + VIDEO_WEIGHTS.popularity * popularity + VIDEO_WEIGHTS.engagement * engagement + VIDEO_WEIGHTS.language * language + VIDEO_WEIGHTS.tutorial * tutorial;
  return { id: v.id, title, channelTitle: v.snippet?.channelTitle || '', thumbnailUrl: v.snippet?.thumbnails?.high?.url || v.snippet?.thumbnails?.medium?.url || v.snippet?.thumbnails?.default?.url || `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`, durationSec, viewCount: views, likeCount: likes, commentCount: comments, detectedLang: detected, score: +score.toFixed(4), parts, eligible: reasons.length === 0, reasons };
}

/* ---------------- YouTube Data API v3 ---------------- */

class YouTubeError extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind;
  }
}
async function ytGet(path, params) {
  const url = new URL(`https://www.googleapis.com/youtube/v3/${path}`);
  for (const [k, v] of Object.entries({ ...params, key: apiKey() })) if (v !== undefined && v !== '') url.searchParams.set(k, v);
  let res;
  try {
    res = await fetchImpl(url, { signal: AbortSignal.timeout(6000) });
  } catch (e) {
    throw new YouTubeError('network', e.message);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const reason = body?.error?.errors?.[0]?.reason || body?.error?.status || String(res.status);
    if (/quotaExceeded|dailyLimitExceeded|rateLimitExceeded|userRateLimitExceeded/i.test(reason)) {
      state.cooldownUntil = nextPacificMidnight();
      state.reason = 'quota_exceeded';
      throw new YouTubeError('quota', reason);
    }
    if (/keyInvalid|API_KEY_INVALID|forbidden|accessNotConfigured|PERMISSION_DENIED|keyExpired/i.test(reason) || res.status === 400 || res.status === 403) {
      state.cooldownUntil = Date.now() + 3600_000;
      state.reason = 'key_rejected';
      throw new YouTubeError('key', reason);
    }
    throw new YouTubeError('error', reason);
  }
  return body;
}
const RELEVANCE_LANG = { en: 'en', hi: 'hi', mr: 'mr' };
async function apiSearch(recipe, lang) {
  state.calls.search++;
  const q = buildQuery(recipe, lang);
  const r = await ytGet('search', { part: 'snippet', type: 'video', maxResults: 15, q, regionCode: 'IN', relevanceLanguage: RELEVANCE_LANG[lang], safeSearch: 'strict', videoEmbeddable: 'true' });
  return { q, ids: (r.items || []).map((i) => i.id?.videoId).filter(Boolean) };
}
async function apiVideos(ids) {
  if (!ids.length) return [];
  state.calls.videos++;
  const r = await ytGet('videos', { part: 'snippet,contentDetails,statistics,status', id: ids.join(','), maxResults: 50 });
  return r.items || [];
}

/** oEmbed: public, keyless check that a video exists (200) or is gone (400/404). 401 = exists but
 *  embedding disabled, which still plays on YouTube, so it counts as available. */
export async function oembedCheck(videoId) {
  state.calls.oembed++;
  try {
    const res = await fetchImpl(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watchUrl(videoId))}`, { signal: AbortSignal.timeout(5000) });
    if (res.status === 200) {
      const j = await res.json().catch(() => ({}));
      return { ok: true, title: j.title, channelTitle: j.author_name, thumbnailUrl: j.thumbnail_url };
    }
    if (res.status === 401 || res.status === 403) return { ok: true };
    if (res.status === 400 || res.status === 404) return { ok: false };
    return { ok: null };
  } catch {
    return { ok: null }; // network trouble: unknown, keep the last known state
  }
}

/* ---------------- cache + resolution ---------------- */

const curatedFor = (key, lang) => CURATED_VIDEOS.find((c) => c.key === key && (lang === 'any' || c.lang === lang || (lang === 'en' && c.lang === 'en')));

function videoResult(doc, extra = {}) {
  return {
    status: 'video',
    url: watchUrl(doc.videoId),
    videoId: doc.videoId,
    title: doc.title || null,
    channelTitle: doc.channelTitle || null,
    thumbnailUrl: doc.thumbnailUrl || `https://i.ytimg.com/vi/${doc.videoId}/hqdefault.jpg`,
    durationSec: doc.durationSec ?? null,
    viewCount: doc.viewCount ?? null,
    score: doc.score ?? null,
    scoreParts: doc.scoreParts || null,
    source: doc.source,
    verifiedAt: doc.verifiedAt || null,
    label: 'Watch Recipe',
    ...extra,
  };
}
function searchResult(recipe, lang, note) {
  return { status: 'search', url: searchUrl(recipe, lang), source: 'search', label: 'Find recipe on YouTube', note };
}

/** Fast path for card lists: cache + curated only, never calls YouTube. */
export async function knownVideos(recipes, lang) {
  const keys = recipes.map((r) => r.key);
  const rows = await RecipeVideo.find({ dishKey: { $in: keys }, lang }).lean();
  const byKey = new Map(rows.map((r) => [r.dishKey, r]));
  const out = {};
  for (const r of recipes) {
    const row = byKey.get(r.key);
    if (row?.status === 'ok') out[r.key] = videoResult(row);
    else if (row?.status === 'unavailable' || row?.status === 'none') {
      const c = row.source === 'curated' ? null : curatedFor(r.key, lang);
      out[r.key] = c ? videoResult({ ...c, source: 'curated' }) : searchResult(r, lang, row.status === 'unavailable' ? 'The saved video is no longer available.' : undefined);
    } else {
      const c = curatedFor(r.key, lang);
      out[r.key] = c ? videoResult({ ...c, source: 'curated' }) : searchResult(r, lang);
    }
  }
  return out;
}

async function saveCache(recipe, lang, doc, ttl) {
  const now = new Date();
  await RecipeVideo.findOneAndUpdate({ dishKey: recipe.key, lang }, { $set: { ...doc, dishKey: recipe.key, lang, verifiedAt: now, expiresAt: new Date(now.getTime() + ttl) } }, { upsert: true, returnDocument: 'after', runValidators: true });
}

async function searchAndRank(recipe, lang) {
  const { q, ids } = await apiSearch(recipe, lang);
  const items = await apiVideos(ids);
  const scored = items.map((v) => scoreVideo(v, recipe, lang)).sort((a, b) => b.score - a.score);
  const best = scored.find((s) => s.eligible);
  return { q, best, considered: scored.length };
}

/**
 * Resolve the tutorial for one dish (called when a user selects a dish, not for whole lists).
 * Never throws for YouTube problems: falls back to curated / stale cache / labelled search link.
 */
export async function resolveVideo(recipe, lang = 'any') {
  const now = Date.now();
  const cached = await RecipeVideo.findOne({ dishKey: recipe.key, lang }).lean();
  const api = apiStatus();
  if (cached && cached.expiresAt > new Date(now)) {
    if (cached.status === 'ok') return videoResult(cached, { cached: true });
    if (cached.status === 'none') return searchResult(recipe, lang, 'No suitable tutorial was found for this dish yet.');
    // 'unavailable': look for a replacement when the API can, otherwise the labelled search link
    if (!api.available) return searchResult(recipe, lang, 'The saved video is no longer available on YouTube.');
  }

  let apiNote;
  if (api.available) {
    try {
      // stale API pick: cheap re-check (1 quota unit) before paying for a new search (100 units)
      if (cached?.status === 'ok' && cached.source === 'api') {
        const [v] = await apiVideos([cached.videoId]);
        const s = v && scoreVideo(v, recipe, lang);
        if (s?.eligible) {
          await saveCache(recipe, lang, { status: 'ok', source: 'api', videoId: s.id, title: s.title, channelTitle: s.channelTitle, thumbnailUrl: s.thumbnailUrl, durationSec: s.durationSec, viewCount: s.viewCount, likeCount: s.likeCount, commentCount: s.commentCount, detectedLang: s.detectedLang, score: s.score, scoreParts: s.parts, query: cached.query }, CACHE_TTL_MS);
          return videoResult({ ...cached, ...s, videoId: s.id, scoreParts: s.parts, source: 'api', verifiedAt: new Date() }, { refreshed: true });
        }
      }
      const { q, best } = await searchAndRank(recipe, lang);
      if (best) {
        const doc = { status: 'ok', source: 'api', videoId: best.id, title: best.title, channelTitle: best.channelTitle, thumbnailUrl: best.thumbnailUrl, durationSec: best.durationSec, viewCount: best.viewCount, likeCount: best.likeCount, commentCount: best.commentCount, detectedLang: best.detectedLang, score: best.score, scoreParts: best.parts, query: q };
        await saveCache(recipe, lang, doc, CACHE_TTL_MS);
        return videoResult({ ...doc, verifiedAt: new Date() });
      }
      apiNote = 'YouTube search found no suitable tutorial for this dish.';
      if (!curatedFor(recipe.key, lang)) {
        await saveCache(recipe, lang, { status: 'none', source: 'none', query: q, videoId: undefined }, NEGATIVE_TTL_MS);
        return searchResult(recipe, lang, apiNote);
      }
    } catch (e) {
      apiNote = e.kind === 'quota' ? 'YouTube API daily quota reached; using saved or curated links.' : e.kind === 'key' ? 'YouTube API key was rejected; using saved or curated links.' : 'YouTube API is unreachable right now.';
    }
  }

  // curated, re-verified with oEmbed at most once per cache period
  const c = curatedFor(recipe.key, lang);
  if (c && !(cached?.source === 'curated' && cached.status === 'unavailable' && cached.videoId === c.videoId)) {
    const check = await oembedCheck(c.videoId);
    if (check.ok === false) {
      await saveCache(recipe, lang, { status: 'unavailable', source: 'curated', videoId: c.videoId, title: c.title, channelTitle: c.channelTitle }, CACHE_TTL_MS);
      return searchResult(recipe, lang, 'The curated video is no longer available on YouTube.');
    }
    if (check.ok === true) {
      const doc = { status: 'ok', source: 'curated', videoId: c.videoId, title: check.title || c.title, channelTitle: check.channelTitle || c.channelTitle, thumbnailUrl: check.thumbnailUrl || c.thumbnailUrl };
      await saveCache(recipe, lang, doc, CACHE_TTL_MS);
      return videoResult({ ...doc, verifiedAt: new Date() }, { note: apiNote });
    }
    return videoResult({ ...c, source: 'curated', verifiedAt: c.verifiedAt }, { note: apiNote ? `${apiNote} Availability not re-checked (YouTube unreachable).` : 'Availability not re-checked (YouTube unreachable).' });
  }

  if (cached?.status === 'ok') return videoResult(cached, { stale: true, note: apiNote });
  return searchResult(recipe, lang, apiNote || (api.configured ? undefined : 'No verified video for this dish yet.'));
}

export { normName };
