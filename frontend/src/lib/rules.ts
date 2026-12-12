import type { Booking, EventItem } from '../api/types';

export type BookAvailability =
  { canBook: true } | { canBook: false; reason: 'Sold out' | 'Started' };

export function bookAvailability(_event: EventItem, _now: Date): BookAvailability {
  throw new Error('Not implemented');
}

export function canCancel(_booking: Booking, _now: Date): boolean {
  throw new Error('Not implemented');
}

/** Null when the ticket count is acceptable, otherwise the message to show. */
export function ticketCountProblem(_input: string, _seatsAvailable: number): string | null {
  throw new Error('Not implemented');
}
