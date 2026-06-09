import { defineConfig } from '@playwright/test';

// E2E runs against the production build (single process serving the built client + API),
// which is what real users start. The webServer block builds then starts the server and
// points content at the deterministic E2E fixture.
const PORT = 4178;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  retries: 0,
  reporter: [['list']],
  // Copy the pristine fixture to a throwaway run dir so check-off writes never dirty the repo.
  globalSetup: './tests/e2e/global-setup.ts',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'on-first-retry',
  },
  webServer: {
    command: `npm run build && cross-env NODE_ENV=production CONTENT_DIR=./tests/.e2e-run PORT=${PORT} tsx server/index.ts`,
    url: `http://127.0.0.1:${PORT}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
