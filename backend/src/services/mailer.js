import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

/**
 * Outgoing email over SMTP (SMTP_* in backend/.env).
 * One rule decides the whole account flow: when email can be sent, new accounts must be verified before they can sign
 * in; when it is not configured, the app never says that a message was sent. Kept on an object so tests can replace it.
 */
export const mailer = {
  transport: env.SMTP_HOST
    ? nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_PORT === 465,
        requireTLS: env.isProd && env.SMTP_PORT !== 465, // never send the mailbox password over an unencrypted link
        auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
      })
    : null,
  get enabled() {
    return Boolean(this.transport);
  },
};

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Plain text plus a simple HTML version. `action` = { label, url } becomes a button. */
function render({ greeting, lines, action, footer }) {
  const text = [greeting, ...lines, action && `${action.label}: ${action.url}`, footer].filter(Boolean).join('\n\n');
  const p = (s, style = '') => `<p style="margin:0 0 16px;line-height:1.55;${style}">${esc(s)}</p>`;
  const html = `<!doctype html><html><body style="margin:0;background:#FAF8F2;padding:24px;font-family:Arial,Helvetica,sans-serif;color:#191919"><div style="max-width:480px;margin:0 auto;background:#fff;border-radius:20px;padding:32px"><p style="margin:0 0 24px;font-size:22px;font-weight:bold;color:#163D2B">MealScout</p>${greeting ? p(greeting) : ''}${lines.map((l) => p(l)).join('')}${action ? `<p style="margin:24px 0"><a href="${esc(action.url)}" style="display:inline-block;background:#163D2B;color:#fff;text-decoration:none;padding:14px 26px;border-radius:999px;font-weight:bold">${esc(action.label)}</a></p>${p(`Button not working? Open this link: ${action.url}`, 'font-size:13px;color:#68645A;word-break:break-all;')}` : ''}${footer ? p(footer, 'font-size:13px;color:#68645A;') : ''}</div></body></html>`;
  return { text, html };
}

/** Reserved names that can never receive email (used by tests and made-up accounts). */
export const undeliverable = (email) => /(^|[@.])(test|invalid|example|localhost|example\.(com|org|net))$/i.test(email);

/** Sends one email. Throws when it cannot be handed to the mail server, so callers can never report a false success. */
export async function sendMail({ to, subject, ...content }) {
  if (!mailer.enabled) throw new Error('Email is not configured (SMTP_HOST is empty)');
  if (undeliverable(to)) throw new Error('This address cannot receive email');
  const info = await mailer.transport.sendMail({ from: env.EMAIL_FROM, to, subject, ...render(content) });
  if (info?.rejected?.length) throw new Error('The mail server refused the recipient');
}

// Connection + login check, remembered for a minute. Lets "forgot password" report an outage in the same way for every
// address, so the answer never shows whether an account exists.
let checked = { at: 0, ok: false };
export async function mailReady() {
  if (!mailer.enabled) return false;
  if (Date.now() - checked.at < 60_000 && checked.ok) return true;
  const ok = await mailer.transport.verify().then(() => true, (e) => (console.error('Email server check failed:', e.code || e.message), false));
  checked = { at: Date.now(), ok };
  return ok;
}

// At most one message of a kind per address per minute (nobody can flood somebody else's inbox).
const COOLDOWN_MS = 60_000;
const recent = new Map();
/** Runs `send` unless the same key succeeded within the last minute. Returns true when a message was sent now. */
export async function oncePerMinute(key, send) {
  const now = Date.now();
  if (recent.size > 5000) for (const [k, t] of recent) if (now - t > COOLDOWN_MS) recent.delete(k);
  if (now - (recent.get(key) || 0) < COOLDOWN_MS) return false;
  recent.set(key, now);
  try {
    await send();
    return true;
  } catch (e) {
    recent.delete(key);
    throw e;
  }
}
export const resetMailCooldown = () => recent.clear(); // tests
