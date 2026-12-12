# Slice 1 scenarios: test infrastructure, app factory, health route

| | |
|---|---|
| **Status** | Written with the defaults aditya was sent on 2026-12-13 (deadline mode: build on defaults, aditya can override any of them) |
| **Goal** | The test runners, the Express app factory, configuration, the clock and the error format, so every later slice can start with a failing test |

## API-level answers for this slice (D35)

| # | Question | Answer |
|---|---|---|
| S1-Q1 | Health route | `GET /api/health` → `200 { "status": "ok" }`. Liveness only, no database check. |
| S1-Q2 | Error body | Always `{ "error": { "code", "message", "details" } }`; `details` is always an array (empty when there is nothing per-field). |
| S1-Q3 | Error codes in this slice | `NOT_FOUND` (unknown route, 404), `INVALID_JSON` (malformed body, 400), `PAYLOAD_TOO_LARGE` (body over 100 kB, 413, added in the final review), `INTERNAL_ERROR` (anything unexpected, 500, generic message, never a stack trace). |
| S1-Q4 | Required environment | `NODE_ENV` (`development`, `test`, `production`), `PORT` (1..65535), `DATABASE_URL`. No silent defaults. Later slices add their own variables. |
| S1-Q5 | Test database guard | When `NODE_ENV=test`, the database name in `DATABASE_URL` must end in `_test`, otherwise configuration fails (development workflow §3.3). |
| S1-Q6 | Clock | `type Clock = () => Date`. Tests use a controllable clock with `set` and `advance`. |
| S1-Q7 | Database pieces | Migrations, table truncation and data builders arrive in slice 2 with Prisma, because there is no schema to migrate or truncate yet. |

## Scenarios

### Configuration (unit)

| # | Given | Expect | Why |
|---|---|---|---|
| C1 | All variables valid | A typed config object; `PORT` is a number | Read and validated once at startup (architecture §11) |
| C2 | `DATABASE_URL` missing | `ConfigError` naming `DATABASE_URL` | The app must refuse to start, not fail on the first query |
| C3 | `PORT` is `abc`, `0` or `70000` | `ConfigError` naming `PORT` | Fails fast on a typo |
| C4 | `NODE_ENV` is `staging` | `ConfigError` naming `NODE_ENV` | Only known environments |
| C5 | `NODE_ENV=test` and the database is `ticketing_dev` | `ConfigError` explaining the `_test` rule | Tests truncate tables, so they must never touch dev data |
| C6 | `NODE_ENV=test` and the database is `ticketing_test` | Valid | The guard doesn't block the real test database |

### Controllable clock (unit)

| # | Given | Expect | Why |
|---|---|---|---|
| K1 | Clock created at T | `now()` returns T | Fixed time for boundary tests (D27) |
| K2 | `advance(60_000)` | `now()` is T + 1 minute | Concurrency tests move time while a request waits (IT-3, IT-4) |
| K3 | Caller mutates a returned `Date` | The clock's time is unchanged | A test can't corrupt the clock by accident |

### HTTP (Supertest, no database)

| # | Request | Expect | Why |
|---|---|---|---|
| H1 | `GET /api/health` | 200, JSON `{ "status": "ok" }` | Smoke test that the app factory builds a working app |
| H2 | `GET /api/does-not-exist` | 404, `NOT_FOUND`, `details: []` | Every failure uses the one error shape (architecture §6.2) |
| H3 | `POST` with `Content-Type: application/json` and body `{bad` | 400, `INVALID_JSON` | A client mistake isn't a server error |
| H3b | JSON body over Express's default 100 kB limit | 413, `PAYLOAD_TOO_LARGE` | Added in the final review: it was a 500 |
| H4 | A route that throws an unexpected error | 500, `INTERNAL_ERROR`, generic message, no stack trace in the body | Internals never leak to clients |
