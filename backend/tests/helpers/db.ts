import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../src/generated/prisma/client.js';
import { loadConfig } from '../../src/config/config.js';

let prisma: PrismaClient | undefined;

/** One Prisma client for the test database, shared by a test file. */
export function testPrisma(): PrismaClient {
  if (!prisma) {
    const { databaseUrl } = loadConfig(process.env);
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  }
  return prisma;
}

/** Empties every table so each test starts clean (development workflow §3.1). */
export async function resetDatabase(): Promise<void> {
  await testPrisma().$executeRaw`TRUNCATE TABLE bookings, events, users RESTART IDENTITY CASCADE`;
}

export async function disconnectTestPrisma(): Promise<void> {
  await prisma?.$disconnect();
  prisma = undefined;
}
