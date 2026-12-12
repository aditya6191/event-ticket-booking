// Public API of the events module (architecture §4.4). bookings uses only what is exported here.
export type { Category, Event } from './events.types.js';
export { CATEGORIES } from './events.types.js';
export { EventsController, toEventResponse } from './events.controller.js';
export {
  PrismaEventsRepository,
  lockEvent,
  releaseSeats,
  reserveSeats,
} from './events.repository.js';
export { eventsRoutes } from './events.routes.js';
export { EventsService, eventNotFound } from './events.service.js';
export { MAX_COUNT_INPUT, parseEventId } from './events.validation.js';
