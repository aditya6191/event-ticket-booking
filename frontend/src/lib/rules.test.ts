import { describe, expect, it } from 'vitest';
import type { Booking, EventItem } from '../api/types';
import { bookAvailability, canCancel, passwordProblem, ticketCountProblem } from './rules';

const now = new Date('2030-01-01T10:00:00.000Z');
const event: EventItem = {
  id: 'e1',
  code: 'CONF-26',
  name: 'Tech Conference',
  venue: 'Bengaluru',
  category: 'conference',
  startsAt: '2030-01-02T10:00:00.000Z',
  ticketPrice: '1500.00',
  seatsAvailable: 5,
};
const booking: Booking = {
  id: 'b1',
  eventId: 'e1',
  tickets: 2,
  unitPrice: '1500.00',
  totalPrice: '3000.00',
  status: 'confirmed',
  bookedAt: '2030-01-01T09:00:00.000Z',
  cancelledAt: null,
  event,
};

describe('bookAvailability', () => {
  it('F1: allows booking an upcoming event with seats', () => {
    expect(bookAvailability(event, now)).toEqual({ canBook: true });
  });

  it('F2: refuses a sold-out event', () => {
    expect(bookAvailability({ ...event, seatsAvailable: 0 }, now)).toEqual({
      canBook: false,
      reason: 'Sold out',
    });
  });

  it('F3: refuses an event that has started, including exactly at its start', () => {
    expect(bookAvailability({ ...event, startsAt: now.toISOString() }, now)).toEqual({
      canBook: false,
      reason: 'Started',
    });
  });
});

describe('canCancel', () => {
  it('F4: allows a confirmed booking before the event starts', () => {
    expect(canCancel(booking, now)).toBe(true);
  });

  it('F5: refuses a cancelled booking or a started event', () => {
    expect(canCancel({ ...booking, status: 'cancelled' }, now)).toBe(false);
    expect(canCancel({ ...booking, event: { ...event, startsAt: now.toISOString() } }, now)).toBe(
      false,
    );
  });
});

describe('ticketCountProblem', () => {
  it.each([
    ['', 'Enter the number of tickets.'],
    ['0', 'Book at least 1 ticket.'],
    ['1.5', 'Tickets must be a whole number.'],
    ['abc', 'Tickets must be a whole number.'],
    ['6', 'Only 5 seats are left.'],
  ])('F6: rejects %j', (input, message) => {
    expect(ticketCountProblem(input, 5)).toBe(message);
  });

  it('F6: accepts a whole number within the seats left', () => {
    expect(ticketCountProblem('5', 5)).toBeNull();
    expect(ticketCountProblem(' 1 ', 5)).toBeNull();
  });
});

describe('passwordProblem', () => {
  it('F22: uses the server rules: at least 8 characters, at most 72 UTF-8 bytes', () => {
    expect(passwordProblem('1234567')).toBe('Password must be at least 8 characters.');
    expect(passwordProblem('x'.repeat(72))).toBeNull();
    expect(passwordProblem('é'.repeat(36))).toBeNull(); // 36 characters, exactly 72 bytes
    expect(passwordProblem('é'.repeat(36) + 'X')).toMatch(/too long/); // 37 characters, 73 bytes
    expect(passwordProblem('x'.repeat(73))).toMatch(/too long/);
  });
});
