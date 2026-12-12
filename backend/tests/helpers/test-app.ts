import type { Express } from 'express';
import { composeApp } from '../../src/composition-root.js';
import { loadConfig } from '../../src/config/config.js';
import { systemClock, type Clock } from '../../src/shared/clock.js';
import { testPrisma } from './db.js';

/** The real app, wired exactly like production, against the test database. */
export function buildTestApp(options: { clock?: Clock } = {}): Express {
  return composeApp({
    config: loadConfig(process.env),
    prisma: testPrisma(),
    clock: options.clock ?? systemClock,
  });
}
