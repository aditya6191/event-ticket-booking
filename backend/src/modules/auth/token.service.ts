import type { AuthClaims, TokenService } from './auth.types.js';

export class JwtTokenService implements TokenService {
  constructor(private readonly secret: string) {}
  sign(_claims: AuthClaims): string {
    throw new Error('Not implemented');
  }
  verify(_token: string): AuthClaims {
    throw new Error('Not implemented');
  }
}
