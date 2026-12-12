import { z } from 'zod';
import { NotFoundError } from '../../shared/errors/app-errors.js';
import { MAX_COUNT_INPUT } from '../events/index.js';

export const bookSchema = z.strictObject({
  tickets: z
    .number('Tickets must be a whole number.')
    .int('Tickets must be a whole number.')
    .min(1, 'Book at least 1 ticket.')
    .max(MAX_COUNT_INPUT),
});

export function parseBookingId(id: unknown): string {
  const result = z.uuid().safeParse(id);
  if (!result.success) throw new NotFoundError('Booking not found.', 'BOOKING_NOT_FOUND');
  return result.data;
}
