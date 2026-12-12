import { z } from 'zod';
import { NotFoundError } from '../../shared/errors/app-errors.js';
import { CATEGORIES } from './events.types.js';

/** Largest seat or ticket count accepted from a client (D28). */
export const MAX_COUNT_INPUT = 2_147_483_647;

/** Money is a decimal string, at most DECIMAL(10,2): "1500", "1500.5", "1500.50" (D13). */
export const money = z
  .string()
  .regex(/^\d{1,8}(\.\d{1,2})?$/, 'Enter an amount like 1500 or 1500.50 (at most 99999999.99).');

/** ISO 8601 with Z or an offset. A time with no offset is ambiguous, so it's refused (IT-12). */
export const instant = z.iso
  .datetime({
    offset: true,
    message: 'Use an ISO 8601 date and time with an offset, e.g. 2030-03-01T18:30:00+05:30.',
  })
  .transform((value) => new Date(value));

const details = {
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{2,32}$/, 'Use 2 to 32 letters, digits or hyphens.'),
  name: z.string().trim().min(1, 'Name is required.').max(200),
  venue: z.string().trim().min(1, 'Venue is required.').max(200),
  category: z.enum(CATEGORIES, `Category must be one of ${CATEGORIES.join(', ')}.`),
  startsAt: instant,
  ticketPrice: money,
};

export const createEventSchema = z.strictObject({
  ...details,
  seatsAvailable: z.number().int().min(0).max(MAX_COUNT_INPUT),
});

/** Full replacement of the editable fields; seatsAvailable is an unknown field here (Q-E7). */
export const updateEventSchema = z.strictObject(details);

export const addSeatsSchema = z.strictObject({
  seats: z.number().int().min(1).max(MAX_COUNT_INPUT),
});

export const searchSchema = z
  .strictObject({
    name: z.string().trim().min(1).optional(),
    venue: z.string().trim().min(1).optional(),
    category: z.enum(CATEGORIES).optional(),
    from: instant.optional(),
    to: instant.optional(),
    minPrice: money.optional(),
    maxPrice: money.optional(),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, {
    message: 'from must not be after to.',
    path: ['from'],
  })
  .refine((q) => !q.minPrice || !q.maxPrice || Number(q.minPrice) <= Number(q.maxPrice), {
    message: 'minPrice must not be above maxPrice.',
    path: ['minPrice'],
  });

/** A malformed id can't match any event, so it's simply not found (IT-13). */
export function parseEventId(id: unknown): string {
  const result = z.uuid().safeParse(id);
  if (!result.success) throw new NotFoundError('Event not found.', 'EVENT_NOT_FOUND');
  return result.data;
}
