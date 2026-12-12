// Prisma 7 configuration. Prisma no longer reads .env itself, so this loads it with Node's
// built-in loader (slice 0 plan P5). Real environment variables, such as in CI, win.
import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

const envFile = process.env.NODE_ENV === 'test' ? '.env.test' : '.env';
if (existsSync(envFile)) process.loadEnvFile(envFile);

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // Not Prisma's env() helper: it throws when DATABASE_URL is unset, which broke `npm ci` on a
    // fresh clone (postinstall runs `prisma generate`, which needs no database). Commands that do
    // connect, such as migrate, still fail clearly if the URL is missing.
    url: process.env.DATABASE_URL ?? '',
  },
});
