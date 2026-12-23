// Adapter registry + fan-out runner. Partial failures never stop other adapters.
import { SwiggyAdapter } from './swiggy/adapter.js';
import { ZomatoAdapter } from './zomato/adapter.js';
import { EatClubAdapter } from './eatclub/adapter.js';
import { EatSureAdapter } from './eatsure/adapter.js';
import { ToingAdapter } from './toing/adapter.js';
import { DirectAdapter } from './direct/adapter.js';
import { withTimeout, withRetry } from '../utils/cache.js';

export const adapters = [new SwiggyAdapter(), new ZomatoAdapter(), new EatClubAdapter(), new EatSureAdapter(), new ToingAdapter(), new DirectAdapter()];
export const adapterById = new Map(adapters.map((a) => [a.platformId, a]));

const stats = new Map(); // platformId -> { calls, failures, totalMs, lastError, lastOkAt }

export async function fanOut(args, { platforms } = {}) {
  const selected = platforms?.length ? adapters.filter((a) => platforms.includes(a.platformId)) : adapters;
  const settled = await Promise.allSettled(
    selected.map(async (a) => {
      const t0 = Date.now();
      const s = stats.get(a.platformId) || { calls: 0, failures: 0, totalMs: 0 };
      s.calls++;
      try {
        const r = await withRetry(() => withTimeout(a.getListings(args), a.timeoutMs, `${a.name} adapter`), { retries: 1 });
        s.totalMs += Date.now() - t0;
        s.lastOkAt = new Date();
        stats.set(a.platformId, s);
        return r;
      } catch (e) {
        s.failures++;
        s.totalMs += Date.now() - t0;
        s.lastError = e.message;
        stats.set(a.platformId, s);
        throw Object.assign(e, { platformId: a.platformId, mode: a.mode });
      }
    }),
  );
  const listings = [];
  const status = [];
  settled.forEach((r, i) => {
    const a = selected[i];
    if (r.status === 'fulfilled') {
      listings.push(...r.value.listings);
      status.push({ platformId: a.platformId, name: a.name, mode: r.value.mode, status: 'ok', count: r.value.listings.length });
    } else {
      status.push({ platformId: a.platformId, name: a.name, mode: a.mode, status: 'error', error: r.reason?.code === 'TIMEOUT' ? 'timeout' : 'unavailable' });
    }
  });
  return { listings, status };
}

export function adapterStats() {
  return adapters.map((a) => {
    const s = stats.get(a.platformId) || { calls: 0, failures: 0, totalMs: 0 };
    return { platformId: a.platformId, mode: a.mode, calls: s.calls, failures: s.failures, avgMs: s.calls ? Math.round(s.totalMs / s.calls) : null, lastError: s.lastError || null, lastOkAt: s.lastOkAt || null };
  });
}
