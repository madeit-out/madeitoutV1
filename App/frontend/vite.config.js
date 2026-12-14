import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { sentryVitePlugin } from '@sentry/vite-plugin';

// Release = the commit being built. Render sets RENDER_GIT_COMMIT during its
// build, and CI sets GITHUB_SHA. Backend and deploy workflow use the same SHA.
const release = process.env.RENDER_GIT_COMMIT || process.env.GITHUB_SHA || '';
process.env.VITE_SENTRY_RELEASE ??= release;

// Source maps are uploaded to Sentry only when its auth token is present at
// build time (on Render). They are built "hidden" and deleted after upload,
// so they are never served to visitors. Without the token: no maps, no upload.
const uploadSourceMaps = Boolean(
  process.env.SENTRY_AUTH_TOKEN && process.env.SENTRY_ORG && process.env.SENTRY_PROJECT && release
);

export default defineConfig({
  plugins: [
    react(),
    uploadSourceMaps &&
      sentryVitePlugin({
        org: process.env.SENTRY_ORG,
        project: process.env.SENTRY_PROJECT,
        authToken: process.env.SENTRY_AUTH_TOKEN,
        telemetry: false,
        release: { name: release, setCommits: false, finalize: false },
        sourcemaps: { filesToDeleteAfterUpload: ['./dist/**/*.map'] },
      }),
  ].filter(Boolean),
  build: {
    sourcemap: uploadSourceMaps ? 'hidden' : false,
  },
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
