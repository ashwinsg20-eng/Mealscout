// Smart Group Meal Planner service: loads nearby priced listings (same adapters, bill engine and
// coupon optimiser as the rest of MealScout), resolves free-text preferences with the AI service
// (deterministic fallback), runs the AI Group Negotiator and manages shared group sessions.
import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { fanOut } from '../integrations/index.js';
import { chargesFromRule } from '../integrations/base.js';
import { optimizeCoupons } from '../algorithms/coupons.js';
import { planGroupMeal, evaluatePlan, finalisePlan, normaliseRequest, dishRole, servingHalves, dietAllows, validateDiets, DIETS, CARD_IDS } from '../algorithms/groupPlanner.js';
import { splitBill } from '../algorithms/split.js';
import { getCatalog } from './catalogService.js';
import { nearbyRestaurants, resolveLocation } from './locationService.js';
import { searchDishes } from './aiClient.js';
import { userContext, disclaimer } from './comparisonService.js';
import { GroupSession, GROUP_LIMITS } from '../models/group.js';
import { TTLCache } from '../utils/cache.js';
import { badRequest, forbidden, notFound } from '../utils/http.js';

const RADIUS_KM = 7;
const marketCache = new TTLCache({ ttlMs: 60_000, max: 50 });

/* ------------------------------------------------------------------------------------------ */
/* Market                                                                                     */
/* ------------------------------------------------------------------------------------------ */

export async function loadMarket(origin, radiusKm = RADIUS_KM) {
  const key = `${origin.lat.toFixed(4)},${origin.lng.toFixed(4)}|${radiusKm}`;
  const hit = marketCache.get(key);
  if (hit) return hit;
  const nearby = await nearbyRestaurants(origin, radiusKm);
  const catalog = await getCatalog();
  const { listings, status } = await fanOut({ restaurants: nearby });
  const idx = new Map();
  const restaurants = new Map();
  for (const l of listings) {
    const m = l.menuListing;
    idx.set(`${m.restaurantId}|${m.dishId}|${l.platformId}`, l);
    if (!m.available || l.serviceability.status === 'not_serviceable') continue;
    let r = restaurants.get(m.restaurantId);
    if (!r) {
      r = { restaurantId: m.restaurantId, name: l.restaurant.outletName || l.restaurant.name, distanceKm: l.distanceKm, dishes: new Map() };
      restaurants.set(m.restaurantId, r);
    }
    const unit = m.pricePaise + (m.packagingPaise ?? 0);
    const cur = r.dishes.get(m.dishId);
    if (!cur) r.dishes.set(m.dishId, { minPaise: unit, platforms: [l.platformId] });
    else {
      cur.minPaise = Math.min(cur.minPaise, unit);
      if (!cur.platforms.includes(l.platformId)) cur.platforms.push(l.platformId);
    }
  }
  const platformIds = [...new Set(status.filter((s) => s.status === 'ok').map((s) => s.platformId))];
  return marketCache.set(key, { idx, restaurants, catalog, platformIds, status, radiusKm });
}

export function makePriceOrder(market, dishName, user) {
  const userCtx = userContext(user);
  return (rid, pid, items) => {
    const ls = items.map((i) => market.idx.get(`${rid}|${i.dishId}|${pid}`));
    if (ls.every((l) => !l)) return null;
    const missing = items.filter((_, k) => !ls[k] || !ls[k].menuListing.available || ls[k].serviceability.status === 'not_serviceable').map((i) => dishName(i.dishId));
    if (missing.length) return { unavailable: true, missing };
    const lines = ls.map((l, k) => ({ dishId: items[k].dishId, unitPricePaise: l.menuListing.pricePaise, quantity: Math.min(50, items[k].quantity), packagingPaise: l.menuListing.packagingPaise }));
    const subtotal = lines.reduce((s, x) => s + x.unitPricePaise * x.quantity, 0);
    const l0 = ls[0];
    const r = optimizeCoupons({ items: lines, charges: chargesFromRule(l0.rule || {}, l0.distanceKm, subtotal) }, l0.coupons, { platformId: pid, restaurantId: rid, user: userCtx });
    return {
      bill: r.finalBill,
      coupon: r.best,
      etaMinutes: l0.etaMinutes,
      etaBasis: l0.etaBasis,
      rating: l0.platformListing?.rating ?? null,
      dataType: l0.dataType,
      orderUrl: l0.orderUrl,
      lines: lines.map(({ dishId, unitPricePaise, quantity }) => ({ dishId, unitPricePaise, quantity })),
    };
  };
}

/** Free-text "preferred food" → catalogue dish ids (AI service semantic search, JS fuzzy fallback). */
async function resolveFood(text, catalog) {
  if (!text || text.trim().length < 2) return [];
  const res = await searchDishes(text, catalog, { topK: 10 });
  if (!res.length) return [];
  const top = res[0].score;
  if (top < 0.5) return [];
  return res.filter((x) => x.score >= Math.max(0.5, top * 0.85)).slice(0, 8).map((x) => x.id);
}

function restaurantMenus(market, plans, presentDiets, dishById) {
  const out = {};
  const rids = new Set(plans.flatMap((p) => p.items.map((i) => i.restaurantId)));
  for (const rid of rids) {
    const r = market.restaurants.get(rid);
    if (!r) continue;
    out[rid] = {
      name: r.name,
      dishes: [...r.dishes.entries()]
        .map(([id, info]) => ({ id, info, d: dishById.get(id) }))
        .filter((x) => x.d && presentDiets.some((diet) => dietAllows(diet, x.d)))
        .map(({ id, info, d }) => ({ dishId: id, name: d.canonicalName, category: d.category, foodType: d.foodType, role: dishRole(d), fromPaise: info.minPaise, platforms: info.platforms, servingsEach: dishRole(d) === 'main' ? servingHalves(d) / 2 : null }))
        .sort((a, b) => a.fromPaise - b.fromPaise),
    };
  }
  return out;
}

/* ------------------------------------------------------------------------------------------ */
/* Stateless planner API                                                                      */
/* ------------------------------------------------------------------------------------------ */

export async function generatePlan(body, user, extra = {}) {
  const err = validateDiets(body.size, body.diets);
  if (err) throw badRequest(err);
  const origin = await resolveLocation(body.location || {});
  const market = await loadMarket(origin);
  const dishById = new Map(market.catalog.map((d) => [d.dishId, d]));
  const members = await Promise.all((body.members || []).slice(0, body.size).map(async (m) => ({ ...m, matchDishIds: await resolveFood(m.preferredFood, market.catalog) })));
  const request = { ...body, members, votes: extra.votes || [] };
  const t0 = Date.now();
  const result = planGroupMeal({ dishes: market.catalog, restaurants: market.restaurants, priceOrder: makePriceOrder(market, (id) => dishById.get(id)?.canonicalName || id, user), platformIds: market.platformIds, request });
  const presentDiets = DIETS.filter((d) => (body.diets?.[d] ?? 0) > 0);
  return {
    ...result,
    restaurantMenus: restaurantMenus(market, result.plans, presentDiets, dishById),
    matchedPreferences: members.map((m, i) => ({ index: i, preferredFood: m.preferredFood || '', matches: m.matchDishIds.map((id) => dishById.get(id)?.canonicalName).filter(Boolean) })),
    location: origin,
    adapterStatus: market.status,
    dataMode: env.DATA_MODE,
    disclaimer: disclaimer(),
    tookMs: Date.now() - t0,
  };
}

/** Re-price a manually edited combination (quantities changed, dishes removed/added/replaced). */
export async function evaluateItems(body, user) {
  const err = validateDiets(body.size, body.diets);
  if (err) throw badRequest(err);
  const origin = await resolveLocation(body.location || {});
  const market = await loadMarket(origin);
  const dishById = new Map(market.catalog.map((d) => [d.dishId, d]));
  for (const i of body.items) {
    if (!dishById.has(i.dishId)) throw badRequest(`Unknown dish ${i.dishId}`);
    if (!market.restaurants.has(i.restaurantId)) throw badRequest('A restaurant in this plan is not available near this location');
  }
  const members = (body.members || []).map((m) => ({ ...m, matchDishIds: m.matchDishIds || [] }));
  const request = normaliseRequest({ ...body, members });
  const priceOrder = makePriceOrder(market, (id) => dishById.get(id)?.canonicalName || id, user);
  const ev = evaluatePlan({ items: body.items.map((i) => ({ ...i, reasons: ['Edited by you'], forMembers: [] })), dishes: dishById, restaurants: market.restaurants, priceOrder, platformIds: market.platformIds, request });
  const plan = finalisePlan({ ...ev, key: 'edited', origin: 'edited', score: null, scoreParts: null, extraNotes: [], extrasIncluded: true }, { id: 'edited', labels: ['Your edited plan'], request, dishById, restaurants: market.restaurants, valid: [] });
  return { plan, location: origin, dataMode: env.DATA_MODE, disclaimer: disclaimer() };
}

export function computeSplit(body) {
  if (body.method === 'item' && body.lines?.some((l) => l.assignees?.some((a) => a >= body.size))) throw badRequest('Item assigned to a member outside the group');
  return splitBill(body);
}

/* ------------------------------------------------------------------------------------------ */
/* Group sessions                                                                             */
/* ------------------------------------------------------------------------------------------ */

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const randomId = (bytes = 16) => crypto.randomBytes(bytes).toString('base64url');
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
function joinCode() {
  const b = crypto.randomBytes(8);
  return [...b].map((x) => CODE_ALPHABET[x % 32]).join('');
}

const FORMER = 'Former member';

function memberOf(s, user) {
  return s.members.find((m) => m.userId && String(m.userId) === String(user._id)) || null;
}
async function loadSession(sessionId, user, { owner = false } = {}) {
  const s = await GroupSession.findOne({ sessionId });
  // Same 404 for "missing" and "not a member" so session ids cannot be probed.
  if (!s) throw notFound('Group not found');
  const me = memberOf(s, user);
  if (!me) throw notFound('Group not found');
  if (owner && me.role !== 'owner') throw forbidden('Only the group creator can do this');
  return { s, me };
}
const assertOpen = (s) => {
  if (s.status === 'closed') throw badRequest('This group is closed');
};

/** What a member may see. Other members' allergies and contribution limits stay private. */
export function serialise(s, me, extra = {}) {
  const isOwner = me.role === 'owner';
  return {
    sessionId: s.sessionId,
    name: s.name,
    status: s.status,
    size: s.size,
    budgetPaise: s.budgetPaise,
    prefs: s.prefs,
    location: s.location,
    isOwner,
    me: { memberId: me.memberId },
    members: s.members.map((m) => {
      const self = m.memberId === me.memberId;
      return {
        memberId: m.memberId,
        name: m.name,
        role: m.role,
        diet: m.diet,
        preferredFood: m.preferredFood,
        cuisine: m.cuisine,
        spice: m.spice,
        avoid: m.avoid,
        hasAllergies: Boolean(m.allergies),
        ...(self ? { allergies: m.allergies, maxContributionPaise: m.maxContributionPaise } : {}),
        self,
      };
    }),
    suggestions: s.suggestions
      .filter((x) => !x.removed)
      .map((x) => ({ suggestionId: x.suggestionId, dishId: x.dishId, name: x.name, by: s.members.find((m) => m.memberId === x.byMemberId)?.name || FORMER, mine: x.byMemberId === me.memberId, votes: x.voterIds.length, votedByMe: x.voterIds.includes(me.memberId) }))
      .sort((a, b) => b.votes - a.votes),
    votingRules: { maxVotesPerMember: GROUP_LIMITS.maxVotesPerMember, myVotes: s.suggestions.filter((x) => !x.removed && x.voterIds.includes(me.memberId)).length },
    finalPlan: s.finalPlan,
    split: s.split,
    finalizedAt: s.finalizedAt,
    createdAt: s.createdAt,
    ...extra,
  };
}

function inviteUrl(token) {
  const base = String(env.APP_URL || 'http://localhost:5173').replace(/\/$/, '');
  return `${base}/group/join?t=${token}`;
}

export async function createSession(body, user) {
  const err = validateDiets(body.size, body.prefs?.diets);
  if (err) throw badRequest(err);
  const open = await GroupSession.countDocuments({ ownerId: user._id, status: { $ne: 'closed' } });
  if (open >= 20) throw badRequest('You already have 20 active groups. Close one first.');
  const token = randomId(24);
  const code = joinCode();
  const s = await GroupSession.create({
    sessionId: randomId(16),
    ownerId: user._id,
    name: body.name || 'Group meal',
    size: body.size,
    budgetPaise: body.budgetPaise,
    prefs: body.prefs,
    location: body.location,
    inviteTokenHash: sha(token),
    joinCodeHash: sha(code),
    members: [{ memberId: randomId(9), userId: user._id, name: (body.ownerName || user.name || 'Host').slice(0, 40), role: 'owner', ...(body.ownerPrefs || {}) }],
  });
  // The raw token and code are returned ONCE, to the creator only.
  return serialise(s, s.members[0], { invite: { url: inviteUrl(token), code } });
}

export async function listSessions(user) {
  const ss = await GroupSession.find({ 'members.userId': user._id }).sort({ updatedAt: -1 }).limit(30);
  return ss.map((s) => ({ sessionId: s.sessionId, name: s.name, status: s.status, size: s.size, budgetPaise: s.budgetPaise, members: s.members.length, isOwner: String(s.ownerId) === String(user._id), updatedAt: s.updatedAt }));
}

export async function getSession(sessionId, user) {
  const { s, me } = await loadSession(sessionId, user);
  return serialise(s, me);
}

export async function rotateInvite(sessionId, user) {
  const { s, me } = await loadSession(sessionId, user, { owner: true });
  assertOpen(s);
  const token = randomId(24);
  const code = joinCode();
  s.inviteTokenHash = sha(token);
  s.joinCodeHash = sha(code);
  await s.save();
  return serialise(s, me, { invite: { url: inviteUrl(token), code } });
}

export async function joinSession({ token, code, name }, user) {
  const q = token ? { inviteTokenHash: sha(token) } : { joinCodeHash: sha(String(code).toUpperCase().replace(/[^A-Z0-9]/g, '')) };
  const s = await GroupSession.findOne(q);
  if (!s) throw notFound('Invite link or code is not valid');
  if (s.status !== 'open') throw badRequest('This group is no longer accepting members');
  const existing = memberOf(s, user);
  if (existing) return serialise(s, existing);
  if (s.members.length >= Math.min(GROUP_LIMITS.maxMembers, s.size)) throw badRequest('This group is full');
  const m = { memberId: randomId(9), userId: user._id, name: (name || user.name || 'Guest').slice(0, 40), role: 'member' };
  s.members.push(m);
  await s.save();
  return serialise(s, s.members[s.members.length - 1]);
}

export async function updateSession(sessionId, body, user) {
  const { s, me } = await loadSession(sessionId, user, { owner: true });
  assertOpen(s);
  if (body.size !== undefined && body.size < s.members.length) throw badRequest(`The group already has ${s.members.length} members`);
  const size = body.size ?? s.size;
  const diets = body.prefs?.diets ?? s.prefs.diets;
  const err = validateDiets(size, diets);
  if (err) throw badRequest(err);
  if (body.name !== undefined) s.name = body.name;
  s.size = size;
  if (body.budgetPaise !== undefined) s.budgetPaise = body.budgetPaise;
  for (const k of ['cards', 'maxEta', 'optimizeFor', 'singlePlatformOnly', 'includeDrinks']) if (body.prefs?.[k] !== undefined) s.prefs[k] = body.prefs[k];
  s.prefs.diets = diets;
  s.markModified('prefs');
  if (body.location) s.location = body.location;
  if (s.status === 'finalized') {
    s.status = 'open'; // any change re-opens planning; the old plan is kept for reference
  }
  await s.save();
  return serialise(s, me);
}

export async function updateMe(sessionId, body, user) {
  const { s, me } = await loadSession(sessionId, user);
  assertOpen(s);
  const m = s.members.find((x) => x.memberId === me.memberId);
  for (const k of ['name', 'diet', 'preferredFood', 'cuisine', 'spice', 'avoid', 'allergies', 'maxContributionPaise']) if (body[k] !== undefined) m[k] = body[k];
  await s.save();
  return serialise(s, m);
}

export async function removeMember(sessionId, memberId, user) {
  const { s, me } = await loadSession(sessionId, user, { owner: true });
  assertOpen(s);
  const m = s.members.find((x) => x.memberId === memberId);
  if (!m) throw notFound('Member not found');
  if (m.role === 'owner') throw badRequest('The creator cannot be removed. Close the group instead.');
  s.members = s.members.filter((x) => x.memberId !== memberId);
  for (const sg of s.suggestions) sg.voterIds = sg.voterIds.filter((v) => v !== memberId);
  await s.save();
  return serialise(s, me);
}

export async function leaveSession(sessionId, user) {
  const { s, me } = await loadSession(sessionId, user);
  if (me.role === 'owner') throw badRequest('The creator cannot leave. Close the group instead.');
  s.members = s.members.filter((x) => x.memberId !== me.memberId);
  for (const sg of s.suggestions) sg.voterIds = sg.voterIds.filter((v) => v !== me.memberId);
  await s.save();
  return { left: true };
}

/** The person's own details in each group they belong to (for "export my data"). */
export async function exportMemberships(userId) {
  const ss = await GroupSession.find({ 'members.userId': userId }).lean();
  return ss.map((s) => ({ name: s.name, status: s.status, createdAt: s.createdAt, me: s.members.find((m) => String(m.userId) === String(userId)) }));
}

/**
 * Account deletion: removes the person's details from every group. Groups they created are deleted, or closed and
 * anonymised when others are in them, so the other members keep their plan and split.
 */
export async function forgetUser(userId) {
  const isMe = (m) => m.userId && String(m.userId) === String(userId);
  for (const s of await GroupSession.find({ $or: [{ ownerId: userId }, { 'members.userId': userId }] })) {
    const me = s.members.find(isMe);
    if (String(s.ownerId) === String(userId)) {
      if (!s.members.some((m) => !isMe(m))) {
        await s.deleteOne();
        continue;
      }
      if (me) Object.assign(me, { userId: null, name: FORMER, diet: 'none', preferredFood: '', cuisine: '', spice: 'any', avoid: '', allergies: '', maxContributionPaise: null });
      s.location = undefined; // the creator's delivery area
      if (s.status !== 'closed') Object.assign(s, { status: 'closed', closedAt: new Date() });
    } else {
      s.members = s.members.filter((m) => !isMe(m));
      for (const sg of s.suggestions) sg.voterIds = sg.voterIds.filter((v) => v !== me.memberId);
    }
    const mine = me && s.split?.allocations?.find((a) => a.memberId === me.memberId);
    if (mine) {
      mine.name = FORMER;
      s.markModified('split');
    }
    await s.save();
  }
}

export async function addSuggestion(sessionId, { dishId }, user) {
  const { s, me } = await loadSession(sessionId, user);
  assertOpen(s);
  const catalog = await getCatalog();
  const d = catalog.find((x) => x.dishId === dishId);
  if (!d) throw badRequest('Unknown dish');
  const active = s.suggestions.filter((x) => !x.removed);
  if (active.length >= GROUP_LIMITS.maxSuggestions) throw badRequest('This group has reached the suggestion limit');
  if (active.some((x) => x.dishId === dishId)) throw badRequest(`${d.canonicalName} is already suggested. Vote for it instead.`);
  s.suggestions.push({ suggestionId: randomId(9), dishId, name: d.canonicalName, byMemberId: me.memberId, voterIds: [] });
  await s.save();
  return serialise(s, me);
}

export async function removeSuggestion(sessionId, suggestionId, user) {
  const { s, me } = await loadSession(sessionId, user);
  assertOpen(s);
  const sg = s.suggestions.find((x) => x.suggestionId === suggestionId && !x.removed);
  if (!sg) throw notFound('Suggestion not found');
  if (me.role !== 'owner' && sg.byMemberId !== me.memberId) throw forbidden('Only the creator or the person who suggested it can remove it');
  sg.removed = true;
  await s.save();
  return serialise(s, me);
}

/** Toggle my vote. One vote per member per dish, at most `maxVotesPerMember` active votes. */
export async function vote(sessionId, suggestionId, user) {
  const { s, me } = await loadSession(sessionId, user);
  if (s.status !== 'open') throw badRequest('Voting is closed for this group');
  const sg = s.suggestions.find((x) => x.suggestionId === suggestionId && !x.removed);
  if (!sg) throw notFound('Suggestion not found');
  if (sg.voterIds.includes(me.memberId)) sg.voterIds = sg.voterIds.filter((v) => v !== me.memberId);
  else {
    const mine = s.suggestions.filter((x) => !x.removed && x.voterIds.includes(me.memberId)).length;
    if (mine >= GROUP_LIMITS.maxVotesPerMember) throw badRequest(`You can vote for up to ${GROUP_LIMITS.maxVotesPerMember} dishes. Remove a vote first.`);
    sg.voterIds.push(me.memberId);
  }
  s.markModified('suggestions');
  await s.save();
  return serialise(s, me);
}

/** Effective diet counts: owner's counts, raised so every joined member's own diet is covered. */
function sessionDiets(s) {
  const d = { ...{ veg: 0, nonveg: 0, vegan: 0, jain: 0, none: 0 }, ...(s.prefs?.diets?.toObject?.() || s.prefs?.diets || {}) };
  const joined = { veg: 0, nonveg: 0, vegan: 0, jain: 0, none: 0 };
  s.members.forEach((m) => joined[m.diet]++);
  for (const k of ['veg', 'nonveg', 'vegan', 'jain']) {
    const extra = joined[k] - d[k];
    if (extra > 0) {
      d[k] += extra;
      d.none -= extra;
    }
  }
  if (d.none < 0) throw badRequest('Members’ diets no longer fit the group size. The creator should update the diet counts.');
  return d;
}

export async function planForSession(sessionId, user) {
  const { s } = await loadSession(sessionId, user);
  const votes = s.suggestions.filter((x) => !x.removed && x.voterIds.length).map((x) => ({ dishId: x.dishId, count: x.voterIds.length }));
  const members = s.members.map((m) => ({ name: m.name, diet: m.diet, preferredFood: m.preferredFood, cuisine: m.cuisine, spice: m.spice, avoid: m.avoid, allergies: m.allergies, maxContributionPaise: m.maxContributionPaise }));
  const body = {
    location: s.location?.lat != null ? { lat: s.location.lat, lng: s.location.lng } : { locality: s.location?.locality, pin: s.location?.pin },
    size: s.size,
    diets: sessionDiets(s),
    budgetPaise: s.budgetPaise,
    cards: (s.prefs.cards || []).filter((c) => CARD_IDS.includes(c)),
    maxEta: s.prefs.maxEta ?? null,
    optimizeFor: s.prefs.optimizeFor,
    singlePlatformOnly: s.prefs.singlePlatformOnly,
    includeDrinks: s.prefs.includeDrinks,
    members,
  };
  const r = await generatePlan(body, user, { votes });
  // Never echo other members' private fields back through the plan's request block.
  r.request.members = r.request.members.map(({ maxContributionPaise, ...m }) => m);
  return r;
}

/** Owner finalises: the plan is RE-PRICED on the server (client prices are never trusted). */
export async function finalizeSession(sessionId, body, user) {
  const { s, me } = await loadSession(sessionId, user, { owner: true });
  assertOpen(s);
  const diets = sessionDiets(s);
  const location = s.location?.lat != null ? { lat: s.location.lat, lng: s.location.lng } : { locality: s.location?.locality, pin: s.location?.pin };
  const ev = await evaluateItems({ location, size: s.size, diets, budgetPaise: s.budgetPaise, maxEta: s.prefs.maxEta ?? null, singlePlatformOnly: s.prefs.singlePlatformOnly, items: body.items }, user);
  const plan = ev.plan;
  if (!plan.evaluation.chosen) throw badRequest('This combination cannot be ordered near the group’s location');
  if (!plan.evaluation.chosen.withinBudget) throw badRequest(`The plan costs ${(plan.evaluation.chosen.totalPaise / 100).toFixed(2)} and is over the group budget`);
  const total = plan.evaluation.chosen.totalPaise;
  const n = s.members.length;
  let split;
  if (body.split.method === 'custom') {
    if ((body.split.amounts || []).length !== n) throw badRequest('Provide one amount per member');
    split = splitBill({ method: 'custom', totalPaise: total, size: n, customAmounts: body.split.amounts });
    if (!split.balanced) throw badRequest(`Custom amounts must add up to the total (${(split.unallocatedPaise / 100).toFixed(2)} unallocated)`);
  } else if (body.split.method === 'item') {
    split = splitBill({ method: 'item', totalPaise: total, size: n, lines: body.split.lines || [] });
  } else split = splitBill({ method: 'equal', totalPaise: total, size: n, caps: s.members.map((m) => m.maxContributionPaise ?? null) });
  s.finalPlan = { items: plan.items, chosen: { type: plan.evaluation.chosen.type, platformId: plan.evaluation.chosen.platformId, platformsUsed: plan.evaluation.chosen.platformsUsed, totalPaise: total, perPersonPaise: plan.evaluation.chosen.perPersonPaise, remainingPaise: plan.evaluation.chosen.remainingPaise, etaMinutes: plan.evaluation.chosen.etaMinutes, complete: plan.evaluation.chosen.complete }, savings: plan.savings, pricedAt: new Date() };
  s.split = { method: split.method, totalPaise: total, allocations: s.members.map((m, i) => ({ memberId: m.memberId, name: m.name, amountPaise: split.amounts[i], paid: false })) };
  s.status = 'finalized';
  s.finalizedAt = new Date();
  s.markModified('finalPlan');
  s.markModified('split');
  await s.save();
  return serialise(s, me);
}

/** Mark a contribution paid/pending (manual only; MealScout processes no payments). Owner: anyone; member: self. */
export async function setPaid(sessionId, memberId, paid, user) {
  const { s, me } = await loadSession(sessionId, user);
  if (!s.split) throw badRequest('There is no split yet');
  if (me.role !== 'owner' && me.memberId !== memberId) throw forbidden('You can only update your own payment status');
  const a = s.split.allocations.find((x) => x.memberId === memberId);
  if (!a) throw notFound('Member not in the split');
  a.paid = Boolean(paid);
  s.markModified('split');
  await s.save();
  return serialise(s, me);
}

export async function closeSession(sessionId, user) {
  const { s, me } = await loadSession(sessionId, user, { owner: true });
  s.status = 'closed';
  s.closedAt = new Date();
  await s.save();
  return serialise(s, me);
}
