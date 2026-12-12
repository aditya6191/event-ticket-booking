// Prisma 7 configuration. Prisma no longer reads .env itself, so this loads it with Node's
// built-in loader (slice 0 plan P5). Real environment variables, such as in CI, win.
import { existsSync } from 'node:fs';
import { defineConfig, env } from 'prisma/config';

const envFile = process.env.NODE_ENV === 'test' ? '.env.test' : '.env';
if (existsSync(envFile)) process.loadEnvFile(envFile);

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: env('DATABASE_URL'),
  },
});
