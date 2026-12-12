import { UnauthorizedError } from '../../src/shared/errors/app-errors.js';
import type {
  AuthClaims,
  PasswordHasher,
  TokenService,
} from '../../src/modules/auth/auth.types.js';

/** Reversible "hash" so unit tests stay fast and can see what was stored. */
export const fakeHasher: PasswordHasher = {
  hash: (password) => Promise.resolve(`hashed:${password}`),
  verify: (password, hash) => Promise.resolve(hash === `hashed:${password}`),
};

export const fakeTokens: TokenService = {
  sign: (claims) => `token:${claims.userId}:${claims.role}`,
  verify: (token): AuthClaims => {
    const [prefix, userId, role] = token.split(':');
    if (prefix !== 'token' || !userId || (role !== 'user' && role !== 'admin')) {
      throw new UnauthorizedError();
    }
    return { userId, role };
  },
};
