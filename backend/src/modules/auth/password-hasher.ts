import bcrypt from 'bcrypt';
import type { PasswordHasher } from './auth.types.js';

export class BcryptPasswordHasher implements PasswordHasher {
  /** Cost 12 in development and production, 4 in tests for speed (Q-U7). */
  constructor(private readonly cost: number) {}

  hash(password: string): Promise<string> {
    return bcrypt.hash(password, this.cost);
  }

  verify(password: string, hash: string): Promise<boolean> {
    return bcrypt.compare(password, hash);
  }
}
