import { Router, type RequestHandler } from 'express';
import { requireRole } from '../../shared/http/auth-middleware.js';
import type { EventsController } from './events.controller.js';

/** Every events route needs a token (`authenticated`); writes also need the admin role. */
export function eventsRoutes(controller: EventsController, authenticated: RequestHandler): Router {
  const admin = [authenticated, requireRole('admin')];
  return Router()
    .get('/events', authenticated, controller.list)
    .get('/events/search', authenticated, controller.search)
    .post('/events', ...admin, controller.create)
    .put('/events/:id', ...admin, controller.update)
    .delete('/events/:id', ...admin, controller.delete)
    .post('/events/:id/add-seats', ...admin, controller.addSeats);
}
