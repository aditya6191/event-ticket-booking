import { ConflictError, UnauthorizedError } from '../../shared/errors/app-errors.js';
import { toPublicUser, type PublicUser, type UsersRepository } from '../users/index.js';
import type { LoginInput, PasswordHasher, RegisterInput, TokenService } from './auth.types.js';

/** Emails are compared and stored trimmed and lowercased (D22). */
export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

export class AuthService {
  constructor(
    private readonly users: UsersRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
  ) {}

  async register(input: RegisterInput): Promise<PublicUser> {
    const email = normaliseEmail(input.email);
    if (await this.users.findByEmail(email)) {
      throw new ConflictError('EMAIL_TAKEN', 'An account with this email already exists.');
    }
    const passwordHash = await this.hasher.hash(input.password);
    // Registration always creates a regular user; admins come only from the seed script (D4).
    // The repository still maps a unique-constraint race to the same EMAIL_TAKEN error.
    const user = await this.users.create({
      email,
      name: input.name.trim(),
      passwordHash,
      role: 'user',
    });
    return toPublicUser(user);
  }

  async login(input: LoginInput): Promise<{ token: string; user: PublicUser }> {
    const user = await this.users.findByEmail(normaliseEmail(input.email));
    // One message for both failures, so the API doesn't reveal which emails are registered.
    if (!user || !(await this.hasher.verify(input.password, user.passwordHash))) {
      throw new UnauthorizedError('Invalid email or password.', 'INVALID_CREDENTIALS');
    }
    return {
      token: this.tokens.sign({ userId: user.id, role: user.role }),
      user: toPublicUser(user),
    };
  }
}
