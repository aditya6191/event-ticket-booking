import bcrypt from 'bcrypt';
import type { PasswordHasher } from './auth.types.js';

/**
 * bcrypt only uses the first 72 bytes of a password and silently ignores the rest (Q-U6). The
 * limit is in UTF-8 bytes, not characters: "é" is 2 bytes and many emoji are 4.
 */
export const BCRYPT_MAX_PASSWORD_BYTES = 72;

export function fitsBcryptLimit(password: string): boolean {
  return Buffer.byteLength(password, 'utf8') <= BCRYPT_MAX_PASSWORD_BYTES;
}

export class BcryptPasswordHasher implements PasswordHasher {
  /** Cost 12 in development and production, 4 in tests for speed (Q-U7). */
  constructor(private readonly cost: number) {}

  hash(password: string): Promise<string> {
    return bcrypt.hash(password, this.cost);
  }

  verify(password: string, hash: string): Promise<boolean> {
    // Registration never stores a longer password, so a longer one can never be right. Without
    // this check, bcrypt would accept it whenever its first 72 bytes match.
    if (!fitsBcryptLimit(password)) return Promise.resolve(false);
    return bcrypt.compare(password, hash);
  }
}
