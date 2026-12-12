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
import { PrismaUsersRepository } from './modules/users/index.js';
import type { Clock } from './shared/clock.js';

export interface AppContext {
  config: Config;
  prisma: PrismaClient;
  clock: Clock;
}

/** Wires repositories, services and controllers by hand (architecture §4.3). */
export function composeApp({ config, prisma }: AppContext): Express {
  const tokens = new JwtTokenService(config.jwtSecret);
  const users = new PrismaUsersRepository(prisma);
  const auth = new AuthService(users, new BcryptPasswordHasher(config.bcryptCost), tokens);

  return createApp({ routers: [authRoutes(new AuthController(auth))] });
}
