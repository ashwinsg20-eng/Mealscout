// AI assistant HTTP layer: conversation ownership, quotas, and the Server-Sent Events stream for /assistant/chat.
//
// Ownership: a signed-in user owns "u:<userId>"; a guest owns "g:<sha256(ms_gid cookie)>", where ms_gid is a
// random httpOnly cookie the browser cannot read. Every query is filtered by ownerKey, so nobody can list,
// read, continue or delete a conversation that is not theirs (a foreign id simply 404s).
import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { AssistantConversation, AssistantUsage } from '../models/assistant.js';
import { runTurn, assistantAvailable, AssistantError, quotaDay, resetText } from '../services/assistant/engine.js';
import { ApiError, notFound } from '../utils/http.js';

const GUEST_COOKIE = 'ms_gid';
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const busy = new Set(); // conversations with a turn in flight (per process)

function ownerKey(req, res, { create = false } = {}) {
  if (req.user) return `u:${req.user._id}`;
  let gid = req.cookies?.[GUEST_COOKIE];
  if (typeof gid !== 'string' || !/^[\w-]{32,64}$/.test(gid)) {
    if (!create) return null;
    gid = crypto.randomBytes(32).toString('base64url');
    res.cookie(GUEST_COOKIE, gid, { httpOnly: true, secure: env.isProd, sameSite: 'lax', path: '/', maxAge: 90 * 24 * 3600 * 1000 });
  }
  return `g:${sha256(gid)}`;
}

const summary = (c) => ({ id: String(c._id), title: c.title, turns: c.turns, updatedAt: c.updatedAt, createdAt: c.createdAt });
const displayView = (m) => ({ id: String(m._id), role: m.role, text: m.text, cards: m.cards || [], at: m.at });

export async function status(_req, res) {
  res.json({ available: assistantAvailable(), model: assistantAvailable() ? env.ASSISTANT_MODEL : null, maxMessageLength: 2000 });
}

export async function listConversations(req, res) {
  const owner = ownerKey(req, res);
  if (!owner) return res.json({ conversations: [] });
  const rows = await AssistantConversation.find({ ownerKey: owner }).sort({ updatedAt: -1 }).limit(50).select('title turns updatedAt createdAt').lean();
  res.json({ conversations: rows.map(summary) });
}

async function ownConversation(req, res, id) {
  const owner = ownerKey(req, res);
  const c = owner ? await AssistantConversation.findOne({ _id: id, ownerKey: owner }) : null;
  if (!c) throw notFound('Conversation not found');
  return c;
}

export async function getConversation(req, res) {
  const c = await ownConversation(req, res, req.params.id);
  res.json({ conversation: { ...summary(c), messages: c.display.map(displayView) } });
}

export async function deleteConversation(req, res) {
  const c = await ownConversation(req, res, req.params.id);
  await AssistantConversation.deleteOne({ _id: c._id, ownerKey: c.ownerKey });
  res.json({ ok: true });
}

export async function clearConversations(req, res) {
  const owner = ownerKey(req, res);
  const r = owner ? await AssistantConversation.deleteMany({ ownerKey: owner }) : { deletedCount: 0 };
  res.json({ ok: true, deleted: r.deletedCount });
}

const titleFrom = (text) => {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > 60 ? `${t.slice(0, 57).trimEnd()}…` : t || 'New chat';
};

export async function chat(req, res) {
  if (!assistantAvailable()) throw new ApiError(503, 'The AI assistant is not configured on this server yet.', 'AI_UNAVAILABLE');
  const owner = ownerKey(req, res, { create: true });
  const { message, conversationId, location } = req.body;

  let convo;
  if (conversationId) {
    convo = await AssistantConversation.findOne({ _id: conversationId, ownerKey: owner });
    if (!convo) throw notFound('Conversation not found');
    if (convo.turns >= env.ASSISTANT_MAX_TURNS) throw new ApiError(409, 'This chat is full. Start a new chat to keep going.', 'CHAT_FULL');
  }
  const lockKey = conversationId ? `${owner}:${conversationId}` : null;
  if (lockKey && busy.has(lockKey)) throw new ApiError(409, 'Still answering your previous message.', 'CHAT_BUSY');

  // Daily cost guard per owner (on top of the per-IP rate limit on this route).
  const day = quotaDay();
  const use = await AssistantUsage.findOneAndUpdate({ ownerKey: owner, day }, { $inc: { count: 1 } }, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true });
  if (use.count > env.ASSISTANT_DAILY_MESSAGES) throw new ApiError(429, `You've reached your message limit for today. It resets around ${resetText()}.`, 'AI_DAILY_LIMIT');

  if (lockKey) busy.add(lockKey);
  res.status(200).set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders?.();
  const send = (event, data) => {
    if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  const abort = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) abort.abort();
  });
  const ping = setInterval(() => !res.writableEnded && res.write(': ping\n\n'), 15000);

  try {
    send('meta', { conversationId: conversationId || null });
    const result = await runTurn({
      history: convo?.api || [],
      message,
      ctx: { location: location || null, user: req.user || null },
      emit: send,
      signal: abort.signal,
    });
    // Sizes only, never message content: enough to watch the free quota.
    if (!env.isTest) console.log(`assistant: ${result.model}, ${result.usage.requests} request(s), ${result.usage.input} in / ${result.usage.output} out tokens`);
    const now = new Date();
    const userDisplay = { role: 'user', text: message, at: now };
    const botDisplay = { role: 'assistant', text: result.text, cards: result.cards.length ? result.cards : undefined, at: new Date() };
    let saved;
    if (convo) {
      saved = await AssistantConversation.findOneAndUpdate(
        { _id: convo._id, ownerKey: owner, turns: convo.turns }, // turns guard: never interleave two turns
        { $push: { api: { $each: result.newMessages }, display: { $each: [userDisplay, botDisplay] } }, $inc: { turns: 1 }, $set: { model: result.model } },
        { returnDocument: 'after' },
      );
      if (!saved) throw new AssistantError('CHAT_CONFLICT', 'This chat changed in another tab. Reload it and try again.', { status: 409, retryable: false });
    } else {
      saved = await AssistantConversation.create({ ownerKey: owner, title: titleFrom(message), turns: 1, api: result.newMessages, display: [userDisplay, botDisplay], model: result.model });
    }
    const last = saved.display[saved.display.length - 1];
    send('done', { conversationId: String(saved._id), title: saved.title, message: displayView(last) });
  } catch (e) {
    const err = e instanceof AssistantError ? e : new AssistantError('AI_ERROR', 'The AI assistant ran into a problem. Please try again.');
    if (!(e instanceof AssistantError)) console.error('assistant chat failed:', e?.message);
    // A failed turn is not saved and does not count against the daily limit.
    await AssistantUsage.updateOne({ ownerKey: owner, day }, { $inc: { count: -1 } }).catch(() => {});
    if (err.code !== 'ABORTED') send('error', { code: err.code, message: err.message, retryable: err.retryable });
  } finally {
    clearInterval(ping);
    if (lockKey) busy.delete(lockKey);
    if (!res.writableEnded) res.end();
  }
}
