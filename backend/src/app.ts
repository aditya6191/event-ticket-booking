import { resolve } from 'node:path';
import express, { type Express, type Router } from 'express';
import { errorHandler, notFoundHandler } from './shared/http/error-handler.js';

export interface AppDependencies {
  /** Module routers, mounted under /api by the composition root. */
  routers: Router[];
  /** When set, the built React app is served from this folder (deploy spec). */
  staticDir?: string | undefined;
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
  if (deps.staticDir) serveFrontend(app, resolve(deps.staticDir));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

/**
 * Serves the built React app from the same origin as the API, so no CORS is needed (deploy spec).
 * Files are served as they are; any other GET outside /api gets index.html, so React Router can
 * handle a reload on a page such as /bookings. Unknown /api paths still reach the JSON 404.
 */
function serveFrontend(app: Express, staticDir: string): void {
  app.use(express.static(staticDir));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api')) {
      next();
      return;
    }
    res.sendFile(resolve(staticDir, 'index.html'));
  });
}
