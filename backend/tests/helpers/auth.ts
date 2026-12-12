import { randomUUID } from 'node:crypto';
import { loadConfig } from '../../src/config/config.js';
import { JwtTokenService } from '../../src/modules/auth/index.js';
import type { Role } from '../../src/modules/users/index.js';
import { testPrisma } from './db.js';

/** Creates a user directly in the database and returns a valid bearer header for them. */
export async function signedInAs(role: Role = 'user'): Promise<{ userId: string; header: string }> {
  const userId = randomUUID();
  await testPrisma().user.create({
    data: {
      id: userId,
      email: `${userId}@example.com`,
      name: `Test ${role}`,
      passwordHash: 'x',
      role,
    },
  });
  const token = new JwtTokenService(loadConfig(process.env).jwtSecret).sign({ userId, role });
  return { userId, header: `Bearer ${token}` };
}
