import { z } from 'zod';

const email = z.string().trim().pipe(z.email('Enter a valid email address.'));

/** Strict: any unknown field, such as role, is a 400 (Q-U8). */
export const registerSchema = z.strictObject({
  name: z.string().trim().min(1, 'Name is required.').max(100, 'Name is too long.'),
  email,
  // bcrypt only uses the first 72 bytes of a password and silently ignores the rest, so longer
  // ones are refused (Q-U6). The limit is in UTF-8 bytes, not characters: "é" is 2 bytes and
  // many emoji are 4, so a 37-character password can already be 73 bytes.
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .refine((password) => Buffer.byteLength(password, 'utf8') <= 72, {
      message:
        'Password is too long (at most 72 bytes; accented letters and emoji count as more than one).',
    }),
});

export const loginSchema = z.strictObject({
  email,
  password: z.string().min(1, 'Password is required.'),
});
