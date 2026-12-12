import { z } from 'zod';

const email = z.string().trim().pipe(z.email('Enter a valid email address.'));

/** Strict: any unknown field, such as role, is a 400 (Q-U8). */
export const registerSchema = z.strictObject({
  name: z.string().trim().min(1, 'Name is required.').max(100, 'Name is too long.'),
  email,
  // bcrypt only uses the first 72 bytes of a password, so longer ones are refused (Q-U6).
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(72, 'Password must be at most 72 characters.'),
});

export const loginSchema = z.strictObject({
  email,
  password: z.string().min(1, 'Password is required.'),
});
