import type { Clock } from '../../shared/clock.js';
import {
  BusinessRuleError,
  ForbiddenError,
  NotFoundError,
} from '../../shared/errors/app-errors.js';
import { fromPaise, toPaise } from '../../shared/money.js';
import { eventNotFound, type Event } from '../events/index.js';
import type { BookingsRepository, BookingWithEvent } from './bookings.types.js';

/** bookings.total_price is DECIMAL(12,2): at most 9,999,999,999.99 (D23). */
const MAX_TOTAL_PAISE = 999_999_999_999n;

function eventStarted(): BusinessRuleError {
  return new BusinessRuleError('EVENT_STARTED', 'This event has already started.');
}

function summary({ id, code, name, venue, startsAt }: Event) {
  return { id, code, name, venue, startsAt };
}

export class BookingsService {
  constructor(
    private readonly bookings: BookingsRepository,
    private readonly clock: Clock,
  ) {}

  /** Lock the event, then read the clock, then validate, then write (D21, database design §7.2). */
  book(userId: string, eventId: string, tickets: number): Promise<BookingWithEvent> {
    return this.bookings.inTransaction(async (tx) => {
      const event = await tx.lockEvent(eventId);
      if (!event) throw eventNotFound();

      const now = this.clock(); // read only after the lock is held
      // At exactly startsAt the event has started (D27).
      if (now >= event.startsAt) throw eventStarted();
      if (BigInt(tickets) > event.seatsAvailable) {
        throw new BusinessRuleError(
          'NOT_ENOUGH_SEATS',
          `Only ${event.seatsAvailable} seats are left.`,
        );
      }
      // The price snapshot comes from the locked row, so a concurrent price change can't slip in.
      const total = toPaise(event.ticketPrice) * BigInt(tickets);
      if (total > MAX_TOTAL_PAISE) {
        throw new BusinessRuleError(
          'TOTAL_TOO_LARGE',
          'The total price is too large for one booking.',
        );
      }

      await tx.reserveSeats(eventId, BigInt(tickets));
      const booking = await tx.insert({
        userId,
        eventId,
        tickets,
        unitPrice: event.ticketPrice,
        totalPrice: fromPaise(total),
        bookedAt: now,
      });
      return { ...booking, event: summary(event) };
    });
  }

  /** Database design §7.3: ownership first, then lock, re-read status, read clock, validate, write. */
  async cancel(userId: string, bookingId: string): Promise<BookingWithEvent> {
    // userId, eventId and tickets never change, so this unlocked read can't go stale.
    const booking = await this.bookings.findById(bookingId);
    if (!booking) throw new NotFoundError('Booking not found.', 'BOOKING_NOT_FOUND');
    if (booking.userId !== userId) {
      throw new ForbiddenError('You can only cancel your own bookings.', 'NOT_BOOKING_OWNER');
    }

    return this.bookings.inTransaction(async (tx) => {
      const event = await tx.lockEvent(booking.eventId);
      if (!event) throw eventNotFound();
      // Every status change happens under this event's lock, so this read is current (D2).
      if ((await tx.findStatus(bookingId)) === 'cancelled') {
        throw new BusinessRuleError('ALREADY_CANCELLED', 'This booking is already cancelled.');
      }
      const now = this.clock();
      if (now >= event.startsAt) throw eventStarted();

      const cancelled = await tx.markCancelled(bookingId, userId, now);
      await tx.releaseSeats(booking.eventId, BigInt(booking.tickets));
      return { ...cancelled, event: summary(event) };
    });
  }

  listForUser(userId: string): Promise<BookingWithEvent[]> {
    return this.bookings.findByUser(userId);
  }
}
