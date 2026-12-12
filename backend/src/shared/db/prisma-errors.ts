import { Prisma } from '../../generated/prisma/client.js';

/** True when a write broke the named unique constraint (Prisma P2002). */
export function isUniqueViolation(error: unknown, constraint: string): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002' &&
    JSON.stringify(error.meta ?? {}).includes(constraint)
  );
}
