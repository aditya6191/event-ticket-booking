// Creates the admin account from ADMIN_EMAIL, ADMIN_PASSWORD and ADMIN_NAME (D4). Admins can't
// register through the API, so this is the only way one comes to exist. Safe to run repeatedly.
import { existsSync } from 'node:fs';
import { loadConfig } from '../src/config/config.js';
import { BcryptPasswordHasher, normaliseEmail } from '../src/modules/auth/index.js';
import { createPrismaClient } from '../src/shared/db/prisma.js';

if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');

const config = loadConfig(process.env);
const { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME } = process.env;
if (!ADMIN_EMAIL || !ADMIN_PASSWORD || !ADMIN_NAME) {
  throw new Error('Set ADMIN_EMAIL, ADMIN_PASSWORD and ADMIN_NAME to seed the admin account.');
}

const prisma = createPrismaClient(config.databaseUrl);
try {
  const email = normaliseEmail(ADMIN_EMAIL);
  const passwordHash = await new BcryptPasswordHasher(config.bcryptCost).hash(ADMIN_PASSWORD);
  await prisma.user.upsert({
    where: { email },
    create: { email, name: ADMIN_NAME.trim(), passwordHash, role: 'admin' },
    update: { role: 'admin' },
  });
  console.log(`Admin account ready: ${email}`);
} finally {
  await prisma.$disconnect();
}
