import express, { type Express, type Router } from 'express';
import { errorHandler, notFoundHandler } from './shared/http/error-handler.js';

export interface AppDependencies {
  /** Module routers, mounted under /api by the composition root. */
  routers: Router[];
  /** When set, the built React app is served from this folder (deploy spec). */
  staticDir?: string;
}

/** Builds the Express app without listening, so Supertest can drive it directly. */
export function createApp(deps: AppDependencies): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  for (const router of deps.routers) app.use('/api', router);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
