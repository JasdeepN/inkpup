import { defineConfig, devices } from '@playwright/test';

/**
 * Browser tests that run against the deployed dev site (dev.inkpup.ca), with real email.
 * Booking notifications land in the dev test mailbox (workers/e2e-mailbox), which the
 * tests read through the Cloudflare API. Run with: npm run test:e2e:live
 *
 * Needs: E2E_ADMIN_PASSWORD, CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID.
 * RESEND_API_KEY is needed only for the client-reply test.
 */
export default defineConfig({
  testDir: './tests/e2e-live',
  timeout: 240_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  use: {
    baseURL: process.env.E2E_BASE_URL || 'https://dev.inkpup.ca',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    headless: true,
  },
  reporter: [['list'], ['html', { outputFolder: 'playwright-report-live', open: 'never' }]],
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] }, testMatch: /pricing\.spec\.ts/ },
  ],
});
