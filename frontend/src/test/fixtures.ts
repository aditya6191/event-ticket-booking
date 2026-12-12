import type { Booking, EventItem, User } from '../api/types';

export const regularUser: User = {
  id: 'u1',
  name: 'Alice',
  email: 'alice@example.com',
  role: 'user',
};
export const adminUser: User = {
  id: 'a1',
  name: 'Admin',
  email: 'admin@example.com',
  role: 'admin',
};

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

export function makeEvent(overrides: Partial<EventItem> = {}): EventItem {
  return {
    id: 'e1',
    code: 'CONF-26',
    name: 'Tech Conference',
    venue: 'Bengaluru',
    category: 'conference',
    startsAt: inDays(7),
    ticketPrice: '1500.00',
    seatsAvailable: 5,
    ...overrides,
  };
}

export function makeBooking(overrides: Partial<Booking> = {}): Booking {
  const event = makeEvent();
  return {
    id: 'b1',
    eventId: event.id,
    tickets: 2,
    unitPrice: '1500.00',
    totalPrice: '3000.00',
    status: 'confirmed',
    bookedAt: inDays(-1),
    cancelledAt: null,
    event: {
      id: event.id,
      code: event.code,
      name: event.name,
      venue: event.venue,
      startsAt: event.startsAt,
    },
    ...overrides,
  };
}

export const past = () => new Date(Date.now() - 3_600_000).toISOString();
