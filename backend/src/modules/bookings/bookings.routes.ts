import { Router, type RequestHandler } from 'express';
import type { BookingsController } from './bookings.controller.js';

/** `/events/:id/book` sits under /events but belongs to bookings (architecture §5.4). */
export function bookingsRoutes(
  controller: BookingsController,
  authenticated: RequestHandler,
): Router {
  return Router()
    .post('/events/:id/book', authenticated, controller.book)
    .get('/bookings/me', authenticated, controller.mine)
    .post('/bookings/:id/cancel', authenticated, controller.cancel);
}
