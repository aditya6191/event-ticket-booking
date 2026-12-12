import { beforeEach, describe, expect, it } from 'vitest';
import { ConflictError, UnauthorizedError } from '../../shared/errors/app-errors.js';
import { fakeHasher, fakeTokens } from '../../../tests/fakes/fake-auth.js';
import { InMemoryUsersRepository } from '../../../tests/fakes/in-memory-users.repository.js';
import { AuthService } from './auth.service.js';

let users: InMemoryUsersRepository;
let auth: AuthService;

beforeEach(() => {
  users = new InMemoryUsersRepository();
  auth = new AuthService(users, fakeHasher, fakeTokens);
});

const alice = { name: 'Alice', email: 'alice@example.com', password: 'correct horse' };

describe('AuthService.register', () => {
  it('A1: normalises the email, assigns the user role and stores only a hash', async () => {
    const user = await auth.register({ ...alice, email: '  Alice@Example.COM ' });

    expect(user).toEqual({
      id: expect.any(String),
      name: 'Alice',
      email: 'alice@example.com',
      role: 'user',
    });
    expect(users.users[0]?.passwordHash).toBe('hashed:correct horse');
    expect(user).not.toHaveProperty('passwordHash');
  });

  it('A2: rejects an email that is already registered, in any case', async () => {
    await auth.register(alice);

    await expect(auth.register({ ...alice, email: 'ALICE@example.com' })).rejects.toMatchObject({
      constructor: ConflictError,
      code: 'EMAIL_TAKEN',
    });
    expect(users.users).toHaveLength(1);
  });
});

describe('AuthService.login', () => {
  it('A3: returns a token for the user, whatever the email case', async () => {
    const registered = await auth.register(alice);

    const result = await auth.login({ email: ' ALICE@example.com', password: alice.password });

    expect(result.user).toEqual(registered);
    expect(fakeTokens.verify(result.token)).toEqual({ userId: registered.id, role: 'user' });
  });

  it('A4: gives the same error for an unknown email and a wrong password', async () => {
    await auth.register(alice);

    const unknown = auth.login({ email: 'bob@example.com', password: alice.password });
    const wrong = auth.login({ email: alice.email, password: 'wrong password' });

    for (const attempt of [unknown, wrong]) {
      await expect(attempt).rejects.toMatchObject({
        constructor: UnauthorizedError,
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
      });
    }
  });
});
