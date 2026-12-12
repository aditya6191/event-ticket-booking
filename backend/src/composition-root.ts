import type { Express } from 'express';
import type { Config } from './config/config.js';
import type { PrismaClient } from './generated/prisma/client.js';
import type { Clock } from './shared/clock.js';

export interface AppContext {
  config: Config;
  prisma: PrismaClient;
  clock: Clock;
}

export function composeApp(_context: AppContext): Express {
  throw new Error('Not implemented');
}
