import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const SERVER = process.env.CLOCKWORK_SERVER_URL ?? 'http://127.0.0.1:4545';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5545,
    strictPort: true,
    proxy: {
      // The API keeps the browser's Host and Origin so the server's
      // same-origin checks still apply in development.
      '/api': { target: SERVER, changeOrigin: false },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    // Never inline assets as data: URIs. The content security policy allows
    // fonts from the app's own origin only, so an inlined font is blocked.
    assetsInlineLimit: 0,
  },
});
