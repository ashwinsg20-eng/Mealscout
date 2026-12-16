#!/usr/bin/env node
// Saves the Gmail account that sends MealScout's emails in backend/.env. Reads { user, pass } as JSON from standard
// input, so the app password is never part of a command line. It is tested first and never printed.
// People use setup-email.cmd, which asks for the password in a hidden prompt.
import { copyFileSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'backend');
const fail = (m) => {
  console.error(m);
  process.exit(1);
};
const input = JSON.parse(readFileSync(0, 'utf8').replace(/^\uFEFF/, ''));
const user = String(input.user || '').trim();
const pass = String(input.pass || '').replace(/\s+/g, '');
if (!/^[^@\s"]+@[^@\s"]+\.[^@\s"]+$/.test(user)) fail('That is not an email address.');
if (!/^[a-z]{16}$/i.test(pass)) fail('A Google app password has exactly 16 letters. Nothing was changed.');

const nodemailer = createRequire(path.join(backend, 'package.json'))('nodemailer');
try {
  await nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass }, connectionTimeout: 15000 }).verify();
} catch (e) {
  fail(e.code === 'EAUTH' ? 'Google refused this address and app password. Nothing was changed.' : `Could not reach Gmail (${e.code || 'error'}). Nothing was changed.`);
}
console.log('Google accepted the app password.');

const file = path.join(backend, '.env');
let text = readFileSync(file, 'utf8');
const nl = text.includes('\r\n') ? '\r\n' : '\n';
for (const [k, v] of Object.entries({ SMTP_HOST: 'smtp.gmail.com', SMTP_PORT: '465', SMTP_USER: user, SMTP_PASS: pass, EMAIL_FROM: `"MealScout <${user}>"` })) {
  const line = new RegExp(`^${k}=.*$`, 'm');
  text = line.test(text) ? text.replace(line, () => `${k}=${v}`) : `${text.replace(/\s*$/, '')}${nl}${k}=${v}${nl}`;
}
// written next to the old file and swapped in, so an interruption cannot leave half a file
writeFileSync(`${file}.new.env`, text);
try {
  renameSync(`${file}.new.env`, file);
} catch {
  copyFileSync(`${file}.new.env`, file);
}
console.log('Saved in backend/.env (this file is never uploaded to GitHub).');
