import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development the API is proxied, so cookies are first-party (SameSite=Lax works).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.VITE_API_PROXY || 'http://localhost:5000',
        changeOrigin: false,
        // When the backend is down, answer with a typed 503 instead of Vite's bare 500, so the app can tell
        // "API not running" apart from a real server error (see isServerDown in src/services/api.js).
        configure: (proxy) => {
          proxy.on('error', (err, _req, res) => {
            if (!res || res.headersSent || typeof res.writeHead !== 'function') return;
            res.writeHead(503, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: { code: 'API_UNREACHABLE', message: 'Cannot reach the MealScout server. Is the backend running on port 5000?' } }));
          });
        },
      },
    },
  },
  build: {
    rollupOptions: { output: { manualChunks: { charts: ['recharts'], vendor: ['react', 'react-dom', 'react-router-dom', 'axios'] } } },
  },
  test: { environment: 'node' },
});
