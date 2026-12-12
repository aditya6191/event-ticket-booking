import type { PublicUser, UsersRepository } from '../users/index.js';
import type { LoginInput, PasswordHasher, RegisterInput, TokenService } from './auth.types.js';

export class AuthService {
  constructor(
    private readonly users: UsersRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
  ) {}

  register(_input: RegisterInput): Promise<PublicUser> {
    throw new Error('Not implemented');
  }

  login(_input: LoginInput): Promise<{ token: string; user: PublicUser }> {
    throw new Error('Not implemented');
  }
}
