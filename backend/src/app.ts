import type { Express, Router } from 'express';

export interface AppDependencies {
  /** Module routers, mounted under /api by the composition root. */
  routers: Router[];
}

/** Builds the Express app without listening, so Supertest can drive it directly. */
export function createApp(_deps: AppDependencies): Express {
  throw new Error('Not implemented');
}
