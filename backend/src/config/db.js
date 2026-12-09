import mongoose from 'mongoose';

// NoSQL-injection defence is done at the edge: middleware/sanitize.js strips `$`/`.` keys from
// all input and every route validates types with Zod before values reach a query.
mongoose.set('strictQuery', true);

export async function connectDB(uri) {
  mongoose.connection.on('error', (err) => console.error('MongoDB error:', err.message));
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000, maxPoolSize: 20 });
  console.log(`✅ MongoDB connected (${mongoose.connection.name})`);
  return mongoose.connection;
}

export async function disconnectDB() {
  await mongoose.disconnect();
}

export function dbReady() {
  return mongoose.connection.readyState === 1;
}
