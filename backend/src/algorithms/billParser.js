// Smart Bill Scanner: turn OCR rows from a food-delivery checkout screenshot into a structured bill.
// Pure functions, no I/O. Unknown values stay null (never 0). Nothing here changes a user-confirmed
// bill: OCR-misread hints are returned as *suggestions* the user can accept or ignore.

export const PLATFORMS = {
  swiggy: { name: 'Swiggy', re: /\bswigg?y\b|\binstamart\b/i },
  zomato: { name: 'Zomato', re: /\bzomato\b|\bzom[a@]to\b/i },
  eatclub: { name: 'EatClub', re: /\beat\s?club\b|\bbox\s?8\b/i },
  // Faasos / Behrouz / Oven Story are restaurant brands sold on EatSure: they hint the platform
  // (weaker) but are never treated as the platform name in the header.
  eatsure: { name: 'EatSure', re: /\beat\s?sure\b/i, hint: /\bfaasos\b|\bbehrouz\b|\boven\s?story\b/i },
  toing: { name: 'Toing', re: /\btoing\b/i },
};

export const CHARGE_KEYS = ['subtotalPaise', 'deliveryPaise', 'platformFeePaise', 'packagingPaise', 'taxPaise', 'otherPaise', 'discountPaise', 'finalPaise'];
export const EXTRA_KEYS = ['deliveryPaise', 'platformFeePaise', 'packagingPaise', 'taxPaise', 'otherPaise'];

// Label → bill field. Order matters (first match wins).
const LABELS = [
  ['info', /\byou (have )?saved\b|\btotal savings\b|\bsavings? on this order\b|\bsaved ₹?/i],
  ['discountPaise', /discount|coupon|\boffer\b|promo|cash ?back|voucher|\bdeal\b|\boff\b|reward/i],
  ['finalPaise', /\bto ?pay\b|grand ?total|total ?payable|amount ?payable|net ?payable|payable amount|total ?amount|amount ?paid|\bpaid\b|bill ?total|order ?total|you ?pay|^\s*total\s*$|^\s*total\s*(\(|inr|rs)/i],
  ['subtotalPaise', /item ?s? ?total|items? ?sub ?total|sub ?-? ?total|food ?total|cart ?total|basket ?total|order ?value|item ?price ?total|total ?item ?price/i],
  ['packagingPaise', /packag|packing|container/i],
  ['otherPaise', /small (cart|order)|surge|rain|late ?night|long ?distance|\btip\b|donat|feeding ?india|extra ?charge/i],
  ['platformFeePaise', /platform|convenience|service ?(fee|charge)|handling/i],
  ['deliveryPaise', /deliver|distance ?fee/i],
  ['taxPaise', /\bgst\b|\btax|\bcgst\b|\bsgst\b|\bigst\b|\bvat\b|restaurant ?charges?/i],
];

const PERSONAL = [
  /(\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/, // Indian mobile
  /[\w.+-]+@[\w-]+\.[\w.]+/, // email
  /[\w.-]+@(ok)?(axis|hdfc|icici|sbi|ybl|paytm|upi|ibl|apl)\b/i, // UPI id
  /\b(x{2,}|\*{2,})\s?\d{2,4}\b|\bending (in|with)\b/i, // masked card
  /\border\s*(id|no\.?|number|#)|#\s?[A-Z0-9]{5,}/i, // order id
  // address: an address word together with a number or comma ("Flat 12, …", "Sector 19")
  /^(?=.*\b(flat|floor|tower|wing|apartment|apt|building|bldg|society|road|street|lane|nagar|sector|colony|opp\.?|landmark|block)\b)(?=.*[\d,]).*/i,
  /\b[1-9]\d{5}\b/, // PIN code
  /\bdeliver(ed|ing)? to\b|^\s*(home|work|other)\s*$|^\s*(hi|hello)\b/i,
];
const STATUS = /\bdelivered\b|\bon the way\b|\bpreparing\b|\bconfirmed\b|\bcancel|\bstatus\b|\btrack\b|\brate\b|\breorder\b|\bhelp\b|\binvoice\b|\bsummary\b|\bbill details\b|\bitems? in (your )?(order|cart)\b|\bpayment\b|\bupi\b|\bcard\b|\bwallet\b/i;
const DATE_TIME = /\b\d{1,2}[:.]\d{2}\s*(am|pm)?\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b|\btoday\b|\byesterday\b/i;
const UNIT_AFTER = /^\s*(k?ms?\b|kms?\b|mins?\b|minutes?\b|%|g\b|gm\b|kg\b|ml\b|l\b|pcs?\b|pieces?\b|items?\b|serves?\b|people\b|x\b|×)/i;

/** Fix common OCR digit confusions inside a token that is clearly numeric. */
function fixDigits(tok) {
  if (!/\d/.test(tok)) return tok;
  return tok.replace(/[Oo]/g, '0').replace(/[lI|]/g, '1').replace(/[S$]/g, '5').replace(/B(?=\d)/g, '8');
}

/**
 * All money amounts in a string → [{paise, negative, start, end, explicitCurrency}].
 * Handles ₹ / Rs / INR, OCR misreads of ₹ (z, Z, %, ?) before a number, Indian/western grouping,
 * decimals, minus signs, and "FREE". Numbers followed by units (km, min, %, g, pcs …) are skipped.
 */
export function amountsIn(text) {
  const s = String(text || '').replace(/[−–—]/g, '-');
  const out = [];
  const re = /(-\s*)?(₹|rs\.?|inr|[zZ%?](?=\s?\d))?\s*([0-9OolI|S]{1,3}(?:,[0-9Oo]{2,3})+|[0-9][0-9OolIS]*)(?:[.,]([0-9Oo]{1,2}))?(?![0-9])/gi;
  let m;
  while ((m = re.exec(s))) {
    const whole = fixDigits(m[3]);
    if (!/^\d[\d,]*$/.test(whole)) continue;
    const after = s.slice(re.lastIndex);
    if (UNIT_AFTER.test(after)) continue;
    let intPart = whole;
    let dec = m[4] ? fixDigits(m[4]) : '';
    // "48,35": a comma followed by exactly two digits at the end is a decimal comma
    if (!m[4] && /^\d{1,3},\d{2}$/.test(whole)) {
      [intPart, dec] = whole.split(',');
    }
    intPart = intPart.replace(/,/g, '');
    if (intPart.length > 7) continue; // order ids / phone fragments, not a bill amount
    const paise = Number(intPart) * 100 + (dec ? Number(dec.padEnd(2, '0')) : 0);
    if (!Number.isFinite(paise)) continue;
    out.push({ paise, negative: Boolean(m[1]), start: m.index, end: re.lastIndex, explicitCurrency: Boolean(m[2]) });
  }
  if (/\bfree\b/i.test(s)) out.push({ paise: 0, negative: false, start: s.search(/\bfree\b/i), end: s.length, explicitCurrency: false, free: true });
  return out;
}

export const isPersonal = (t) => PERSONAL.some((re) => re.test(t));

/** Redact personal data from OCR text before it is returned to the browser or stored. */
export function redact(t) {
  return String(t || '')
    .replace(/[\w.+-]+@[\w.-]+/g, '[redacted]')
    .replace(/(\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/g, '[phone]')
    .replace(/\border\s*(id|no\.?|number|#)\s*[:#]?\s*[A-Z0-9-]+/gi, 'Order [id]')
    .replace(/#\s?[A-Z0-9]{5,}/g, '#[id]')
    .replace(/\b(x{2,}|\*{2,})\s?\d{2,4}\b/gi, '[card]')
    .replace(/\b[1-9]\d{5}\b/g, '[pin]');
}

function classify(label) {
  const l = label.toLowerCase();
  for (const [key, re] of LABELS) if (re.test(l)) return key;
  return null;
}

const QTY_PATTERNS = [
  [/\s*(?:x|×|\*)\s*(\d{1,2})\s*$/i, 'suffix'], // "Biryani x 2"
  [/^\s*(\d{1,2})\s*(?:x|×|\*)\s+/i, 'prefix'], // "2 x Biryani"
  [/\bqty\.?\s*[:\-]?\s*(\d{1,2})\b/i, 'qty'], // "Qty: 2"
  [/\s*\((\d{1,2})\)\s*$/, 'paren'], // "Biryani (2)"
  // "Paneer Tikka 2" (same cell as the price). Only 1–20, so dish names like "Chicken 65" stay intact.
  [/(?<=\p{L})\s+([1-9]|1\d|20)\s*$/u, 'trailing'],
];

function cleanName(s) {
  return s
    .replace(/^[^\p{L}\p{N}(]+/u, '') // veg/non-veg symbols, bullets
    .replace(/\s{2,}/g, ' ')
    .replace(/[|:•·]+\s*$/g, '')
    .trim();
}

/** Split a row into label text and the amount it ends with (if any). */
function splitRow(row) {
  const cells = row.cells?.length ? row.cells : [{ text: row.text, score: row.score ?? 1 }];
  // amount = last money token found scanning cells from the right
  for (let i = cells.length - 1; i >= 0; i -= 1) {
    const am = amountsIn(cells[i].text);
    if (!am.length) continue;
    const a = am[am.length - 1];
    // Label = text before the line amount, minus other money tokens (e.g. a struck-through original
    // price "₹300 ₹250"). Bare 1–2 digit numbers stay: they are quantities ("Biryani x 2 ₹500").
    let cellLabel = cells[i].text.slice(0, a.start);
    for (const p of am.slice(0, -1).reverse()) {
      const isQty = !p.explicitCurrency && p.paise % 100 === 0 && p.paise <= 9900 && !/[.,]/.test(cells[i].text.slice(p.start, p.end));
      if (!isQty) cellLabel = cellLabel.slice(0, p.start) + ' ' + cellLabel.slice(p.end);
    }
    cellLabel = cellLabel.trim();
    const labelParts = cells.slice(0, i).map((c) => c.text);
    if (cellLabel) labelParts.push(cellLabel);
    const middle = cells.slice(1, i).map((c) => c.text.trim());
    return { label: labelParts.join(' ').trim(), amount: a, cells, middle, score: Math.min(...cells.map((c) => c.score ?? 1)) };
  }
  return { label: cells.map((c) => c.text).join(' ').trim(), amount: null, cells, middle: [], score: Math.min(...cells.map((c) => c.score ?? 1)) };
}

function field(value, confidence, label) {
  // The label is display-only: drop OCR debris such as a ₹ sign read as a CJK glyph ("Item Total 天").
  const clean = label ? label.replace(/[^\p{Script=Latin}\p{Script=Devanagari}\p{N}\s()&%.,:/+'-]/gu, ' ').replace(/\s+/g, ' ').trim() : '';
  return { value, confidence: value == null ? null : Math.round(confidence * 100) / 100, label: clean || null };
}

/**
 * @param rows OCR rows [{text, cells:[{text, score}], score}] in reading order
 * @returns structured bill with per-field confidence, plus ignored-row counts
 */
// Digits that are never bill amounts: card endings, phone numbers, order ids, PIN codes.
// Removed BEFORE amount parsing so "Paid via UPI ending 4321" can never become ₹4,321.
function scrubNumbers(t) {
  return String(t || '')
    .replace(/\bending\s*(in|with)?\s*[:-]?\s*\d{2,4}\b/gi, 'ending')
    .replace(/\b(x{2,}|\*{2,})\s?\d{2,4}\b/gi, '')
    .replace(/(\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/g, '')
    .replace(/\border\s*(id|no\.?|number|#)\s*[:#]?\s*[A-Z0-9-]+/gi, 'order')
    .replace(/#\s?[A-Z0-9]{5,}/g, '');
}

export function parseBill(rows = []) {
  const notes = [];
  const all = rows
    .map((r) => {
      const cells = r.cells?.length ? r.cells.map((c) => ({ ...c, text: scrubNumbers(c.text) })) : null;
      return { ...r, raw: String(r.text ?? ''), cells, text: scrubNumbers(String(r.text ?? r.cells?.map((c) => c.text).join(' ') ?? '')) };
    })
    .filter((r) => r.text.trim());
  const fullText = all.map((r) => r.text).join('\n');

  // Platform: brand words anywhere; a weak hint from layout labels otherwise.
  let platform = null;
  for (const [id, p] of Object.entries(PLATFORMS)) {
    const hit = all.find((r) => p.re.test(r.text));
    if (hit) {
      platform = { id, name: p.name, confidence: Math.round(Math.min(1, (hit.score ?? 0.9) + 0.05) * 100) / 100, basis: 'name on the bill' };
      break;
    }
  }
  if (!platform) {
    for (const [id, p] of Object.entries(PLATFORMS)) {
      if (p.hint && all.some((r) => p.hint.test(r.text))) {
        platform = { id, name: p.name, confidence: 0.5, basis: 'restaurant brand usually sold on this app' };
        break;
      }
    }
  }
  if (!platform) notes.push('No platform name found on the screenshot: please choose it.');

  const charges = Object.fromEntries(CHARGE_KEYS.map((k) => [k, field(null, 0)]));
  const parts = Object.fromEntries(CHARGE_KEYS.map((k) => [k, []]));
  const items = [];
  let restaurant = null;
  let ignoredPersonal = 0;
  let firstChargeIdx = -1;
  let paidFallback = null;
  const unparsed = [];

  const split = all.map(splitRow);
  split.forEach((s, idx) => {
    const raw = all[idx].text;
    // payment-method lines ("Paid via UPI", "Card ending …") carry no bill component of their own
    if (/\bvia\b|\bending\b|\bupi\b|\bcard\b/i.test(all[idx].raw) && !/to ?pay|grand ?total|payable/i.test(all[idx].raw)) {
      ignoredPersonal += 1;
      if (s.amount && /\bpaid\b/i.test(all[idx].raw)) paidFallback ??= { paise: s.amount.paise, conf: s.score * 0.7, label: 'Paid (payment line)' };
      return;
    }
    if (isPersonal(all[idx].raw) && !(s.amount && classify(s.label))) {
      ignoredPersonal += 1;
      return;
    }
    const key = s.label ? classify(s.label) : null;
    if (key === 'info') return;
    if (key && s.amount) {
      if (firstChargeIdx < 0) firstChargeIdx = idx;
      let k = key;
      // A negative amount on a fee line ("Delivery fee -₹40") is a discount.
      if (s.amount.negative && k !== 'discountPaise' && k !== 'finalPaise') k = 'discountPaise';
      parts[k].push({ paise: s.amount.paise, conf: s.score, label: cleanName(s.label) });
      return;
    }
    if (key) return; // a label without an amount (e.g. "Bill Details")
    if (!s.amount) {
      // header text: restaurant name candidate (before items, not platform / status / date)
      const t = cleanName(raw);
      const isPlatform = Object.values(PLATFORMS).some((p) => p.re.test(t));
      if (!restaurant && !items.length && firstChargeIdx < 0 && !isPlatform && !STATUS.test(t) && !DATE_TIME.test(t) && /\p{L}{3}/u.test(t) && t.length <= 60) {
        restaurant = { value: t.replace(/\s*[-–]\s*$/, ''), confidence: Math.round((all[idx].score ?? 0.9) * 0.75 * 100) / 100 };
      } else if (t) unparsed.push(redact(t));
      return;
    }
    // A row with an amount and a non-charge label: a food item (only above the charges block).
    if (firstChargeIdx >= 0 || !/\p{L}{2}/u.test(s.label) || STATUS.test(s.label) || DATE_TIME.test(s.label)) {
      unparsed.push(redact(raw));
      return;
    }
    let name = s.label;
    let quantity = null;
    let qtyBasis = null;
    for (const [re, basis] of QTY_PATTERNS) {
      const m = re.exec(name);
      if (m) {
        quantity = Number(m[1]);
        qtyBasis = basis;
        name = name.replace(re, ' ');
        break;
      }
    }
    if (quantity == null) {
      const mid = s.middle.find((t) => /^\d{1,2}$/.test(t));
      if (mid) {
        quantity = Number(mid);
        qtyBasis = 'column';
        name = name.replace(new RegExp(`\\s${mid}\\s*$`), ' ');
      }
    }
    name = cleanName(name);
    if (!name || quantity === 0) return;
    items.push({
      name,
      quantity: quantity ?? 1,
      quantityAssumed: quantity == null,
      linePaise: s.amount.paise,
      confidence: Math.round(s.score * (quantity == null ? 0.9 : 1) * 100) / 100,
      qtyBasis,
    });
  });

  // Combine parts: sums for components that can repeat (CGST + SGST, several discounts),
  // first subtotal, last final amount.
  for (const k of CHARGE_KEYS) {
    const p = parts[k];
    if (!p.length) continue;
    if (k === 'subtotalPaise') charges[k] = field(p[0].paise, p[0].conf, p[0].label);
    else if (k === 'finalPaise') charges[k] = field(p[p.length - 1].paise, p[p.length - 1].conf, p[p.length - 1].label);
    else charges[k] = field(p.reduce((a, x) => a + x.paise, 0), Math.min(...p.map((x) => x.conf)), p.map((x) => x.label).join(' + '));
  }
  if (charges.finalPaise.value == null && paidFallback) {
    charges.finalPaise = field(paidFallback.paise, paidFallback.conf, paidFallback.label);
    notes.push('The final amount was taken from the payment line: please check it.');
  }
  if (!items.length) notes.push('No food items were recognised: add them manually.');
  if (charges.finalPaise.value == null) notes.push('The final payable amount was not found: please enter it.');

  const bill = {
    platform,
    restaurant,
    items,
    charges,
    ignoredPersonalRows: ignoredPersonal,
    unparsedRows: unparsed.slice(0, 30),
    notes,
  };
  return { bill, reconciliation: reconcile(flatten(bill)), textLength: fullText.length };
}

/** Structured bill (with confidences) → plain editable bill {platformId, restaurantName, items, *Paise}. */
export function flatten(bill) {
  const out = { platformId: bill.platform?.id || null, restaurantName: bill.restaurant?.value || null, items: bill.items.map(({ name, quantity, linePaise }) => ({ name, quantity, linePaise })) };
  for (const k of CHARGE_KEYS) out[k] = bill.charges[k].value;
  return out;
}

const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const TOL = 100; // ₹1 rounding tolerance

/**
 * Check that items, charges, discounts and the final amount agree. Unknown fields are reported,
 * never assumed to be zero. Returns checks + derived figures + misread suggestions.
 */
export function reconcile(b) {
  const checks = [];
  const items = b.items || [];
  const itemsKnown = items.length > 0 && items.every((i) => Number.isInteger(i.linePaise));
  const itemsSum = itemsKnown ? sum(items.map((i) => i.linePaise)) : null;
  const subtotal = b.subtotalPaise ?? itemsSum;
  const subtotalSource = b.subtotalPaise != null ? 'bill' : itemsSum != null ? 'items' : null;
  if (itemsSum != null && b.subtotalPaise != null) {
    const d = b.subtotalPaise - itemsSum;
    checks.push({ id: 'items', ok: Math.abs(d) <= TOL, message: Math.abs(d) <= TOL ? 'Item prices add up to the item total.' : `Item prices add up to ₹${(itemsSum / 100).toFixed(2)}, but the item total says ₹${(b.subtotalPaise / 100).toFixed(2)} (difference ₹${(Math.abs(d) / 100).toFixed(2)}).`, diffPaise: d });
  }
  const unknownExtras = EXTRA_KEYS.filter((k) => b[k] == null);
  const extrasKnown = sum(EXTRA_KEYS.map((k) => b[k] ?? 0));
  const discount = b.discountPaise ?? 0;
  let expected = null;
  if (subtotal != null) expected = subtotal + extrasKnown - discount;
  if (expected != null && b.finalPaise != null) {
    const d = b.finalPaise - expected;
    const ok = Math.abs(d) <= TOL;
    let message;
    if (ok) message = 'Food, charges and discounts add up to the final amount.';
    else if (d > 0) message = `₹${(d / 100).toFixed(2)} of the final amount is not explained by the items and charges found${unknownExtras.length ? ' (some charges were not found on the screenshot)' : ''}.`;
    else message = `Items and charges add up to ₹${(expected / 100).toFixed(2)}, which is ₹${(-d / 100).toFixed(2)} more than the final amount. A discount may be missing or a number may be misread.`;
    checks.push({ id: 'total', ok, message, diffPaise: d });
  } else {
    checks.push({ id: 'total', ok: null, message: b.finalPaise == null ? 'The final payable amount is unknown.' : 'The food subtotal is unknown, so the total cannot be checked.' });
  }
  const additionalPaise = unknownExtras.length === EXTRA_KEYS.length ? null : extrasKnown;
  const totalCheck = checks.find((c) => c.id === 'total');
  return {
    ok: checks.every((c) => c.ok === true),
    checks,
    itemsSumPaise: itemsSum,
    subtotalPaise: subtotal,
    subtotalSource,
    expectedFinalPaise: expected,
    unknownFields: CHARGE_KEYS.filter((k) => b[k] == null && k !== 'subtotalPaise').concat(subtotal == null ? ['subtotalPaise'] : []),
    additionalPaise,
    additionalPct: additionalPaise != null && b.finalPaise ? Math.round((additionalPaise / b.finalPaise) * 1000) / 10 : null,
    suggestions: totalCheck && totalCheck.ok === false ? misreadSuggestions(b) : [],
  };
}

/**
 * The rupee sign is often read as a leading "7" or "2" ("₹46" → "746"). Suggest dropping that digit
 * from one amount if — and only if — that makes the bill add up. The user decides.
 */
export function misreadSuggestions(b) {
  const out = [];
  const candidates = [...CHARGE_KEYS.filter((k) => b[k] != null).map((k) => ({ path: k, v: b[k] })), ...(b.items || []).map((it, i) => ({ path: `items.${i}.linePaise`, v: it.linePaise }))];
  for (const c of candidates) {
    const s = String(Math.round(c.v / 100));
    if (!/^[27]\d{2,}$/.test(s)) continue;
    const fixed = Number(s.slice(1)) * 100 + (c.v % 100);
    const trial = structuredClone(b);
    if (c.path.startsWith('items.')) {
      const i = Number(c.path.split('.')[1]);
      trial.items[i].linePaise = fixed;
      if (b.subtotalPaise == null) trial.subtotalPaise = null;
    } else trial[c.path] = fixed;
    const r = reconcileTotalsOnly(trial);
    if (r != null && Math.abs(r) <= TOL) out.push({ path: c.path, from: c.v, to: fixed, reason: 'The ₹ sign may have been read as a digit.' });
  }
  return out.slice(0, 3);
}

function reconcileTotalsOnly(b) {
  const items = b.items || [];
  const itemsSum = items.length && items.every((i) => Number.isInteger(i.linePaise)) ? sum(items.map((i) => i.linePaise)) : null;
  const subtotal = b.subtotalPaise ?? itemsSum;
  if (subtotal == null || b.finalPaise == null) return null;
  if (itemsSum != null && b.subtotalPaise != null && Math.abs(itemsSum - b.subtotalPaise) > TOL) return Infinity;
  return b.finalPaise - (subtotal + sum(EXTRA_KEYS.map((k) => b[k] ?? 0)) - (b.discountPaise ?? 0));
}
