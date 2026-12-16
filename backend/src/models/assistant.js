// AI assistant conversations. A conversation belongs to exactly one owner: a signed-in user ("u:<id>") or an
// anonymous browser ("g:<sha256 of an httpOnly random cookie>"). Every query is scoped by ownerKey, so one owner
// can never read, continue or delete another owner's chat.
import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const displaySchema = new Schema(
  {
    role: { type: String, enum: ['user', 'assistant'], required: true },
    text: { type: String, maxlength: 20000 },
    cards: { type: [Schema.Types.Mixed], default: undefined }, // food / recipe cards built from tool results
    at: { type: Date, default: Date.now },
  },
  { _id: true },
);

const conversationSchema = new Schema(
  {
    ownerKey: { type: String, required: true, index: true },
    title: { type: String, maxlength: 80, default: 'New chat' },
    turns: { type: Number, default: 0 }, // user messages so far
    // The model-facing transcript (Gemini contents), append-only so replies stay consistent with
    // what the model already saw. Kept server-side; the browser only ever receives `display`.
    api: { type: [Schema.Types.Mixed], default: [] },
    display: { type: [displaySchema], default: [] },
    model: String,
  },
  { timestamps: true },
);
conversationSchema.index({ ownerKey: 1, updatedAt: -1 });
// Abandoned chats are removed after 90 days without activity.
conversationSchema.index({ updatedAt: 1 }, { expireAfterSeconds: 90 * 24 * 3600 });

// Messages per owner per UTC day: a cost guard on top of the per-IP rate limit.
const usageSchema = new Schema({
  ownerKey: { type: String, required: true },
  day: { type: String, required: true }, // YYYY-MM-DD
  count: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now, expires: 3 * 24 * 3600 },
});
usageSchema.index({ ownerKey: 1, day: 1 }, { unique: true });

export const AssistantConversation = model('AssistantConversation', conversationSchema);
export const AssistantUsage = model('AssistantUsage', usageSchema);
