import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development the API is proxied, so cookies are first-party (SameSite=Lax works).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': { target: process.env.VITE_API_PROXY || 'http://localhost:5000', changeOrigin: false } },
  },
  build: {
    rollupOptions: { output: { manualChunks: { charts: ['recharts'], vendor: ['react', 'react-dom', 'react-router-dom', 'axios'] } } },
  },
  test: { environment: 'node' },
});
