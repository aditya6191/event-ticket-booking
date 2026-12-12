// Public API of the auth module (architecture §4.4).
export type { AuthClaims, PasswordHasher, TokenService } from './auth.types.js';
export { AuthController } from './auth.controller.js';
export { authRoutes } from './auth.routes.js';
export { AuthService, normaliseEmail } from './auth.service.js';
export { BcryptPasswordHasher } from './password-hasher.js';
export { JwtTokenService } from './token.service.js';
