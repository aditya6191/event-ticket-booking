import { testPrisma } from './db.js';

/** Waits until `count` other sessions are blocked on a row lock, so a test knows a request is waiting. */
export async function waitForLockWaiters(count = 1, timeoutMs = 3000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const [row] = await testPrisma().$queryRaw<{ waiting: bigint }[]>`
      SELECT count(*) AS waiting FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    if ((row?.waiting ?? 0n) >= BigInt(count)) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`Timed out waiting for ${count} request(s) to block on a lock`);
}

/**
 * Holds the event's row lock in the test's own transaction while `whileHeld` runs, then commits.
 * This is how concurrency tests make a request wait deterministically (development workflow §3.2).
 */
export async function holdingEventLock(
  eventId: string,
  whileHeld: () => Promise<void>,
  timeoutMs = 5000,
): Promise<void> {
  await testPrisma().$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM events WHERE id = ${eventId}::uuid FOR UPDATE`;
      await whileHeld();
    },
    { timeout: timeoutMs },
  );
}
