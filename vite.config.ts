import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  /**
   * Relative base so the static build works from any subpath, including
   * GitHub Pages project sites (https://user.github.io/REPO/).
   * Override with BASE_PATH when deploying somewhere else.
   */
  base: process.env.BASE_PATH ?? './',
  plugins: [react()],
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, 'shared'),
      '@': path.resolve(__dirname, 'src'),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: true,
    hmr: { clientPort: 443 },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
