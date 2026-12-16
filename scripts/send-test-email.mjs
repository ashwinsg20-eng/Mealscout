#!/usr/bin/env node
// Checks the SMTP_* settings in backend/.env by signing in to the mail server and sending one message.
//   npm --prefix backend run test-email -- --to you@example.com
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'backend');
process.chdir(backend);
const to = process.argv[process.argv.indexOf('--to') + 1];
if (!process.argv.includes('--to') || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to || '')) {
  console.error('Usage: npm --prefix backend run test-email -- --to you@example.com');
  process.exit(2);
}
const { mailer, sendMail } = await import(pathToFileURL(path.join(backend, 'src/services/mailer.js')).href);
if (!mailer.enabled) {
  console.error('SMTP_HOST is empty in backend/.env: email is off.');
  process.exit(1);
}
try {
  await mailer.transport.verify();
  console.log('Signed in to the mail server.');
  await sendMail({ to, subject: 'MealScout test email', greeting: 'Hello,', lines: ['Email works: MealScout can now send verification and password-reset links.'] });
  console.log('The mail server accepted the message. Check the inbox (and spam).');
  process.exit(0);
} catch (e) {
  console.error('Failed:', e.code || '', e.response || e.message);
  if (e.code === 'EAUTH') console.error('The user name or password is wrong. For Gmail, SMTP_PASS must be a 16-letter app password, not your normal password.');
  process.exit(1);
}
