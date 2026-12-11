import { defineConfig } from '@playwright/test'

// Browser tests use the installed Chrome. `bun run test:e2e` starts its own server on port 3201.
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:3201',
    channel: 'chrome',
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node scripts/e2e-server.mjs',
    url: 'http://127.0.0.1:3201/sign-in',
    timeout: 180_000,
    reuseExistingServer: false,
  },
})
