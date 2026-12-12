// Creates the admin account from ADMIN_EMAIL, ADMIN_PASSWORD and ADMIN_NAME (D4). Admins can't
// register through the API, so this is the only way one comes to exist. With SEED_SAMPLE_EVENTS
// set to "true", it also adds a few sample events for reviewers when there are none (Q-D7).
// Safe to run repeatedly.
import { existsSync } from 'node:fs';
import { loadConfig } from '../src/config/config.js';
import { BcryptPasswordHasher, normaliseEmail } from '../src/modules/auth/index.js';
import { createPrismaClient } from '../src/shared/db/prisma.js';

if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');

const config = loadConfig(process.env);
const { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME, SEED_SAMPLE_EVENTS } = process.env;
if (!ADMIN_EMAIL || !ADMIN_PASSWORD || !ADMIN_NAME) {
  throw new Error('Set ADMIN_EMAIL, ADMIN_PASSWORD and ADMIN_NAME to seed the admin account.');
}

const daysFromNow = (days: number, hour: number) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(hour, 0, 0, 0);
  return date;
};

const sampleEvents = [
  {
    code: 'ROCK-ARENA',
    name: 'Rock Night Live',
    venue: 'NSCI Dome, Mumbai',
    category: 'concert',
    startsAt: daysFromNow(5, 19),
    ticketPrice: '1499.00',
    seatsAvailable: 250n,
  },
  {
    code: 'JAZZ-EVE',
    name: 'Jazz by the Bay',
    venue: 'Royal Opera House, Mumbai',
    category: 'concert',
    startsAt: daysFromNow(12, 20),
    ticketPrice: '899.00',
    seatsAvailable: 8n,
  },
  {
    code: 'DEVCONF-26',
    name: 'DevConf India',
    venue: 'BIEC, Bengaluru',
    category: 'conference',
    startsAt: daysFromNow(20, 9),
    ticketPrice: '2500.00',
    seatsAvailable: 500n,
  },
  {
    code: 'IPL-FINAL',
    name: 'T20 League Final',
    venue: 'Narendra Modi Stadium, Ahmedabad',
    category: 'sports',
    startsAt: daysFromNow(9, 19),
    ticketPrice: '3500.00',
    seatsAvailable: 0n,
  },
  {
    code: 'HAMLET',
    name: 'Hamlet',
    venue: 'Prithvi Theatre, Mumbai',
    category: 'theatre',
    startsAt: daysFromNow(3, 18),
    ticketPrice: '600.00',
    seatsAvailable: 40n,
  },
  {
    code: 'FREE-TALK',
    name: 'Open Source Meetup',
    venue: 'Bangalore International Centre',
    category: 'conference',
    startsAt: daysFromNow(7, 17),
    ticketPrice: '0.00',
    seatsAvailable: 60n,
  },
] as const;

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

  if (SEED_SAMPLE_EVENTS === 'true' && (await prisma.event.count()) === 0) {
    await prisma.event.createMany({ data: [...sampleEvents] });
    console.log(`Added ${sampleEvents.length} sample events.`);
  }
} finally {
  await prisma.$disconnect();
}
