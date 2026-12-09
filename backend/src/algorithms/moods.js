// Food Mood Engine
// Maps a mood to a dish predicate using ONLY fields that exist in the catalogue:
// category, canonicalName, ingredients and description. The catalogue has no nutrition
// or spice-level data, so:
//   - "healthy" uses the dataset's own 'healthy food' category and makes no health claims;
//   - "spicy" is a transparent keyword match on the dish name / ingredients / description
//     (chilli, peri-peri, Schezwan, ...), excluding desserts and beverages.
// Each mood carries a human-readable `basis` that the UI shows next to the results.

const SPICY_WORDS = /\b(chilli|chili|chillies|peri[\s-]?peri|schezwan|szechuan|spicy|mirchi|jalapeno|kolhapuri|vindaloo|pepper)\b/i;
const SWEET_DRINK_WORDS = /\b(coffee|shake|milkshake|lassi|chocolate|sweet|mango|falooda)\b/i;

export const MOODS = Object.freeze({
  hungry: {
    label: 'Hungry',
    categories: ['biryani', 'thali', 'north indian', 'pizza', 'burgers'],
    basis: 'Filling mains: biryani, thali, North Indian, pizza and burgers.',
  },
  healthy: {
    label: 'Healthy',
    categories: ['healthy food'],
    basis: "Dishes in MealScout's 'healthy food' category. Nutrition data isn't available, so no health claims are made.",
  },
  spicy: {
    label: 'Spicy',
    keywords: SPICY_WORDS,
    excludeCategories: ['desserts', 'beverages'],
    basis: 'Dishes whose name or ingredients mention chilli, peri-peri, Schezwan, pepper or similar. Spice levels are not verified.',
  },
  sweet: {
    label: 'Sweet',
    categories: ['desserts'],
    sweetDrinks: SWEET_DRINK_WORDS,
    basis: 'Desserts, plus beverages described as coffee, shakes, lassi or chocolate.',
  },
  quick: {
    label: 'Quick bite',
    categories: ['snacks', 'fast food', 'rolls', 'sandwiches', 'momos', 'breakfast'],
    basis: 'Lighter, quick-to-eat categories: snacks, fast food, rolls, sandwiches, momos and breakfast.',
  },
});

export const MOOD_IDS = Object.keys(MOODS);

const text = (d) => [d.canonicalName, d.ingredients, d.description].filter(Boolean).join(' ');

/** True when the dish belongs to the mood. Unknown mood -> true (no filter). */
export function dishMatchesMood(dish, moodId) {
  const m = MOODS[moodId];
  if (!m || !dish) return true;
  const cat = String(dish.category || '').toLowerCase();
  if (moodId === 'spicy') return !m.excludeCategories.includes(cat) && m.keywords.test(text(dish));
  if (moodId === 'sweet') return m.categories.includes(cat) || (cat === 'beverages' && m.sweetDrinks.test(text(dish)));
  return m.categories.includes(cat);
}

export const moodInfo = (moodId) => (MOODS[moodId] ? { id: moodId, label: MOODS[moodId].label, basis: MOODS[moodId].basis } : null);
