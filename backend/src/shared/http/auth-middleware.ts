import type { RequestHandler } from 'express';
import type { AuthClaims, TokenService } from '../../modules/auth/index.js';
import { ForbiddenError, UnauthorizedError } from '../errors/app-errors.js';

declare module 'express-serve-static-core' {
  interface Request {
    /** Set by requireAuth: who is calling. */
    auth?: AuthClaims;
  }
}

/** Reads `Authorization: Bearer <token>`, verifies it and attaches the caller (architecture §9.1). */
export function requireAuth(tokens: TokenService): RequestHandler {
  return (req, _res, next) => {
    const [scheme, token] = (req.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) throw new UnauthorizedError();
    req.auth = tokens.verify(token);
    next();
  };
}

/** Runs after requireAuth. A valid token with the wrong role is 403, not 401. */
export function requireRole(role: AuthClaims['role']): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) throw new UnauthorizedError();
    if (req.auth.role !== role) throw new ForbiddenError();
    next();
  };
}

/** The caller, for handlers behind requireAuth. */
export function caller(req: { auth?: AuthClaims | undefined }): AuthClaims {
  if (!req.auth) throw new UnauthorizedError();
  return req.auth;
}
