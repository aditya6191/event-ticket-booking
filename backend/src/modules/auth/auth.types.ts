import type { Role } from '../users/index.js';

/** What a valid token proves about the caller. */
export interface AuthClaims {
  userId: string;
  role: Role;
}

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(password: string, hash: string): Promise<boolean>;
}

export interface TokenService {
  sign(claims: AuthClaims): string;
  /** Throws UnauthorizedError if the token is missing, malformed, tampered with or expired. */
  verify(token: string): AuthClaims;
}

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
}

export interface LoginInput {
  email: string;
  password: string;
}
