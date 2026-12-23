// Location intelligence. Geocoding uses MealScout's own gazetteer: the original demo localities plus the India-wide
// GeoNames postal localities and cities (CC BY 4.0, seeded by scripts/dataset/seed_india.mjs). No third-party geocoder
// or API key is needed; an authorised geocoder can be plugged into geocode() later.
// GeoNames postal coordinates are often PIN-level estimates (coordinateQuality='estimated'); results say so.
import { Locality, Restaurant, GeoCity, GeoState } from '../models/catalog.js';
import { haversineKm, isValidLatLng, isValidIndianPin } from '../algorithms/geo.js';
import { badRequest } from '../utils/http.js';
import { escapeRegex } from '../utils/http.js';

const QUALITY_RANK = { undefined: 0, matched: 0, 'gazetteer-name-match': 1, estimated: 2 };

/** Locality / city / PIN lookup. Prefix search on indexed lower-case names (fast on 155k localities). */
export async function geocode(query, { limit = 10 } = {}) {
  const q = String(query || '').trim();
  if (!q) throw badRequest('Enter a locality, city or PIN code');
  if (isValidIndianPin(q)) {
    const hits = await Locality.find({ pinCode: q }).limit(50).lean();
    return rank(hits, '').slice(0, limit).map(toResult);
  }
  const [placeRaw, cityRaw] = q.split(',').map((s) => s.trim().toLowerCase());
  const place = placeRaw || '';
  if (place.length < 2) return [];
  const prefix = new RegExp('^' + escapeRegex(place));
  const filter = { nameLower: prefix };
  if (cityRaw) filter.city = new RegExp('^' + escapeRegex(cityRaw), 'i');
  const [locs, cities] = await Promise.all([
    Locality.find(filter).limit(200).lean(),
    cityRaw ? [] : GeoCity.find({ nameLower: prefix }).sort({ population: -1 }).limit(5).lean(),
  ]);
  const out = rank(locs, place).slice(0, limit).map(toResult);
  // a city name: offer the city centre too (marked as such)
  for (const c of cities) {
    if (out.length >= limit) break;
    if (!out.some((r) => r.locality.toLowerCase() === c.nameLower && r.city === c.name))
      out.push({ locality: c.name, city: c.name, state: c.state, stateId: c.stateId, pinCode: null, lat: c.location.coordinates[1], lng: c.location.coordinates[0], approximate: true, kind: 'city', coordinateQuality: 'city-centre' });
  }
  return out;
}

// MealScout's own hand-placed localities (the covered areas). The India seed may $set a GeoNames localityId onto
// them, but it writes datasetTag only on insert, so a locality without datasetTag is always one of ours.
const isCurated = (l) => !l.datasetTag;

function rank(hits, place) {
  // exact name first; among same-name places MealScout's covered localities first (so "Kalyan" is Kalyan, Thane
  // district, not Kalyan, Patiala); then localities attached to a town/city, better coordinates, then alphabetical
  return hits.sort(
    (a, b) =>
      ((a.nameLower || a.locality.toLowerCase()) === place ? 0 : 1) - ((b.nameLower || b.locality.toLowerCase()) === place ? 0 : 1) ||
      (isCurated(a) ? 0 : 1) - (isCurated(b) ? 0 : 1) ||
      (a.cityId || !a.datasetTag ? 0 : 1) - (b.cityId || !b.datasetTag ? 0 : 1) ||
      (QUALITY_RANK[a.coordinateQuality] ?? 2) - (QUALITY_RANK[b.coordinateQuality] ?? 2) ||
      a.locality.localeCompare(b.locality),
  );
}

export async function reverseGeocode(lat, lng) {
  if (!isValidLatLng(lat, lng)) throw badRequest('Invalid coordinates');
  const nearest = await Locality.findOne({ location: { $nearSphere: { $geometry: { type: 'Point', coordinates: [lng, lat] } } } }).lean();
  if (!nearest) return null;
  const d = haversineKm(lat, lng, nearest.location.coordinates[1], nearest.location.coordinates[0]);
  return { ...toResult(nearest), distanceKm: round1(d), supported: d <= 10 };
}

/**
 * Resolve a location from either coordinates or a locality/PIN string.
 * @returns {{lat:number,lng:number,label:string,locality?:string,city?:string,source:string}}
 */
export async function resolveLocation({ lat, lng, locality, pin }) {
  if (lat !== undefined && lng !== undefined && lat !== null && lng !== null) {
    const la = Number(lat);
    const ln = Number(lng);
    if (!isValidLatLng(la, ln)) throw badRequest('Invalid coordinates');
    const near = await reverseGeocode(la, ln).catch(() => null);
    return { lat: la, lng: ln, label: near ? `Near ${near.locality}` : 'Current location', locality: near?.locality, city: near?.city, state: near?.state, source: 'coordinates' };
  }
  const q = pin || locality;
  if (!q) throw badRequest('Location required: allow GPS or enter a locality / PIN code');
  const hits = await geocode(q);
  if (!hits.length) throw badRequest(`We couldn't find "${q}". Try a locality or city name, or a 6-digit PIN code.`);
  const h = hits[0];
  return {
    lat: h.lat, lng: h.lng, label: h.kind === 'city' ? h.city : `${h.locality}, ${h.city}`, locality: h.locality, city: h.city, state: h.state, pinCode: h.pinCode,
    coordinateQuality: h.coordinateQuality, source: h.coordinateQuality === 'estimated' ? 'gazetteer (PIN-level estimate, may be several km off)' : 'gazetteer (approximate centroid)',
  };
}

/** Nearby outlets within radius, with Haversine distance. Uses the 2dsphere index. */
export async function nearbyRestaurants(origin, radiusKm = 7, limit = 400) {
  const rs = await Restaurant.find({
    available: true,
    disabled: { $ne: true },
    location: { $nearSphere: { $geometry: { type: 'Point', coordinates: [origin.lng, origin.lat] }, $maxDistance: radiusKm * 1000 } },
  })
    .limit(limit)
    .lean();
  const map = new Map();
  for (const r of rs) {
    const [lng, lat] = r.location.coordinates;
    map.set(r.restaurantId, { restaurant: r, distanceKm: round1(haversineKm(origin.lat, origin.lng, lat, lng)) });
  }
  return map;
}

/**
 * Coverage report for a location with no outlets in range. Never substitutes another city: it only tells the user
 * where the nearest covered area is, so the UI can say "coverage unavailable" honestly.
 */
export async function coverageInfo(origin, radiusKm, nearbyCount) {
  if (nearbyCount > 0) return { available: true, outletsInRange: nearbyCount, radiusKm };
  const nearest = await Restaurant.findOne({ available: true, disabled: { $ne: true }, location: { $nearSphere: { $geometry: { type: 'Point', coordinates: [origin.lng, origin.lat] } } } }, { city: 1, state: 1, locality: 1, location: 1 }).lean();
  const distanceKm = nearest ? round1(haversineKm(origin.lat, origin.lng, nearest.location.coordinates[1], nearest.location.coordinates[0])) : null;
  return {
    available: false,
    outletsInRange: 0,
    radiusKm,
    nearestCoveredCity: nearest?.city || null,
    nearestCoveredState: nearest?.state || null,
    nearestDistanceKm: distanceKm,
    message: `MealScout has no restaurant data within ${radiusKm} km of ${origin.label || 'this location'} yet. Results from other cities are not shown as nearby.`,
  };
}

// ---------- state / city lists for the location picker ----------
export async function listStates() {
  const [states, agg] = await Promise.all([
    GeoState.find({}).sort({ name: 1 }).lean(),
    GeoCity.aggregate([{ $group: { _id: '$stateId', restaurants: { $sum: '$restaurants' }, coveredCities: { $sum: { $cond: [{ $gt: ['$restaurants', 0] }, 1, 0] } } } }]),
  ]);
  const by = new Map(agg.map((a) => [a._id, a]));
  return states.map((s) => ({ stateId: s.stateId, name: s.name, kind: s.kind, cities: s.cities, localities: s.localities, restaurants: by.get(s.stateId)?.restaurants || 0, coveredCities: by.get(s.stateId)?.coveredCities || 0 }));
}

export async function listCities({ stateId, q, coveredOnly, limit = 60 }) {
  const f = {};
  if (stateId) f.stateId = stateId;
  if (q) f.nameLower = new RegExp('^' + escapeRegex(q.toLowerCase()));
  if (coveredOnly) f.restaurants = { $gt: 0 };
  const cities = await GeoCity.find(f, { alternateNames: 0 }).sort({ restaurants: -1, population: -1 }).limit(limit).lean();
  return cities.map((c) => ({ cityId: c.cityId, name: c.name, state: c.state, stateId: c.stateId, district: c.district, lat: c.location.coordinates[1], lng: c.location.coordinates[0], population: c.population, tier: c.tier, radiusKm: c.radiusKm, localities: c.localities, restaurants: c.restaurants || 0 }));
}

function toResult(l) {
  return {
    locality: l.locality, city: l.city, district: l.district, state: l.state, stateId: l.stateId, pinCode: l.pinCode,
    lat: l.location.coordinates[1], lng: l.location.coordinates[0], approximate: l.approximate, coordinateQuality: l.coordinateQuality || 'curated', kind: 'locality',
  };
}
const round1 = (x) => Math.round(x * 10) / 10;
