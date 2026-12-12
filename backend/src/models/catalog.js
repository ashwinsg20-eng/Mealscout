import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const DATA_TYPES = ['live', 'licensed', 'curated', 'user_provided', 'simulated'];
// Provenance for records imported by scripts/dataset (India dataset). All optional, so older records stay valid.
const datasetFields = {
  isSynthetic: { type: Boolean, default: undefined },
  datasetTag: { type: String, index: true },
  disabled: { type: Boolean, default: undefined },
};
const point = {
  type: { type: String, enum: ['Point'], default: 'Point' },
  coordinates: { type: [Number], required: true }, // [lng, lat]
};

const platformSchema = new Schema(
  {
    platformId: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    url: String,
    logoUrl: String,
    integrationType: { type: String, default: 'demo' }, // demo | curated | partner
    supportedModes: [String],
    capabilities: { type: [String], default: ['menu', 'prices', 'fees', 'coupons', 'ratings', 'eta_estimate'] },
    coverage: { type: [String], default: [] },
    status: { type: String, enum: ['operational', 'degraded', 'down', 'blocked'], default: 'operational' },
    notes: String,
    dataSource: String,
    lastSyncAt: Date,
  },
  { timestamps: true },
);
export const Platform = model('Platform', platformSchema);

const chargeRuleSchema = new Schema(
  {
    platformId: { type: String, required: true, index: true },
    city: { type: String, default: '*' },
    deliveryBasePaise: { type: Number, default: null },
    deliveryPerKmPaise: { type: Number, default: null },
    freeDeliveryAbovePaise: { type: Number, default: null },
    platformFeePaise: { type: Number, default: null },
    smallOrderFeePaise: { type: Number, default: null },
    smallOrderThresholdPaise: { type: Number, default: null },
    otherChargesPaise: { type: Number, default: 0 },
    taxRatePct: { type: Number, default: null },
    pricesIncludeTax: { type: Boolean, default: false },
    maxServiceKm: { type: Number, default: null },
    membershipName: String,
    conditions: String,
    dataType: { type: String, enum: DATA_TYPES, required: true },
    observedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);
chargeRuleSchema.index({ platformId: 1, city: 1 }, { unique: true });
export const ChargeRule = model('ChargeRule', chargeRuleSchema);

const localitySchema = new Schema({
  locality: { type: String, required: true },
  city: { type: String, required: true },
  pinCode: { type: String, index: true },
  location: point,
  approximate: { type: Boolean, default: true },
  // India dataset (GeoNames, CC BY 4.0). Optional: the original demo localities do not carry them.
  localityId: { type: String },
  officeName: String,
  cityId: { type: String, index: true },
  cityKind: String,
  subdistrict: String,
  district: String,
  districtId: String,
  state: String,
  stateId: { type: String, index: true },
  coordinateQuality: String, // matched | gazetteer-name-match | estimated (PIN-level estimate, may be far off)
  source: String,
  dataType: { type: String, enum: DATA_TYPES },
  datasetTag: { type: String, index: true },
  nameLower: { type: String, index: true },
});
localitySchema.pre('save', function setNameLower(next) {
  if (this.locality && !this.nameLower) this.nameLower = this.locality.toLowerCase();
  next();
});
localitySchema.index({ location: '2dsphere' });
// A locality name can repeat inside a city with different PIN codes (India Post offices), so PIN is part of the key.
localitySchema.index({ locality: 1, city: 1, pinCode: 1 }, { unique: true });
export const Locality = model('Locality', localitySchema);

const restaurantSchema = new Schema(
  {
    restaurantId: { type: String, required: true, unique: true },
    name: { type: String, required: true, index: true },
    outletName: String,
    normalizedName: { type: String, index: true },
    cuisines: [String],
    categories: [String],
    foodType: { type: String, enum: ['veg', 'mixed', 'non-veg'], default: 'mixed' },
    address: String,
    locality: { type: String, index: true },
    city: String,
    pinCode: String,
    location: point,
    imageUrl: String,
    prepMinutes: { type: Number, default: 15 },
    available: { type: Boolean, default: true },
    dataType: { type: String, enum: DATA_TYPES, required: true },
    // India dataset fields (optional)
    localityId: String,
    cityId: { type: String, index: true },
    district: String,
    state: String,
    stateId: { type: String, index: true },
    cityTier: String,
    archetype: String,
    priceLevel: Number,
    openingHours: String,
    coordinateBasis: String,
    localityCoordinateQuality: String,
    verificationStatus: { type: String, enum: ['verified', 'unverified', 'synthetic'], default: undefined },
    datasetMode: String,
    source: String,
    ...datasetFields,
  },
  { timestamps: true },
);
restaurantSchema.index({ location: '2dsphere' });
export const Restaurant = model('Restaurant', restaurantSchema);

const platformListingSchema = new Schema(
  {
    restaurantId: { type: String, required: true, index: true },
    platformId: { type: String, required: true, index: true },
    externalId: String,
    externalName: String,
    rating: { type: Number, min: 0, max: 5, default: null },
    totalReviews: { type: Number, default: null },
    avgPrepMinutes: { type: Number, default: null },
    serviceable: { type: Boolean, default: null }, // null = unknown, only set by an authorised source
    orderUrl: String,
    dataType: { type: String, enum: DATA_TYPES, required: true },
    source: String,
    collectedAt: Date,
    ...datasetFields,
  },
  { timestamps: true },
);
platformListingSchema.index({ restaurantId: 1, platformId: 1 }, { unique: true });
export const PlatformListing = model('PlatformListing', platformListingSchema);

const dishSchema = new Schema(
  {
    dishId: { type: String, required: true, unique: true },
    canonicalName: { type: String, required: true },
    normalizedName: { type: String, index: true },
    description: String,
    ingredients: String,
    category: { type: String, index: true },
    cuisine: String,
    foodType: { type: String, enum: ['veg', 'non-veg', 'egg', 'vegan'], required: true },
    portionSize: { type: String, default: 'regular' },
    isCombo: { type: Boolean, default: false },
    imageUrl: String,
    embeddingModel: String, // embeddings live in the AI service cache; version recorded here
    // India dish master (scripts/dataset/build_dishes.py). Optional; estimates are labelled as such.
    aliases: { type: [{ _id: false, lang: String, text: String, source: String }], default: undefined },
    aliasText: String, // flattened aliases for search
    cuisineId: { type: String, index: true },
    subCuisine: String,
    section: { type: String, index: true },
    categories: { type: [String], default: undefined, index: true },
    mainProtein: String,
    isVegan: { type: Boolean, default: undefined },
    isJain: { type: Boolean, default: undefined }, // null = unknown (recipes vary)
    dietBasis: String,
    dietConfidence: String,
    spiceLevel: Number,
    spiceLabel: String,
    servingSizes: { type: [String], default: undefined },
    preparationStyle: String,
    nutrition: { type: Schema.Types.Mixed, default: undefined }, // { calories, proteinG, carbsG, fatG, basis, confidence, note }
    allergens: { type: [String], default: undefined },
    allergenBasis: String,
    seasonality: String,
    regionalStates: { type: [String], default: undefined },
    restrictedToStates: { type: [String], default: undefined },
    image: { type: Schema.Types.Mixed, default: undefined },
    recipeRef: String,
    referencePriceRange: { type: [Number], default: undefined },
    origin: String,
    family: String,
    legacyDishIds: { type: [String], default: undefined },
    source: String,
    confidence: String,
    verifiedAt: Date,
    dataType: { type: String, enum: DATA_TYPES },
    ...datasetFields,
  },
  { timestamps: true },
);
dishSchema.index({ canonicalName: 'text', description: 'text', category: 'text', cuisine: 'text' });
export const Dish = model('Dish', dishSchema);

const menuListingSchema = new Schema(
  {
    recordId: { type: String, required: true, unique: true },
    restaurantId: { type: String, required: true, index: true },
    dishId: { type: String, required: true, index: true },
    platformId: { type: String, required: true, index: true },
    externalDishId: String,
    externalName: String,
    normalizedName: String,
    pricePaise: { type: Number, required: true, min: 0 },
    packagingPaise: { type: Number, default: null },
    portionSize: String,
    quantity: { type: Number, default: 1 },
    available: { type: Boolean, default: true },
    orderUrl: String,
    imageUrl: String,
    pricingConditions: String,
    dataType: { type: String, enum: DATA_TYPES, required: true },
    source: String,
    collectedAt: { type: Date, required: true },
    // verified feeds (scripts/dataset/import_feed.py): price before the platform's own markdown, per-item rating,
    // free-text offer note from the source, provenance and the dish-match score. All null for synthetic data.
    originalPricePaise: { type: Number, default: undefined, min: 0 },
    itemRating: { type: Number, default: undefined, min: 0, max: 5 },
    offerNote: { type: String, default: undefined },
    sourceUrl: { type: String, default: undefined },
    verificationStatus: { type: String, enum: ['verified', 'unverified', 'synthetic'], default: undefined },
    matchScore: { type: Number, default: undefined },
    // set by dataset maintenance when a real (non-simulated) price is older than the staleness limit
    staleSince: { type: Date, default: undefined },
    ...datasetFields,
  },
  { timestamps: true },
);
menuListingSchema.index({ dishId: 1, restaurantId: 1, platformId: 1 });
export const MenuListing = model('MenuListing', menuListingSchema);

const couponSchema = new Schema(
  {
    code: { type: String, required: true, uppercase: true, trim: true, maxlength: 40 },
    platformId: { type: String, required: true, index: true },
    // bogo: cheapest of each pair free; combo: flat value off when minItems items are ordered together;
    // cashback: `value` % (capped by maxDiscountPaise) credited AFTER the order - never deducted from the payable amount
    discountType: { type: String, enum: ['percentage', 'flat', 'free_delivery', 'bogo', 'combo', 'cashback'], required: true },
    minItems: { type: Number, default: null },
    campaign: String, // e.g. festival name
    offerKind: String, // festival | payment-method | membership | restaurant-specific | first-order | platform
    value: { type: Number, required: true, min: 0 }, // % for percentage, paise for flat
    minOrderPaise: { type: Number, default: 0 },
    maxDiscountPaise: { type: Number, default: null },
    eligibleRestaurantIds: { type: [String], default: [] },
    firstOrderOnly: { type: Boolean, default: false },
    membershipRequired: { type: Boolean, default: false },
    paymentMethod: { type: String, default: null },
    stackable: { type: Boolean, default: false },
    description: { type: String, maxlength: 200 },
    startsAt: Date,
    expiresAt: { type: Date, index: true },
    // expired: set by dataset maintenance once expiresAt has passed (never shown as an active offer)
    status: { type: String, enum: ['active', 'paused', 'retired', 'expired'], default: 'active' },
    verificationStatus: { type: String, enum: ['verified', 'unverified', 'simulated'], default: 'unverified' },
    dataType: { type: String, enum: DATA_TYPES, required: true },
    source: String,
    ...datasetFields,
  },
  { timestamps: true },
);
couponSchema.index({ platformId: 1, code: 1 }, { unique: true });
export const Coupon = model('Coupon', couponSchema);

const priceObservationSchema = new Schema(
  {
    menuListingId: { type: Schema.Types.ObjectId, ref: 'MenuListing', index: true },
    recordId: { type: String, index: true },
    platformId: { type: String, index: true },
    restaurantId: String,
    dishId: { type: String, index: true },
    basePricePaise: { type: Number, required: true },
    packagingPaise: { type: Number, default: null },
    conditions: String,
    dataType: { type: String, enum: DATA_TYPES, required: true },
    source: String,
    observedAt: { type: Date, required: true, index: true },
  },
  { timestamps: true },
);
priceObservationSchema.index({ menuListingId: 1, observedAt: -1 });
export const PriceObservation = model('PriceObservation', priceObservationSchema);

// ---- India geography (GeoNames, CC BY 4.0) and dataset import log ----
const geoStateSchema = new Schema({
  stateId: { type: String, required: true, unique: true }, // ISO 3166-2:IN code without the IN- prefix
  name: { type: String, required: true },
  kind: { type: String, enum: ['state', 'ut'] },
  localities: Number,
  cities: Number,
  districts: Number,
  source: String,
});
export const GeoState = model('GeoState', geoStateSchema);

const geoDistrictSchema = new Schema({
  districtId: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  stateId: { type: String, index: true },
  state: String,
});
export const GeoDistrict = model('GeoDistrict', geoDistrictSchema);

const geoCitySchema = new Schema({
  cityId: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  nameLower: { type: String, index: true },
  alternateNames: { type: [String], default: undefined },
  stateId: { type: String, index: true },
  state: String,
  districtId: String,
  district: String,
  location: point,
  population: Number,
  tier: String, // MealScout population tier (metro >= 4M, tier1 >= 1M, tier2 >= 100k, tier3 >= 20k, town)
  radiusKm: Number, // suggested default search radius for the tier
  localities: Number,
  restaurants: { type: Number, default: 0 }, // filled by the seeder: outlets in the database for this city
  source: String,
});
geoCitySchema.index({ location: '2dsphere' });
geoCitySchema.index({ stateId: 1, population: -1 });
export const GeoCity = model('GeoCity', geoCitySchema);

const datasetImportSchema = new Schema(
  {
    datasetTag: { type: String, required: true, index: true },
    step: { type: String, required: true },
    mode: String,
    checksum: String,
    status: { type: String, enum: ['running', 'done', 'failed'], default: 'running' },
    counts: { type: Schema.Types.Mixed, default: {} },
    error: String,
    startedAt: Date,
    finishedAt: Date,
  },
  { timestamps: true },
);
export const DatasetImport = model('DatasetImport', datasetImportSchema);
