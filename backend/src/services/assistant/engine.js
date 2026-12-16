// The assistant's conversation loop: Google Gemini (free tier, streaming) + MealScout's read-only tools.
// One call = one user turn. Tools run on this server against MealScout's own services; the conversation is saved only
// when the turn completes, so a failed turn leaves no trace and can simply be retried. There is no canned fallback
// reply: if Gemini is unreachable or the free quota is used up, the user is told so.
//
// Staying inside the free quota: few model calls per turn, old turns sent as plain text without their tool data,
// an app-wide daily request cap, and a second free model (with its own quota) for when the first is exhausted.
import { env } from '../../config/env.js';
import { AssistantUsage } from '../../models/assistant.js';
import { SYSTEM_PROMPT, appContext } from './prompt.js';
import { TOOL_DEFINITIONS, TOOL_STATUS, runTool } from './tools.js';
import { streamGemini, GeminiError } from './gemini.js';
import { Facts, unsupported } from './grounding.js';

const MAX_STEPS = 4; // model calls per user turn (each tool round is one step)
const MAX_OUTPUT_TOKENS = 2048;
const MAX_CARDS = 8;
const FULL_TURNS = 1; // latest earlier turns sent with their tool data
const TEXT_TURNS = 10; // older turns sent as text only; anything before that is dropped
const SHORT_WAIT_MS = 6000; // wait out a per-minute limit only when it clears this soon
const HOLD = 24; // characters held back while streaming, so an amount is checked before it is shown
const DECLINED = ['BLOCKED', 'SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'RECITATION'];
const TOOLS = [{ functionDeclarations: TOOL_DEFINITIONS.map((t) => ({ name: t.name, description: t.description, parametersJsonSchema: t.input_schema })) }];

let transport = streamGemini;
let injected = false;
const blockedUntil = new Map(); // model -> time its daily free quota resets

/** Tests only: replace the network call (undefined restores the real one). */
export function setAssistantTransport(fn) {
  transport = fn || streamGemini;
  injected = Boolean(fn);
  blockedUntil.clear();
}

/** True when a key is configured. It is read from the server environment and never sent to the browser. */
export const assistantAvailable = () => injected || Boolean(env.GEMINI_API_KEY);

/** Error the controller can show the user. `retryable` drives the Retry button. */
export class AssistantError extends Error {
  constructor(code, message, { status = 503, retryable = true } = {}) {
    super(message);
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

// Google resets daily quotas at midnight Pacific time.
const PACIFIC = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const pacific = (d) => Object.fromEntries(PACIFIC.formatToParts(d).map((p) => [p.type, p.value]));
export function quotaDay(d = new Date()) {
  const p = pacific(d);
  return `${p.year}-${p.month}-${p.day}`;
}
export function nextQuotaReset(d = new Date()) {
  const p = pacific(d);
  return new Date(d.getTime() + (86400 - (p.hour * 3600 + p.minute * 60 + Number(p.second))) * 1000);
}
export const resetText = () => `${nextQuotaReset().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' })} IST`;

function mapError(e) {
  if (e instanceof AssistantError) return e;
  const kind = e instanceof GeminiError ? e.kind : null;
  if (kind === 'aborted') return new AssistantError('ABORTED', 'Stopped.', { status: 499 });
  if (kind === 'daily') return new AssistantError('AI_QUOTA', `Scout has used up today's free AI limit. It resets around ${resetText()}. Price comparison and recipes still work as usual.`, { status: 429, retryable: false });
  if (kind === 'rate') return new AssistantError('AI_BUSY', 'Scout is getting a lot of messages right now. Please try again in a minute.');
  if (kind === 'overloaded') return new AssistantError('AI_BUSY', 'The AI service is overloaded right now. Please try again in a moment.');
  if (kind === 'timeout') return new AssistantError('AI_TIMEOUT', 'Scout took too long to answer. Please try again.');
  if (kind === 'network') return new AssistantError('AI_UNREACHABLE', 'Could not reach the AI service. Please try again.');
  if (kind === 'auth') {
    console.error('assistant: Google rejected the API key; check GEMINI_API_KEY');
    return new AssistantError('AI_UNAVAILABLE', 'The AI assistant is not available right now.', { retryable: false });
  }
  console.error('assistant: failure:', e?.message);
  return new AssistantError('AI_ERROR', 'Scout ran into a problem. Please try again.');
}

/** Count one request against the app-wide daily cap (shared by all users, because Google's quota is per project). */
async function spendRequest(model) {
  const row = await AssistantUsage.findOneAndUpdate({ ownerKey: `app:${model}`, day: quotaDay() }, { $inc: { count: 1 } }, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true });
  if (row.count > env.ASSISTANT_DAILY_REQUESTS) throw new GeminiError('app daily cap reached', { kind: 'daily' });
}

const wait = (ms, signal) =>
  new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(new GeminiError('stopped', { kind: 'aborted' }));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop);
      resolve();
    }, ms);
    if (signal?.aborted) stop();
    else signal?.addEventListener('abort', stop, { once: true });
  });

/** Add a streamed part, joining consecutive plain text. Signed parts stay separate: Gemini needs them back unchanged. */
function addPart(parts, p) {
  const prev = parts[parts.length - 1];
  const joinable = typeof p.text === 'string' && !p.thoughtSignature && typeof prev?.text === 'string' && !prev.thoughtSignature && Boolean(prev.thought) === Boolean(p.thought);
  if (joinable) prev.text += p.text;
  else parts.push({ ...p });
}

/** One model call with quota handling: waits out a short limit, then moves to the other free model. */
async function generate({ body, signal, onText, onRestart }) {
  let lastError = null;
  for (const model of new Set([env.ASSISTANT_MODEL, env.ASSISTANT_FALLBACK_MODEL].filter(Boolean))) {
    if ((blockedUntil.get(model) || 0) > Date.now()) {
      lastError ??= new GeminiError('daily free quota used', { kind: 'daily' });
      continue;
    }
    for (let attempt = 0; attempt < 2; attempt += 1) {
      let started = false;
      try {
        await spendRequest(model);
        const parts = [];
        let finish = null;
        let usage = null;
        for await (const chunk of transport({ model, body, signal })) {
          if (chunk.promptFeedback?.blockReason) finish = 'BLOCKED';
          const c = chunk.candidates?.[0];
          if (c?.finishReason) finish = c.finishReason;
          usage = chunk.usageMetadata || usage;
          for (const p of c?.content?.parts || []) {
            started = true;
            addPart(parts, p);
            if (p.text && !p.thought) onText(p.text);
          }
        }
        if (!finish) throw new GeminiError('stream ended early', { kind: 'network' });
        return { parts, finish, usage, model };
      } catch (e) {
        if (!(e instanceof GeminiError) || ['aborted', 'auth', 'bad', 'timeout'].includes(e.kind)) throw e;
        if (started) onRestart(); // the stream broke off: drop the partial text and start again
        lastError = e;
        if (e.kind === 'daily') blockedUntil.set(model, nextQuotaReset().getTime());
        if (e.kind === 'rate' && attempt === 0 && (e.retryAfterMs ?? Infinity) <= SHORT_WAIT_MS) {
          await wait(e.retryAfterMs + 250, signal);
          continue;
        }
        break;
      }
    }
  }
  throw lastError;
}

const isToolResult = (m) => m.role === 'user' && m.parts.some((p) => p.functionResponse);
const spoken = (m) => m.parts.filter((p) => p.text && !p.thought).map((p) => ({ text: p.text }));

/** Keep the conversation's memory while sending few tokens: the latest turn in full, older ones as plain text. */
export function compactHistory(history) {
  const turns = [];
  for (const m of history) {
    if (!Array.isArray(m?.parts)) continue;
    if (m.role === 'user' && !isToolResult(m)) turns.push([m]);
    else turns[turns.length - 1]?.push(m);
  }
  return turns.slice(-(TEXT_TURNS + FULL_TURNS)).flatMap((turn, i, all) => {
    if (i >= all.length - FULL_TURNS) return turn;
    const user = { role: 'user', parts: turn[0].parts.slice(-1) }; // the words only, not that turn's app context
    const model = turn.filter((m) => m.role === 'model').flatMap(spoken);
    return model.length ? [user, { role: 'model', parts: model }] : [];
  });
}

const cardKey = (c) => (c.kind === 'recipe' ? `r:${c.key}` : `f:${c.listingId || `${c.dishId}:${c.restaurantId}:${c.platformId}`}`);

/**
 * Run one user turn.
 * @param {object} p
 * @param {object[]} p.history   saved transcript of this conversation
 * @param {string} p.message     the user's text
 * @param {object} p.ctx         { location, user } for the tools
 * @param {(event: string, data: object) => void} p.emit  stream events: status, delta, reset, cards
 * @param {AbortSignal} [p.signal]  aborted when the browser disconnects or presses Stop
 */
export async function runTurn({ history, message, ctx, emit, signal }) {
  if (!assistantAvailable()) throw new AssistantError('AI_UNAVAILABLE', 'The AI assistant is not configured on this server yet.', { retryable: false });
  const past = compactHistory(history);
  const facts = new Facts();
  for (const m of past) {
    for (const p of m.parts) if (p.functionResponse) facts.addTool(p.functionResponse.response);
    if (m.role === 'model') spoken(m).forEach((p) => facts.addReply(p.text));
    else if (!isToolResult(m)) facts.addUser(m.parts[m.parts.length - 1].text);
  }
  facts.addUser(message);

  const context = appContext({ message, location: ctx.location, signedIn: Boolean(ctx.user), simulated: env.DATA_MODE === 'demo' });
  const fresh = [{ role: 'user', parts: [{ text: context }, { text: message }] }];
  const cards = new Map();
  const usage = { requests: 0, input: 0, output: 0 };
  let text = '';
  let sent = 0;
  let correction = null; // [rejected draft, instruction]: used for one more call, never saved
  let model = env.ASSISTANT_MODEL;

  const flush = (all) => {
    let end = all ? text.length : Math.max(sent, text.length - HOLD);
    if (!all) while (end > sent && /\S/.test(text[end - 1])) end -= 1; // stop at a word boundary
    if (end <= sent || (!all && unsupported(text.slice(0, end), facts).length)) return;
    emit('delta', { text: text.slice(sent, end) });
    sent = end;
  };

  const rewind = (to) => {
    text = to;
    if (sent <= to.length) return;
    emit('reset', { text });
    sent = to.length;
  };

  try {
    for (let step = 0; step < MAX_STEPS; step += 1) {
      const last = step === MAX_STEPS - 1;
      const before = text;
      const joiner = text && !text.endsWith('\n') ? '\n\n' : '';
      let gap = joiner;
      const out = await generate({
        signal,
        body: {
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: [...past, ...fresh, ...(correction || [])],
          tools: TOOLS,
          toolConfig: { functionCallingConfig: { mode: last ? 'NONE' : 'AUTO' } },
          generationConfig: { maxOutputTokens: MAX_OUTPUT_TOKENS, thinkingConfig: { thinkingLevel: env.ASSISTANT_THINKING } },
        },
        onText: (t) => {
          text += gap + t;
          gap = '';
          flush(false);
        },
        onRestart: () => {
          rewind(before);
          gap = joiner;
        },
      });
      model = out.model;
      usage.requests += 1;
      usage.input += out.usage?.promptTokenCount || 0;
      usage.output += (out.usage?.candidatesTokenCount || 0) + (out.usage?.thoughtsTokenCount || 0);
      if (DECLINED.includes(out.finish)) throw new AssistantError('AI_DECLINED', "Scout can't answer that one. Try asking it a different way.", { retryable: false });

      // Check amounts and coupon codes before this text is kept or shown in full.
      const wrong = unsupported(text, facts);
      if (wrong.length) {
        if (correction || last) throw new AssistantError('AI_UNVERIFIED', "Scout's answer included details MealScout can't back up, so it was not shown. Please try again.");
        const draft = text.slice(before.length).trim() || '(draft)';
        rewind(before);
        emit('status', { text: 'Double-checking the details' });
        const note = `<app_check>The user has not seen that draft. It contained things that no MealScout tool result supports: ${wrong.join(', ')}. Answer my last message again in the same language. Quote only amounts and codes from tool results, calling a tool if you need data; otherwise leave amounts out. Do not mention this check.</app_check>`;
        correction = [
          { role: 'model', parts: [{ text: draft }] },
          { role: 'user', parts: [{ text: note }] },
        ];
        continue;
      }

      const calls = out.parts.filter((p) => p.functionCall);
      if (out.parts.length) fresh.push({ role: 'model', parts: out.parts });
      if (!calls.length || last) break;
      correction = null;
      flush(true);
      emit('status', { text: TOOL_STATUS[calls[0].functionCall.name] || 'Looking that up' });
      const results = await Promise.all(calls.map((p) => runTool(p.functionCall.name, p.functionCall.args, ctx)));
      if (signal?.aborted) throw new GeminiError('stopped', { kind: 'aborted' });
      const responses = results.map((r, i) => {
        const value = JSON.parse(r.content);
        facts.addTool(value);
        for (const c of r.cards || []) if (cards.size < MAX_CARDS && !cards.has(cardKey(c))) cards.set(cardKey(c), c);
        const { id, name } = calls[i].functionCall;
        return { functionResponse: { ...(id ? { id } : {}), name, response: value } };
      });
      if (cards.size) emit('cards', { cards: [...cards.values()] });
      fresh.push({ role: 'user', parts: responses });
    }
    if (!text.trim() || fresh[fresh.length - 1].role !== 'model') throw new AssistantError('AI_ERROR', 'Scout could not finish that answer. Please try again.');
  } catch (e) {
    throw mapError(e);
  }
  flush(true);
  return { newMessages: fresh, text: text.trim(), cards: [...cards.values()], usage, model };
}
