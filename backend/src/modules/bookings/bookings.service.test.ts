import { beforeEach, describe, expect, it } from 'vitest';
import { InMemoryBookingsRepository } from '../../../tests/fakes/in-memory-bookings.repository.js';
import { createControllableClock } from '../../../tests/helpers/controllable-clock.js';
import { BookingsService } from './bookings.service.js';

const NOW = new Date('2030-01-01T10:00:00.000Z');
const STARTS = new Date('2030-01-02T10:00:00.000Z');
const ALICE = 'alice-id';
const BOB = 'bob-id';
const missing = '00000000-0000-0000-0000-000000000000';

let repo: InMemoryBookingsRepository;
let clock: ReturnType<typeof createControllableClock>;
let service: BookingsService;

beforeEach(() => {
  repo = new InMemoryBookingsRepository();
  repo.events.push({
    id: 'event-1',
    code: 'CONF-26',
    name: 'Tech Conference',
    venue: 'Bengaluru',
    category: 'conference',
    startsAt: STARTS,
    ticketPrice: '1500.00',
    seatsAvailable: 10n,
  });
  clock = createControllableClock(NOW);
  service = new BookingsService(repo, clock.now);
});

const seats = () => repo.events[0]?.seatsAvailable;

describe('BookingsService.book', () => {
  it('B1: books tickets at the current price and takes the seats', async () => {
    const booking = await service.book(ALICE, 'event-1', 2);

    expect(booking).toMatchObject({
      userId: ALICE,
      eventId: 'event-1',
      tickets: 2,
      unitPrice: '1500.00',
      totalPrice: '3000.00',
      status: 'confirmed',
      bookedAt: NOW,
      cancelledAt: null,
      event: { code: 'CONF-26', name: 'Tech Conference' },
    });
    expect(seats()).toBe(8n);
  });

  it('B1: computes totals exactly, without floating point errors', async () => {
    repo.events[0]!.ticketPrice = '0.10';
    expect((await service.book(ALICE, 'event-1', 3)).totalPrice).toBe('0.30');
  });

  it('B2: rejects more tickets than seats available, leaving seats unchanged', async () => {
    await expect(service.book(ALICE, 'event-1', 11)).rejects.toMatchObject({
      status: 422,
      code: 'NOT_ENOUGH_SEATS',
    });
    expect(seats()).toBe(10n);
    expect(await service.book(ALICE, 'event-1', 10)).toMatchObject({ tickets: 10 });
  });

  it.each([
    ['exactly at the start', STARTS],
    ['after the start', new Date('2030-01-03T00:00:00.000Z')],
  ])('B3: rejects booking %s', async (_case, time) => {
    clock.set(time);
    await expect(service.book(ALICE, 'event-1', 1)).rejects.toMatchObject({
      status: 422,
      code: 'EVENT_STARTED',
    });
    expect(repo.bookings).toHaveLength(0);
  });

  it('B4: rejects a total above 9,999,999,999.99, leaving seats unchanged', async () => {
    repo.events[0]!.ticketPrice = '99999999.99';
    repo.events[0]!.seatsAvailable = 1000n;

    await expect(service.book(ALICE, 'event-1', 101)).rejects.toMatchObject({
      status: 422,
      code: 'TOTAL_TOO_LARGE',
    });
    expect(seats()).toBe(1000n);
    expect((await service.book(ALICE, 'event-1', 100)).totalPrice).toBe('9999999999.00');
  });

  it('B9: reports an unknown event as not found', async () => {
    await expect(service.book(ALICE, missing, 1)).rejects.toMatchObject({
      status: 404,
      code: 'EVENT_NOT_FOUND',
    });
  });
});

describe('BookingsService.cancel', () => {
  it('B5: cancels the booking and returns its seats', async () => {
    const booking = await service.book(ALICE, 'event-1', 3);
    clock.advance(60_000);

    const cancelled = await service.cancel(ALICE, booking.id);

    expect(cancelled).toMatchObject({
      status: 'cancelled',
      cancelledAt: new Date(NOW.getTime() + 60_000),
    });
    expect(seats()).toBe(10n);
  });

  it('B6: refuses a second cancellation and returns the seats only once', async () => {
    const booking = await service.book(ALICE, 'event-1', 3);
    await service.cancel(ALICE, booking.id);

    await expect(service.cancel(ALICE, booking.id)).rejects.toMatchObject({
      status: 422,
      code: 'ALREADY_CANCELLED',
    });
    expect(seats()).toBe(10n);
  });

  it('B7: refuses to cancel someone else’s booking', async () => {
    const booking = await service.book(ALICE, 'event-1', 3);

    await expect(service.cancel(BOB, booking.id)).rejects.toMatchObject({
      status: 403,
      code: 'NOT_BOOKING_OWNER',
    });
    expect(repo.bookings[0]?.status).toBe('confirmed');
    expect(seats()).toBe(7n);
  });

  it('B8: refuses to cancel at exactly the start time', async () => {
    const booking = await service.book(ALICE, 'event-1', 3);
    clock.set(STARTS);

    await expect(service.cancel(ALICE, booking.id)).rejects.toMatchObject({
      status: 422,
      code: 'EVENT_STARTED',
    });
    expect(seats()).toBe(7n);
  });

  it('B9: reports an unknown booking as not found', async () => {
    await expect(service.cancel(ALICE, missing)).rejects.toMatchObject({
      status: 404,
      code: 'BOOKING_NOT_FOUND',
    });
  });
});

describe('BookingsService.listForUser', () => {
  it('returns only the caller’s bookings, newest first, cancelled included', async () => {
    const first = await service.book(ALICE, 'event-1', 1);
    clock.advance(1000);
    const second = await service.book(ALICE, 'event-1', 2);
    await service.book(BOB, 'event-1', 1);
    await service.cancel(ALICE, first.id);

    const mine = await service.listForUser(ALICE);

    expect(mine.map((b) => [b.id, b.status])).toEqual([
      [second.id, 'confirmed'],
      [first.id, 'cancelled'],
    ]);
  });
});
