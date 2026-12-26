import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The web app runs on 15177 (a port forwarded to the owner's Windows machine) and passes /api to the
// Node server, which listens on this Mac only.
export default defineConfig({
  plugins: [react()],
  // The scanner's worker is found by Vite only when the package isn't pre-bundled.
  optimizeDeps: { exclude: ['card-scanner'] },
  server: { host: '127.0.0.1', proxy: { '/api': 'http://127.0.0.1:15277' } },
});
