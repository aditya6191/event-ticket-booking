import { Router } from 'express';
import type { AuthController } from './auth.controller.js';

export function authRoutes(controller: AuthController): Router {
  return Router().post('/auth/register', controller.register).post('/auth/login', controller.login);
}
