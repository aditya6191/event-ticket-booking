import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { signedInAs } from '../helpers/auth.js';
import { buildEvent } from '../helpers/builders.js';
import { createControllableClock, type ControllableClock } from '../helpers/controllable-clock.js';
import { disconnectTestPrisma, resetDatabase, testPrisma } from '../helpers/db.js';
import { holdingEventLock, waitForLockWaiters } from '../helpers/locks.js';
import { buildTestApp } from '../helpers/test-app.js';

const NOW = new Date('2030-01-01T10:00:00.000Z');
const STARTS = new Date('2030-01-02T10:00:00.000Z');

let clock: ControllableClock;
let app: ReturnType<typeof buildTestApp>;
let alice: { userId: string; header: string };
let bob: { userId: string; header: string };

beforeEach(async () => {
  await resetDatabase();
  clock = createControllableClock(NOW);
  app = buildTestApp({ clock: clock.now });
  alice = await signedInAs('user');
  bob = await signedInAs('user');
});
afterAll(disconnectTestPrisma);

const book = (eventId: string, body: object, auth = alice.header) =>
  request(app).post(`/api/events/${eventId}/book`).set('Authorization', auth).send(body);
const cancel = (bookingId: string, auth = alice.header) =>
  request(app).post(`/api/bookings/${bookingId}/cancel`).set('Authorization', auth);
const seatsOf = async (eventId: string) =>
  (await testPrisma().event.findUniqueOrThrow({ where: { id: eventId } })).seatsAvailable;

describe('POST /api/events/:id/book', () => {
  it('B10: books tickets and returns the booking with its event', async () => {
    const event = await buildEvent({
      code: 'CONF-26',
      startsAt: STARTS,
      ticketPrice: '1500.00',
      seatsAvailable: 10n,
    });

    const res = await book(event.id, { tickets: 2 });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      eventId: event.id,
      tickets: 2,
      unitPrice: '1500.00',
      totalPrice: '3000.00',
      status: 'confirmed',
      bookedAt: NOW.toISOString(),
      cancelledAt: null,
      event: {
        id: event.id,
        code: 'CONF-26',
        name: 'Test Event',
        venue: 'Test Venue',
        startsAt: STARTS.toISOString(),
      },
    });
    expect(await seatsOf(event.id)).toBe(8n);
  });

  it.each([0, -1, 1.5, '5', 2_147_483_648, 1e20, undefined])(
    'B10: rejects tickets of %s with 400 (IT-10b)',
    async (tickets) => {
      const event = await buildEvent({ startsAt: STARTS, seatsAvailable: 10n });
      const res = await book(event.id, { tickets });
      expect(res.status).toBe(400);
      expect(await seatsOf(event.id)).toBe(10n);
    },
  );

  it('B2: rejects more tickets than are left with 422', async () => {
    const event = await buildEvent({ startsAt: STARTS, seatsAvailable: 1n });
    const res = await book(event.id, { tickets: 2 });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('NOT_ENOUGH_SEATS');
  });

  it('IT-6: rejects booking at exactly the start time', async () => {
    const event = await buildEvent({ startsAt: NOW });
    expect((await book(event.id, { tickets: 1 })).body.error.code).toBe('EVENT_STARTED');
  });

  it('IT-9: rejects a total over DECIMAL(12,2) with 422 and leaves seats unchanged', async () => {
    const event = await buildEvent({
      startsAt: STARTS,
      ticketPrice: '99999999.99',
      seatsAvailable: 1000n,
    });
    const res = await book(event.id, { tickets: 101 });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('TOTAL_TOO_LARGE');
    expect(await seatsOf(event.id)).toBe(1000n);
    expect(await testPrisma().booking.count()).toBe(0);
  });

  it('answers 404 for an unknown or malformed event id, and 401 without a token', async () => {
    expect((await book('00000000-0000-0000-0000-000000000000', { tickets: 1 })).status).toBe(404);
    expect((await book('not-a-uuid', { tickets: 1 })).status).toBe(404);
    expect((await request(app).post('/api/events/x/book').send({ tickets: 1 })).status).toBe(401);
  });

  it('lets an admin book like any user (Q-B4)', async () => {
    const event = await buildEvent({ startsAt: STARTS });
    const admin = await signedInAs('admin');
    expect((await book(event.id, { tickets: 1 }, admin.header)).status).toBe(201);
  });
});

describe('GET /api/bookings/me', () => {
  it('B11: lists only the caller’s bookings, newest first, cancelled included', async () => {
    const event = await buildEvent({ startsAt: STARTS, seatsAvailable: 10n });
    const first = (await book(event.id, { tickets: 1 })).body;
    clock.advance(60_000);
    const second = (await book(event.id, { tickets: 2 })).body;
    await book(event.id, { tickets: 1 }, bob.header);
    await cancel(first.id);

    const res = await request(app).get('/api/bookings/me').set('Authorization', alice.header);

    expect(res.status).toBe(200);
    expect(res.body.map((b: { id: string; status: string }) => [b.id, b.status])).toEqual([
      [second.id, 'confirmed'],
      [first.id, 'cancelled'],
    ]);
    expect(res.body[0].event.code).toBe(event.code);
  });
});

describe('POST /api/bookings/:id/cancel', () => {
  it('B5, IT-14: cancels, returns the seats and updates both rows’ updated_at', async () => {
    const event = await buildEvent({ startsAt: STARTS, seatsAvailable: 10n });
    const booked = (await book(event.id, { tickets: 3 })).body;
    const before = await testPrisma().booking.findUniqueOrThrow({ where: { id: booked.id } });
    const eventBefore = await testPrisma().event.findUniqueOrThrow({ where: { id: event.id } });
    clock.advance(60_000);

    const res = await cancel(booked.id);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      status: 'cancelled',
      cancelledAt: new Date(NOW.getTime() + 60_000).toISOString(),
    });
    expect(await seatsOf(event.id)).toBe(10n);
    const after = await testPrisma().booking.findUniqueOrThrow({ where: { id: booked.id } });
    const eventAfter = await testPrisma().event.findUniqueOrThrow({ where: { id: event.id } });
    expect(after.updatedAt.getTime()).toBeGreaterThan(before.updatedAt.getTime());
    expect(eventAfter.updatedAt.getTime()).toBeGreaterThan(eventBefore.updatedAt.getTime());
  });

  it('B6: refuses a second cancellation', async () => {
    const event = await buildEvent({ startsAt: STARTS });
    const booked = (await book(event.id, { tickets: 1 })).body;
    await cancel(booked.id);
    const res = await cancel(booked.id);
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('ALREADY_CANCELLED');
  });

  it('IT-11: refuses someone else’s booking with 403 and changes nothing', async () => {
    const event = await buildEvent({ startsAt: STARTS, seatsAvailable: 10n });
    const booked = (await book(event.id, { tickets: 2 })).body;

    const res = await cancel(booked.id, bob.header);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('NOT_BOOKING_OWNER');
    expect(
      (await testPrisma().booking.findUniqueOrThrow({ where: { id: booked.id } })).status,
    ).toBe('confirmed');
    expect(await seatsOf(event.id)).toBe(8n);
  });

  it('IT-6: refuses to cancel at exactly the start time', async () => {
    const event = await buildEvent({ startsAt: STARTS });
    const booked = (await book(event.id, { tickets: 1 })).body;
    clock.set(STARTS);
    expect((await cancel(booked.id)).body.error.code).toBe('EVENT_STARTED');
  });

  it('answers 404 for an unknown or malformed booking id', async () => {
    expect((await cancel('00000000-0000-0000-0000-000000000000')).status).toBe(404);
    expect((await cancel('1; DROP TABLE bookings')).status).toBe(404);
  });
});

describe('concurrency', () => {
  it('IT-1: parallel bookings never oversell', async () => {
    const event = await buildEvent({ startsAt: STARTS, seatsAvailable: 3n });
    const users = await Promise.all([1, 2, 3, 4, 5].map(() => signedInAs('user')));

    const results = await Promise.all(users.map((u) => book(event.id, { tickets: 1 }, u.header)));

    expect(results.map((r) => r.status).sort()).toEqual([201, 201, 201, 422, 422]);
    expect(await seatsOf(event.id)).toBe(0n);
    expect(await testPrisma().booking.count()).toBe(3);
  });

  it('IT-2: parallel cancels of one booking restore the seats once', async () => {
    const event = await buildEvent({ startsAt: STARTS, seatsAvailable: 10n });
    const booked = (await book(event.id, { tickets: 4 })).body;

    const results = await Promise.all([cancel(booked.id), cancel(booked.id)]);

    expect(results.map((r) => r.status).sort()).toEqual([200, 422]);
    expect(await seatsOf(event.id)).toBe(10n);
  });

  it('IT-3: a cancel waiting for the lock while the event starts is rejected', async () => {
    const event = await buildEvent({ startsAt: STARTS, seatsAvailable: 10n });
    const booked = (await book(event.id, { tickets: 2 })).body;
    let pending: Promise<request.Response> | undefined;

    await holdingEventLock(event.id, async () => {
      clock.set(new Date(STARTS.getTime() - 1000)); // one second before the start
      pending = cancel(booked.id).then((r) => r);
      await waitForLockWaiters();
      clock.set(STARTS); // the event starts while the cancel waits
    });
    const res = await pending!;

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('EVENT_STARTED');
    expect(
      (await testPrisma().booking.findUniqueOrThrow({ where: { id: booked.id } })).status,
    ).toBe('confirmed');
    expect(await seatsOf(event.id)).toBe(8n);
  });

  it('IT-4: a booking waiting for the lock while the event starts is rejected', async () => {
    const event = await buildEvent({ startsAt: STARTS, seatsAvailable: 10n });
    let pending: Promise<request.Response> | undefined;

    await holdingEventLock(event.id, async () => {
      pending = book(event.id, { tickets: 1 }).then((r) => r);
      await waitForLockWaiters();
      clock.set(STARTS);
    });
    const res = await pending!;

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('EVENT_STARTED');
    expect(await seatsOf(event.id)).toBe(10n);
    expect(await testPrisma().booking.count()).toBe(0);
  });

  describe('IT-8: deleting an event while a booking for it is in progress', () => {
    const remove = (eventId: string, adminHeader: string) =>
      request(app).delete(`/api/events/${eventId}`).set('Authorization', adminHeader);

    // The test holds the event lock, queues both requests in a known order, then lets go.
    // Whichever runs second sees the first one's result; there is never a booking without its event.
    it('booking first: the booking succeeds and the delete is refused with 409', async () => {
      const event = await buildEvent({ startsAt: STARTS, seatsAvailable: 10n });
      const admin = await signedInAs('admin');
      let booking: Promise<request.Response> | undefined;
      let deletion: Promise<request.Response> | undefined;

      await holdingEventLock(event.id, async () => {
        booking = book(event.id, { tickets: 1 }).then((r) => r);
        await waitForLockWaiters(1);
        deletion = remove(event.id, admin.header).then((r) => r);
        await waitForLockWaiters(2);
      });

      expect((await booking!).status).toBe(201);
      expect((await deletion!).body.error.code).toBe('EVENT_HAS_BOOKINGS');
      expect(await testPrisma().event.count()).toBe(1);
      expect(await testPrisma().booking.count()).toBe(1);
    });

    it('delete first: the event is deleted and the booking gets 404', async () => {
      const event = await buildEvent({ startsAt: STARTS, seatsAvailable: 10n });
      const admin = await signedInAs('admin');
      let booking: Promise<request.Response> | undefined;
      let deletion: Promise<request.Response> | undefined;

      await holdingEventLock(event.id, async () => {
        deletion = remove(event.id, admin.header).then((r) => r);
        await waitForLockWaiters(1);
        booking = book(event.id, { tickets: 1 }).then((r) => r);
        await waitForLockWaiters(2);
      });

      expect((await deletion!).status).toBe(204);
      expect((await booking!).status).toBe(404);
      expect(await testPrisma().event.count()).toBe(0);
      expect(await testPrisma().booking.count()).toBe(0);
    });
  });

  it('IT-19: a request stuck behind a lock for over 4 s gets 503 before the lock is released', async () => {
    const event = await buildEvent({ startsAt: STARTS, seatsAvailable: 10n });
    let pending: Promise<request.Response> | undefined;
    let releasedAt = 0;
    let answeredAt = 0;
    const startedAt = Date.now();

    await holdingEventLock(
      event.id,
      async () => {
        pending = book(event.id, { tickets: 1 }).then((r) => {
          answeredAt = Date.now();
          return r;
        });
        await waitForLockWaiters();
        await new Promise((resolve) => setTimeout(resolve, 5000)); // hold past the 4 s lock timeout
        releasedAt = Date.now();
      },
      8000,
    );
    const res = await pending!;

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('SERVICE_BUSY');
    expect(answeredAt).toBeLessThan(releasedAt);
    expect(answeredAt - startedAt).toBeGreaterThanOrEqual(3900);
    expect(await seatsOf(event.id)).toBe(10n);
    expect(await testPrisma().booking.count()).toBe(0);
  }, 15_000);

  it('IT-19: a business-rule failure behind the same lock is still its own 422, not 503', async () => {
    const event = await buildEvent({ startsAt: STARTS, seatsAvailable: 10n });
    let pending: Promise<request.Response> | undefined;

    await holdingEventLock(event.id, async () => {
      pending = book(event.id, { tickets: 11 }).then((r) => r);
      await waitForLockWaiters();
    });

    expect((await pending!).body.error.code).toBe('NOT_ENOUGH_SEATS');
  });
});
