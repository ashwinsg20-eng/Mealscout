import { beforeEach, describe, expect, it } from 'vitest';

// Minimal localStorage stand-in for the node test environment.
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
const { guestScans } = await import('../src/utils/bill.js');

describe('guest bill-scan history tolerates bad saved data', () => {
  beforeEach(() => store.clear());

  it('ignores non-array or malformed entries instead of crashing the page', () => {
    store.set('ms_bill_scans', '{"x":1}');
    expect(guestScans.list()).toEqual([]);
    store.set('ms_bill_scans', JSON.stringify([{ id: '1', total: 250 }, null, { _id: 'g1', items: [] }]));
    expect(guestScans.list()).toEqual([{ _id: 'g1', items: [] }]);
    store.set('ms_bill_scans', 'not json');
    expect(guestScans.list()).toEqual([]);
  });

  it('still round-trips real scans', () => {
    const saved = guestScans.save({ items: [{ name: 'Paneer Tikka', quantity: 1 }], finalPaise: 25000 });
    expect(guestScans.list()).toEqual([saved]);
  });
});
