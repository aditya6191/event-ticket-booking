import type { Express } from 'express';
import { createApp } from './app.js';
import type { Config } from './config/config.js';
import type { PrismaClient } from './generated/prisma/client.js';
import {
  AuthController,
  AuthService,
  BcryptPasswordHasher,
  JwtTokenService,
  authRoutes,
} from './modules/auth/index.js';
import {
  BookingsController,
  BookingsService,
  PrismaBookingsRepository,
  bookingsRoutes,
} from './modules/bookings/index.js';
import {
  EventsController,
  EventsService,
  PrismaEventsRepository,
  eventsRoutes,
} from './modules/events/index.js';
import { PrismaUsersRepository } from './modules/users/index.js';
import { requireAuth } from './shared/http/auth-middleware.js';
import type { Clock } from './shared/clock.js';

export interface AppContext {
  config: Config;
  prisma: PrismaClient;
  clock: Clock;
}

/** Wires repositories, services and controllers by hand (architecture §4.3). */
export function composeApp({ config, prisma, clock }: AppContext): Express {
  const tokens = new JwtTokenService(config.jwtSecret);
  const users = new PrismaUsersRepository(prisma);
  const auth = new AuthService(users, new BcryptPasswordHasher(config.bcryptCost), tokens);

  const authenticated = requireAuth(tokens);

  const events = new EventsService(new PrismaEventsRepository(prisma), clock);

  const bookings = new BookingsService(new PrismaBookingsRepository(prisma), clock);

  return createApp({
    routers: [
      authRoutes(new AuthController(auth)),
      eventsRoutes(new EventsController(events), authenticated),
      bookingsRoutes(new BookingsController(bookings), authenticated),
    ],
    staticDir: config.staticDir,
  });
}
