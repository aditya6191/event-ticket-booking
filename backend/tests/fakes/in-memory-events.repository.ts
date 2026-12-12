import { randomUUID } from 'node:crypto';
import { ConflictError } from '../../src/shared/errors/app-errors.js';
import type {
  Event,
  EventDetails,
  EventSearch,
  EventsRepository,
  LockedEventOperations,
  NewEvent,
} from '../../src/modules/events/events.types.js';

/** Enough of the real repository's behaviour for service unit tests. No real locking. */
export class InMemoryEventsRepository implements EventsRepository {
  events: Event[] = [];
  /** Event ids that have bookings, to simulate the RESTRICT foreign key. */
  withBookings = new Set<string>();

  private assertCodeFree(code: string, exceptId?: string) {
    if (this.events.some((e) => e.code === code && e.id !== exceptId)) {
      throw new ConflictError('EVENT_CODE_TAKEN', `An event with code ${code} already exists.`);
    }
  }

  create(event: NewEvent): Promise<Event> {
    this.assertCodeFree(event.code);
    const created = { id: randomUUID(), ...event };
    this.events.push(created);
    return Promise.resolve({ ...created });
  }

  update(id: string, details: EventDetails): Promise<Event | null> {
    const event = this.events.find((e) => e.id === id);
    if (!event) return Promise.resolve(null);
    this.assertCodeFree(details.code, id);
    Object.assign(event, details);
    return Promise.resolve({ ...event });
  }

  delete(id: string): Promise<boolean> {
    if (this.withBookings.has(id)) {
      throw new ConflictError('EVENT_HAS_BOOKINGS', 'This event has bookings.');
    }
    const before = this.events.length;
    this.events = this.events.filter((e) => e.id !== id);
    return Promise.resolve(this.events.length < before);
  }

  findByCode(code: string): Promise<Event | null> {
    return Promise.resolve(this.events.find((e) => e.code === code) ?? null);
  }

  findUpcoming(now: Date, _search: EventSearch): Promise<Event[]> {
    return Promise.resolve(this.events.filter((e) => e.startsAt > now));
  }

  inTransaction<T>(work: (locked: LockedEventOperations) => Promise<T>): Promise<T> {
    return work({
      lock: (id) => Promise.resolve(this.events.find((e) => e.id === id) ?? null),
      incrementSeats: (id, seats) => {
        const event = this.events.find((e) => e.id === id)!;
        event.seatsAvailable += seats;
        return Promise.resolve({ ...event });
      },
    });
  }
}
