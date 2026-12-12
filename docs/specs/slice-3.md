# Slice 3 scenarios: users and auth

| | |
|---|---|
| **Status** | Deadline mode (2026-12-13): written on the defaults sent to aditya; any can be overridden |
| **Goal** | Register, log in, `requireAuth`, `requireRole('admin')` and the admin seed script |

## API-level answers (D35)

| # | Question | Answer |
|---|---|---|
| Q-U3 | Does register log the user in? | No. `201` with the user (`id`, `name`, `email`, `role`), never the hash. The frontend logs in next. |
| Q-U8 | `role` (or any unknown field) sent to register | `400 VALIDATION_ERROR`. The schema is strict. |
| Q-U6 | Password rules | At least 8 characters and at most 72 UTF-8 bytes (bcrypt ignores anything after 72 bytes, and characters such as "é" or emoji take 2 to 4 bytes). |
| Q-U2a | Token lifetime | 1 hour. No refresh token (D5). |
| Q-U5 | Where the role comes from | The token. Short-lived tokens and no demotion feature make this acceptable. |
| Q-U7 | bcrypt cost | `BCRYPT_COST`: 12 in development, 4 in tests for speed. |
| Q-U4 | Token storage on the frontend | `localStorage` (slice 6). |
| Q-M1 | `users` separate from `auth` | Kept separate (architecture §5.1). |
| | Login failure | `401 INVALID_CREDENTIALS`, the same message for an unknown email and a wrong password. |
| | Duplicate email | `409 EMAIL_TAKEN`. |
| | Missing/invalid/expired token | `401 UNAUTHORIZED`. Wrong role: `403 FORBIDDEN`. |

## Service scenarios (unit, fakes, no database)

| # | Given | Expect |
|---|---|---|
| A1 | Register `"  Alice@Example.COM "` | Saved as `alice@example.com`, role `user`, password stored only as a hash |
| A2 | Register an email that exists (any case) | `ConflictError EMAIL_TAKEN`, nothing saved |
| A3 | Log in with the right password, email in any case | A token for that user's id and role |
| A4 | Unknown email / wrong password | `UnauthorizedError INVALID_CREDENTIALS`, same message for both |

## HTTP scenarios (Supertest, real test database)

| # | Request | Expect |
|---|---|---|
| A5 | `POST /api/auth/register` valid | 201, user without `passwordHash` |
| A6 | Register with a missing name, bad email, 7-character password, a password over 72 UTF-8 bytes, or a `role` field | 400 `VALIDATION_ERROR` with per-field `details` |
| A6b | Register with a password of exactly 72 UTF-8 bytes (36 × "é"), then log in with it | 201, then 200 |
| A7 | Register `ALICE@example.com` after `alice@example.com` (IT-15) | 409 `EMAIL_TAKEN` |
| A4b | Log in with a registered 72-byte password plus extra characters (bcrypt alone would accept it) | 401 `INVALID_CREDENTIALS` |
| A7b | Five concurrent registrations of the same email | One 201, four 409 `EMAIL_TAKEN`, one row |
| A7c | Repository `create` with an email that already exists (the path a lost race takes, P2002) | `ConflictError EMAIL_TAKEN` |
| A8 | Log in, then call a protected route with the token | 200 |
| A9 | Protected route with no token, a malformed token, or an expired token | 401 `UNAUTHORIZED` |
| A10 | Admin-only route with a user token / admin token | 403 `FORBIDDEN` / 200 |
| A11 | Seed script run twice | One admin, from `ADMIN_EMAIL`/`ADMIN_PASSWORD`/`ADMIN_NAME`; second run changes nothing |
