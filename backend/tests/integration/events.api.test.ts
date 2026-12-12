import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { signedInAs } from '../helpers/auth.js';
import { buildBooking, buildEvent } from '../helpers/builders.js';
import { createControllableClock } from '../helpers/controllable-clock.js';
import { disconnectTestPrisma, resetDatabase, testPrisma } from '../helpers/db.js';
import { buildTestApp } from '../helpers/test-app.js';

const NOW = new Date('2030-01-01T10:00:00.000Z');
const validEvent = {
  code: ' conf-26 ',
  name: 'Tech Conference',
  venue: 'Bengaluru',
  category: 'conference',
  startsAt: '2030-03-01T18:30:00+05:30',
  ticketPrice: '1500',
  seatsAvailable: 100,
};

let app: ReturnType<typeof buildTestApp>;
let admin: string;
let user: { userId: string; header: string };

beforeEach(async () => {
  await resetDatabase();
  app = buildTestApp({ clock: createControllableClock(NOW).now });
  admin = (await signedInAs('admin')).header;
  user = await signedInAs('user');
});
afterAll(disconnectTestPrisma);

const create = (body: object, auth = admin) =>
  request(app).post('/api/events').set('Authorization', auth).send(body);

describe('POST /api/events', () => {
  it('E9: creates an event, normalising the code, time zone and price', async () => {
    const res = await create(validEvent);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      code: 'CONF-26',
      name: 'Tech Conference',
      venue: 'Bengaluru',
      category: 'conference',
      startsAt: '2030-03-01T13:00:00.000Z',
      ticketPrice: '1500.00',
      seatsAvailable: 100,
    });
  });

  it.each([
    ['a negative price', { ticketPrice: '-1' }, 'ticketPrice'],
    ['a price with 3 decimals', { ticketPrice: '1.234' }, 'ticketPrice'],
    ['a numeric price', { ticketPrice: 15 }, 'ticketPrice'],
    ['an unknown category', { category: 'opera' }, 'category'],
    ['fractional seats', { seatsAvailable: 1.5 }, 'seatsAvailable'],
    ['negative seats', { seatsAvailable: -1 }, 'seatsAvailable'],
    ['seats above 2,147,483,647', { seatsAvailable: 2_147_483_648 }, 'seatsAvailable'],
    ['a start time without an offset', { startsAt: '2030-03-01T18:30:00' }, 'startsAt'],
    ['a malformed code', { code: 'BAD CODE!' }, 'code'],
    ['an extra field', { capacity: 10 }, 'capacity'],
  ])('E11: rejects %s with 400', async (_case, change, field) => {
    const res = await create({ ...validEvent, ...change });

    expect(res.status).toBe(400);
    expect(res.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ field })]),
    );
    expect(await testPrisma().event.count()).toBe(0);
  });

  it('E3: rejects a start time that is not in the future with 422', async () => {
    const res = await create({ ...validEvent, startsAt: NOW.toISOString() });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('EVENT_IN_PAST');
  });

  it('E2: rejects a duplicate code in another case with 409 (IT-16)', async () => {
    await create(validEvent);
    const res = await create({ ...validEvent, code: 'CONF-26' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EVENT_CODE_TAKEN');
  });

  it('E10: is admin-only', async () => {
    expect((await create(validEvent, user.header)).status).toBe(403);
    expect((await request(app).post('/api/events').send(validEvent)).status).toBe(401);
  });
});

describe('GET /api/events', () => {
  it('E12: lists only future events, soonest first, including sold-out ones', async () => {
    await buildEvent({ code: 'LATER', startsAt: new Date('2030-05-01T00:00:00Z') });
    await buildEvent({
      code: 'SOLD-OUT',
      startsAt: new Date('2030-02-01T00:00:00Z'),
      seatsAvailable: 0n,
    });
    await buildEvent({ code: 'PAST', startsAt: new Date('2029-12-31T00:00:00Z') });
    await buildEvent({ code: 'NOW', startsAt: NOW });

    const res = await request(app).get('/api/events').set('Authorization', user.header);

    expect(res.status).toBe(200);
    expect(res.body.map((e: { code: string }) => e.code)).toEqual(['SOLD-OUT', 'LATER']);
  });

  it('requires a token', async () => {
    expect((await request(app).get('/api/events')).status).toBe(401);
  });

  it('E19: returns seats above the integer range as an exact JSON number (IT-10c)', async () => {
    await buildEvent({ seatsAvailable: 3_000_000_000n });
    const res = await request(app).get('/api/events').set('Authorization', user.header);
    expect(res.body[0].seatsAvailable).toBe(3_000_000_000);
  });
});

describe('GET /api/events/search', () => {
  beforeEach(async () => {
    await buildEvent({
      code: 'ROCK',
      name: 'Rock Night',
      venue: 'Mumbai Arena',
      category: 'concert',
      startsAt: new Date('2030-02-01T00:00:00Z'),
      ticketPrice: '500.00',
    });
    await buildEvent({
      code: 'JAZZ',
      name: 'Jazz Evening',
      venue: 'Delhi Hall',
      category: 'concert',
      startsAt: new Date('2030-03-01T00:00:00Z'),
      ticketPrice: '1000.00',
    });
    await buildEvent({
      code: 'CRICKET',
      name: 'Cricket Final',
      venue: 'Mumbai Stadium',
      category: 'sports',
      startsAt: new Date('2030-04-01T00:00:00Z'),
      ticketPrice: '2000.00',
    });
    await buildEvent({
      code: 'OLD-ROCK',
      name: 'Rock Night',
      venue: 'Mumbai Arena',
      category: 'concert',
      startsAt: new Date('2029-01-01T00:00:00Z'),
    });
  });

  const search = async (query: Record<string, string>) => {
    const res = await request(app)
      .get('/api/events/search')
      .query(query)
      .set('Authorization', user.header);
    return {
      status: res.status,
      codes: Array.isArray(res.body) ? res.body.map((e: { code: string }) => e.code) : res.body,
    };
  };

  it.each([
    [{ name: 'rock' }, ['ROCK']],
    [{ venue: 'MUMBAI' }, ['ROCK', 'CRICKET']],
    [{ category: 'concert' }, ['ROCK', 'JAZZ']],
    [{ from: '2030-03-01T00:00:00Z' }, ['JAZZ', 'CRICKET']],
    [{ to: '2030-03-01T00:00:00Z' }, ['ROCK', 'JAZZ']],
    [{ minPrice: '1000' }, ['JAZZ', 'CRICKET']],
    [{ maxPrice: '1000.00' }, ['ROCK', 'JAZZ']],
    [{ venue: 'mumbai', category: 'sports' }, ['CRICKET']],
    [{ minPrice: '600', maxPrice: '1999.99' }, ['JAZZ']],
    [{}, ['ROCK', 'JAZZ', 'CRICKET']],
  ])('E13: %o finds %o', async (query, expected) => {
    expect(await search(query)).toEqual({ status: 200, codes: expected });
  });

  it('E13b: treats %, _ and \\ in name and venue as ordinary characters', async () => {
    await buildEvent({
      code: 'PERCENT',
      name: '100% Live',
      venue: 'Hall_7 \\ East',
      startsAt: new Date('2030-05-01T00:00:00Z'),
    });

    // Without escaping, % and _ are SQL LIKE wildcards and would match every event.
    expect(await search({ name: '%' })).toEqual({ status: 200, codes: ['PERCENT'] });
    expect(await search({ name: '100%' })).toEqual({ status: 200, codes: ['PERCENT'] });
    expect(await search({ venue: '_' })).toEqual({ status: 200, codes: ['PERCENT'] });
    expect(await search({ venue: 'l_7' })).toEqual({ status: 200, codes: ['PERCENT'] });
    expect(await search({ venue: '\\' })).toEqual({ status: 200, codes: ['PERCENT'] });
    expect(await search({ name: 'R_ck' })).toEqual({ status: 200, codes: [] });
  });

  it.each([
    { minPrice: '100', maxPrice: '50' },
    { from: '2030-05-01T00:00:00Z', to: '2030-02-01T00:00:00Z' },
    { category: 'opera' },
    { minPrice: 'cheap' },
    { colour: 'red' },
  ])('E14: rejects %o with 400', async (query) => {
    expect((await search(query)).status).toBe(400);
  });
});

describe('PUT /api/events/:id', () => {
  const details = {
    code: 'CONF-26',
    name: 'Renamed',
    venue: 'Pune',
    category: 'conference',
    startsAt: '2030-04-01T10:00:00Z',
    ticketPrice: '999.99',
  };

  it('replaces the editable fields and never the seats', async () => {
    const event = await buildEvent({ seatsAvailable: 7n });
    const res = await request(app)
      .put(`/api/events/${event.id}`)
      .set('Authorization', admin)
      .send(details);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      ...details,
      startsAt: '2030-04-01T10:00:00.000Z',
      seatsAvailable: 7,
    });
  });

  it('E15: rejects a seatsAvailable field with 400 and leaves seats unchanged (IT-18)', async () => {
    const event = await buildEvent({ seatsAvailable: 7n });
    const res = await request(app)
      .put(`/api/events/${event.id}`)
      .set('Authorization', admin)
      .send({ ...details, seatsAvailable: 500 });

    expect(res.status).toBe(400);
    expect(
      (await testPrisma().event.findUniqueOrThrow({ where: { id: event.id } })).seatsAvailable,
    ).toBe(7n);
  });

  it('E16: rejects another event’s code with 409 (IT-16)', async () => {
    await buildEvent({ code: 'CONF-26' });
    const other = await buildEvent();
    const res = await request(app)
      .put(`/api/events/${other.id}`)
      .set('Authorization', admin)
      .send({ ...details, code: ' conf-26' });
    expect(res.status).toBe(409);
  });

  it('answers 404 for an unknown event and 403 for a regular user', async () => {
    const event = await buildEvent();
    expect(
      (
        await request(app)
          .put('/api/events/00000000-0000-0000-0000-000000000000')
          .set('Authorization', admin)
          .send(details)
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .put(`/api/events/${event.id}`)
          .set('Authorization', user.header)
          .send(details)
      ).status,
    ).toBe(403);
  });
});

describe('DELETE /api/events/:id', () => {
  it('E17: deletes an event without bookings', async () => {
    const event = await buildEvent();
    const res = await request(app).delete(`/api/events/${event.id}`).set('Authorization', admin);
    expect(res.status).toBe(204);
    expect(await testPrisma().event.count()).toBe(0);
  });

  it('E17: refuses an event with only a cancelled booking (IT-7)', async () => {
    const event = await buildEvent();
    await buildBooking(user.userId, event.id, { status: 'cancelled' });

    const res = await request(app).delete(`/api/events/${event.id}`).set('Authorization', admin);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EVENT_HAS_BOOKINGS');
    expect(await testPrisma().event.count()).toBe(1);
    expect(await testPrisma().booking.count()).toBe(1);
  });

  it('E20: treats a malicious id as not found and leaves the table alone (IT-13)', async () => {
    await buildEvent();
    const res = await request(app)
      .delete(`/api/events/${encodeURIComponent('1; DROP TABLE events')}`)
      .set('Authorization', admin);
    expect(res.status).toBe(404);
    expect(await testPrisma().event.count()).toBe(1);
  });

  it('is admin-only', async () => {
    const event = await buildEvent();
    expect(
      (await request(app).delete(`/api/events/${event.id}`).set('Authorization', user.header))
        .status,
    ).toBe(403);
  });
});

describe('POST /api/events/:id/add-seats', () => {
  const addSeats = (id: string, body: object, auth = admin) =>
    request(app).post(`/api/events/${id}/add-seats`).set('Authorization', auth).send(body);

  it('E7, E21: adds seats and updates updated_at (IT-14)', async () => {
    const event = await buildEvent({ seatsAvailable: 10n });
    const res = await addSeats(event.id, { seats: 50 });

    expect(res.status).toBe(200);
    expect(res.body.seatsAvailable).toBe(60);
    const after = await testPrisma().event.findUniqueOrThrow({ where: { id: event.id } });
    expect(after.updatedAt.getTime()).toBeGreaterThan(event.updatedAt.getTime());
  });

  it.each([0, -1, 1.5, '5', 2_147_483_648, 1e20])(
    'rejects seats of %s with 400 (IT-10b)',
    async (seats) => {
      const event = await buildEvent({ seatsAvailable: 10n });
      expect((await addSeats(event.id, { seats })).status).toBe(400);
      expect(
        (await testPrisma().event.findUniqueOrThrow({ where: { id: event.id } })).seatsAvailable,
      ).toBe(10n);
    },
  );

  it('E18: rejects a total above Number.MAX_SAFE_INTEGER with 422 (IT-10)', async () => {
    const nearLimit = BigInt(Number.MAX_SAFE_INTEGER) - 1n;
    const event = await buildEvent({ seatsAvailable: nearLimit });

    const res = await addSeats(event.id, { seats: 2 });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('SEAT_LIMIT_EXCEEDED');
    expect(
      (await testPrisma().event.findUniqueOrThrow({ where: { id: event.id } })).seatsAvailable,
    ).toBe(nearLimit);
  });

  it('E5: rejects an event that has started with 422', async () => {
    const event = await buildEvent({ startsAt: NOW });
    const res = await addSeats(event.id, { seats: 1 });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('EVENT_STARTED');
  });

  it('answers 404 for an unknown event and 403 for a regular user', async () => {
    const event = await buildEvent();
    expect((await addSeats('00000000-0000-0000-0000-000000000000', { seats: 1 })).status).toBe(404);
    expect((await addSeats(event.id, { seats: 1 }, user.header)).status).toBe(403);
  });
});
