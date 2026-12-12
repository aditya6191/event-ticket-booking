import type { Clock } from '../../src/shared/clock.js';

export interface ControllableClock {
  now: Clock;
  set(time: Date): void;
  advance(milliseconds: number): void;
}

/**
 * A clock that only moves when a test says so. Concurrency tests use it to move time
 * forward while a request is waiting for an event lock (database design IT-3, IT-4).
 */
export function createControllableClock(start: Date): ControllableClock {
  let currentMs = start.getTime();
  return {
    // A new Date each time, so a caller mutating the result can't change the clock.
    now: () => new Date(currentMs),
    set: (time) => {
      currentMs = time.getTime();
    },
    advance: (milliseconds) => {
      currentMs += milliseconds;
    },
  };
}
