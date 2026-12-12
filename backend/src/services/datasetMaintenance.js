// Dataset maintenance: keep offers and real prices honest over time.
//
//  * expireCoupons       active coupons whose expiresAt has passed -> status 'expired' (never shown as active)
//  * markStaleListings   REAL prices (dataType != simulated) older than maxAgeDays -> available:false, staleSince
//                        (simulated demo data has a fixed generation time and is labelled, so it is left alone)
//  * runMaintenance      both, logged in datasetimports (datasetTag 'maintenance') so the last successful refresh
//                        is always known; used by the daily job and by scripts/dataset/refresh_dataset.mjs
// Nothing is deleted.
import { Coupon, DatasetImport, MenuListing } from '../models/catalog.js';

export async function expireCoupons(now = new Date()) {
  const r = await Coupon.updateMany({ status: 'active', expiresAt: { $lte: now } }, { $set: { status: 'expired' } });
  return { expired: r.modifiedCount };
}

export async function markStaleListings({ maxAgeDays = 30, now = new Date() } = {}) {
  const cutoff = new Date(now.getTime() - maxAgeDays * 86_400_000);
  const r = await MenuListing.updateMany(
    { dataType: { $ne: 'simulated' }, available: true, collectedAt: { $lt: cutoff } },
    { $set: { available: false, staleSince: now } },
  );
  return { deactivated: r.modifiedCount, cutoff: cutoff.toISOString(), maxAgeDays };
}

export async function recordRun(step, fn, { datasetTag = 'maintenance' } = {}) {
  const doc = await DatasetImport.create({ datasetTag, step, status: 'running', startedAt: new Date() });
  try {
    const counts = await fn();
    await DatasetImport.updateOne({ _id: doc._id }, { $set: { status: 'done', counts, finishedAt: new Date() } });
    return counts;
  } catch (e) {
    await DatasetImport.updateOne({ _id: doc._id }, { $set: { status: 'failed', error: String(e.message).slice(0, 500), finishedAt: new Date() } });
    throw e;
  }
}

export async function runMaintenance({ maxAgeDays = 30, now = new Date() } = {}) {
  return recordRun('maintenance', async () => ({ ...(await expireCoupons(now)), ...(await markStaleListings({ maxAgeDays, now })) }));
}

/** Last successful run per (datasetTag, step), newest first. */
export async function lastSuccessfulRuns() {
  return DatasetImport.aggregate([
    { $match: { status: 'done' } },
    { $sort: { finishedAt: -1 } },
    { $group: { _id: { datasetTag: '$datasetTag', step: '$step' }, finishedAt: { $first: '$finishedAt' }, counts: { $first: '$counts' } } },
    { $sort: { finishedAt: -1 } },
  ]);
}
