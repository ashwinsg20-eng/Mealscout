export const PLATFORMS = {
  swiggy: { name: 'Swiggy', color: '#FC8019', bg: 'bg-orange-50 text-orange-700 border-orange-200' },
  zomato: { name: 'Zomato', color: '#E23744', bg: 'bg-rose-50 text-rose-700 border-rose-200' },
  eatclub: { name: 'EatClub', color: '#7C3AED', bg: 'bg-violet-50 text-violet-700 border-violet-200' },
  eatsure: { name: 'EatSure', color: '#0EA5E9', bg: 'bg-sky-50 text-sky-700 border-sky-200' },
  toing: { name: 'Toing', color: '#0D9488', bg: 'bg-teal-50 text-teal-700 border-teal-200' },
  // Not an app: local restaurants on no delivery platform (order by phone, WhatsApp or walk-in).
  direct: { name: 'Direct from restaurant', color: '#A16207', bg: 'bg-amber-50 text-amber-800 border-amber-200', offApp: true },
  other: { name: 'Other', color: '#64748B', bg: 'bg-gray-50 text-gray-700 border-gray-200' },
};
export const platformName = (id) => PLATFORMS[id]?.name || id;

export function inr(paise, { decimals = false } = {}) {
  if (paise === null || paise === undefined) return '—';
  const rs = paise / 100;
  return '₹' + rs.toLocaleString('en-IN', { minimumFractionDigits: decimals || rs % 1 ? 2 : 0, maximumFractionDigits: 2 });
}
export const rupeesToPaise = (v) => (v === '' || v == null ? null : Math.round(Number(v) * 100));

export const timeAgo = (d) => {
  if (!d) return '';
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
};
export const dateIN = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

export const DIET_DOT = { veg: 'border-green-600 after:bg-green-600', vegan: 'border-green-600 after:bg-green-600', 'non-veg': 'border-red-700 after:bg-red-700', egg: 'border-amber-500 after:bg-amber-500' };

export const BADGE_LABEL = { cheapest: 'Cheapest', fastest: 'Fastest', highest_rated: 'Highest rated', best_overall: 'Best overall' };

export const DATA_TYPE_LABEL = { simulated: 'Simulated (development data)', curated: 'Curated observation', licensed: 'Licensed data', user_provided: 'User-provided', live: 'Live' };

export const CATEGORY_EMOJI = { biryani: '🍛', pizza: '🍕', burgers: '🍔', chinese: '🥡', 'north indian': '🍲', 'south indian': '🥞', rolls: '🌯', sandwiches: '🥪', momos: '🥟', desserts: '🍰', beverages: '🥤', thali: '🍱', snacks: '🥙', 'fast food': '🍟', 'healthy food': '🥗', breakfast: '🍳' };
