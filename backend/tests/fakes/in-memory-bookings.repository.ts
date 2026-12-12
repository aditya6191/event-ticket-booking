import { randomUUID } from 'node:crypto';
import type { Event } from '../../src/modules/events/index.js';
import type {
  Booking,
  BookingsRepository,
  BookingTransaction,
  BookingWithEvent,
} from '../../src/modules/bookings/bookings.types.js';

/**
 * In-memory bookings and events for service unit tests. Transactions are all-or-nothing: the
 * state is copied first and restored if the work throws, like a database rollback.
 */
export class InMemoryBookingsRepository implements BookingsRepository {
  events: Event[] = [];
  bookings: Booking[] = [];

  private withEvent(booking: Booking): BookingWithEvent {
    const { id, code, name, venue, startsAt } = this.events.find((e) => e.id === booking.eventId)!;
    return { ...booking, event: { id, code, name, venue, startsAt } };
  }

  findById(id: string) {
    return Promise.resolve(this.bookings.find((b) => b.id === id) ?? null);
  }

  findWithEvent(id: string) {
    const booking = this.bookings.find((b) => b.id === id);
    return Promise.resolve(booking ? this.withEvent(booking) : null);
  }

  findByUser(userId: string) {
    return Promise.resolve(
      this.bookings
        .filter((b) => b.userId === userId)
        .sort((a, b) => b.bookedAt.getTime() - a.bookedAt.getTime())
        .map((b) => this.withEvent(b)),
    );
  }

  async inTransaction<T>(work: (tx: BookingTransaction) => Promise<T>): Promise<T> {
    const snapshot = structuredClone({ events: this.events, bookings: this.bookings });
    const event = (id: string) => this.events.find((e) => e.id === id)!;
    try {
      return await work({
        lockEvent: (id) => Promise.resolve(this.events.find((e) => e.id === id) ?? null),
        reserveSeats: (id, seats) => {
          event(id).seatsAvailable -= seats;
          return Promise.resolve();
        },
        releaseSeats: (id, seats) => {
          event(id).seatsAvailable += seats;
          return Promise.resolve();
        },
        insert: (booking) => {
          const created: Booking = {
            id: randomUUID(),
            status: 'confirmed',
            cancelledAt: null,
            ...booking,
          };
          this.bookings.push(created);
          return Promise.resolve({ ...created });
        },
        findStatus: (id) => Promise.resolve(this.bookings.find((b) => b.id === id)?.status ?? null),
        markCancelled: (id, _userId, at) => {
          const booking = this.bookings.find((b) => b.id === id)!;
          Object.assign(booking, { status: 'cancelled', cancelledAt: at });
          return Promise.resolve({ ...booking });
        },
      });
    } catch (error) {
      this.events = snapshot.events;
      this.bookings = snapshot.bookings;
      throw error;
    }
  }
}
