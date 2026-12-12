import type { Clock } from '../../shared/clock.js';
import type { Booking, BookingsRepository, BookingWithEvent } from './bookings.types.js';

export class BookingsService {
  constructor(
    private readonly bookings: BookingsRepository,
    private readonly clock: Clock,
  ) {}

  book(_userId: string, _eventId: string, _tickets: number): Promise<BookingWithEvent> {
    throw new Error('Not implemented');
  }
  cancel(_userId: string, _bookingId: string): Promise<BookingWithEvent> {
    throw new Error('Not implemented');
  }
  listForUser(_userId: string): Promise<BookingWithEvent[]> {
    throw new Error('Not implemented');
  }
}
export type { Booking };
