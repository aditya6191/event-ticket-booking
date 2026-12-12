export const CATEGORIES = ['concert', 'conference', 'sports', 'theatre'] as const;
export type Category = (typeof CATEGORIES)[number];

export interface Event {
  id: string;
  code: string;
  name: string;
  venue: string;
  category: Category;
  startsAt: Date;
  /** Decimal string with two places, e.g. "1500.00" (D13). */
  ticketPrice: string;
  /** bigint in the domain (D28); converted to a number only in the response mapper. */
  seatsAvailable: bigint;
}

/** The fields an admin edits. Seats are never part of an update (D16). */
export interface EventDetails {
  code: string;
  name: string;
  venue: string;
  category: Category;
  startsAt: Date;
  ticketPrice: string;
}

export interface NewEvent extends EventDetails {
  seatsAvailable: bigint;
}

export interface EventSearch {
  name?: string;
  venue?: string;
  category?: Category;
  from?: Date;
  to?: Date;
  minPrice?: string;
  maxPrice?: string;
}

/** Operations that only make sense while the event row is locked (D21). */
export interface LockedEventOperations {
  /** `SELECT ... FOR UPDATE`. Null when the event doesn't exist. */
  lock(id: string): Promise<Event | null>;
  incrementSeats(id: string, seats: bigint): Promise<Event>;
}

export interface EventsRepository {
  /** Throws ConflictError EVENT_CODE_TAKEN on a duplicate code. */
  create(event: NewEvent): Promise<Event>;
  /** Null when the event doesn't exist. Throws ConflictError EVENT_CODE_TAKEN on a duplicate code. */
  update(id: string, details: EventDetails): Promise<Event | null>;
  /** False when the event doesn't exist. Throws ConflictError EVENT_HAS_BOOKINGS (D11). */
  delete(id: string): Promise<boolean>;
  findByCode(code: string): Promise<Event | null>;
  /** Events with startsAt > now matching every filter, soonest first. */
  findUpcoming(now: Date, search: EventSearch): Promise<Event[]>;
  /** Runs `work` in one transaction (D29, D29a). */
  inTransaction<T>(work: (locked: LockedEventOperations) => Promise<T>): Promise<T>;
}
