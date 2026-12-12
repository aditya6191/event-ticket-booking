import { defineConfig } from 'vitest/config';

// Two projects so each runner can be started on its own:
// - unit: services and pure functions, no database, run in parallel.
// - integration: Supertest and repository tests against the test database, one file at a time
//   because they share that database (development workflow §3.1).
export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/server.ts', 'src/**/*.test.ts', 'src/generated/**'],
      reporter: ['text', 'html', 'json-summary'],
    },
    projects: [
      {
        test: {
          name: 'unit',
          include: ['src/**/*.test.ts', 'tests/helpers/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts'],
          fileParallelism: false,
          globalSetup: ['tests/setup/global-setup.ts'],
          setupFiles: ['tests/setup/integration-setup.ts'],
        },
      },
    ],
  },
});
