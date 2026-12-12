import jwt from 'jsonwebtoken';
import { UnauthorizedError } from '../../shared/errors/app-errors.js';
import type { AuthClaims, TokenService } from './auth.types.js';

/** Short-lived access tokens with no refresh token (D5, Q-U2a: 1 hour). */
const TOKEN_LIFETIME = '1h';

/** HS256 JWTs carrying only the user id and role, no personal data (architecture §9.2). */
export class JwtTokenService implements TokenService {
  constructor(private readonly secret: string) {}

  sign({ userId, role }: AuthClaims): string {
    return jwt.sign({ role }, this.secret, {
      subject: userId,
      expiresIn: TOKEN_LIFETIME,
      algorithm: 'HS256',
    });
  }

  verify(token: string): AuthClaims {
    let payload: string | jwt.JwtPayload;
    try {
      // Pinning the algorithm stops a token from choosing a weaker one (e.g. "none").
      payload = jwt.verify(token, this.secret, { algorithms: ['HS256'] });
    } catch {
      throw new UnauthorizedError('Your session is invalid or has expired. Please log in again.');
    }
    const role: unknown = typeof payload === 'string' ? undefined : payload.role;
    if (typeof payload === 'string' || !payload.sub || (role !== 'user' && role !== 'admin')) {
      throw new UnauthorizedError('Your session is invalid or has expired. Please log in again.');
    }
    return { userId: payload.sub, role };
  }
}
