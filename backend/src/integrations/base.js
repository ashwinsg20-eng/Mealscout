// Common platform adapter interface. Every platform implements the same contract so the
// comparison engine never needs platform-specific code, and new platforms plug in easily.
//
// Modes:
//   demo          - SIMULATED development dataset (DATA_MODE=demo: local development and tests only)
//   curated       - admin-entered / imported real observations from MongoDB (licensed, curated, user_provided)
//   partner       - authorised partner/official API (only when credentials + approval exist)
//
// Contract: getListings({ dishIds, restaurants }) -> { platformId, mode, status, listings[], error? }
import { env } from '../config/env.js';
import { MenuListing, PlatformListing, ChargeRule, Coupon } from '../models/catalog.js';
import { TTLCache } from '../utils/cache.js';
import { deliveryFeeFromRule, estimateEtaMinutes, serviceability } from '../algorithms/geo.js';

const ruleCache = new TTLCache({ ttlMs: 5 * 60_000 });
const couponCache = new TTLCache({ ttlMs: 60_000 });
const couponIndex = new WeakMap();

export class PlatformAdapter {
  /** @param {{platformId:string, name:string, partnerConfigured?:boolean, notes?:string}} cfg */
  constructor(cfg) {
    this.platformId = cfg.platformId;
    this.name = cfg.name;
    this.partnerConfigured = Boolean(cfg.partnerConfigured);
    this.notes = cfg.notes || '';
    this.timeoutMs = 2500;
  }

  get mode() {
    if (this.partnerConfigured) return 'partner';
    return env.DATA_MODE === 'demo' ? 'demo' : 'curated';
  }

  /** Data types this adapter may return in the current mode (modes are never mixed silently). */
  allowedDataTypes() {
    return env.DATA_MODE === 'demo' ? ['simulated', 'curated', 'licensed', 'user_provided', 'live'] : ['curated', 'licensed', 'user_provided', 'live'];
  }

  capabilities() {
    return {
      search: true,
      menu: true,
      prices: true,
      fees: true,
      coupons: true,
      ratings: true,
      eta: 'estimated',
      serviceability: 'estimated (radius based)',
      ordering: false, // MealScout never places orders
      liveData: this.mode === 'partner',
    };
  }

  async health() {
    return { platformId: this.platformId, mode: this.mode, status: 'operational', notes: this.notes };
  }

  async chargeRule(city = '*') {
    const key = `${this.platformId}|${city}`;
    let rule = ruleCache.get(key);
    if (rule === undefined) {
      rule = (await ChargeRule.findOne({ platformId: this.platformId, city }).lean()) || (await ChargeRule.findOne({ platformId: this.platformId, city: '*' }).lean()) || null;
      ruleCache.set(key, rule);
    }
    return rule;
  }

  async activeCoupons() {
    let c = couponCache.get(this.platformId);
    if (!c) {
      c = await Coupon.find({ platformId: this.platformId, status: 'active', disabled: { $ne: true }, dataType: { $in: this.allowedDataTypes() } }).lean();
      couponCache.set(this.platformId, c);
    }
    return c;
  }

  /** Coupons that can apply at one outlet: platform-wide ones plus that outlet's own offers (keeps evaluation small
   *  when thousands of restaurant-specific offers exist). */
  static couponsFor(all, restaurantId) {
    let idx = couponIndex.get(all);
    if (!idx) {
      idx = { general: [], byR: new Map() };
      for (const c of all) {
        if (!c.eligibleRestaurantIds?.length) idx.general.push(c);
        else for (const r of c.eligibleRestaurantIds) (idx.byR.get(r) || idx.byR.set(r, []).get(r)).push(c);
      }
      couponIndex.set(all, idx);
    }
    const own = idx.byR.get(restaurantId);
    return own ? idx.general.concat(own) : idx.general;
  }

  /**
   * @param {object} args
   * @param {string[]} args.dishIds
   * @param {Map<string, {restaurant:object, distanceKm:number}>} args.restaurants  nearby restaurants keyed by restaurantId
   */
  async getListings({ dishIds, restaurants }) {
    if (this.mode === 'partner') return this.getPartnerListings({ dishIds, restaurants });
    const restaurantIds = [...restaurants.keys()];
    const filter = { platformId: this.platformId, restaurantId: { $in: restaurantIds }, dataType: { $in: this.allowedDataTypes() } };
    if (dishIds) filter.dishId = { $in: dishIds };
    const [menu, pls, rule, coupons] = await Promise.all([
      MenuListing.find(filter).lean(),
      PlatformListing.find({ platformId: this.platformId, restaurantId: { $in: restaurantIds } }).lean(),
      this.chargeRule(),
      this.activeCoupons(),
    ]);
    const plBy = new Map(pls.map((p) => [p.restaurantId, p]));
    const listings = [];
    for (const m of menu) {
      const r = restaurants.get(m.restaurantId);
      const pl = plBy.get(m.restaurantId);
      if (!r || !pl) continue;
      const svc = serviceability(r.distanceKm, rule?.maxServiceKm ?? null, { confirmedByPlatform: pl.serviceable === true });
      listings.push({
        platformId: this.platformId,
        menuListing: m,
        platformListing: pl,
        restaurant: r.restaurant,
        distanceKm: r.distanceKm,
        serviceability: svc,
        etaMinutes: estimateEtaMinutes(pl.avgPrepMinutes ?? r.restaurant.prepMinutes, r.distanceKm),
        etaBasis: 'estimated from prep time and distance',
        rule,
        coupons: PlatformAdapter.couponsFor(coupons, m.restaurantId),
        dataType: m.dataType,
        collectedAt: m.collectedAt,
        freshness: freshness(m.collectedAt, m.dataType),
        orderUrl: m.orderUrl || pl.orderUrl || null,
      });
    }
    return { platformId: this.platformId, mode: this.mode, status: 'ok', listings };
  }

  /** Overridden only by adapters that have an authorised partner integration. */
  async getPartnerListings() {
    const err = new Error(`${this.name}: partner integration not configured`);
    err.permanent = true;
    throw err;
  }

  /** Builds the bill input (items + resolved charges) for a listing. */
  billInput(listing, quantity = 1) {
    const rule = listing.rule || {};
    const subtotal = listing.menuListing.pricePaise * quantity;
    return {
      items: [{ unitPricePaise: listing.menuListing.pricePaise, quantity, packagingPaise: listing.menuListing.packagingPaise }],
      charges: chargesFromRule(rule, listing.distanceKm, subtotal),
    };
  }
}

export function chargesFromRule(rule, distanceKm, subtotalPaise) {
  return {
    deliveryFeePaise: deliveryFeeFromRule(rule, distanceKm, subtotalPaise),
    platformFeePaise: rule.platformFeePaise ?? null,
    smallOrderFeePaise: rule.smallOrderFeePaise ?? null,
    smallOrderThresholdPaise: rule.smallOrderThresholdPaise ?? null,
    otherChargesPaise: rule.otherChargesPaise ?? 0,
    taxRatePct: rule.taxRatePct ?? null,
    pricesIncludeTax: Boolean(rule.pricesIncludeTax),
  };
}

export function freshness(collectedAt, dataType) {
  if (!collectedAt) return { label: 'unknown', ageHours: null };
  const ageHours = Math.round((Date.now() - new Date(collectedAt).getTime()) / 36e5);
  if (dataType === 'simulated') return { label: 'simulated', ageHours };
  if (dataType === 'live') return { label: 'live', ageHours };
  return { label: ageHours <= 24 ? 'recent' : ageHours <= 24 * 7 ? 'historical' : 'stale', ageHours };
}

export function clearAdapterCaches() {
  ruleCache.clear();
  couponCache.clear();
}
