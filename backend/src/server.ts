// The only entry point with side effects: loads the environment, builds the app and listens.
import { existsSync } from 'node:fs';
import { createApp } from './app.js';
import { loadConfig } from './config/config.js';

// Node's built-in .env loader (slice 0 plan P5). Real environment variables win over the file.
if (existsSync('.env')) process.loadEnvFile('.env');

const config = loadConfig(process.env);
const app = createApp({ routers: [] });

app.listen(config.port, () => {
  console.log(`API listening on http://localhost:${config.port} (${config.nodeEnv})`);
});
