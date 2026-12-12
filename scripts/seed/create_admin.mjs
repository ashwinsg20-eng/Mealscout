#!/usr/bin/env node
// Secure admin provisioning (no default passwords, no self-registration as admin).
// Usage (from backend/):
//   npm run create-admin -- --email you@example.com --name "Your Name"
// You will be prompted for the password (hidden input is not available in every terminal,
// so you may instead set ADMIN_PASSWORD in the environment for this one command).
// An existing user with that email is promoted to admin.
import path from 'node:path';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
process.chdir(path.join(root, 'backend'));

const arg = (k) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const email = (arg('email') || '').toLowerCase().trim();
const name = arg('name') || 'Admin';
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error('Usage: npm run create-admin -- --email you@example.com --name "Your Name"');
  process.exit(1);
}

const { env } = await import('../../backend/src/config/env.js');
const { connectDB, disconnectDB } = await import('../../backend/src/config/db.js');
const { User } = await import('../../backend/src/models/user.js');
const { hashPassword, passwordProblems } = await import('../../backend/src/security/password.js');

await connectDB(env.MONGODB_URI);
let user = await User.findOne({ email });
if (user) {
  user.role = 'admin';
  await user.save();
  console.log(`✅ Promoted existing user ${email} to admin.`);
} else {
  let password = process.env.ADMIN_PASSWORD;
  if (!password) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    password = await rl.question('Admin password (min 12 chars recommended): ');
    rl.close();
  }
  const problems = passwordProblems(password, { email, name });
  if (problems.length || password.length < 10) {
    console.error('❌ Weak password:', [...problems, password.length < 10 ? 'admins need at least 10 characters' : null].filter(Boolean).join(', '));
    process.exit(1);
  }
  user = await User.create({ name, email, passwordHash: await hashPassword(password), role: 'admin', emailVerified: true });
  console.log(`✅ Created admin ${email}.`);
}
if (env.isProd) console.log('⚠️  Production: sign in and enable 2FA (Profile → Security) before admin routes will work.');
await disconnectDB();
