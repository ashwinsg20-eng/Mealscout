import mongoose from 'mongoose';

const { Schema, model } = mongoose;

// YouTube recipe-video cache: one row per (dish, language). `source` says where it came from:
// 'api' (YouTube Data API v3 search + ranking), 'curated' (manually verified list, checked via
// YouTube oEmbed) or 'none' (negative cache: nothing suitable found, so the UI uses the labelled
// search-results fallback). Video ids, titles, channels and statistics are only ever copied from
// YouTube responses, never invented.
const recipeVideoSchema = new Schema(
  {
    dishKey: { type: String, required: true, maxlength: 80 },
    lang: { type: String, enum: ['any', 'en', 'hi', 'mr'], required: true },
    status: { type: String, enum: ['ok', 'none', 'unavailable'], required: true },
    source: { type: String, enum: ['api', 'curated', 'none'], required: true },
    videoId: { type: String, match: /^[\w-]{11}$/ },
    title: { type: String, maxlength: 300 },
    channelTitle: { type: String, maxlength: 200 },
    thumbnailUrl: { type: String, maxlength: 400 },
    durationSec: Number,
    viewCount: Number,
    likeCount: Number,
    commentCount: Number,
    detectedLang: String,
    score: Number,
    scoreParts: { type: Schema.Types.Mixed },
    query: { type: String, maxlength: 200 },
    verifiedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);
recipeVideoSchema.index({ dishKey: 1, lang: 1 }, { unique: true });
export const RecipeVideo = model('RecipeVideo', recipeVideoSchema);
