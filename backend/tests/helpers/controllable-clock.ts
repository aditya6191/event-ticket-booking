import type { Clock } from '../../src/shared/clock.js';

export interface ControllableClock {
  now: Clock;
  set(time: Date): void;
  advance(milliseconds: number): void;
}

export function createControllableClock(_start: Date): ControllableClock {
  throw new Error('Not implemented');
}
