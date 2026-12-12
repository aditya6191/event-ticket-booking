import type { PrismaClient } from '../../generated/prisma/client.js';
import { isUniqueViolation } from '../../shared/db/prisma-errors.js';
import { ConflictError } from '../../shared/errors/app-errors.js';
import type { NewUser, User, UsersRepository } from './users.types.js';

export class PrismaUsersRepository implements UsersRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async create(user: NewUser): Promise<User> {
    try {
      return await this.prisma.user.create({ data: user });
    } catch (error) {
      // Two registrations racing past the service's check: the unique index decides.
      if (isUniqueViolation(error, 'email')) {
        throw new ConflictError('EMAIL_TAKEN', 'An account with this email already exists.');
      }
      throw error;
    }
  }

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }
}
