import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import { ServiceBusyError } from '../errors/app-errors.js';

export type Tx = Prisma.TransactionClient;

/** D29: the whole transaction must finish within 5 seconds (Prisma's default, made explicit). */
export const TRANSACTION_TIMEOUT_MS = 5000;

/**
 * Runs `work` in one interactive transaction (database design §7.7).
 *
 * - `SET LOCAL lock_timeout = '4s'` (D29a): Prisma's timeout doesn't interrupt a query that is
 *   waiting for a row lock, so PostgreSQL itself gives up after 4 seconds. `SET LOCAL` lasts only
 *   for this transaction. The SQL is a fixed string with no user input.
 * - Any error rolls the whole transaction back, so no partial change survives.
 * - A timeout or cancelled lock wait becomes ServiceBusyError (503); business errors thrown by
 *   `work` pass through unchanged, so the two can never be confused.
 */
export async function runInTransaction<T>(
  prisma: PrismaClient,
  work: (tx: Tx) => Promise<T>,
): Promise<T> {
  try {
    return await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET LOCAL lock_timeout = '4s'`;
        return work(tx);
      },
      { timeout: TRANSACTION_TIMEOUT_MS, maxWait: 2000 },
    );
  } catch (error) {
    if (isTimeout(error)) throw new ServiceBusyError({ cause: error });
    throw error;
  }
}

function isTimeout(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  // P2028: transaction expired or couldn't start. P2010 with SQLSTATE 55P03: lock wait cancelled.
  if (error.code === 'P2028') return true;
  return error.code === 'P2010' && JSON.stringify(error.meta ?? {}).includes('55P03');
}
