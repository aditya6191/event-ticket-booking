import { z } from 'zod';
import { fitsBcryptLimit } from './password-hasher.js';

const email = z.string().trim().pipe(z.email('Enter a valid email address.'));

/** Strict: any unknown field, such as role, is a 400 (Q-U8). */
export const registerSchema = z.strictObject({
  name: z.string().trim().min(1, 'Name is required.').max(100, 'Name is too long.'),
  email,
  // Longer than bcrypt's 72-byte limit is refused, counted in UTF-8 bytes (Q-U6): a
  // 37-character password can already be 73 bytes.
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .refine(fitsBcryptLimit, {
      message:
        'Password is too long (at most 72 bytes; accented letters and emoji count as more than one).',
    }),
});

export const loginSchema = z.strictObject({
  email,
  password: z.string().min(1, 'Password is required.'),
});
