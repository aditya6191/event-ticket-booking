import type { z } from 'zod';
import { ValidationError } from '../errors/app-errors.js';

/**
 * Parses untrusted input with a Zod schema. Failures become a 400 VALIDATION_ERROR listing
 * every problem by field, so the frontend can show each message next to its input.
 */
export function parseInput<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    const details = result.error.issues.flatMap((issue) => {
      // A strict object reports unknown fields as one issue listing their names.
      if (issue.code === 'unrecognized_keys') {
        return issue.keys.map((key) => ({ field: key, message: 'This field is not allowed.' }));
      }
      return [{ field: issue.path.join('.'), message: issue.message }];
    });
    throw new ValidationError('The request is invalid.', details);
  }
  return result.data;
}
