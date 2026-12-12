export type Role = 'user' | 'admin';
export type Category = 'concert' | 'conference' | 'sports' | 'theatre';
export const CATEGORIES: Category[] = ['concert', 'conference', 'sports', 'theatre'];

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export interface EventItem {
  id: string;
  code: string;
  name: string;
  venue: string;
  category: Category;
  startsAt: string;
  ticketPrice: string;
  seatsAvailable: number;
}

export interface Booking {
  id: string;
  eventId: string;
  tickets: number;
  unitPrice: string;
  totalPrice: string;
  status: 'confirmed' | 'cancelled';
  bookedAt: string;
  cancelledAt: string | null;
  event: Pick<EventItem, 'id' | 'code' | 'name' | 'venue' | 'startsAt'>;
}

export interface EventInput {
  code: string;
  name: string;
  venue: string;
  category: Category;
  startsAt: string;
  ticketPrice: string;
}

export interface EventSearch {
  name?: string;
  venue?: string;
  category?: Category | '';
  from?: string;
  to?: string;
  minPrice?: string;
  maxPrice?: string;
}

export interface ErrorDetail {
  field: string;
  message: string;
}
