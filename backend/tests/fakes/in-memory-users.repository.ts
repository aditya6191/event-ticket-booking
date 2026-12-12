import { randomUUID } from 'node:crypto';
import { ConflictError } from '../../src/shared/errors/app-errors.js';
import type { NewUser, User, UsersRepository } from '../../src/modules/users/index.js';

export class InMemoryUsersRepository implements UsersRepository {
  readonly users: User[] = [];

  create(user: NewUser): Promise<User> {
    if (this.users.some((u) => u.email === user.email)) {
      return Promise.reject(new ConflictError('EMAIL_TAKEN', 'Email already registered.'));
    }
    const created = { id: randomUUID(), ...user };
    this.users.push(created);
    return Promise.resolve(created);
  }

  findByEmail(email: string): Promise<User | null> {
    return Promise.resolve(this.users.find((u) => u.email === email) ?? null);
  }
}
