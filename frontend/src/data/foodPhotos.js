// Which illustrative photo stands for a dish. The photos are cut-outs in public/img/food (sources: photoCredits.js);
// they show the kind of food, never the actual plate of a restaurant listing.
//
// [width, height, largest file]: the sizes keep the layout stable while a photo loads.
export const PHOTOS = {
  biryani: [616, 630], 'chicken-biryani': [894, 881, 1000], 'egg-biryani': [1002, 1037], 'biryani-handi': [1193, 639], brownie: [864, 565], burger: [723, 464], 'chicken-burger': [724, 643],
  'veg-burger': [830, 795], 'butter-chicken': [1232, 660], cake: [643, 582], chai: [910, 824], 'chicken-salad': [858, 583], 'chilli-chicken': [942, 909], 'chilli-chicken-rice': [809, 1218],
  'cold-coffee': [388, 953], dal: [804, 809], donut: [460, 363], dosa: [1409, 1413], 'egg-toast': [889, 991], 'fried-rice': [1226, 1124], fries: [644, 439], gobi: [1239, 1053], gulab: [1021, 617],
  icecream: [518, 822], idli: [1164, 1163], juice: [435, 578], 'lime-soda': [409, 673], 'masala-dosa': [997, 1004], momos: [1454, 1463], naan: [1082, 942], 'instant-noodles': [975, 553],
  noodles: [1244, 1247, 1000], omelette: [387, 404], paneer: [954, 943, 1000], pasta: [284, 281], 'pav-bhaji': [940, 967], pizza: [900, 917], poha: [1063, 839], wrap: [629, 381], roll: [713, 672],
  salad: [522, 309], 'pasta-salad': [830, 546], samosa: [1118, 1446], sandwich: [721, 629], thali: [1047, 1087], tikka: [1065, 660], 'paneer-skewers': [1196, 678], toast: [540, 569], upma: [1011, 838],
  vada: [1221, 1213], 'vada-pav': [1202, 965],
};

const MEAT = new Set(['biryani', 'chicken-biryani', 'biryani-handi', 'egg-biryani', 'burger', 'chicken-burger', 'butter-chicken', 'chicken-salad', 'chilli-chicken', 'chilli-chicken-rice', 'roll', 'sandwich']);
const EGG = new Set(['egg-toast', 'omelette']);

// First matching rule wins; within a rule, the first photo allowed for the dish's diet.
const RULES = [
  [/egg.*(biryani|rice)/, ['egg-biryani', 'fried-rice']],
  [/(dum|handi|hyderabadi|mutton|lucknowi|kolkata).*biryani/, ['biryani-handi', 'fried-rice']],
  [/chicken.*biryani|biryani.*chicken/, ['chicken-biryani', 'fried-rice']],
  [/biryani|pulao|pilaf/, ['fried-rice', 'biryani']],
  [/pizza|calzone/, ['pizza']],
  [/vada pav|dabeli/, ['vada-pav']],
  [/pav bhaji|misal|bhaji pav/, ['pav-bhaji']],
  [/(chicken|crispy|zinger|fried).*burger/, ['chicken-burger', 'veg-burger']],
  [/(veg|paneer|aloo|tikki|bean|mushroom|corn).*burger/, ['veg-burger']],
  [/burger|slider/, ['burger', 'veg-burger']],
  [/fries|wedges|nuggets|chips/, ['fries']],
  [/momo|dumpling|dim ?sum|wonton/, ['momos']],
  [/fried rice|schezwan rice|jeera rice|\brice\b/, ['fried-rice']],
  [/maggi|ramen|instant noodle/, ['instant-noodles']],
  [/noodle|chow ?mein|chowmein|hakka/, ['noodles']],
  [/(gobi|veg|paneer|mushroom|baby corn).*(manchurian|chilli|65)|manchurian/, ['gobi']],
  [/chilli chicken|chicken (chilli|65|lollipop)|szechuan|schezwan/, ['chilli-chicken', 'gobi']],
  [/masala dosa|mysore/, ['masala-dosa']],
  [/dosa|uttapam|pesarattu|crepe/, ['dosa']],
  [/idli/, ['idli']],
  [/vada|bonda/, ['vada']],
  [/upma|pongal|khichdi/, ['upma']],
  [/poha|chivda/, ['poha']],
  [/thali|combo meal|\bmeals?\b/, ['thali']],
  [/butter chicken|chicken (curry|tikka masala|korma|masala|handi|kadai)|murgh|mutton|rogan|keema|fish curry|prawn/, ['butter-chicken', 'paneer']],
  [/(naan|roti|kulcha|paratha|chapati)/, ['naan']],
  [/(paneer|tandoori|malai|achari|mushroom).*tikka|seekh|kebab|skewer|tandoori/, ['paneer-skewers']],
  [/dal|makhani|rajma|chole|chana|sambar|kadhi|soup|shorba/, ['dal']],
  [/samosa|pakora|pakoda|bhajiya|kachori|puff|chaat|puri/, ['samosa']],
  [/(roll|frankie|kathi)/, ['roll', 'wrap']],
  [/wrap|burrito|taco|shawarma|quesadilla/, ['wrap']],
  [/sandwich|toast|panini|sub\b/, ['sandwich', 'toast']],
  [/omelette|omelet|bhurji/, ['omelette']],
  [/egg/, ['egg-toast']],
  [/pasta salad/, ['pasta-salad']],
  [/pasta|spaghetti|penne|lasagn|macaroni/, ['pasta']],
  [/chicken.*(salad|bowl|grill)|grill.*chicken/, ['chicken-salad', 'salad']],
  [/salad|bowl|sprout|healthy/, ['salad']],
  [/gulab|rasgulla|jalebi|halwa|kheer|rasmalai|rabdi|ladoo|barfi/, ['gulab']],
  [/brownie|lava/, ['brownie']],
  [/donut|doughnut/, ['donut']],
  [/ice ?cream|sundae|kulfi|falooda|gelato/, ['icecream']],
  [/cake|pastry|cheesecake|muffin|tiramisu|mousse/, ['cake']],
  [/coffee|shake|frapp|mocha|lassi|smoothie|chocolate/, ['cold-coffee']],
  [/chai|\btea\b/, ['chai']],
  [/lime|lemon|nimbu|mojito|soda|jaljeera|panna/, ['lime-soda']],
  [/juice|cooler|drink|sharbat/, ['juice']],
  [/paneer|kofta|shahi|matar|palak|bhindi|aloo|sabzi|masala|curry/, ['paneer']],
];

const CATEGORY = {
  biryani: ['chicken-biryani', 'fried-rice'], pizza: ['pizza'], burgers: ['burger', 'veg-burger'], burger: ['burger', 'veg-burger'], momos: ['momos'], chinese: ['noodles'], 'south indian': ['masala-dosa'], 'north indian': ['paneer'],
  desserts: ['donut'], beverages: ['cold-coffee'], rolls: ['roll', 'wrap'], thali: ['thali'], sandwiches: ['sandwich', 'toast'], snacks: ['samosa'], 'fast food': ['fries'], 'healthy food': ['salad'], breakfast: ['poha'], pasta: ['pasta'],
  dosa: ['dosa'], samosa: ['samosa'], fries: ['fries'], salad: ['salad'], curry: ['paneer'], drink: ['lime-soda'], cake: ['cake'], noodles: ['noodles'], roll: ['roll', 'wrap'], sandwich: ['sandwich', 'toast'],
};

const allowed = (photo, diet) => {
  if (!diet || diet === 'non-veg' || diet === 'nonveg') return true;
  if (diet === 'egg') return !MEAT.has(photo) || photo === 'egg-biryani';
  return !MEAT.has(photo) && !EGG.has(photo); // veg, vegan, jain
};

/** Photo key for a dish name and/or category. A vegetarian dish never gets a photo that shows meat or egg. */
export function photoFor({ dish, category, diet } = {}) {
  const text = String(dish || '').toLowerCase();
  if (text) {
    for (const [re, options] of RULES) {
      if (!re.test(text)) continue;
      const hit = options.find((p) => allowed(p, diet));
      if (hit) return hit;
    }
  }
  return (CATEGORY[String(category || '').toLowerCase()] || []).find((p) => allowed(p, diet)) || null;
}
