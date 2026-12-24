// Smart Bill Scanner helpers: image checks, crop/export, bill shape conversions, guest history.

export const MAX_BYTES = 10 * 1024 * 1024;
// What is actually uploaded stays under 4 MB: hosted APIs (e.g. Vercel Functions) refuse request bodies over 4.5 MB.
export const UPLOAD_MAX_BYTES = 4 * 1024 * 1024;
export const ACCEPT = 'image/jpeg,image/png,image/webp';
export const BILL_PLATFORMS = ['swiggy', 'zomato', 'eatclub', 'eatsure', 'toing'];

export const CHARGE_FIELDS = [
  ['subtotalPaise', 'Item total (food)'],
  ['deliveryPaise', 'Delivery fee'],
  ['platformFeePaise', 'Platform fee'],
  ['packagingPaise', 'Packaging'],
  ['taxPaise', 'Taxes / GST'],
  ['otherPaise', 'Other charges'],
  ['discountPaise', 'Discounts'],
  ['finalPaise', 'Final amount paid'],
];
export const EXTRA_FIELDS = ['deliveryPaise', 'platformFeePaise', 'packagingPaise', 'taxPaise', 'otherPaise'];

/** Sniff the real file type from its first bytes (the extension and MIME type can lie). */
export async function sniffType(file) {
  const b = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP') return 'image/webp';
  return null;
}

/** Validate a chosen file. Resolves { url, width, height, type } or throws a user-facing Error. */
export async function loadBillImage(file) {
  if (!file) throw new Error('No file was selected.');
  if (file.size > MAX_BYTES) throw new Error(`This file is ${(file.size / 1048576).toFixed(1)} MB. The limit is 10 MB: crop or compress the screenshot and try again.`);
  if (file.size < 12) throw new Error('This file is empty or damaged.');
  let type;
  try {
    type = await sniffType(file);
  } catch {
    throw new Error('This file couldn’t be read. Choose it again, or save the screenshot to your device first.');
  }
  if (!type) throw new Error('Unsupported file. Upload a JPG, JPEG, PNG or WebP screenshot of your bill.');
  const url = URL.createObjectURL(file);
  const img = await new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error('This image could not be opened. It may be damaged; try taking the screenshot again.'));
    i.src = url;
  }).catch((e) => {
    URL.revokeObjectURL(url);
    throw e;
  });
  if (img.naturalWidth < 120 || img.naturalHeight < 120) {
    URL.revokeObjectURL(url);
    throw new Error('This image is too small to read. Upload the full-size screenshot.');
  }
  return { url, width: img.naturalWidth, height: img.naturalHeight, type, img };
}

/**
 * Crop (insets in % per side) and re-encode in the browser. Re-encoding also strips EXIF metadata
 * such as GPS location before anything is uploaded. Long side capped at 3000 px; the result is kept under
 * UPLOAD_MAX_BYTES (JPEG, then smaller) so it fits hosted request limits.
 */
export async function exportCropped(img, type, crop) {
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const sx = Math.round((crop.left / 100) * W);
  const sy = Math.round((crop.top / 100) * H);
  const sw = Math.max(60, W - sx - Math.round((crop.right / 100) * W));
  const sh = Math.max(60, H - sy - Math.round((crop.bottom / 100) * H));
  const k = Math.min(1, 3000 / Math.max(sw, sh));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(sw * k);
  canvas.height = Math.round(sh * k);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  const encode = (c, t, q) => new Promise((r) => c.toBlob(r, t, q));
  let blob = await encode(canvas, type === 'image/png' ? 'image/png' : 'image/jpeg', 0.93);
  // Too big to upload: JPEG first (text stays sharp at 0.9), then step the size down, never below 1200 px.
  if (blob && blob.size > UPLOAD_MAX_BYTES) blob = await encode(canvas, 'image/jpeg', 0.9);
  let c = canvas;
  while (blob && blob.size > UPLOAD_MAX_BYTES && Math.max(c.width, c.height) * 0.8 >= 1200) {
    const s = document.createElement('canvas');
    s.width = Math.round(c.width * 0.8);
    s.height = Math.round(c.height * 0.8);
    const sctx = s.getContext('2d');
    sctx.fillStyle = '#fff';
    sctx.fillRect(0, 0, s.width, s.height);
    sctx.drawImage(c, 0, 0, s.width, s.height);
    if (c !== canvas) c.width = c.height = 0;
    c = s;
    blob = await encode(c, 'image/jpeg', 0.88);
  }
  if (c !== canvas) c.width = c.height = 0;
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error('Could not prepare the image in this browser.');
  if (blob.size > UPLOAD_MAX_BYTES) throw new Error('The cropped image is still too large to upload. Crop it further.');
  return blob;
}

/** Parse response → editable form state (values in rupees as strings; '' = unknown). */
const rs = (p) => (p == null ? '' : String(Math.round(p) / 100));
export function formFromParse(parse) {
  const b = parse.bill;
  const conf = {};
  const charges = {};
  for (const [k] of CHARGE_FIELDS) {
    charges[k] = rs(b.charges[k]?.value);
    conf[k] = b.charges[k]?.value == null ? null : b.charges[k].confidence;
  }
  return {
    source: 'ocr',
    platformId: b.platform?.id || '',
    platformConf: b.platform?.confidence ?? null,
    restaurantName: b.restaurant?.value || '',
    restaurantConf: b.restaurant?.confidence ?? null,
    items: b.items.length
      ? b.items.map((i, n) => ({ key: n + 1, name: i.name, quantity: String(i.quantity), price: rs(i.linePaise), confidence: i.confidence, quantityAssumed: i.quantityAssumed }))
      : [blankItem(1)],
    charges,
    conf,
    edited: {},
  };
}
export const blankItem = (key) => ({ key, name: '', quantity: '1', price: '', confidence: null, quantityAssumed: false });
export function emptyForm() {
  const charges = Object.fromEntries(CHARGE_FIELDS.map(([k]) => [k, '']));
  return { source: 'manual', platformId: '', platformConf: null, restaurantName: '', restaurantConf: null, items: [blankItem(1)], charges, conf: {}, edited: {} };
}

const toPaise = (v) => {
  if (v === '' || v == null) return null;
  const n = Number(String(v).replace(/[,₹\s]/g, ''));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
};
export const isBadMoney = (v) => v !== '' && v != null && toPaise(v) == null;

/** Form → the API's confirmed-bill shape. Only rows with a name are sent. */
export function billFromForm(f) {
  const bill = {
    platformId: f.platformId || null,
    restaurantName: f.restaurantName.trim() || null,
    items: f.items
      .filter((i) => i.name.trim())
      .map((i) => ({ name: i.name.trim().slice(0, 80), quantity: Math.min(50, Math.max(1, parseInt(i.quantity, 10) || 1)), linePaise: toPaise(i.price) })),
  };
  for (const [k] of CHARGE_FIELDS) bill[k] = toPaise(f.charges[k]);
  return bill;
}

/** A saved scan → form state (for "Re-check this bill"). */
export function formFromScan(s) {
  const f = emptyForm();
  f.source = s.source || 'manual';
  f.platformId = s.platformId || '';
  f.restaurantName = s.restaurantName || '';
  f.items = s.items.map((i, n) => ({ ...blankItem(n + 1), name: i.name, quantity: String(i.quantity || 1), price: rs(i.linePaise) }));
  f.charges.subtotalPaise = rs(s.subtotalPaise);
  f.charges.discountPaise = rs(s.discountPaise);
  f.charges.finalPaise = rs(s.finalPaise);
  for (const k of EXTRA_FIELDS) f.charges[k] = rs(s.charges?.[k]);
  return f;
}

/** Structured summary saved to Recent Scans (never the image or OCR text). */
export function scanSummary(source, bill, result) {
  const alt = result.savings?.alternative || result.best;
  return {
    source,
    platformId: bill.platformId,
    restaurantName: bill.restaurantName,
    items: bill.items,
    subtotalPaise: bill.subtotalPaise,
    additionalPaise: result.breakdown?.additionalPaise ?? null,
    discountPaise: bill.discountPaise,
    finalPaise: bill.finalPaise,
    charges: Object.fromEntries(EXTRA_FIELDS.map((k) => [k, bill[k]])),
    best: alt ? { platformId: alt.platformId, restaurantName: alt.restaurantName.slice(0, 80), finalPaise: alt.finalPaise, matchType: alt.matchType } : null,
    savingsPaise: result.savings?.cheaper ? result.savings.savingsPaise : 0,
    savingsPct: result.savings?.cheaper ? Math.min(100, result.savings.savingsPct) : 0,
    healthScore: result.health?.available ? result.health.score : null,
    healthLabel: result.health?.available ? result.health.label : null,
  };
}

// ---- guest history (this browser only) ----
const GUEST_KEY = 'ms_bill_scans';
export const guestScans = {
  list() {
    try {
      const v = JSON.parse(localStorage.getItem(GUEST_KEY));
      return Array.isArray(v) ? v.filter((s) => s && typeof s === 'object' && typeof s._id === 'string' && Array.isArray(s.items)) : [];
    } catch {
      return [];
    }
  },
  save(summary) {
    const scan = { ...summary, _id: 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), createdAt: new Date().toISOString() };
    const next = [scan, ...this.list()].slice(0, 20);
    localStorage.setItem(GUEST_KEY, JSON.stringify(next));
    return scan;
  },
  remove(id) {
    localStorage.setItem(GUEST_KEY, JSON.stringify(this.list().filter((s) => s._id !== id)));
  },
  clear() {
    localStorage.removeItem(GUEST_KEY);
  },
};

export const confTone = (c) => (c == null ? 'unknown' : c >= 0.85 ? 'high' : c >= 0.6 ? 'medium' : 'low');

/** Official platform home pages (the alternative's own URL from the API is preferred). */
export const PLATFORM_HOME = {
  swiggy: 'https://www.swiggy.com/',
  zomato: 'https://www.zomato.com/',
  eatclub: 'https://eatclub.in/',
  eatsure: 'https://www.eatsure.com/',
};
