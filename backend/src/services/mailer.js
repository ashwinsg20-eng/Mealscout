import fs from 'node:fs';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

let transport = null;
if (env.SMTP_HOST) {
  transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });
}

const DEV_MAILBOX = path.resolve(process.cwd(), 'dev-mailbox.log');

/** Sends an email; in development without SMTP, appends it to backend/dev-mailbox.log instead. */
export async function sendMail({ to, subject, text }) {
  if (transport) {
    await transport.sendMail({ from: env.EMAIL_FROM, to, subject, text });
    return { delivered: true };
  }
  if (env.isProd) {
    console.warn('SMTP not configured; email not sent:', subject);
    return { delivered: false };
  }
  const entry = `\n===== ${new Date().toISOString()} =====\nTo: ${to}\nSubject: ${subject}\n\n${text}\n`;
  if (!env.isTest) {
    fs.appendFileSync(DEV_MAILBOX, entry);
    console.log(`📧 [dev mailbox] "${subject}" -> ${to} (see backend/dev-mailbox.log)`);
  }
  return { delivered: false, devMailbox: true };
}
