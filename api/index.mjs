// Vercel Function for the MealScout API (backend/). vercel.json rewrites /api/* here; Express sees the
// original /api/... path, so routing is the same as `npm start`. The database connection and the dish
// catalogue are kept between requests on a warm instance. Scheduled jobs run through Vercel Cron
// (/api/internal/cron/*), not node-cron, because a function has no long-running process.
import { env } from '../backend/src/config/env.js';
import { connectDB } from '../backend/src/config/db.js';
import { createApp } from '../backend/src/app.js';
import { loadCatalog } from '../backend/src/services/catalogService.js';

const app = createApp();
let ready = null;

// The vercel.json rewrite (/api/:path* -> /api/index) appends the captured segment as ?path=...; the API's strict
// query validation would reject it. Remove it only when it is exactly that echo of the request path.
function dropRewriteParam(req) {
  const q = req.url.indexOf('?');
  if (q < 0) return;
  const params = new URLSearchParams(req.url.slice(q + 1));
  const pathname = req.url.slice(0, q);
  const echoed = params.getAll('path');
  if (!echoed.length) return;
  const rest = pathname.replace(/^\/api\/?/, '');
  if (echoed.length === 1 && (echoed[0] === rest || decodeURIComponent(rest) === echoed[0])) {
    params.delete('path');
    const qs = params.toString();
    req.url = pathname + (qs ? `?${qs}` : '');
    // Vercel's runtime also pre-fills req.query, which Express reuses instead of re-reading the URL.
    if (req.query && typeof req.query === 'object' && 'path' in req.query) delete req.query.path;
  }
}

export default async function handler(req, res) {
  dropRewriteParam(req);
  ready ??= (async () => {
    await connectDB(env.MONGODB_URI);
    await loadCatalog({ syncAI: false });
  })().catch((e) => {
    ready = null; // retry on the next request
    throw e;
  });
  try {
    await ready;
  } catch (e) {
    console.error('Startup failed:', e.message);
    res.statusCode = 503;
    res.setHeader('content-type', 'application/json');
    res.setHeader('cache-control', 'no-store');
    return res.end(JSON.stringify({ error: { code: 'DB_UNAVAILABLE', message: 'MealScout is starting up or its database is unreachable. Please try again shortly.' } }));
  }
  return app(req, res);
}
