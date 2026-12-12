// Smart Group Meal Planner: shared group sessions (members, preferences, suggestions, votes,
// finalised plan and bill split). Invite token and join code are stored only as SHA-256 hashes.
import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const DIETS = ['veg', 'nonveg', 'vegan', 'jain', 'none'];

const memberSchema = new Schema(
  {
    memberId: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    name: { type: String, required: true, trim: true, maxlength: 40 },
    role: { type: String, enum: ['owner', 'member'], default: 'member' },
    diet: { type: String, enum: DIETS, default: 'none' },
    preferredFood: { type: String, maxlength: 80, default: '' },
    cuisine: { type: String, maxlength: 40, default: '' },
    spice: { type: String, enum: ['any', 'mild', 'medium', 'spicy'], default: 'any' },
    avoid: { type: String, maxlength: 120, default: '' },
    allergies: { type: String, maxlength: 120, default: '' }, // visible only to the member themself
    maxContributionPaise: { type: Number, min: 0, max: 2_000_000, default: null }, // private as well
    joinedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const suggestionSchema = new Schema(
  {
    suggestionId: { type: String, required: true },
    dishId: { type: String, required: true, maxlength: 20 },
    name: { type: String, maxlength: 120 },
    byMemberId: { type: String, required: true },
    voterIds: { type: [String], default: [] }, // memberIds; one vote per member per suggestion
    removed: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const groupSessionSchema = new Schema(
  {
    sessionId: { type: String, required: true, unique: true }, // 128-bit random, base64url
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, trim: true, maxlength: 60, default: 'Group meal' },
    status: { type: String, enum: ['open', 'finalized', 'closed'], default: 'open', index: true },
    size: { type: Number, min: 2, max: 30, required: true },
    budgetPaise: { type: Number, min: 10_000, max: 2_000_000, required: true },
    prefs: {
      diets: { veg: { type: Number, default: 0 }, nonveg: { type: Number, default: 0 }, vegan: { type: Number, default: 0 }, jain: { type: Number, default: 0 }, none: { type: Number, default: 0 } },
      cards: { type: [String], default: [] },
      maxEta: { type: Number, default: 40 },
      optimizeFor: { type: String, default: 'value' },
      singlePlatformOnly: { type: Boolean, default: false },
      includeDrinks: { type: Boolean, default: false },
    },
    location: { locality: String, pin: String, lat: Number, lng: Number, label: String },
    inviteTokenHash: { type: String, required: true, unique: true },
    joinCodeHash: { type: String, required: true, unique: true },
    members: { type: [memberSchema], default: [] },
    suggestions: { type: [suggestionSchema], default: [] },
    finalPlan: { type: Schema.Types.Mixed, default: null },
    split: { type: Schema.Types.Mixed, default: null }, // { method, totalPaise, allocations: [{memberId, name, amountPaise, paid}] }
    finalizedAt: Date,
    closedAt: Date,
  },
  { timestamps: true },
);
groupSessionSchema.index({ 'members.userId': 1 });

export const GroupSession = model('GroupSession', groupSessionSchema);
export const GROUP_LIMITS = { maxMembers: 30, maxSuggestions: 60, maxVotesPerMember: 3 };
