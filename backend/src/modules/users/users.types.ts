export type Role = 'user' | 'admin';

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  passwordHash: string;
}

export interface NewUser {
  email: string;
  name: string;
  passwordHash: string;
  role: Role;
}

/** What the API may show about a user: never the password hash. */
export type PublicUser = Omit<User, 'passwordHash'>;

export function toPublicUser({ id, email, name, role }: User): PublicUser {
  return { id, email, name, role };
}

/** Persistence for users. Implemented with Prisma; faked in unit tests. */
export interface UsersRepository {
  /** Throws ConflictError EMAIL_TAKEN if the email is already registered. */
  create(user: NewUser): Promise<User>;
  findByEmail(email: string): Promise<User | null>;
}
