import { defineConfig, devices } from '@playwright/test';

// End-to-end journeys through the real UI and API (architecture §10.2). `npm run e2e` at the
// root prepares the test database first. PLAYWRIGHT_CHROMIUM_PATH lets an environment with a
// preinstalled Chromium use it instead of downloading one.
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'off',
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'npm run e2e:serve -w backend',
      cwd: '..',
      url: 'http://localhost:3100/api/health',
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: 'npx vite build && npx vite preview --port 4173 --strictPort',
      env: { API_URL: 'http://localhost:3100' },
      url: 'http://localhost:4173',
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
