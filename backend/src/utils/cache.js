// Tiny in-memory TTL cache (swap for Redis in multi-instance deployments).
// Keys MUST include location and pricing conditions; never cache per-user personalised data here.
export class TTLCache {
  constructor({ ttlMs = 60_000, max = 500 } = {}) {
    this.ttlMs = ttlMs;
    this.max = max;
    this.map = new Map();
    this.hits = 0;
    this.misses = 0;
  }
  get(key) {
    const e = this.map.get(key);
    if (!e || e.exp < Date.now()) {
      if (e) this.map.delete(key);
      this.misses++;
      return undefined;
    }
    this.hits++;
    this.map.delete(key);
    this.map.set(key, e); // LRU bump
    return e.val;
  }
  set(key, val, ttlMs = this.ttlMs) {
    if (this.map.size >= this.max) this.map.delete(this.map.keys().next().value);
    this.map.set(key, { val, exp: Date.now() + ttlMs });
    return val;
  }
  clear() {
    this.map.clear();
  }
}

export function withTimeout(promise, ms, label = 'operation') {
  let t;
  return Promise.race([
    promise.finally(() => clearTimeout(t)),
    new Promise((_, rej) => {
      t = setTimeout(() => rej(Object.assign(new Error(`${label} timed out after ${ms} ms`), { code: 'TIMEOUT' })), ms);
    }),
  ]);
}

export async function withRetry(fn, { retries = 1, delayMs = 150 } = {}) {
  let last;
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      if (e.permanent) break;
      if (i < retries) await new Promise((r) => setTimeout(r, delayMs * (i + 1)));
    }
  }
  throw last;
}
