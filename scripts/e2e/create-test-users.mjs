// Creates verified throwaway accounts for the live tests when email is switched on (sign-up would send real messages).
// TEST_USERS = JSON [{ name, email, password }]; only @example.test addresses, never in production.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'backend');
const load = (p) => import(pathToFileURL(path.join(backend, p)).href);
process.chdir(backend);
const users = JSON.parse(process.env.TEST_USERS || '[]');
if (users.some((u) => !u.email.endsWith('@example.test'))) throw new Error('Only @example.test addresses are allowed');
const { env } = await load('src/config/env.js');
if (env.isProd) throw new Error('Refusing to create test users with NODE_ENV=production');
const { connectDB, disconnectDB } = await load('src/config/db.js');
const { User } = await load('src/models/user.js');
const { hashPassword } = await load('src/security/password.js');
await connectDB(env.MONGODB_URI);
for (const u of users) await User.create({ name: u.name, email: u.email, passwordHash: await hashPassword(u.password), emailVerified: true });
await disconnectDB();
