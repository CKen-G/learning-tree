import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The client lives in `web/` and builds to repo-root `dist/web` (resolved relative to
// `root: 'web'`). The production Express server MUST serve that same `dist/web` directory.
export default defineConfig({
  plugins: [react()],
  root: 'web',
  build: { outDir: '../dist/web', emptyOutDir: true },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:5174', changeOrigin: true },
      '/content-assets': { target: 'http://localhost:5174', changeOrigin: true },
    },
  },
});
