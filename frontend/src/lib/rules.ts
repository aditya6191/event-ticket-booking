import type { Booking, EventItem } from '../api/types';

export type BookAvailability =
  { canBook: true } | { canBook: false; reason: 'Sold out' | 'Started' };

/** The brief: Book is disabled when the event is sold out or has started (at startsAt, D27). */
export function bookAvailability(event: EventItem, now: Date): BookAvailability {
  if (new Date(event.startsAt) <= now) return { canBook: false, reason: 'Started' };
  if (event.seatsAvailable <= 0) return { canBook: false, reason: 'Sold out' };
  return { canBook: true };
}

/** Cancel is offered only for confirmed bookings whose event hasn't started. */
export function canCancel(booking: Booking, now: Date): boolean {
  return booking.status === 'confirmed' && new Date(booking.event.startsAt) > now;
}

/**
 * Null when the ticket count is acceptable, otherwise the message to show. The server checks
 * again; this only saves a round trip.
 */
export function ticketCountProblem(input: string, seatsAvailable: number): string | null {
  const value = input.trim();
  if (value === '') return 'Enter the number of tickets.';
  if (!/^-?\d+$/.test(value)) return 'Tickets must be a whole number.';
  const tickets = Number(value);
  if (tickets < 1) return 'Book at least 1 ticket.';
  if (tickets > seatsAvailable) return `Only ${seatsAvailable} seats are left.`;
  return null;
}
