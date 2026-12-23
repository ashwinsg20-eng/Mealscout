import { z } from 'zod';
import { MOOD_IDS } from '../algorithms/moods.js';

const platformEnum = z.enum(['swiggy', 'zomato', 'eatclub', 'eatsure', 'toing', 'direct']);
const csvPlatforms = z
  .union([z.string(), z.array(z.string())])
  .optional()
  .transform((v) => (v === undefined || v === '' ? undefined : (Array.isArray(v) ? v : v.split(',')).map((s) => s.trim().toLowerCase())))
  .refine((a) => !a || a.every((p) => platformEnum.options.includes(p)), 'unknown platform');
const bool = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .optional()
  .transform((v) => v === true || v === 'true' || v === '1');
const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'invalid id');

export const location = {
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  locality: z.string().trim().max(80).optional(),
  pin: z.string().trim().regex(/^[1-9]\d{5}$/).optional(),
  // The app's saved location carries the user's search radius (LocationPicker -> locParams), so every
  // endpoint that takes a location must accept it; strict schemas used to reject it with a 400.
  radiusKm: z.coerce.number().min(0.5).max(15).optional(),
};
export const locationBody = z.object(location).optional();

export const searchQuery = z.object({
  q: z.string().trim().max(120).optional().default(''),
  ...location,
  radiusKm: z.coerce.number().min(0.5).max(15).optional().default(7),
  diet: z.enum(['any', 'veg', 'non-veg', 'egg', 'vegan', 'jain']).optional(),
  category: z.string().trim().max(40).optional(),
  cuisine: z.string().trim().max(60).optional(),
  maxSpice: z.coerce.number().int().min(0).max(5).optional(),
  excludeAllergens: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((v) => (v ? v.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean).slice(0, 12) : undefined)),
  maxCalories: z.coerce.number().int().min(50).max(5000).optional(),
  platforms: csvPlatforms,
  maxPrice: z.coerce.number().min(1).max(100000).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  maxEta: z.coerce.number().min(5).max(180).optional(),
  maxDistanceKm: z.coerce.number().min(0.5).max(15).optional(),
  offersOnly: bool,
  firstOrder: bool,
  quantity: z.coerce.number().int().min(1).max(20).optional().default(1),
  sort: z.enum(['final', 'rating', 'eta', 'distance', 'value', 'savings']).optional().default('value'),
  page: z.coerce.number().int().min(1).max(500).optional().default(1),
  limit: z.coerce.number().int().min(1).max(60).optional().default(20),
});

export const weights = z.object({ price: z.number().min(0).max(1), rating: z.number().min(0).max(1), delivery: z.number().min(0).max(1) }).optional();

export const compareBody = z.object({
  dishId: z.string().trim().min(1).max(40),
  restaurantId: z.string().trim().max(40).optional(),
  location: z.object(location),
  radiusKm: z.number().min(0.5).max(15).optional().default(7),
  quantity: z.number().int().min(1).max(20).optional().default(1),
  mode: z.enum(['best', 'cheapest', 'fastest', 'rated']).optional().default('best'),
  weights,
  platforms: z.array(platformEnum).optional(),
  paymentMethod: z.string().max(30).optional(),
  firstOrder: z.boolean().optional(),
  includeAlternatives: z.boolean().optional().default(true),
});

export const cartBody = z.object({
  items: z.array(z.object({ dishId: z.string().min(1).max(40), restaurantId: z.string().min(1).max(40), quantity: z.number().int().min(1).max(20) })).min(1).max(30),
  location: z.object(location),
  paymentMethod: z.string().max(30).optional(),
  firstOrder: z.boolean().optional(),
});

export const couponOptimizeBody = z.object({
  listingId: objectId,
  quantity: z.number().int().min(1).max(20).optional().default(1),
  location: z.object(location),
  paymentMethod: z.string().max(30).optional(),
  firstOrder: z.boolean().optional(),
});

export const dealsQuery = z.object({
  ...location,
  q: z.string().trim().max(80).optional(),
  radiusKm: z.coerce.number().min(0.5).max(15).optional().default(6),
  budget: z.coerce.number().int().min(20).max(5000).optional(),
  category: z.string().trim().max(40).optional(),
  diet: z.enum(['any', 'veg', 'non-veg', 'egg', 'vegan', 'jain']).optional(),
  mood: z.enum(MOOD_IDS).optional(),
  platforms: csvPlatforms,
  freeDelivery: bool,
  fast: bool,
  highRated: bool,
  mealForTwo: bool,
  sort: z.enum(['price', 'fastest', 'rating', 'value', 'savings']).optional(),
  limit: z.coerce.number().int().min(1).max(60).optional().default(24),
});

export const register = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(8).max(200),
  acceptTerms: z.literal(true, { message: 'You must accept the terms' }),
  remember: z.boolean().optional().default(true),
});
export const login = z.object({ email: z.string().trim().toLowerCase().email().max(254), password: z.string().min(1).max(200), remember: z.boolean().optional().default(false) });
export const emailOnly = z.object({ email: z.string().trim().toLowerCase().email().max(254) });
export const tokenOnly = z.object({ token: z.string().min(20).max(200) });
export const resetPassword = z.object({ token: z.string().min(20).max(200), password: z.string().min(8).max(200) });
export const totpCode = z.object({ code: z.string().regex(/^\d{6}$/) });
export const twoFactorLogin = z.object({ challengeToken: z.string().min(20).max(1000), code: z.string().regex(/^\d{6}$/) });
export const disable2fa = z.object({ code: z.string().regex(/^\d{6}$/), password: z.string().max(200).optional() });
export const googleLogin = z.object({ credential: z.string().min(20).max(5000) });
export const changePassword = z.object({ currentPassword: z.string().max(200), newPassword: z.string().min(8).max(200) });

export const preferences = z
  .object({
    cuisines: z.array(z.string().max(40)).max(20),
    diet: z.enum(['any', 'veg', 'non-veg', 'egg', 'vegan', 'jain']),
    favoritePlatforms: z.array(platformEnum).max(6),
    budgetPerMealPaise: z.number().int().min(0).max(10_000_000).nullable(),
    maxEtaMinutes: z.number().int().min(10).max(180).nullable(),
    rankingWeights: z.object({ price: z.number().min(0).max(1), rating: z.number().min(0).max(1), delivery: z.number().min(0).max(1) }),
    memberships: z.array(platformEnum).max(6),
    firstOrderPlatforms: z.array(platformEnum).max(6),
    paymentMethod: z.string().max(30).nullable(),
    personalization: z.boolean(),
    saveHistory: z.boolean(),
    notifications: z.object({ inApp: z.boolean(), email: z.boolean() }),
  })
  .partial();

export const savedLocation = z.object({
  label: z.string().trim().min(1).max(40),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  city: z.string().max(60).optional(),
  locality: z.string().max(60).optional(),
  pinCode: z.string().regex(/^[1-9]\d{5}$/).optional(),
  address: z.string().max(200).optional(),
  isDefault: z.boolean().optional().default(false),
});

export const favorite = z.object({ type: z.enum(['dish', 'restaurant', 'comparison', 'recipe']), refId: z.string().min(1).max(100), label: z.string().max(120).optional(), meta: z.record(z.union([z.string().max(200), z.number(), z.boolean()])).optional() });

export const alertBody = z.object({ menuListingId: objectId, targetPricePaise: z.number().int().min(100).max(10_000_000), channel: z.enum(['in_app', 'email']).optional().default('in_app'), label: z.string().max(160).optional() });
export const alertUpdate = z.object({ targetPricePaise: z.number().int().min(100).max(10_000_000), channel: z.enum(['in_app', 'email']), status: z.enum(['active', 'paused']) }).partial();

export const expenseBody = z.object({
  orderedAt: z.coerce.date(),
  platformId: z.enum(['swiggy', 'zomato', 'eatclub', 'eatsure', 'toing', 'direct', 'other']).default('other'),
  restaurantName: z.string().trim().max(120).optional(),
  items: z.array(z.object({ name: z.string().max(120), quantity: z.number().int().min(1).max(50).default(1) })).max(30).optional().default([]),
  itemTotalPaise: z.number().int().min(0).max(10_000_000).optional().default(0),
  feesPaise: z.number().int().min(0).max(10_000_000).optional().default(0),
  taxPaise: z.number().int().min(0).max(10_000_000).optional().default(0),
  discountPaise: z.number().int().min(0).max(10_000_000).optional().default(0),
  totalPaise: z.number().int().min(0).max(10_000_000),
  source: z.enum(['manual', 'receipt']).optional().default('manual'),
  notes: z.string().max(300).optional(),
});
export const budgetBody = z.object({ monthlyLimitPaise: z.number().int().min(0).max(100_000_000).nullable(), warnAtPct: z.number().int().min(10).max(100).optional().default(80) });

export const historyQuery = z.object({ listingId: objectId, days: z.enum(['7', '30', '90', 'all']).optional().default('90') });
export const idParam = z.object({ id: objectId });

export const assistantChatBody = z
  .object({
    message: z.string().trim().min(1, 'Type a message').max(2000, 'Messages can be up to 2000 characters'),
    conversationId: objectId.optional(),
    location: z.object({ ...location, label: z.string().trim().max(120).optional() }).optional(),
  })
  .strict();
export const assistantIdParam = z.object({ id: objectId });
export const aiSearchBody = z.object({ query: z.string().trim().min(1).max(120), topK: z.number().int().min(1).max(50).optional().default(10) });
export const aiMatchBody = z.object({ dishId: z.string().max(40), candidates: z.array(z.object({ id: z.string().max(60), name: z.string().max(160), foodType: z.string().max(10).optional(), portionSize: z.string().max(30).optional() })).max(100) });
export const resolveUrlBody = z.object({ url: z.string().trim().min(8).max(2000), location: locationBody });
export const feedbackBody = z.object({ kind: z.enum(['accuracy', 'bug', 'idea', 'other']).default('other'), message: z.string().trim().min(3).max(1000), context: z.record(z.union([z.string().max(300), z.number()])).optional() });

// Admin
export const couponAdmin = z.object({
  code: z.string().trim().toUpperCase().min(2).max(40).regex(/^[A-Z0-9-]+$/),
  platformId: platformEnum,
  discountType: z.enum(['percentage', 'flat', 'free_delivery', 'bogo', 'combo', 'cashback']),
  value: z.number().min(0).max(10_000_000),
  minItems: z.number().int().min(1).max(20).optional(),
  campaign: z.string().trim().max(60).optional(),
  offerKind: z.string().trim().max(40).optional(),
  minOrderPaise: z.number().int().min(0).optional().default(0),
  maxDiscountPaise: z.number().int().min(0).nullable().optional(),
  eligibleRestaurantIds: z.array(z.string().max(40)).max(500).optional().default([]),
  firstOrderOnly: z.boolean().optional().default(false),
  membershipRequired: z.boolean().optional().default(false),
  paymentMethod: z.string().max(30).nullable().optional(),
  description: z.string().max(200).optional(),
  startsAt: z.coerce.date().optional(),
  expiresAt: z.coerce.date(),
  status: z.enum(['active', 'paused', 'retired', 'expired']).optional().default('active'),
  verificationStatus: z.enum(['verified', 'unverified', 'simulated']).optional().default('unverified'),
  dataType: z.enum(['live', 'licensed', 'curated', 'user_provided', 'simulated']).default('curated'),
  source: z.string().max(200).optional(),
}).refine((c) => c.discountType !== 'percentage' || c.value <= 100, 'percentage must be ≤ 100');

export const restaurantAdmin = z.object({
  restaurantId: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(120),
  outletName: z.string().trim().max(160).optional(),
  cuisines: z.array(z.string().max(40)).max(10).optional().default([]),
  categories: z.array(z.string().max(40)).max(20).optional().default([]),
  foodType: z.enum(['veg', 'mixed', 'non-veg']).optional().default('mixed'),
  address: z.string().max(200).optional(),
  locality: z.string().max(60),
  city: z.string().max(60),
  pinCode: z.string().regex(/^[1-9]\d{5}$/).optional(),
  lat: z.number().min(6).max(37),
  lng: z.number().min(68).max(98),
  prepMinutes: z.number().int().min(1).max(120).optional().default(15),
  available: z.boolean().optional().default(true),
  dataType: z.enum(['live', 'licensed', 'curated', 'user_provided', 'simulated']).default('curated'),
});

export const menuListingAdmin = z.object({
  pricePaise: z.number().int().min(1).max(10_000_000),
  packagingPaise: z.number().int().min(0).max(1_000_000).nullable(),
  available: z.boolean(),
  orderUrl: z.string().url().max(500).nullable(),
  dataType: z.enum(['live', 'licensed', 'curated', 'user_provided', 'simulated']),
}).partial();

export const userStatusAdmin = z.object({ status: z.enum(['active', 'suspended']) });
export const confirmQuery = z.object({ confirm: z.literal('yes', { message: 'add ?confirm=yes to confirm this destructive action' }) });

// ----- Smart Group Meal Planner -----
const dietCounts = z
  .object({ veg: z.number().int().min(0).max(30), nonveg: z.number().int().min(0).max(30), vegan: z.number().int().min(0).max(30), jain: z.number().int().min(0).max(30), none: z.number().int().min(0).max(30) })
  .strict();
const shortText = (n) => z.string().trim().max(n).optional().default('');
export const groupMember = z
  .object({
    name: z.string().trim().max(40).optional(),
    diet: z.enum(['veg', 'nonveg', 'vegan', 'jain', 'none']).optional().default('none'),
    preferredFood: shortText(80),
    cuisine: shortText(40),
    spice: z.enum(['any', 'mild', 'medium', 'spicy']).optional().default('any'),
    avoid: shortText(120),
    allergies: shortText(120),
    maxContributionPaise: z.number().int().min(0).max(2_000_000).nullable().optional(),
  })
  .strict();
const groupCards = z.array(z.enum(['pizza_party', 'indian_meals', 'fast_food', 'chinese', 'biryani_party', 'south_indian', 'party_snacks', 'healthy', 'desserts', 'mixed', 'surprise'])).max(11).optional().default([]);
const groupCore = {
  size: z.number().int().min(2).max(30),
  diets: dietCounts,
  budgetPaise: z.number().int().min(10_000).max(2_000_000),
  maxEta: z.union([z.literal(20), z.literal(30), z.literal(40), z.literal(60)]).nullable().optional().default(40),
  optimizeFor: z.enum(['value', 'price', 'fastest', 'rating', 'satisfaction']).optional().default('value'),
  singlePlatformOnly: z.boolean().optional().default(false),
  includeDrinks: z.boolean().optional().default(false),
  cards: groupCards,
  location: locationBody,
};
export const groupPlanBody = z.object({ ...groupCore, members: z.array(groupMember).max(30).optional().default([]) }).strict();
const planItem = z.object({ restaurantId: z.string().trim().max(40), dishId: z.string().trim().max(20), quantity: z.number().int().min(1).max(50) }).strict();
export const groupEvaluateBody = z.object({ ...groupCore, members: z.array(groupMember).max(30).optional().default([]), items: z.array(planItem).min(1).max(40) }).strict();
export const groupSplitBody = z
  .object({
    method: z.enum(['equal', 'custom', 'item']),
    totalPaise: z.number().int().min(0).max(5_000_000),
    size: z.number().int().min(1).max(30),
    caps: z.array(z.number().int().min(0).max(2_000_000).nullable()).max(30).optional(),
    customAmounts: z.array(z.number().int().min(0).max(5_000_000)).max(30).optional(),
    lines: z.array(z.object({ amountPaise: z.number().int().min(0).max(5_000_000), assignees: z.array(z.number().int().min(0).max(29)).max(30) }).strict()).max(60).optional(),
  })
  .strict();
const sessionPrefs = z
  .object({ diets: dietCounts, cards: groupCards, maxEta: groupCore.maxEta, optimizeFor: groupCore.optimizeFor, singlePlatformOnly: groupCore.singlePlatformOnly, includeDrinks: groupCore.includeDrinks })
  .strict();
const sessionLocation = z.object({ locality: z.string().trim().max(80).optional(), pin: z.string().trim().regex(/^[1-9]\d{5}$/).optional(), lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional(), radiusKm: z.number().min(0.5).max(15).optional(), label: z.string().trim().max(120).optional() }).strict();
export const groupCreateBody = z
  .object({ name: z.string().trim().min(1).max(60).optional(), size: groupCore.size, budgetPaise: groupCore.budgetPaise, prefs: sessionPrefs, location: sessionLocation, ownerName: z.string().trim().max(40).optional(), ownerPrefs: groupMember.partial().optional() })
  .strict();
export const groupUpdateBody = z.object({ name: z.string().trim().min(1).max(60).optional(), size: groupCore.size.optional(), budgetPaise: groupCore.budgetPaise.optional(), prefs: sessionPrefs.partial().optional(), location: sessionLocation.optional() }).strict();
export const groupJoinBody = z.union([z.object({ token: z.string().regex(/^[\w-]{20,64}$/), name: z.string().trim().max(40).optional() }).strict(), z.object({ code: z.string().trim().regex(/^[A-Za-z0-9-]{6,12}$/), name: z.string().trim().max(40).optional() }).strict()]);
export const groupIdParam = z.object({ id: z.string().regex(/^[\w-]{16,32}$/) });
export const groupSubParam = z.object({ id: z.string().regex(/^[\w-]{16,32}$/), sub: z.string().regex(/^[\w-]{6,24}$/) });
export const groupFinalizeBody = z
  .object({
    items: z.array(planItem).min(1).max(40),
    split: z.object({ method: z.enum(['equal', 'custom', 'item']), amounts: z.array(z.number().int().min(0).max(5_000_000)).max(30).optional(), lines: groupSplitBody.shape.lines }).strict(),
  })
  .strict();

// ---------- Cook It Yourself ----------
const recipeLang = z.enum(['any', 'en', 'hi', 'mr']).optional().default('any');
const ingredientId = z.string().regex(/^[a-z_]{2,40}$/);
const priceMap = z.record(ingredientId, z.number().int().min(0).max(10_000_000)).refine((m) => Object.keys(m).length <= 80, 'Too many prices').optional();
export const recipeKeyParam = z.object({ key: z.string().regex(/^[a-z0-9-]{2,80}$/) }).strict();
export const recipesQuery = z
  .object({
    q: z.string().trim().max(80).optional().default(''),
    diet: z.enum(['veg', 'nonveg', 'egg', 'vegan', 'jain']).optional(),
    tag: z.enum(['breakfast', 'lunch', 'dinner', 'quick', 'street', 'desserts', 'beverages']).optional(),
    category: z.string().trim().max(40).optional(),
    lang: recipeLang,
    page: z.coerce.number().int().min(1).max(50).optional().default(1),
    limit: z.coerce.number().int().min(1).max(40).optional().default(12),
  })
  .strict();
export const recipeLangQuery = z.object({ lang: recipeLang }).strict();
const costFields = {
  servings: z.number().int().min(1).max(50).optional().default(2),
  prices: priceMap,
  have: z.array(ingredientId).max(80).optional().default([]),
  extraPaise: z.number().int().min(0).max(1_000_000).optional().default(0),
  includeEnergy: z.boolean().optional().default(true),
  energyPaisePerHour: z.number().int().min(0).max(100_000).optional(),
};
export const recipeCostBody = z.object(costFields).strict();
export const cookVsOrderBody = z.object({ ...costFields, location: z.object(location).strict().optional() }).strict();
export const kitchenBody = z
  .object({
    ingredients: z.array(z.string().trim().min(1).max(40)).max(40).optional().default([]),
    ingredientIds: z.array(ingredientId).max(80).optional().default([]),
    diet: z.enum(['any', 'veg', 'egg', 'vegan', 'jain']).optional().default('any'),
    maxTime: z.number().int().min(5).max(240).nullable().optional(),
    servings: z.number().int().min(1).max(30).optional().default(2),
    cuisine: z.string().trim().max(40).optional().default(''),
    budgetPaise: z.number().int().min(0).max(2_000_000).nullable().optional(),
    allergies: z.string().trim().max(200).optional().default(''),
    pantry: z.boolean().optional().default(true),
    lang: recipeLang,
  })
  .strict();

// ---------- Smart Bill Scanner ----------
const paise = z.number().int().min(0).max(100_000_000);
const billPlatform = z.enum(['swiggy', 'zomato', 'eatclub', 'eatsure', 'toing']);
const ocrCell = z.object({ text: z.string().max(300), score: z.number().min(0).max(1).optional() }).strict();
export const billParseBody = z
  .object({ rows: z.array(z.object({ text: z.string().max(600), score: z.number().min(0).max(1).optional(), cells: z.array(ocrCell).max(12).optional() }).strict()).max(250) })
  .strict();
export const billItem = z.object({ name: z.string().trim().min(1).max(80), quantity: z.number().int().min(1).max(50), linePaise: paise.nullable().optional() }).strict();
export const confirmedBill = z
  .object({
    platformId: billPlatform.nullable().optional(),
    restaurantName: z.string().trim().max(80).nullable().optional(),
    items: z.array(billItem).min(1).max(30),
    subtotalPaise: paise.nullable().optional(),
    deliveryPaise: paise.nullable().optional(),
    platformFeePaise: paise.nullable().optional(),
    packagingPaise: paise.nullable().optional(),
    taxPaise: paise.nullable().optional(),
    otherPaise: paise.nullable().optional(),
    discountPaise: paise.nullable().optional(),
    finalPaise: paise.nullable().optional(),
  })
  .strict();
export const billCompareBody = z.object({ bill: confirmedBill, confirmed: z.literal(true), location: z.object(location).strict().optional() }).strict();
export const billValidateBody = z.object({ bill: confirmedBill.extend({ items: z.array(billItem).max(30) }) }).strict();
export const billScanSave = z
  .object({
    source: z.enum(['ocr', 'manual']),
    platformId: billPlatform.nullable().optional(),
    restaurantName: z.string().trim().max(80).nullable().optional(),
    items: z.array(billItem).min(1).max(30),
    subtotalPaise: paise.nullable().optional(),
    additionalPaise: paise.nullable().optional(),
    discountPaise: paise.nullable().optional(),
    finalPaise: paise.nullable().optional(),
    charges: z.object({ deliveryPaise: paise.nullable().optional(), platformFeePaise: paise.nullable().optional(), packagingPaise: paise.nullable().optional(), taxPaise: paise.nullable().optional(), otherPaise: paise.nullable().optional() }).strict().optional(),
    best: z.object({ platformId: billPlatform.nullable().optional(), restaurantName: z.string().max(80).nullable().optional(), finalPaise: paise.nullable().optional(), matchType: z.enum(['exact', 'similar']).nullable().optional() }).strict().nullable().optional(),
    savingsPaise: paise.nullable().optional(),
    savingsPct: z.number().min(0).max(100).nullable().optional(),
    healthScore: z.number().int().min(0).max(100).nullable().optional(),
    healthLabel: z.string().max(40).nullable().optional(),
  })
  .strict();

// Admin: India dataset tools
export const dishIdParam = z.object({ dishId: z.string().trim().regex(/^[A-Za-z0-9-]{2,40}$/) });
export const restaurantIdParam = z.object({ restaurantId: z.string().trim().regex(/^[A-Za-z0-9-]{2,60}$/) });
export const datasetDish = z
  .object({
    canonicalName: z.string().trim().min(2).max(120),
    category: z.string().trim().min(2).max(40),
    section: z.string().trim().max(40),
    cuisine: z.string().trim().min(2).max(60),
    foodType: z.enum(['veg', 'non-veg', 'egg', 'vegan']),
    description: z.string().trim().max(500),
    ingredients: z.string().trim().max(500),
    isVegan: z.boolean().nullable(),
    isJain: z.boolean().nullable(),
    spiceLevel: z.number().int().min(0).max(3),
    allergens: z.array(z.string().trim().max(30)).max(15),
    aliases: z.array(z.object({ lang: z.string().trim().max(12), text: z.string().trim().min(1).max(120), source: z.string().trim().max(40).default('admin') })).max(60),
    regionalStates: z.array(z.string().regex(/^[A-Z]{2}$/)).max(36),
    confidence: z.enum(['low', 'medium', 'high', 'admin-verified']),
  })
  .partial()
  .strict();
export const statusBody = z.object({ disabled: z.boolean().optional(), verified: z.boolean().optional() }).strict();
export const datasetExportQuery = z.object({ collection: z.enum(['dishes', 'restaurants', 'menulistings', 'cities']), format: z.enum(['csv', 'json']).optional(), limit: z.coerce.number().int().min(1).max(200000).optional() });
