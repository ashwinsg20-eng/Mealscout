// Dataset maintenance against an in-memory MongoDB: coupon expiry, stale real prices, run log.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

let mongod, mongoose, C, maint;
const skip = await import('mongodb-memory-server').then(() => false).catch(() => 'run npm install first');
const NOW = new Date('2026-12-12T12:00:00Z');
const day = (n) => new Date(NOW.getTime() - n * 86_400_000);

before(async () => {
  if (skip) return;
  const mms = await import('mongodb-memory-server');
  const MongoMemoryServer = mms.MongoMemoryServer ?? mms.default.MongoMemoryServer;
  mongod = await MongoMemoryServer.create();
  mongoose = (await import('mongoose')).default;
  await mongoose.connect(mongod.getUri('mealscout-maint'));
  C = await import('../src/models/catalog.js');
  maint = await import('../src/services/datasetMaintenance.js');
  const listing = (id, dataType, collectedAt, extra = {}) => ({ recordId: id, restaurantId: 'R1', dishId: 'D1', platformId: 'swiggy', pricePaise: 10000, dataType, collectedAt, ...extra });
  await C.MenuListing.create([
    listing('SIM-OLD', 'simulated', day(400)),
    listing('LIC-OLD', 'licensed', day(45)),
    listing('LIC-NEW', 'licensed', day(3)),
    listing('CUR-OLD-OFF', 'curated', day(90), { available: false }),
  ]);
  const coupon = (code, expiresAt, status = 'active') => ({ code, platformId: 'swiggy', discountType: 'flat', value: 1000, dataType: 'simulated', expiresAt, status });
  await C.Coupon.create([coupon('PAST', day(1)), coupon('FUTURE', new Date(NOW.getTime() + 86_400_000)), coupon('NOEXPIRY', null), coupon('PAUSED-PAST', day(5), 'paused')]);
});

after(async () => {
  if (skip) return;
  await mongoose.disconnect();
  await mongod.stop();
});

test('expireCoupons marks only active, past-due offers as expired', { skip }, async () => {
  const r = await maint.expireCoupons(NOW);
  assert.equal(r.expired, 1);
  const by = Object.fromEntries((await C.Coupon.find().lean()).map((c) => [c.code, c.status]));
  assert.deepEqual(by, { PAST: 'expired', FUTURE: 'active', NOEXPIRY: 'active', 'PAUSED-PAST': 'paused' });
});

test('markStaleListings switches off old REAL prices only; simulated data is never touched', { skip }, async () => {
  const r = await maint.markStaleListings({ maxAgeDays: 30, now: NOW });
  assert.equal(r.deactivated, 1);
  const by = Object.fromEntries((await C.MenuListing.find().lean()).map((m) => [m.recordId, m]));
  assert.equal(by['LIC-OLD'].available, false);
  assert.ok(by['LIC-OLD'].staleSince);
  assert.equal(by['LIC-NEW'].available, true);
  assert.equal(by['SIM-OLD'].available, true);
  assert.equal(by['SIM-OLD'].staleSince, undefined);
});

test('runMaintenance is logged and reported as the last successful refresh; a failure is logged as failed', { skip }, async () => {
  const counts = await maint.runMaintenance({ maxAgeDays: 30, now: NOW });
  assert.deepEqual([counts.expired, counts.deactivated], [0, 0]); // already done above: idempotent
  const runs = await maint.lastSuccessfulRuns();
  assert.equal(runs[0]._id.step, 'maintenance');
  await assert.rejects(maint.recordRun('broken', async () => { throw new Error('boom'); }), /boom/);
  const failed = await C.DatasetImport.findOne({ step: 'broken' }).lean();
  assert.equal(failed.status, 'failed');
  assert.match(failed.error, /boom/);
  assert.ok(!(await maint.lastSuccessfulRuns()).some((x) => x._id.step === 'broken'));
});
