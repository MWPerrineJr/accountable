import { defineConfig } from '@playwright/test'

const API_PORT = 8100
const WEB_PORT = 5174

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  // A stray test.only fails the run instead of quietly skipping every other test.
  forbidOnly: true,
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 30_000,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    channel: 'chrome',
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      // Reseed first, so every run starts from the same full-size data.
      command: `uv run python -m backend.seed --size year --yes && uv run python -m backend.run --local --port ${API_PORT}`,
      cwd: '..',
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      env: { ACCOUNTABLE_DB_PATH: 'data/test.db' },
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      // --bypass-lock lets the tests run while `npm run dev` is open.
      command: `npm run dev -w frontend -- --port ${WEB_PORT} --strictPort --bypass-lock`,
      cwd: '..',
      url: `http://localhost:${WEB_PORT}`,
      env: { ACCOUNTABLE_API_PORT: String(API_PORT) },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
})
