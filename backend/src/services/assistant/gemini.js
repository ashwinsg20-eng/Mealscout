// Minimal Google Gemini client (REST, streaming). The key goes in a header, never in a URL, so it cannot end up in
// logs. Only plain generation with our own function tools is used: no Search grounding, no explicit context caching
// and no other feature that is billed separately.
import { env } from '../../config/env.js';

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

export class GeminiError extends Error {
  /** @param {{ status?: number, kind: 'daily'|'rate'|'auth'|'overloaded'|'bad'|'network'|'timeout'|'aborted', retryAfterMs?: number }} p */
  constructor(message, { status, kind, retryAfterMs }) {
    super(message);
    this.status = status;
    this.kind = kind;
    this.retryAfterMs = retryAfterMs;
  }
}

/** Turn an HTTP error body into one of the kinds the engine knows how to handle. */
export function classifyError(status, body) {
  const err = body?.error || {};
  const details = Array.isArray(err.details) ? err.details : [];
  const text = `${err.message || ''} ${JSON.stringify(details)}`;
  if (status === 429) {
    const delay = details.find((d) => /RetryInfo/.test(d['@type'] || ''))?.retryDelay || /retry in ([\d.]+)s/i.exec(err.message || '')?.[1];
    const retryAfterMs = delay ? Math.ceil(parseFloat(delay) * 1000) : undefined;
    const daily = /per_?day/i.test(text);
    return new GeminiError(daily ? 'daily free quota used' : 'rate limited', { status, kind: daily ? 'daily' : 'rate', retryAfterMs });
  }
  if (status === 401 || status === 403 || /api[ _]key/i.test(text)) return new GeminiError(err.status || 'key rejected', { status, kind: 'auth' });
  if (status >= 500) return new GeminiError(err.status || 'server error', { status, kind: 'overloaded' });
  return new GeminiError(String(err.message || 'bad request').slice(0, 300), { status, kind: 'bad' });
}

/** Stream one generation. Yields the parsed JSON chunks. */
export async function* streamGemini({ model, body, signal }) {
  const timeout = AbortSignal.timeout(env.ASSISTANT_TIMEOUT_MS);
  const both = signal ? AbortSignal.any([signal, timeout]) : timeout;
  try {
    const res = await fetch(`${BASE}/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify(body),
      signal: both,
    });
    if (!res.ok) throw classifyError(res.status, await res.json().catch(() => null));
    const dec = new TextDecoder();
    let buf = '';
    for await (const bytes of res.body) {
      buf = (buf + dec.decode(bytes, { stream: true })).replace(/\r\n/g, '\n');
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const data = buf
          .slice(0, i)
          .split('\n')
          .filter((l) => l.startsWith('data:'))
          .map((l) => l.slice(5))
          .join('');
        buf = buf.slice(i + 2);
        if (!data.trim()) continue;
        const chunk = JSON.parse(data);
        if (chunk.error) throw classifyError(chunk.error.code || 500, chunk);
        yield chunk;
      }
    }
  } catch (e) {
    if (e instanceof GeminiError) throw e;
    if (signal?.aborted) throw new GeminiError('stopped', { kind: 'aborted' });
    if (timeout.aborted) throw new GeminiError('timed out', { kind: 'timeout' });
    throw new GeminiError('network failure', { kind: 'network' });
  }
}
