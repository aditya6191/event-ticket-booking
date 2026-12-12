import type { Request, Response } from 'express';
import { parseInput } from '../../shared/http/validate.js';
import type { AuthService } from './auth.service.js';
import { loginSchema, registerSchema } from './auth.validation.js';

/** Translates HTTP to service calls and back. No business rules live here. */
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  register = async (req: Request, res: Response) => {
    const user = await this.auth.register(parseInput(registerSchema, req.body));
    res.status(201).json(user);
  };

  login = async (req: Request, res: Response) => {
    res.json(await this.auth.login(parseInput(loginSchema, req.body)));
  };
}
