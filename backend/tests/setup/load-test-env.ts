import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Integration tests use backend/.env.test when it exists (local runs). In CI the variables are
 * set directly. loadConfig then refuses any database whose name doesn't end in _test.
 */
export function loadTestEnv(): void {
  process.env.NODE_ENV = 'test';
  const envFile = fileURLToPath(new URL('../../.env.test', import.meta.url));
  if (existsSync(envFile)) process.loadEnvFile(envFile);
}
