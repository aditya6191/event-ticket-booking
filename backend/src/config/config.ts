import { z } from 'zod';

export type NodeEnv = 'development' | 'test' | 'production';

export interface Config {
  nodeEnv: NodeEnv;
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  bcryptCost: number;
  /** Folder with the built React app, served by Express in production (deploy spec DP-1). */
  staticDir?: string | undefined;
}

/** Thrown when the environment can't produce a valid configuration. */
export class ConfigError extends Error {
  override name = 'ConfigError';
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']),
  PORT: z.coerce.number().int().min(1).max(65535),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(32, 'must be at least 32 characters'),
  BCRYPT_COST: z.coerce.number().int().min(4).max(15),
  STATIC_DIR: z.string().min(1).optional(),
});

/**
 * Reads and validates the environment once, at startup (architecture §11).
 * There are no silent defaults: a missing or invalid variable stops the app.
 */
export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map(
      (issue) => `${issue.path.join('.')}: ${issue.message}`,
    );
    throw new ConfigError(`Invalid environment configuration. ${problems.join('; ')}`);
  }

  const {
    NODE_ENV: nodeEnv,
    PORT: port,
    DATABASE_URL: databaseUrl,
    JWT_SECRET: jwtSecret,
    BCRYPT_COST: bcryptCost,
    STATIC_DIR: staticDir,
  } = parsed.data;
  if (nodeEnv === 'test') assertTestDatabase(databaseUrl);
  if (nodeEnv === 'production') assertNotTestDatabase(databaseUrl);

  return { nodeEnv, port, databaseUrl, jwtSecret, bcryptCost, staticDir };
}

function databaseNameOf(databaseUrl: string): string {
  return URL.canParse(databaseUrl) ? new URL(databaseUrl).pathname.slice(1) : '';
}

/** The test suite wipes *_test databases, so production must never point at one (deploy spec C8). */
function assertNotTestDatabase(databaseUrl: string): void {
  if (databaseNameOf(databaseUrl).endsWith('_test')) {
    throw new ConfigError('NODE_ENV is production, so DATABASE_URL must not be a *_test database.');
  }
}

/**
 * Tests truncate tables, so they must never run against development data
 * (development workflow §3.3).
 */
function assertTestDatabase(databaseUrl: string): void {
  const databaseName = databaseNameOf(databaseUrl);
  if (!databaseName.endsWith('_test')) {
    throw new ConfigError(
      `NODE_ENV is test, so DATABASE_URL must point at a database whose name ends in _test (got "${databaseName}").`,
    );
  }
}
