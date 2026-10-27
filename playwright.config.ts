import { defineConfig, devices } from '@playwright/test';

const PORT = 4547;

/**
 * End-to-end tests against the real server and the built web app, with the
 * mock provider. `pnpm test:e2e` builds the web app first.
 */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  timeout: 30_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: {
    command: 'node --disable-warning=ExperimentalWarning scripts/e2e-server.ts',
    url: `http://127.0.0.1:${PORT}/api/system/status`,
    env: { CLOCKWORK_PORT: String(PORT) },
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
