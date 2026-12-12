import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { disconnectTestPrisma, resetDatabase, testPrisma } from '../helpers/db.js';

// IT-17: every CHECK and FK constraint is proved by writing an invalid row directly,
// bypassing the application. If the migration lost a constraint, its test fails.

const db = () => testPrisma();

async function insertUser(id = randomUUID(), email = `${id}@example.com`) {
  await db().$executeRaw`
    INSERT INTO users (id, email, password_hash, name) VALUES (${id}::uuid, ${email}, 'hash', 'Test')`;
  return id;
}

async function insertEvent(overrides: { code?: string; price?: string; seats?: bigint } = {}) {
  const id = randomUUID();
  const { code = `EV-${id.slice(0, 8)}`, price = '100.00', seats = 10n } = overrides;
  await db().$executeRaw`
    INSERT INTO events (id, code, name, venue, category, starts_at, ticket_price, seats_available)
    VALUES (${id}::uuid, ${code}, 'Event', 'Venue', 'concert', '2030-01-01T10:00:00Z',
            ${price}::decimal, ${seats})`;
  return id;
}

async function insertBooking(
  userId: string,
  eventId: string,
  row: {
    tickets?: number;
    unit?: string;
    total?: string;
    status?: string;
    cancelledAt?: Date | null;
  } = {},
) {
  const id = randomUUID();
  const {
    tickets = 2,
    unit = '100.00',
    total = '200.00',
    status = 'confirmed',
    cancelledAt = null,
  } = row;
  await db().$executeRaw`
    INSERT INTO bookings (id, user_id, event_id, tickets, unit_price, total_price, status, booked_at, cancelled_at)
    VALUES (${id}::uuid, ${userId}::uuid, ${eventId}::uuid, ${tickets}, ${unit}::decimal, ${total}::decimal,
            ${status}::booking_status, now(), ${cancelledAt})`;
  return id;
}

/** Postgres error message for a rejected write, so tests can assert on the constraint name. */
async function rejection(write: Promise<unknown>): Promise<string> {
  try {
    await write;
  } catch (error) {
    return String(error instanceof Error ? error.message : error);
  }
  throw new Error('Expected the database to reject the write');
}

beforeEach(resetDatabase);
afterAll(disconnectTestPrisma);

describe('schema constraints (IT-17)', () => {
  it('accepts a valid user, event and booking', async () => {
    const userId = await insertUser();
    const eventId = await insertEvent();
    await insertBooking(userId, eventId);
    const [row] = await db().$queryRaw<{ count: bigint }[]>`SELECT count(*) FROM bookings`;
    expect(row?.count).toBe(1n);
  });

  it('defaults a new user to the user role', async () => {
    const id = await insertUser();
    const [row] = await db().$queryRaw<
      { role: string }[]
    >`SELECT role::text FROM users WHERE id = ${id}::uuid`;
    expect(row?.role).toBe('user');
  });

  it('rejects a duplicate email (users_email_key)', async () => {
    await insertUser(randomUUID(), 'a@example.com');
    expect(await rejection(insertUser(randomUUID(), 'a@example.com'))).toContain('users_email_key');
  });

  it('rejects a duplicate event code (events_code_key)', async () => {
    await insertEvent({ code: 'CONF-26' });
    expect(await rejection(insertEvent({ code: 'CONF-26' }))).toContain('events_code_key');
  });

  it('rejects a negative ticket price', async () => {
    expect(await rejection(insertEvent({ price: '-0.01' }))).toContain(
      'events_ticket_price_non_negative',
    );
  });

  it('rejects negative seats', async () => {
    expect(await rejection(insertEvent({ seats: -1n }))).toContain(
      'events_seats_available_non_negative',
    );
  });

  it('stores seats above the integer range (bigint, D28)', async () => {
    const id = await insertEvent({ seats: 9_007_199_254_740_991n });
    const [row] = await db().$queryRaw<{ seats_available: bigint }[]>`
      SELECT seats_available FROM events WHERE id = ${id}::uuid`;
    expect(row?.seats_available).toBe(9_007_199_254_740_991n);
  });

  it('rejects zero tickets', async () => {
    const [u, e] = [await insertUser(), await insertEvent()];
    expect(await rejection(insertBooking(u, e, { tickets: 0, total: '0.00' }))).toContain(
      'bookings_tickets_positive',
    );
  });

  it('rejects a negative unit price', async () => {
    const [u, e] = [await insertUser(), await insertEvent()];
    expect(
      await rejection(insertBooking(u, e, { tickets: 1, unit: '-1.00', total: '-1.00' })),
    ).toContain('bookings_unit_price_non_negative');
  });

  it('rejects a total that is not unit price times tickets', async () => {
    const [u, e] = [await insertUser(), await insertEvent()];
    expect(await rejection(insertBooking(u, e, { total: '199.99' }))).toContain(
      'bookings_total_price_matches',
    );
  });

  it('rejects a cancelled booking without cancelled_at, and the reverse', async () => {
    const [u, e] = [await insertUser(), await insertEvent()];
    expect(await rejection(insertBooking(u, e, { status: 'cancelled' }))).toContain(
      'bookings_cancelled_at_matches_status',
    );
    expect(await rejection(insertBooking(u, e, { cancelledAt: new Date() }))).toContain(
      'bookings_cancelled_at_matches_status',
    );
  });

  it('rejects a booking for a missing user or event (foreign keys)', async () => {
    const [u, e] = [await insertUser(), await insertEvent()];
    expect(await rejection(insertBooking(randomUUID(), e))).toContain('bookings_user_id_fkey');
    expect(await rejection(insertBooking(u, randomUUID()))).toContain('bookings_event_id_fkey');
  });

  it('blocks deleting an event that has only a cancelled booking (D11)', async () => {
    const [u, e] = [await insertUser(), await insertEvent()];
    await insertBooking(u, e, { status: 'cancelled', cancelledAt: new Date() });
    expect(await rejection(db().$executeRaw`DELETE FROM events WHERE id = ${e}::uuid`)).toContain(
      'bookings_event_id_fkey',
    );
  });

  it('rejects an unknown category', async () => {
    expect(
      await rejection(db().$executeRaw`
        INSERT INTO events (id, code, name, venue, category, starts_at, ticket_price, seats_available)
        VALUES (gen_random_uuid(), 'X', 'n', 'v', 'opera', now(), 1, 1)`),
    ).toContain('event_category');
  });
});
