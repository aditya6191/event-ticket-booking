// The only entry point with side effects: loads the environment, builds the app and listens.
import { existsSync } from 'node:fs';
import { composeApp } from './composition-root.js';
import { loadConfig } from './config/config.js';
import { systemClock } from './shared/clock.js';
import { createPrismaClient } from './shared/db/prisma.js';

// Node's built-in .env loader (slice 0 plan P5). Real environment variables win over the file.
if (existsSync('.env')) process.loadEnvFile('.env');

const config = loadConfig(process.env);
const prisma = createPrismaClient(config.databaseUrl);
const app = composeApp({ config, prisma, clock: systemClock });

app.listen(config.port, () => {
  console.log(`API listening on http://localhost:${config.port} (${config.nodeEnv})`);
});
