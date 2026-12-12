import { execSync } from 'node:child_process';
import { loadConfig } from '../../src/config/config.js';
import { loadTestEnv } from './load-test-env.js';

/** Runs once before the integration tests: applies migrations to the test database. */
export default function setup(): void {
  loadTestEnv();
  loadConfig(process.env); // throws unless DATABASE_URL points at a *_test database
  execSync('npx prisma migrate deploy', { stdio: 'inherit', env: process.env });
}
