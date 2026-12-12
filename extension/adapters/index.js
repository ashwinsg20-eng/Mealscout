// Per-platform page readers. They run ONLY in the active tab after the user clicks the extension,
// and only read visible text (title / headings). They never read inputs, cookies or storage.
// Each returns { platformId, dishName, restaurantName, url } or null if the page isn't recognised.
export const SUPPORTED = {
  'swiggy.com': 'swiggy',
  'zomato.com': 'zomato',
  'eatclub.in': 'eatclub',
  'eatsure.com': 'eatsure',
  'toing.in': 'toing',
};

export function platformFor(hostname) {
  const h = hostname.toLowerCase();
  const key = Object.keys(SUPPORTED).find((d) => h === d || h.endsWith('.' + d));
  return key ? SUPPORTED[key] : null;
}

/** Injected into the page via chrome.scripting.executeScript({ func: readPage }). Must be self-contained. */
export function readPage() {
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  const h1 = clean(document.querySelector('h1')?.textContent);
  const og = clean(document.querySelector('meta[property="og:title"]')?.getAttribute('content'));
  const title = clean(document.title);
  const selection = clean(String(window.getSelection?.() || ''));
  return { url: location.href, h1, ogTitle: og, title, selection };
}
