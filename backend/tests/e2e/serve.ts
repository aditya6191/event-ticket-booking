// Starts the real API against the test database for the Playwright journeys.
import { composeApp } from '../../src/composition-root.js';
import { loadConfig } from '../../src/config/config.js';
import { systemClock } from '../../src/shared/clock.js';
import { createPrismaClient } from '../../src/shared/db/prisma.js';
import { loadTestEnv } from '../setup/load-test-env.js';

loadTestEnv();
const config = loadConfig(process.env);
const port = Number(process.env.E2E_API_PORT ?? 3100);
composeApp({ config, prisma: createPrismaClient(config.databaseUrl), clock: systemClock }).listen(
  port,
  () => {
    console.log(`E2E API listening on http://localhost:${port}`);
  },
);
