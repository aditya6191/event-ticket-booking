import { describe, expect, it } from 'vitest';
import { createControllableClock } from './controllable-clock.js';

const start = new Date('2030-01-01T10:00:00.000Z');

describe('createControllableClock', () => {
  it('K1: returns the time it was created with', () => {
    expect(createControllableClock(start).now()).toEqual(start);
  });

  it('K2: moves forward by the given number of milliseconds', () => {
    const clock = createControllableClock(start);
    clock.advance(60_000);
    expect(clock.now()).toEqual(new Date('2030-01-01T10:01:00.000Z'));
  });

  it('K2: can be set to an exact time', () => {
    const clock = createControllableClock(start);
    const later = new Date('2030-06-01T00:00:00.000Z');
    clock.set(later);
    expect(clock.now()).toEqual(later);
  });

  it('K3: is not affected when a caller mutates a returned Date', () => {
    const clock = createControllableClock(start);
    clock.now().setFullYear(1999);
    expect(clock.now()).toEqual(start);
  });
});
