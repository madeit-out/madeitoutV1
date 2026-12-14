import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.js',
    globals: true,
    // Playwright owns e2e/; Vitest runs only the component tests in src/.
    include: ['src/**/*.test.{js,jsx}'],
  },
  server: {
    proxy: {
      'madeitoutv1/auth': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        secure: false,
        // VERY IMPORTANT
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq) => {
            proxyReq.setHeader('origin', 'http://localhost:5173');
          });
        },
      },
    },
  },
});
