import { beforeEach, describe, expect, it } from 'vitest';
import { createControllableClock } from '../../../tests/helpers/controllable-clock.js';
import { InMemoryEventsRepository } from '../../../tests/fakes/in-memory-events.repository.js';
import { EventsService } from './events.service.js';
import type { NewEvent } from './events.types.js';

const now = new Date('2030-01-01T10:00:00.000Z');
const tomorrow = new Date('2030-01-02T10:00:00.000Z');

const conference: NewEvent = {
  code: 'CONF-26',
  name: 'Tech Conference',
  venue: 'Bengaluru',
  category: 'conference',
  startsAt: tomorrow,
  ticketPrice: '1500.00',
  seatsAvailable: 100n,
};

let repo: InMemoryEventsRepository;
let clock: ReturnType<typeof createControllableClock>;
let service: EventsService;

beforeEach(() => {
  repo = new InMemoryEventsRepository();
  clock = createControllableClock(now);
  service = new EventsService(repo, clock.now);
});

const errorWith = (code: string) => expect.objectContaining({ code });

describe('EventsService.create', () => {
  it('E1: trims and uppercases the event code', async () => {
    const event = await service.create({ ...conference, code: ' conf-26 ' });
    expect(event.code).toBe('CONF-26');
  });

  it('E2: rejects a code another event already has, in any case', async () => {
    await service.create(conference);
    await expect(service.create({ ...conference, code: 'conf-26' })).rejects.toEqual(
      errorWith('EVENT_CODE_TAKEN'),
    );
  });

  it.each([
    ['exactly now', now],
    ['in the past', new Date('2029-12-31T00:00:00.000Z')],
  ])('E3: rejects a start time %s', async (_case, startsAt) => {
    await expect(service.create({ ...conference, startsAt })).rejects.toMatchObject({
      status: 422,
      code: 'EVENT_IN_PAST',
    });
  });
});

describe('EventsService.update', () => {
  it('E4: allows an event to keep its own code and normalises a new one', async () => {
    const event = await service.create(conference);
    const updated = await service.update(event.id, {
      ...conference,
      code: ' conf-26 ',
      name: 'Renamed',
    });
    expect(updated).toMatchObject({ code: 'CONF-26', name: 'Renamed', seatsAvailable: 100n });
  });

  it('E2: rejects another event’s code', async () => {
    await service.create(conference);
    const other = await service.create({ ...conference, code: 'OTHER' });
    await expect(service.update(other.id, conference)).rejects.toEqual(
      errorWith('EVENT_CODE_TAKEN'),
    );
  });

  it('E3: rejects moving an event into the past', async () => {
    const event = await service.create(conference);
    await expect(service.update(event.id, { ...conference, startsAt: now })).rejects.toEqual(
      errorWith('EVENT_IN_PAST'),
    );
  });
});

describe('EventsService.addSeats', () => {
  it('E7: adds exactly the given number of seats', async () => {
    const event = await service.create(conference);
    expect((await service.addSeats(event.id, 50)).seatsAvailable).toBe(150n);
  });

  it('E5: rejects an event that has started, leaving seats unchanged', async () => {
    const event = await service.create(conference);
    clock.set(tomorrow);
    await expect(service.addSeats(event.id, 5)).rejects.toMatchObject({
      status: 422,
      code: 'EVENT_STARTED',
    });
    expect(repo.events[0]?.seatsAvailable).toBe(100n);
  });

  it('E6: rejects a total above Number.MAX_SAFE_INTEGER, leaving seats unchanged', async () => {
    const nearLimit = BigInt(Number.MAX_SAFE_INTEGER) - 10n;
    const event = await service.create({ ...conference, seatsAvailable: nearLimit });
    await expect(service.addSeats(event.id, 11)).rejects.toMatchObject({
      status: 422,
      code: 'SEAT_LIMIT_EXCEEDED',
    });
    expect(repo.events[0]?.seatsAvailable).toBe(nearLimit);
    expect((await service.addSeats(event.id, 10)).seatsAvailable).toBe(
      BigInt(Number.MAX_SAFE_INTEGER),
    );
  });
});

describe('EventsService unknown ids', () => {
  const missing = '00000000-0000-0000-0000-000000000000';

  it('E8: reports EVENT_NOT_FOUND for update, delete and add seats', async () => {
    for (const attempt of [
      service.update(missing, conference),
      service.delete(missing),
      service.addSeats(missing, 1),
    ]) {
      await expect(attempt).rejects.toMatchObject({ status: 404, code: 'EVENT_NOT_FOUND' });
    }
  });
});

describe('EventsService.listUpcoming', () => {
  it('asks the repository for events after the clock’s current time', async () => {
    await service.create(conference);
    clock.set(tomorrow);
    expect(await service.listUpcoming()).toEqual([]);
  });
});
