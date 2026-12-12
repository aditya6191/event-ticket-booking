// Prepares the test database for the Playwright journeys: migrations, empty tables, the admin
// account and a few events far in the future (the browser can't use the controllable clock,
// development workflow §3.4).
import { execSync } from 'node:child_process';
import { loadConfig } from '../../src/config/config.js';
import { BcryptPasswordHasher } from '../../src/modules/auth/index.js';
import { createPrismaClient } from '../../src/shared/db/prisma.js';
import { loadTestEnv } from '../setup/load-test-env.js';

loadTestEnv();
const config = loadConfig(process.env); // refuses anything but a *_test database
execSync('npx prisma migrate deploy', { stdio: 'inherit', env: process.env });

const prisma = createPrismaClient(config.databaseUrl);
try {
  await prisma.$executeRaw`TRUNCATE TABLE bookings, events, users RESTART IDENTITY CASCADE`;
  await prisma.user.create({
    data: {
      email: 'admin@e2e.test',
      name: 'E2E Admin',
      role: 'admin',
      passwordHash: await new BcryptPasswordHasher(config.bcryptCost).hash('admin-password'),
    },
  });
  await prisma.event.createMany({
    data: [
      {
        code: 'E2E-ROCK',
        name: 'Rock Night',
        venue: 'Mumbai Arena',
        category: 'concert',
        startsAt: new Date('2099-03-01T14:00:00Z'),
        ticketPrice: '500.00',
        seatsAvailable: 50n,
      },
      {
        code: 'E2E-JAZZ',
        name: 'Jazz Evening',
        venue: 'Delhi Hall',
        category: 'concert',
        startsAt: new Date('2099-04-01T14:00:00Z'),
        ticketPrice: '1200.00',
        seatsAvailable: 20n,
      },
      {
        code: 'E2E-CRICKET',
        name: 'Cricket Final',
        venue: 'Mumbai Stadium',
        category: 'sports',
        startsAt: new Date('2099-05-01T14:00:00Z'),
        ticketPrice: '2000.00',
        seatsAvailable: 0n,
      },
    ],
  });
  console.log('E2E database ready.');
} finally {
  await prisma.$disconnect();
}
