// Browser end-to-end tests. They drive the production build served by the
// real Flask backend (gunicorn) against a real MongoDB, like on Render.
//
//   npm run build && npm run test:e2e
//
// E2E_BASE_URL points the tests at an already running server instead (for
// example the live site). Otherwise Playwright starts e2e/start-server.sh.
import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.E2E_BASE_URL || 'http://localhost:5000';
const isCI = !!process.env.CI;

export default defineConfig({
  testDir: './e2e',
  // Specs share one seeded guest account, so run them one file at a time.
  fullyParallel: false,
  workers: 1,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: isCI ? [['github'], ['html', { open: 'never' }], ['list']] : [['list']],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH }
      : {},
  },
  projects: [
    // Starts one guest demo and saves its session for the other specs.
    { name: 'setup', testMatch: /demo\.setup\.js/ },
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], storageState: 'e2e/.auth/demo.json' },
      dependencies: ['setup'],
    },
    {
      name: 'mobile',
      use: { ...devices['Pixel 7'], storageState: 'e2e/.auth/demo.json' },
      dependencies: ['setup'],
      testMatch: /(landing|dashboard)\.spec\.js/,
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: 'bash e2e/start-server.sh',
        url: `${baseURL}/api/health`,
        reuseExistingServer: !isCI,
        timeout: 60_000,
        stdout: 'ignore',
      },
});
