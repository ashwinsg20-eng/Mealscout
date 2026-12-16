import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const preferencesSchema = new Schema(
  {
    cuisines: { type: [String], default: [] },
    diet: { type: String, enum: ['any', 'veg', 'non-veg', 'egg', 'vegan', 'jain'], default: 'any' },
    favoritePlatforms: { type: [String], default: [] },
    budgetPerMealPaise: { type: Number, default: null },
    maxEtaMinutes: { type: Number, default: null },
    rankingWeights: {
      price: { type: Number, default: 0.5 },
      rating: { type: Number, default: 0.25 },
      delivery: { type: Number, default: 0.25 },
    },
    memberships: { type: [String], default: [] }, // platformIds where the user has a membership
    firstOrderPlatforms: { type: [String], default: [] }, // platforms where the user has NOT ordered yet
    paymentMethod: { type: String, default: null },
    personalization: { type: Boolean, default: true },
    saveHistory: { type: Boolean, default: true },
    notifications: {
      inApp: { type: Boolean, default: true },
      email: { type: Boolean, default: false },
    },
  },
  { _id: false },
);

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    passwordHash: { type: String, default: null, select: false },
    provider: { type: String, enum: ['local', 'google'], default: 'local' },
    // no default: a sparse unique index still indexes explicit nulls, so a null default
    // made every second local (non-Google) sign-up fail with a duplicate-key error
    googleSub: { type: String, index: { unique: true, sparse: true } },
    emailVerified: { type: Boolean, default: false },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    status: { type: String, enum: ['active', 'suspended'], default: 'active' },
    twoFactor: {
      enabled: { type: Boolean, default: false },
      secretEnc: { type: String, default: null, select: false },
      pendingSecretEnc: { type: String, default: null, select: false },
    },
    preferences: { type: preferencesSchema, default: () => ({}) },
    failedLogins: { type: Number, default: 0, select: false },
    lockedUntil: { type: Date, default: null, select: false },
    lastLoginAt: Date,
  },
  { timestamps: true },
);

userSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    id: this._id.toString(),
    name: this.name,
    email: this.email,
    provider: this.provider,
    emailVerified: this.emailVerified,
    role: this.role,
    status: this.status,
    twoFactorEnabled: Boolean(this.twoFactor?.enabled),
    preferences: this.preferences,
    createdAt: this.createdAt,
  };
};

export const User = model('User', userSchema);

// Refresh-token sessions (only SHA-256 hashes are stored)
const sessionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    familyId: { type: String, required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    previousHashes: { type: [String], default: [], index: true },
    expiresAt: { type: Date, required: true },
    remember: { type: Boolean, default: false },
    revokedAt: { type: Date, default: null },
    revokedReason: { type: String, default: null },
    userAgent: { type: String, maxlength: 300 },
    ip: { type: String, maxlength: 64 },
    lastUsedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const Session = model('Session', sessionSchema);

// Single-use email verification / password reset tokens (hashed)
const authTokenSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    purpose: { type: String, enum: ['verify_email', 'reset_password'], required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    browserHash: { type: String, default: null }, // verify_email: the browser that asked for the link
  },
  { timestamps: true },
);
authTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const AuthToken = model('AuthToken', authTokenSchema);

const savedLocationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    label: { type: String, required: true, maxlength: 40 },
    city: String,
    locality: String,
    pinCode: String,
    address: { type: String, maxlength: 200 },
    location: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], required: true }, // [lng, lat]
    },
    isDefault: { type: Boolean, default: false },
  },
  { timestamps: true },
);
export const SavedLocation = model('SavedLocation', savedLocationSchema);
