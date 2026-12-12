import type { Event } from '../events/index.js';

export type BookingStatus = 'confirmed' | 'cancelled';

export interface Booking {
  id: string;
  userId: string;
  eventId: string;
  tickets: number;
  /** Decimal strings with two places (D13). */
  unitPrice: string;
  totalPrice: string;
  status: BookingStatus;
  bookedAt: Date;
  cancelledAt: Date | null;
}

export interface EventSummary {
  id: string;
  code: string;
  name: string;
  venue: string;
  startsAt: Date;
}

export interface BookingWithEvent extends Booking {
  event: EventSummary;
}

export type NewBooking = Omit<Booking, 'id' | 'status' | 'cancelledAt'>;

/** Everything a booking or cancellation does inside its one transaction (D21). */
export interface BookingTransaction {
  /** Locks the event row (`FOR UPDATE`). Must be called first. */
  lockEvent(eventId: string): Promise<Event | null>;
  reserveSeats(eventId: string, seats: bigint): Promise<void>;
  releaseSeats(eventId: string, seats: bigint): Promise<void>;
  insert(booking: NewBooking): Promise<Booking>;
  /** Current status, read after the event lock is held. */
  findStatus(bookingId: string): Promise<BookingStatus | null>;
  markCancelled(bookingId: string, userId: string, at: Date): Promise<Booking>;
}

export interface BookingsRepository {
  findById(id: string): Promise<Booking | null>;
  findByUser(userId: string): Promise<BookingWithEvent[]>;
  findWithEvent(id: string): Promise<BookingWithEvent | null>;
  inTransaction<T>(work: (tx: BookingTransaction) => Promise<T>): Promise<T>;
}
