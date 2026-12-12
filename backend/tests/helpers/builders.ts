import { randomUUID } from 'node:crypto';
import { testPrisma } from './db.js';

/** Test data builders (development workflow §3.1): small functions, no factory library. */
export async function buildEvent(
  overrides: Partial<{
    code: string;
    name: string;
    venue: string;
    category: 'concert' | 'conference' | 'sports' | 'theatre';
    startsAt: Date;
    ticketPrice: string;
    seatsAvailable: bigint;
  }> = {},
) {
  const id = randomUUID();
  return testPrisma().event.create({
    data: {
      id,
      code: `EV-${id.slice(0, 8).toUpperCase()}`,
      name: 'Test Event',
      venue: 'Test Venue',
      category: 'concert',
      startsAt: new Date('2030-06-01T10:00:00.000Z'),
      ticketPrice: '100.00',
      seatsAvailable: 10n,
      ...overrides,
    },
  });
}

export async function buildBooking(
  userId: string,
  eventId: string,
  overrides: Partial<{ tickets: number; status: 'confirmed' | 'cancelled' }> = {},
) {
  const { tickets = 1, status = 'confirmed' } = overrides;
  return testPrisma().booking.create({
    data: {
      userId,
      eventId,
      tickets,
      unitPrice: '100.00',
      totalPrice: (100 * tickets).toFixed(2),
      status,
      bookedAt: new Date('2030-01-01T09:00:00.000Z'),
      cancelledAt: status === 'cancelled' ? new Date('2030-01-01T09:30:00.000Z') : null,
    },
  });
}
