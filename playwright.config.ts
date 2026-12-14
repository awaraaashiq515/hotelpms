/**
 * End-to-end tests for the OrderMint PMS.
 *
 * These run against a disposable local instance backed by the throwaway
 * database in docker-compose.test.yml. They must never be pointed at a live
 * property: the suite creates reservations, posts charges and settles folios.
 *
 *   docker compose -f docker-compose.test.yml up -d
 *   npm run db:test:reset
 *   npm run test:e2e
 *
 * Vitest owns tests/unit, tests/integration and tests/regression and excludes
 * tests/e2e, so the two runners do not collide.
 */
import { defineConfig, devices } from '@playwright/test';
import { STORAGE_STATE } from './tests/e2e/storage-state';

const baseURL = process.env.E2E_BASE_URL || 'http://127.0.0.1:3000';

/** Refuse to run against anything that looks like production. */
const PRODUCTION_HOSTS = ['ordermintpms.in', 'ordermintpms.tech', 'ordermint.in'];
const host = new URL(baseURL).hostname;
if (PRODUCTION_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) {
  throw new Error(
    `Refusing to run the end-to-end suite against ${host}. These tests write ` +
      `reservations, charges and payments. Point E2E_BASE_URL at a local or ` +
      `staging instance instead.`,
  );
}

export default defineConfig({
  testDir: './tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',

  // A PMS screen does a lot of work on first paint; be patient but bounded.
  timeout: 60_000,
  expect: { timeout: 10_000 },

  // A test that only passes when run alone is a test that will lie in CI.
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,

  reporter: process.env.CI
    ? [['github'], ['html', { outputFolder: 'tests/reports/playwright', open: 'never' }]]
    : [['list'], ['html', { outputFolder: 'tests/reports/playwright', open: 'never' }]],

  use: {
    baseURL,
    storageState: STORAGE_STATE,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],

  webServer: {
    // Not `npm run dev` / `npm run start`: those also spawn the walkie-talkie
    // socket server and the backup manager, which the suite does not exercise
    // and which hold ports open between runs.
    command: process.env.CI ? 'npm run start:test' : 'npm run dev:test',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    stdout: 'pipe',
    stderr: 'pipe',
  },
});
