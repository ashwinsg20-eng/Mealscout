import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const owner = { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true };

const favoriteSchema = new Schema(
  {
    userId: owner,
    type: { type: String, enum: ['dish', 'restaurant', 'comparison', 'recipe'], required: true },
    refId: { type: String, required: true, maxlength: 100 },
    label: { type: String, maxlength: 120 },
    meta: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true },
);
favoriteSchema.index({ userId: 1, type: 1, refId: 1 }, { unique: true });
export const Favorite = model('Favorite', favoriteSchema);

const searchHistorySchema = new Schema(
  {
    userId: owner,
    kind: { type: String, enum: ['search', 'comparison', 'cart', 'assistant'], default: 'search' },
    query: { type: String, maxlength: 200 },
    dishId: String,
    locality: String,
    resultCount: Number,
    bestFinalPaise: Number,
    potentialSavingsPaise: Number,
  },
  { timestamps: true },
);
export const SearchHistory = model('SearchHistory', searchHistorySchema);

// Anonymous aggregate of searches for admin analytics (no user id stored)
const searchStatSchema = new Schema({
  term: { type: String, index: true },
  day: { type: String, index: true },
  count: { type: Number, default: 0 },
});
searchStatSchema.index({ term: 1, day: 1 }, { unique: true });
export const SearchStat = model('SearchStat', searchStatSchema);

const alertSchema = new Schema(
  {
    userId: owner,
    menuListingId: { type: Schema.Types.ObjectId, ref: 'MenuListing', required: true },
    label: { type: String, maxlength: 160 },
    targetPricePaise: { type: Number, required: true, min: 0 },
    channel: { type: String, enum: ['in_app', 'email'], default: 'in_app' },
    status: { type: String, enum: ['active', 'paused', 'triggered'], default: 'active' },
    lastTriggeredAt: Date,
    lastNotifiedPricePaise: Number,
  },
  { timestamps: true },
);
alertSchema.index({ menuListingId: 1, status: 1 });
export const Alert = model('Alert', alertSchema);

const notificationSchema = new Schema(
  {
    userId: owner,
    type: { type: String, enum: ['price_alert', 'budget', 'system', 'security'], default: 'system' },
    title: { type: String, maxlength: 140 },
    body: { type: String, maxlength: 600 },
    link: String,
    readAt: { type: Date, default: null },
    dedupeKey: { type: String, index: true },
  },
  { timestamps: true },
);
export const Notification = model('Notification', notificationSchema);

// Meal Lens: ACTUAL expenses (manual / receipt / CSV) - distinct from comparisons
const expenseSchema = new Schema(
  {
    userId: owner,
    orderedAt: { type: Date, required: true, index: true },
    platformId: { type: String, default: 'other' },
    restaurantName: { type: String, maxlength: 120 },
    items: [{ name: { type: String, maxlength: 120 }, quantity: { type: Number, default: 1 } }],
    itemTotalPaise: { type: Number, default: 0 },
    feesPaise: { type: Number, default: 0 },
    taxPaise: { type: Number, default: 0 },
    discountPaise: { type: Number, default: 0 },
    totalPaise: { type: Number, required: true, min: 0 },
    source: { type: String, enum: ['manual', 'receipt', 'csv_import'], default: 'manual' },
    notes: { type: String, maxlength: 300 },
  },
  { timestamps: true },
);
export const Expense = model('Expense', expenseSchema);

const budgetSchema = new Schema(
  {
    userId: { ...owner, unique: true },
    monthlyLimitPaise: { type: Number, default: null },
    warnAtPct: { type: Number, default: 80 },
  },
  { timestamps: true },
);
export const Budget = model('Budget', budgetSchema);

const feedbackSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    kind: { type: String, enum: ['accuracy', 'bug', 'idea', 'other'], default: 'other' },
    message: { type: String, required: true, maxlength: 1000 },
    context: { type: Schema.Types.Mixed },
  },
  { timestamps: true },
);
export const Feedback = model('Feedback', feedbackSchema);
