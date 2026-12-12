import type { RequestHandler } from 'express';
import type { AuthClaims, TokenService } from '../../modules/auth/index.js';

declare module 'express-serve-static-core' {
  interface Request {
    /** Set by requireAuth: who is calling. */
    auth?: AuthClaims;
  }
}

export function requireAuth(_tokens: TokenService): RequestHandler {
  throw new Error('Not implemented');
}

export function requireRole(_role: AuthClaims['role']): RequestHandler {
  throw new Error('Not implemented');
}
