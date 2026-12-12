// Smart Split Bill. Integer paise throughout; every method returns allocations that add up
// EXACTLY to the final payable amount (rounding differences are spread one paisa at a time).

/** Split `amount` (paise, may be negative) in proportion to `weights`, exactly (largest remainder). */
export function allocate(amount, weights) {
  const n = weights.length;
  if (!n) return [];
  const sign = amount < 0 ? -1 : 1;
  const abs = Math.abs(amount);
  const W = weights.reduce((s, w) => s + Math.max(0, w), 0);
  const ws = W > 0 ? weights.map((w) => Math.max(0, w)) : weights.map(() => 1);
  const total = W > 0 ? W : n;
  const raw = ws.map((w) => (abs * w) / total);
  const base = raw.map(Math.floor);
  let rest = abs - base.reduce((a, b) => a + b, 0);
  const order = raw.map((x, i) => ({ i, frac: x - Math.floor(x) })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; rest > 0; k = (k + 1) % n, rest--) base[order[k].i] += 1;
  return base.map((x) => sign * x);
}

/**
 * Equal split. With contribution caps (paise or null), members whose equal share would exceed
 * their cap pay the cap and the rest is shared equally by the others (water-filling).
 */
export function equalSplit(totalPaise, n, caps = []) {
  if (!Number.isInteger(totalPaise) || totalPaise < 0) throw new Error('total must be a non-negative integer (paise)');
  if (!Number.isInteger(n) || n < 1) throw new Error('need at least one member');
  const capOf = (i) => (Number.isInteger(caps[i]) && caps[i] >= 0 ? caps[i] : null);
  const hasCaps = Array.from({ length: n }, (_, i) => capOf(i)).some((c) => c != null);
  if (!hasCaps) return { amounts: allocate(totalPaise, Array(n).fill(1)), capsApplied: false, feasible: true };
  const amounts = Array(n).fill(0);
  let remaining = totalPaise;
  let open = Array.from({ length: n }, (_, i) => i);
  // repeatedly fix members whose cap is below the current equal share
  for (;;) {
    if (!open.length) break;
    const share = remaining / open.length;
    const capped = open.filter((i) => capOf(i) != null && capOf(i) < share);
    if (!capped.length) {
      allocate(remaining, open.map(() => 1)).forEach((a, k) => (amounts[open[k]] = a));
      remaining = 0;
      break;
    }
    for (const i of capped) {
      amounts[i] = capOf(i);
      remaining -= capOf(i);
    }
    open = open.filter((i) => !capped.includes(i));
  }
  return { amounts, capsApplied: true, feasible: remaining === 0, shortfallPaise: Math.max(0, remaining) };
}

/** Custom split: validates user-entered amounts against the total. */
export function customSplit(totalPaise, amounts) {
  const clean = amounts.map((a) => (Number.isInteger(a) && a >= 0 ? a : 0));
  const allocated = clean.reduce((a, b) => a + b, 0);
  return { amounts: clean, allocatedPaise: allocated, unallocatedPaise: totalPaise - allocated, balanced: allocated === totalPaise };
}

/**
 * Item-based split.
 * lines: [{ amountPaise, assignees: number[] }] food lines; a line with no assignees is shared by all.
 * The rest of the bill (fees + packaging + taxes − coupon discounts) = total − Σ lines, shared equally.
 */
export function itemSplit(totalPaise, lines, n) {
  const food = Array(n).fill(0);
  for (const l of lines) {
    const who = (l.assignees || []).filter((i) => Number.isInteger(i) && i >= 0 && i < n);
    const members = who.length ? [...new Set(who)] : Array.from({ length: n }, (_, i) => i);
    allocate(l.amountPaise, members.map(() => 1)).forEach((a, k) => (food[members[k]] += a));
  }
  const linesTotal = lines.reduce((s, l) => s + l.amountPaise, 0);
  const sharedTotal = totalPaise - linesTotal;
  const shared = allocate(sharedTotal, Array(n).fill(1));
  const amounts = food.map((f, i) => f + shared[i]);
  // Negative shares are possible only if a member's items are cheaper than their share of a big
  // discount; clamp to 0 and move the difference to the others so the total stays exact.
  let deficit = 0;
  for (let i = 0; i < n; i++)
    if (amounts[i] < 0) {
      deficit += amounts[i];
      amounts[i] = 0;
    }
  if (deficit) {
    const pos = amounts.map((a, i) => ({ a, i })).filter((x) => x.a > 0);
    allocate(deficit, pos.map((x) => x.a)).forEach((d, k) => (amounts[pos[k].i] += d));
  }
  return { amounts, foodPaise: food, sharedPaise: shared, sharedTotalPaise: sharedTotal };
}

/** Dispatcher used by the API. */
export function splitBill({ method, totalPaise, size, caps, customAmounts, lines }) {
  let r;
  if (method === 'custom') r = customSplit(totalPaise, customAmounts || []);
  else if (method === 'item') r = { ...itemSplit(totalPaise, lines || [], size), balanced: true };
  else r = { ...equalSplit(totalPaise, size, caps || []), balanced: true };
  const sum = r.amounts.reduce((a, b) => a + b, 0);
  const equalBase = Math.floor(totalPaise / size);
  return {
    method: method || 'equal',
    totalPaise,
    ...r,
    allocatedPaise: sum,
    unallocatedPaise: totalPaise - sum,
    balanced: r.balanced !== false && sum === totalPaise,
    roundingAdjustmentPaise: method === 'equal' || !method ? totalPaise - equalBase * size : 0,
  };
}
