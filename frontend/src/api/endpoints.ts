import { apiRequest } from './client';
import type { Booking, EventInput, EventItem, EventSearch, User } from './types';

/** Every backend call the app makes, one function per endpoint in the brief. */
export const api = {
  register: (input: { name: string; email: string; password: string }) =>
    apiRequest<User>('POST', '/auth/register', input),
  login: (input: { email: string; password: string }) =>
    apiRequest<{ token: string; user: User }>('POST', '/auth/login', input),

  listEvents: () => apiRequest<EventItem[]>('GET', '/events'),
  searchEvents: (search: EventSearch) => {
    // Only filled-in filters are sent; the API rejects unknown or empty ones.
    const params = new URLSearchParams(
      Object.entries(search).filter((entry): entry is [string, string] => Boolean(entry[1])),
    );
    return apiRequest<EventItem[]>('GET', `/events/search?${params.toString()}`);
  },
  createEvent: (input: EventInput & { seatsAvailable: number }) =>
    apiRequest<EventItem>('POST', '/events', input),
  updateEvent: (id: string, input: EventInput) =>
    apiRequest<EventItem>('PUT', `/events/${id}`, input),
  deleteEvent: (id: string) => apiRequest<void>('DELETE', `/events/${id}`),
  addSeats: (id: string, seats: number) =>
    apiRequest<EventItem>('POST', `/events/${id}/add-seats`, { seats }),

  book: (eventId: string, tickets: number) =>
    apiRequest<Booking>('POST', `/events/${eventId}/book`, { tickets }),
  myBookings: () => apiRequest<Booking[]>('GET', '/bookings/me'),
  cancelBooking: (id: string) => apiRequest<Booking>('POST', `/bookings/${id}/cancel`),
};
