import { defineConfig, devices } from '@playwright/test';

// Runs against the whole shop: both services, the database and the front door. start.sh brings them up,
// or the ones already running are used. Nothing here is a stand-in.
export const SHOP = 'http://127.0.0.1:8787', STUDIO = 'http://127.0.0.1:8788', OFFICE = 'http://127.0.0.1:8789';
const ci = Boolean(process.env.CI);

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results/runs',
  fullyParallel: true,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  // Many failures at once have one cause. Stop early and show it.
  maxFailures: ci ? 12 : 0,
  workers: ci ? 2 : 4,
  timeout: 45_000,
  expect: { timeout: 8000 },
  reporter: ci ? [['github'], ['list'], ['html', { open: 'never' }]] : [['list'], ['html', { open: 'never' }]],
  use: { baseURL: SHOP, navigationTimeout: 20_000, actionTimeout: 10_000, locale: 'en-US', timezoneId: 'America/Los_Angeles', trace: 'on-first-retry', screenshot: 'only-on-failure' },
  webServer: {
    command: `../start.sh${ci ? ' --as-built' : ''}`,
    url: `${OFFICE}/healthz`,
    // Every test has the same address, so the front door would soon ask it to slow down.
    env: { RATE_SCALE: '100' },
    reuseExistingServer: !ci,
    timeout: 600_000,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 15_000 },
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] }, testIgnore: /(sizes|pictures|access)\.spec/ },
    { name: 'webkit', use: { ...devices['Desktop Safari'] }, testIgnore: /(sizes|pictures|access)\.spec/ },
    { name: 'iphone', use: { ...devices['iPhone 17'] }, testIgnore: /(sizes|pictures|keyboard)\.spec/ },
    { name: 'android', use: { ...devices['Pixel 10'] }, testIgnore: /(sizes|pictures|keyboard|access)\.spec/ },
  ],
});
