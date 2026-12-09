// Location intelligence helpers (pure functions).

const EARTH_RADIUS_KM = 6371.0088;
const toRad = (d) => (d * Math.PI) / 180;

/**
 * Haversine great-circle distance in kilometres.
 * a = sin²(Δφ/2) + cos φ1 · cos φ2 · sin²(Δλ/2);  d = 2R · atan2(√a, √(1−a))
 */
export function haversineKm(lat1, lng1, lat2, lng2) {
  for (const v of [lat1, lng1, lat2, lng2]) {
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new TypeError('coordinates must be finite numbers');
  }
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function isValidLatLng(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export function isValidIndianPin(pin) {
  return typeof pin === 'string' && /^[1-9]\d{5}$/.test(pin.trim());
}

/**
 * ESTIMATED delivery time: prep time + travel at an urban average speed + handover buffer.
 * This is a model estimate, not a platform promise.
 */
export function estimateEtaMinutes(prepMinutes, distanceKm, { avgSpeedKmph = 18, bufferMin = 5 } = {}) {
  const travel = (distanceKm / avgSpeedKmph) * 60;
  return Math.round((prepMinutes ?? 15) + travel + bufferMin);
}

/**
 * Proximity is not serviceability. Returns a status with an explicit basis.
 * status: 'confirmed' only when an authorised source says so; demo data is 'estimated'.
 */
export function serviceability(distanceKm, maxServiceKm, { confirmedByPlatform = false } = {}) {
  if (maxServiceKm === null || maxServiceKm === undefined) return { status: 'unknown', basis: 'no radius data' };
  if (distanceKm > maxServiceKm) return { status: 'not_serviceable', basis: `beyond ${maxServiceKm} km radius` };
  return confirmedByPlatform
    ? { status: 'confirmed', basis: 'platform confirmation' }
    : { status: 'estimated', basis: `within ${maxServiceKm} km radius (estimate)` };
}

/** Distance-based delivery fee from a charge rule, in paise (null if unknown). */
export function deliveryFeeFromRule(rule, distanceKm, subtotalPaise) {
  if (!rule || rule.deliveryBasePaise === null || rule.deliveryBasePaise === undefined) return null;
  if (rule.freeDeliveryAbovePaise && subtotalPaise >= rule.freeDeliveryAbovePaise) return 0;
  const perKm = rule.deliveryPerKmPaise ?? 0;
  const extraKm = Math.max(0, distanceKm - 2); // first 2 km included in base
  return Math.round((rule.deliveryBasePaise + perKm * extraKm) / 100) * 100; // whole rupees
}
