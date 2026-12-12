import type { PrismaClient } from '../../generated/prisma/client.js';
import type { NewUser, User, UsersRepository } from './users.types.js';

export class PrismaUsersRepository implements UsersRepository {
  constructor(private readonly prisma: PrismaClient) {}

  create(_user: NewUser): Promise<User> {
    throw new Error('Not implemented');
  }

  findByEmail(_email: string): Promise<User | null> {
    throw new Error('Not implemented');
  }
}
