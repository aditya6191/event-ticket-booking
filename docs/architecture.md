# Architecture: Event Ticket Booking System

| | |
|---|---|
| **Status** | **Implemented** (as built, 2026-12-13). Every question raised while designing is now answered: see the [decision log](#decision-log) and [section 12](#12-open-questions-all-resolved). Limits of the current version are in [section 13](#13-known-limitations-and-future-improvements). The database design is in [database-design.md](database-design.md). |
| **Owner** | aditya |
| **Source of requirements** | The assessment brief, *TDD Kata: Event Ticket Booking System* (PDF) |
| **Related decisions** | [ADR 0001: Modular monolith](adr/0001-modular-monolith.md) |

This document was written before any code, to agree how the application would be structured. It
has since been brought up to date with what was actually built. Where the design changed during
implementation, the text says so, so the history of a decision stays visible.

Labels used throughout:

- **Decided**: chosen by aditya, before or during implementation.
- **As built**: how the implementation settled a point that the design left as a proposal.

Section 12 lists every question the brief left open, with the answer that was implemented.

## Decision log

Decisions made by aditya after the first review (2026-12-12). Each links to the section it changes.

| # | Decision | Section |
|---|---|---|
| D1 | Overbooking is prevented by validating seats **under the event row lock** (D21), with a **conditional update** (`seatsAvailable >= n`) and a **database CHECK constraint** (`seatsAvailable >= 0`) as defence in depth. | §8.3 |
| D2 | Cancellation is **transactional**: a booking can be cancelled only once and its seats restored only once. A cancellation must not succeed for an event that has started, even if it started or was rescheduled while the request waited (refined 2026-12-12, implemented by D21). | §8.3, [database design §7.3](database-design.md) |
| D3 | **Deleting an event that has bookings is blocked.** No cascading deletes. Booking history is preserved. | §5.3, §7, §12 (Q-B5a) |
| D4 | Admins are created by a **seed script**. Registration can never create an admin. | §9.3 |
| D5 | **Short-lived JWT access tokens, no refresh tokens.** Exact expiry and storage are decided during auth work. | §9.3 |
| D6 | `POST /api/events/:id/add-seats` lives in the **events** module. | §5.3 |
| D7 | Approved additions to the stack: **React Router, Zod, React Testing Library, Docker Compose** (local PostgreSQL), **Prisma Migrate**. | §2, §2.1 |
| D8 | Search supports **all filters in the brief**: name, venue, category, date range, price range. | §12 (Q-E2) |
| D9 | Money is stored in a **decimal database type**, never floating point. | §7, §12 (Q-D1) |
| D10 | Event category is a **predefined set of allowed values**. | §7, §12 (Q-D2) |
| D11 | **Any booking, cancelled ones included, blocks event deletion.** Enforced only by the `bookings.event_id` foreign key with `ON DELETE RESTRICT`; the API translates the database error into a clear 409. No module dependency from `events` to `bookings`. | §5.3, [database design](database-design.md) |
| D12 | Categories are initially exactly **concert, conference, sports, theatre**. | §7, [database design](database-design.md) |
| D13 | Money is **`DECIMAL(10,2)`** in PostgreSQL, sent through the API as **decimal strings** (e.g. `"499.00"`). Currency is **INR**. Booking totals are the one exception (D14). | §7, [database design](database-design.md) |
| D14 | `bookings.total_price` is **`DECIMAL(12,2)`**. `events.ticket_price` and `bookings.unit_price` stay `DECIMAL(10,2)`. | [database design §4.4](database-design.md) |
| D15 | Each booking stores **`unit_price`**, with a database check that `total_price = unit_price × tickets`. | [database design §4.4, §6.3](database-design.md) |
| D16 | **`PUT /api/events/:id` never updates `seats_available`.** Inventory changes only through booking, cancellation and add-seats. | §5.3, §12 (Q-E5), [database design §6.2](database-design.md) |
| D17 | **Free events are allowed:** `ticket_price >= 0`. | [database design §4.3](database-design.md) |
| D18 | **Emails are normalised to lowercase and event codes to one consistent case** before saving, with unique constraints on both. Made specific by D22. | §9.3 (Q-U6), §12 (Q-E4), [database design §4](database-design.md) |
| D19 | Keep **`cancelled_at`**, **Prisma-generated UUIDs** and the **injected application clock**. | §10.5, [database design §4](database-design.md) |
| D20 | **No total capacity, no event-detail snapshots** on bookings. **Users may book the same event more than once.** | §12 (Q-D3, Q-B3), [database design §6](database-design.md) |
| D21 | **Event-first locking.** Booking and cancellation transactions lock the event row first (`SELECT ... FOR UPDATE`), *then* read a fresh `now` from the injected clock, then validate, then write. Transactions stay short and every write path keeps the same event-first lock order. Exact commit time isn't guaranteed; validation after the lock is. Supersedes the "conditional update first" form of D1 and D2. | §8.3, [database design §7](database-design.md) |
| D22 | **Normalisation in the service layer:** emails trimmed and lowercased, event codes trimmed and uppercased, consistently in registration, login, event creation and event update. | §9.1, [database design §9](database-design.md) |
| D23 | A booking whose total exceeds `DECIMAL(12,2)` gets a clear **422**, and seats are unchanged. | [database design §6.3](database-design.md) |
| D24 | **PostgreSQL enums with lowercase values** (`user`, `concert`, `confirmed`, ...). | [database design §4.1](database-design.md) |
| D25 | **No composite `(category, starts_at)` index** for now. Add it later only if needed. | [database design §5](database-design.md) |
| D26 | **Registration collects the user's name.** | §9.1, [database design §4.2](database-design.md) |
| D27 | **At exactly `starts_at` the event has started:** neither booking nor cancellation is allowed. | §12 (Q-B2), [database design §8](database-design.md) |
| D28 | **`events.seats_available` is `bigint`**, so preventing overflow needs no dependency between modules. Seat and ticket inputs are integers from 1 (0 for initial seats) to 2,147,483,647; stored seats are kept within `Number.MAX_SAFE_INTEGER` by a 422 on add-seats; `bigint` is converted explicitly in response mappers, never by a global `toJSON` patch. Overflow never changes inventory. | [database design §7.5](database-design.md) |
| D29 | **Transactions time out after 5 seconds** (explicit Prisma `timeout: 5000`) and return **503 `SERVICE_BUSY`**. Timeouts are a separate error type from business-rule violations. | §6.3, §11, [database design §7.7](database-design.md) |
| D29a | **Approved (2026-12-12):** every transaction also sets `SET LOCAL lock_timeout = '4s'`, because testing showed Prisma's transaction timeout doesn't interrupt a query waiting for a lock. A cancelled lock wait (`55P03`) is the same 503; the transaction is rolled back with no partial changes. Tested in slice 5. | [database design §7.7](database-design.md) |
| D30 | **PRs are merged with merge commits, never squashed**, to keep the TDD history. | [development workflow §5](development-workflow.md) |
| D31 | Approved tooling: **`@vitest/coverage-v8`** with JUnit/HTML reporters and Playwright's HTML report, **ESLint (typescript-eslint) + Prettier**, **GitHub Actions CI**. | §2, [development workflow §3](development-workflow.md) |
| D32 | Keep the existing **Claude co-author trailer** on every AI-assisted commit. No ChatGPT trailer (aditya, 2026-12-12). | [development workflow §7](development-workflow.md) |
| D33 | Approved test scenarios live in **`docs/specs/`**. **No refactor commits just to show a cycle:** the history reflects what actually happened. | [development workflow §2](development-workflow.md) |
| D34 | **The assessment PDF is not committed** (the repository is public). | §12 (Q-R4) |
| D35 | **API-level open questions are settled at the start of the slice they affect**, not up front. | §12 |
| D36 | **The database design is approved.** | [database design](database-design.md) |
| D37 | aditya preserves the complete AI conversation histories throughout the project, not only at the end. | [development workflow §8](development-workflow.md) |
| D38 | **Deadline mode (aditya, 2026-12-13):** the remaining open API questions (Q-A1, Q-A2, Q-E1 to Q-E8, Q-B4, Q-B6, Q-B7, Q-U2a to Q-U8, Q-D7) were settled with recommended defaults so implementation could continue without waiting. Each slice's spec in `docs/specs/` records the answer used; any can be overridden. | §12, [specs](specs/) |
| D39 | **Final review fixes (aditya, 2026-12-13):** passwords are limited to 72 UTF-8 bytes at registration *and* login, with the same check in the frontend; `%`, `_` and `\` in search are literal characters; a body over 100 kB answers 413 `PAYLOAD_TOO_LARGE`; `npm ci` works before `.env` exists; LF line endings everywhere (`.gitattributes`). Production hardening, deployment and extra admin features are listed as limitations, not built. | §9.1, §6.3, §13 |
| D40 | **Deployment (aditya, 2026-12-13):** one free Render web service in which Express also serves the built React app (`STATIC_DIR`), plus a free Neon PostgreSQL. One origin, so still no CORS; no new library (`express.static`). Migrations and the idempotent seed run at start, because free services have no pre-deploy step. | [deployment](deployment.md) |
| D41 | **As deployed (aditya, 2026-12-13):** the frontend runs as a separate Render static site that rewrites `/api/*` to the API service (Render proxies it) and `/*` to `index.html`. Still one origin from the browser's view, so no CORS and no code change; the single-service option of D40 remains supported. | [deployment](deployment.md) |

---

## 1. Requirements summary

Taken directly from the brief. Nothing in this section is added or interpreted.

### 1.1 Backend API

| Method | Path | Access in the brief | Purpose |
|---|---|---|---|
| POST | `/api/auth/register` | Public | Register a user |
| POST | `/api/auth/login` | Public | Log in, receive a token |
| POST | `/api/events` | Protected, Admin only | Add an event |
| GET | `/api/events` | Protected | List all upcoming events |
| GET | `/api/events/search` | Protected | Search by name, venue, category, date range or price range |
| PUT | `/api/events/:id` | Protected, Admin only | Update an event |
| DELETE | `/api/events/:id` | Protected, Admin only | Delete an event |
| POST | `/api/events/:id/book` | Protected | Book tickets, body `{ "tickets": 2 }` |
| POST | `/api/events/:id/add-seats` | Protected, Admin only | Add seats, body `{ "seats": 50 }` |
| GET | `/api/bookings/me` | Protected | The logged-in user's bookings |
| POST | `/api/bookings/:id/cancel` | Protected, owner only | Cancel a booking |

**Event fields:** unique ID, event code, name, venue, category (e.g. concert, conference, sports,
theatre), date and time, ticket price, seats available.

**Business rules (verbatim intent):**

1. **Unique event code.** Adding or updating an event with an existing code is rejected with a clear error.
2. **Ticket count.** A whole number, at least 1, not more than seats available. Invalid requests are
   rejected with a clear error and seats available must not change.
3. **No past events.** An event whose date and time have passed cannot be booked.
4. **Booking record.** Stores user, event, number of tickets, total price (ticket price *at the time of
   booking* × tickets), date and time of booking, and status (`confirmed` or `cancelled`).
5. **Cancellation.** Only the booking's owner, only before the event starts. Marks the booking cancelled
   and returns its tickets to seats available. A booking cannot be cancelled twice.

### 1.2 Frontend

- Registration and login forms.
- Dashboard or homepage showing all upcoming events.
- Search and filter events.
- A "Book" button per event that lets the user choose a ticket count. **Disabled** if sold out or
  already started.
- "My Bookings" page with a "Cancel" button on bookings that can still be cancelled.
- Admin UI to add, update and delete events, and to add seats.
- Visually appealing, responsive, good UX.

### 1.3 Process requirements that affect architecture

- **TDD** with a visible Red-Green-Refactor history, especially for backend logic. High, meaningful coverage.
- **Clean code**, SOLID, meaningful comments and naming.
- **AI co-author trailer** on every AI-assisted commit.
- **Deliverables:** README (setup for backend and frontend, screenshots, "My AI Usage" section), a
  **test report**, and the full, unedited AI chat history in a `prompts/` folder.
- Optional: a deployed live app.

---

## 2. Technology stack (Decided)

| Concern | Choice |
|---|---|
| Frontend | React, TypeScript, Vite, Tailwind CSS |
| Backend | Node.js, Express, TypeScript |
| Database | PostgreSQL |
| Data access | Prisma (ORM), Prisma Migrate (schema migrations) |
| Authentication | JWT (token-based), bcrypt (password hashing) |
| Validation | Zod (request validation) |
| Frontend routing | React Router |
| Testing | Vitest (unit and integration), Supertest (HTTP API tests), React Testing Library (components), Playwright (end-to-end), `@vitest/coverage-v8` (coverage) |
| Code quality | TypeScript strict mode, ESLint (typescript-eslint), Prettier |
| CI | GitHub Actions |
| Local database | PostgreSQL in Docker Compose |

The brief's constraints are met: Node/TypeScript with Express, a real (not in-memory) database, JWT
auth, React with Tailwind.

### 2.1 Gaps in the stack

Building the features in the brief needed a few things the original stack did not cover. Each was
approved before it was added.

| # | Need | Why it's needed | Status |
|---|---|---|---|
| S1 | Client-side routing | Login, Register, Events, My Bookings and Admin are separate screens in an SPA | **Decided (D7):** React Router |
| S2 | Request validation | Every endpoint must reject bad input with a clear error | **Decided (D7):** Zod. Schemas live in each module's `*.validation.ts` and are called from the controller, so services receive already-validated input |
| S3 | React component tests | Vitest runs them, but rendering and querying components needs a helper | **Decided (D7):** React Testing Library (it needs a DOM environment such as jsdom, which comes with it in practice; flagged so it is not a surprise) |
| S4 | Coverage and test report | The brief asks for a test report and high coverage | **Decided (D31):** `@vitest/coverage-v8`, Vitest JUnit/HTML reporters, Playwright HTML report |
| S5 | Local PostgreSQL | Dev and integration tests need a running database | **Decided (D7):** Docker Compose |
| S6 | Environment config | DB URL, JWT secret, token lifetime | **Decided ([slice 0 plan](plans/slice-0.md)):** Node's built-in `process.loadEnvFile()`, no dependency. Used by `server.ts`, `prisma.config.ts` and the seed. Values are validated once with Zod in `config/config.ts`. |
| S7 | CORS | Only needed if frontend and backend run on different origins in production | **As built:** not needed. Vite's dev server and `vite preview` proxy `/api` to Express, so the browser sees one origin. In production, Express serves the built app itself (D40), so it is one origin there too. |

---

## 3. System overview

```
┌───────────────────────────┐        HTTPS, JSON         ┌──────────────────────────────┐        SQL         ┌──────────────┐
│  React SPA (Vite build)    │ ─────────────────────────▶ │  Express API (one process)    │ ────────────────▶ │  PostgreSQL  │
│  - pages, components       │   Authorization: Bearer    │  modules: auth, users,        │   via Prisma       │              │
│  - API client              │ ◀───────────────────────── │  events, bookings             │ ◀──────────────── │              │
└───────────────────────────┘                             └──────────────────────────────┘                    └──────────────┘
```

- **One deployable backend** (a modular monolith, see the ADR) with one database.
- **One SPA** that talks to the backend only through the REST API under `/api`.
- The backend is the **single source of truth** for every business rule. The frontend may hide or
  disable controls for good UX, but never relies on that for correctness.

### 3.1 Repository layout (Decided)

A single Git repository using **npm workspaces** (`backend`, `frontend`): one root `package.json`,
one lockfile, one `npm ci`, and root scripts that run both packages. No other monorepo tooling.

```
/
├── backend/            Express API
├── frontend/           React SPA
├── docker-compose.yml  Local PostgreSQL (dev and test databases)
├── docs/               This document, ADRs, specs, test report, screenshots (the brief PDF is not committed, D34)
├── prompts/            AI chat history (required deliverable)
├── package.json        Workspace root: shared scripts and dev tooling
└── README.md
```

The frontend does not import backend types: its API types are written by hand in
`frontend/src/api/types.ts`, so the two packages stay independent.

---

## 4. Backend structure

### 4.1 Layers inside each module

Every module uses the same four layers. Dependencies only point downward.

```
routes        Declares paths and middleware (auth, role). No logic.
   │
controller    Translates HTTP ⇄ application: reads params/body, calls validation,
   │          calls the service, maps the result to a status code and JSON.
   │
service       Business logic and rules. Knows nothing about Express or Prisma.
   │          Depends on repository *interfaces*, not implementations.
   │
repository    The only code that touches Prisma. Maps database rows to domain types.
```

Why this split:

- **Business rules can be unit-tested in isolation.** A service receives its repositories through its
  constructor, so tests pass in in-memory fakes. This is where most TDD cycles happen.
- **Controllers stay thin**, so HTTP concerns (status codes, request shape) are tested separately with
  Supertest.
- **Prisma is swappable in principle** and, more importantly, contained: a schema change touches one
  repository, not every service.
- It satisfies the project rule that business logic stays separate from controllers, routes and DB access.

### 4.2 Folder structure (as built)

```
backend/
├── prisma/
│   ├── schema.prisma
│   └── migrations/
├── src/
│   ├── app.ts                  Builds the Express app (no listen). Used by Supertest.
│   ├── server.ts               Starts listening. Only entry point with side effects.
│   ├── composition-root.ts     Creates repositories and services, wires them together.
│   ├── config/                 Reads and validates environment variables once.
│   ├── generated/prisma/       Prisma client, generated (git-ignored)
│   ├── shared/
│   │   ├── clock.ts            Injected clock (D19)
│   │   ├── money.ts            Exact decimal-string arithmetic in integer paise
│   │   ├── errors/             AppError subclasses (ValidationError, NotFoundError, ...) and ServiceBusyError
│   │   ├── http/               Error handler, auth middleware and role guard, validation helper, JSON helpers
│   │   └── db/                 The single PrismaClient, transaction helper, Prisma error helpers
│   └── modules/
│       ├── auth/
│       ├── users/
│       ├── events/
│       └── bookings/
│           ├── bookings.routes.ts
│           ├── bookings.controller.ts
│           ├── bookings.service.ts
│           ├── bookings.repository.ts      (interface + Prisma implementation)
│           ├── bookings.validation.ts
│           ├── bookings.types.ts
│           ├── index.ts                    The module's public API
│           └── bookings.service.test.ts    Unit tests sit next to the file they test
└── tests/
    ├── fakes/                  In-memory repositories and fake auth for unit tests
    ├── helpers/                Test database, app builder, builders, lock and clock helpers
    ├── setup/                  Migrates and resets the test database
    ├── integration/            Supertest tests against a real test database
    └── e2e/                    Prepares and serves the backend for Playwright
```

The `users` module has no routes or service of its own: it is a repository and types used by `auth`.

### 4.3 Wiring (Decided)

Dependencies are wired **by hand** in `composition-root.ts` using constructor injection. No DI
container library. The app is small enough that a container would add indirection without benefit,
and hand wiring is easy to explain.

### 4.4 Module boundary rules (Decided)

1. A module is used from outside **only through its `index.ts`**. Reaching into another module's files
   is not allowed.
2. **A module never uses another module's repository.** If `bookings` needs event data, it calls
   something `events` exports.
3. The dependency graph must stay acyclic:

```
auth ──▶ users
bookings ──▶ events
(events and users depend on no other module)
```

4. Enforcement is by convention and code review. An ESLint rule (`no-restricted-imports`) could
   enforce it automatically; it was not added (Q-R2, §13).

---

## 5. Module responsibilities

### 5.1 `users`

- **Owns:** the `User` record (persistence and lookup).
- **Exposes:** `createUser`, `findByEmail`, `findById`.
- **Endpoints:** none in the brief.
- **Does not:** hash passwords or issue tokens (that is `auth`).

**Q-M1 (as built):** with no endpoints, `users` is a thin module (a repository and its types). It
stays separate from `auth` because "who a user is" and "how they prove it" change for different
reasons (Single Responsibility), and it was part of the chosen module list.

### 5.2 `auth`

- **Owns:** registration and login flows, password hashing (bcrypt), token issuing and verification (JWT).
- **Endpoints:** `POST /api/auth/register`, `POST /api/auth/login`.
- **Exposes to other modules:** a token verification function used by the shared auth middleware.
- **Depends on:** `users`.

### 5.3 `events`

- **Owns:** the `Event` record and seat inventory (`seatsAvailable`).
- **Endpoints:** create, list upcoming, search, update, delete, and add-seats.
- **Inventory rule (D16):** `seatsAvailable` is changed only by add-seats here, and by booking and
  cancellation through `reserveSeats` / `releaseSeats`. The update endpoint never touches it.
- **Exposes to `bookings` (D21):** `lockForUpdate(tx, eventId)`, which locks the event row and
  returns its start time, price and seats; `reserveSeats(tx, eventId, n)`; `releaseSeats(tx, eventId, n)`.
- **Rules enforced here:** unique event code; event deletion is blocked when the event has bookings
  (D3); any rules on add-seats input.
- **Needs from `bookings`:** a way to ask "does this event have bookings?" before deleting. See the
  dependency note below.

**Add-seats placement (Decided, D6):** the brief lists `POST /api/events/:id/add-seats` under
*Bookings*, but it only changes an event's seat inventory and is admin-only. It lives in `events`,
because `events` owns `seatsAvailable`. If it lived in `bookings`, two modules would write the same column.

**Dependency note on delete (Decided, D11: option (a)):** D3 means the events module must know whether bookings
exist, but `bookings → events` is the only allowed direction, and `events → bookings` would create a
cycle. Options:

- (a) **Rely on the database.** The `Booking.eventId` foreign key uses `ON DELETE RESTRICT`. The
  events repository attempts the delete, and translates Prisma's foreign-key error into a clear
  `ConflictError`. No module dependency is added, and the rule is guaranteed even under concurrency.
- (b) **Inject a check.** The events service takes a small `EventBookingsChecker` interface in its
  constructor, implemented by `bookings` and wired in the composition root. The rule is visible in
  the service and unit-testable, but adds an abstraction.
- (c) Both: (b) for a clear error and unit tests, (a) as the safety net.

**Chosen: (a).** The FK restriction enforces the rule, including for cancelled bookings and under
concurrency, without adding a dependency between modules. The events repository translates the
foreign-key violation into a `ConflictError`, which the API returns as 409. The rule is therefore
tested with an integration test against the real database rather than a unit test with fakes.

### 5.4 `bookings`

- **Owns:** the `Booking` record.
- **Endpoints:** `POST /api/events/:id/book`, `GET /api/bookings/me`, `POST /api/bookings/:id/cancel`.
- **Rules enforced here:** ticket count, no past events, booking record contents (price snapshot,
  status), cancellation rules.
- **Depends on:** `events` (read event, reserve and release seats).

Note: `/api/events/:id/book` sits under the `/events` URL but is handled by `bookings`. URL shape and
module ownership don't have to match. The `bookings` router is mounted for that path.

---

## 6. Frontend ⇄ backend communication

### 6.1 Protocol

- REST over HTTP, JSON request and response bodies, under the `/api` prefix exactly as the brief lists.
- The access token is sent as `Authorization: Bearer <token>` on every protected request.
- **Local development (as built):** Vite's dev server (and `vite preview`) proxies `/api` to the
  Express port, so the browser sees one origin and CORS is not needed (see S7).

### 6.2 Response and error format (as built)

Success responses return the resource directly (e.g. an event object, or an array of events).

Errors always use one shape, so the frontend can show a clear message for any failure:

```json
{
  "error": {
    "code": "EVENT_CODE_TAKEN",
    "message": "An event with code CONF-2026 already exists.",
    "details": []
  }
}
```

`code` is a stable machine-readable string for tests and frontend logic. `message` is for people.
`details` carries per-field validation errors.

### 6.3 Status codes (as built)

| Situation | Status |
|---|---|
| Created (register, create event, booking) | 201 |
| OK (reads, update, cancel, add seats) | 200 |
| Deleted | 204 |
| Malformed or invalid input (e.g. `tickets: 0`, `tickets: 1.5`, unknown field, bad JSON) | 400 |
| Missing or invalid token | 401 |
| Valid token but wrong role, or cancelling someone else's booking | 403 |
| Event or booking doesn't exist | 404 |
| Duplicate event code, duplicate email; deleting an event that has bookings | 409 |
| Request body over 100 kB | 413 `PAYLOAD_TOO_LARGE` |
| Business rule broken on valid input (not enough seats, event already started, already cancelled, event in the past) | 422 |
| Booking total too large for `DECIMAL(12,2)` (D23) | 422 |
| Transaction timed out or couldn't start, e.g. waiting for an event lock (D29, D29a) | 503 `SERVICE_BUSY` |
| Anything unexpected | 500 `INTERNAL_ERROR`, generic message, logged |

**Q-A1 (D38):** 422 for every business-rule failure, 409 only for conflicts with existing data
(duplicates, delete blocked).

**Q-A2 (D38):** cancelling someone else's booking is 403. A booking id is a random UUID, so the
honest answer reveals nothing useful.

### 6.4 Frontend structure (as built)

```
frontend/src/
├── api/              client.ts (fetch wrapper: token header, error parsing), endpoints.ts, types.ts
├── auth/             AuthContext: current user, token in localStorage, login/register/logout
├── pages/            Login, Register, Events (list + search + book), My Bookings, Admin events
├── components/       Layout, EventCard, BookingDialog, SearchFilters, EventForm, Modal, ui (buttons, inputs)
├── lib/              rules.ts (Book/Cancel availability, ticket and password checks), format, errors, useAsync
├── App.tsx           Route table with logged-in and admin-only guards
└── main.tsx
```

The design proposed a `features/` and `routes/` split; with five screens, flat `pages/` and
`components/` folders turned out simpler.

- Uses the browser's `fetch` API. No HTTP client library.
- Server data is loaded with one small custom hook, `useAsync`, with an explicit reload after a
  booking or cancellation. No data-fetching library (Q-F1).
- "Book" disabled state: computed from `seatsAvailable === 0` or `startsAt <= now`. The server
  enforces the same rules, so a stale page can't overbook.
- "Cancel" shown when `status === confirmed` and the event has not started.
- Admin screens are shown only when the logged-in user's role is admin. This is UX only. The API
  enforces the role on every admin request.

---

## 7. Data model

The full database design, with the ER diagram, data dictionary, constraints, indexes and how the
schema supports concurrent bookings, is in **[database-design.md](database-design.md)** (approved,
D36, and implemented in `backend/prisma/`).

Summary: three tables (`users`, `events`, `bookings`) and three enums (`user_role`,
`event_category`, `booking_status`). A booking references one user and one event, both with
`ON DELETE RESTRICT`. Ticket availability is a counter on the event. A booking stores its own price
snapshot: `unitPrice` and `totalPrice`, with a database check that one equals the other times
`tickets` (D15). Cancellation is a status change, never a delete.

**Money in code (as built).** Prisma returns `DECIMAL` columns as `Decimal` objects, not JavaScript
numbers. The repositories turn them into decimal strings, and `shared/money.ts` does the arithmetic
in integer paise (`bigint`): `totalPrice = unitPrice × tickets` is exact and never goes through a
floating-point `number`. This replaced the `Decimal.mul` idea in the draft because it keeps Prisma
types out of the services. Prices go over JSON as decimal strings (D13), so they stay exact end to end.

**Constraints Prisma can't declare.** Prisma's schema language has no `CHECK` constraints. They are
added by editing the SQL of the Prisma Migrate migration that creates the table, which Prisma
supports. This is worth knowing for the interview: the schema file alone won't show them.

---

## 8. Database access

### 8.1 Rules (as built)

- **One `PrismaClient`** for the process, created in `shared/db`.
- **Only repositories import Prisma.** Services and controllers never do.
- **Schema changes only through Prisma Migrate** (Decided, D7), committed to the repo.
- **Separate databases** for development and tests, so tests can wipe data freely. Both run in the
  Docker Compose PostgreSQL container (D7).
- **Seed script** (`prisma/seed.ts`, run with Prisma's seed command) creates the admin user from
  environment variables (D4). With `SEED_SAMPLE_EVENTS=true` it also creates sample events for
  reviewers (Q-D7, D38). Running it twice changes nothing.

### 8.2 Transactions

Two operations touch two tables and must be all-or-nothing:

| Operation | Steps that must happen together |
|---|---|
| Book | decrease `Event.seatsAvailable` by `tickets` **and** insert `Booking` |
| Cancel | set `Booking.status = cancelled` **and** increase `Event.seatsAvailable` by `tickets` |

The `bookings` service runs these through a **transaction helper** from `shared/db`. The `events`
module exposes `lockForUpdate(tx, eventId)`, `reserveSeats(tx, eventId, n)` and
`releaseSeats(tx, eventId, n)`, which accept the transaction handle. So both modules take part in one database transaction without `bookings` touching
the events table directly.

**Trade-off to note:** passing a transaction handle across a module boundary couples the two modules
to the same database. That is acceptable, and expected, in a monolith with one database. It would need
redesigning if the modules were ever split into services (see the ADR).

### 8.3 Concurrency and overbooking (Decided: D1, D2, D21)

**This is the biggest risk in the design.** The rule "tickets must not exceed seats available, and
seats must not change on an invalid request" is easy to break under concurrent requests:

> Event has 2 seats. Two users each book 2 tickets at the same moment. Both requests read
> `seatsAvailable = 2`, both pass the check, both write. Result: 4 tickets sold. The event is
> overbooked.

A plain "read, check in JavaScript, then write" does **not** prevent this, even inside a
transaction, at PostgreSQL's default isolation level (Read Committed). Cancellation has the same
problem twice over: two cancels can both restore seats, and a cancel can pass the "not started yet"
check and then commit after the event has started.

| Option | How it works | Verdict |
|---|---|---|
| A. Conditional atomic update first | `UPDATE ... WHERE seats >= n AND starts_at > now`; 0 rows means reject | Prevents overbooking, but `now` must be captured *before* the statement waits for the lock, so a request that waits while the event starts can still pass the time check |
| **B. Lock the row first (`SELECT ... FOR UPDATE`), then check, then write** | The row is locked before anything is checked, so the time can be read after the wait | **Chosen (D21)**, with A's conditional update and the CHECK constraint kept as a safety net |
| C. Serializable isolation | `SERIALIZABLE` transaction, retry on serialization failure | Correct, but needs retry logic, harder to test and explain |
| D. Optimistic locking | `version` column, retry if it changed | Extra column and retry logic |

**How it went.** Option A was chosen first. Testing a cancel racing a reschedule showed it had to
lock the event row before changing the booking. aditya then spotted that taking `now` before
waiting for the lock still lets a request validate against a stale time, and that PostgreSQL's
`now()` has the same flaw (it is the transaction start time). Both were reproduced on a scratch
PostgreSQL 16 database before being fixed. That led to option B.

**The pattern, for both booking and cancellation (D21):**

1. Start a short transaction.
2. **Lock the event row** (`SELECT ... FOR UPDATE`, parameterised raw SQL, the only raw SQL in the
   app).
3. **Read a fresh `now`** from the injected clock.
4. **Validate** in the service: event started (`now >= startsAt`, D27), enough seats, total fits
   (D23); for cancel, also current status and ownership.
5. **Write** with Prisma, using conditional updates as a safety net.
6. Commit.

Full SQL, race-by-race analysis, the overflow, raw-SQL and `updated_at` rules, and the scratch
database results are in [database design §7](database-design.md).

**Locking implications.** All writes to *one* event run one at a time; different events never wait
on each other. Every write path locks the event row first, so they aren't expected to deadlock.
Transactions contain only database statements (no hashing or network calls), so the lock is held
for milliseconds.

**Testing it:** integration tests against the real test database, including the case where a
transaction is waiting for the lock while the event starts (database design §11, IT-1 to IT-19).
Unit tests with fakes can't prove locking, so these must be integration tests. The validation rules
themselves are plain functions of (locked event, booking, `now`), so they get fast unit tests too.

---

## 9. Authentication and authorization

### 9.1 Flow (as built)

1. **Register:** validate input (name, email, password; D26) → normalise the email: trim, lowercase
   (D22) → check email not taken → bcrypt-hash the password → create user with role `user`, always
   (D4) → respond 201 with the user (never the hash), and no token: the frontend logs in right after
   (Q-U3). The register schema is strict, so a `role` field (or any unknown field) is a 400 (Q-U8).
   Passwords are 8 characters to **72 UTF-8 bytes**: bcrypt ignores everything after byte 72, and
   "é" or an emoji take 2 to 4 bytes (Q-U6, D39).
2. **Login:** normalise the email the same way (D22) → find user by email → verify the password →
   on success, sign a JWT → respond with the token and the user. A password over 72 bytes is always
   wrong, so bcrypt never gets to compare only its first 72 bytes (D39). On failure, return one
   generic "invalid email or password" message.
3. **Protected request:** `requireAuth` middleware reads the `Bearer` token, verifies signature and
   expiry, and attaches `{ userId, role }` to the request. Invalid or missing token → 401.
4. **Admin request:** `requireRole('admin')` runs after `requireAuth`. Wrong role → 403.
5. **Ownership** ("only the user who made it can cancel") is a **business rule**, so it is checked in
   the `bookings` service, not in middleware.

### 9.2 Token contents (as built)

`{ sub: userId, role, iat, exp }`, valid for 1 hour. Signed with HS256 and `JWT_SECRET` (at least 32
characters, checked at startup); verification pins HS256. No personal data in the token.

### 9.3 Decisions

- **Q-U1. How does an admin come into existence? Decided (D4):** a seed script creates the admin
  from environment variables. Registration never creates an admin.
- **Q-U2. Token lifetime and refresh. Decided (D5):** short-lived access tokens, no refresh tokens.
  The user logs in again when the token expires. Expiry: **1 hour** (Q-U2a, D38).
- **Q-U4. Where the frontend stores the token. Decided (D38): `localStorage`.** The options were (a) `localStorage`: survives reload, but readable by
  any script if there is ever an XSS bug, (b) memory only: safer, but the user is logged out on
  reload, (c) an `httpOnly` cookie set by the server: not readable by scripts, but brings CSRF
  protection and cookie config into scope, and changes how the API sends the token. This is a real
  security trade-off to be ready to discuss. Note that with short-lived tokens and no refresh,
  option (b) would log users out on every page reload, so in practice the choice is (a) or (c).
- **Q-U5. Role freshness.** If the role is read from the token, a user demoted from admin stays admin
  until the token expires. Reading the role from the database on each request avoids that at the cost
  of a query. **Decided (D38):** read from the token; there is no demotion feature and tokens last 1 hour.
- **Q-U6. Password and email rules.** Emails: **Decided (D18, D22)**, trimmed and lowercased in the
  service before saving and before lookup at login. Passwords: **at least 8 characters, at most 72
  UTF-8 bytes** (D38, D39), checked by the API and, for a quick answer, by the register page.
- **Q-U7. bcrypt cost factor. Decided (D38):** 12, and 4 in tests (`BCRYPT_COST`) to keep the suite fast.
- **Logout** is client-side only (discard the token). Server-side revocation is out of scope unless
  you want it.

---

## 10. Testing strategy

### 10.1 TDD workflow

- aditya defines the expected behaviour and test scenarios first. Tests are written to those
  scenarios, they fail (**Red**), the minimum code makes them pass (**Green**), then the code is
  cleaned up with tests still passing (**Refactor**).
- **Commit at each step** so the history shows the cycle, e.g. `test: ...` (red), `feat: ...` or
  `fix: ...` (green), and `refactor: ...` only when there was something real to clean up.
- The detailed workflow (TDD cycle, test infrastructure, branches, commits, AI co-authorship) is in
  [development-workflow.md](development-workflow.md).

### 10.2 Test levels

| Level | Tool | What it covers | Database |
|---|---|---|---|
| Unit | Vitest | Services: every business rule, with fake repositories | None |
| API / integration | Vitest + Supertest | Routes, validation, status codes, auth and role guards, error format, Prisma repositories, transactions, concurrency | Real PostgreSQL test database |
| Frontend component | Vitest + React Testing Library | Form validation, Book/Cancel button states, admin-only UI | None, API mocked |
| End-to-end | Playwright | A few critical journeys through the real UI and API | Real test database |

End-to-end journeys (as built, `frontend/e2e/journeys.spec.ts`): register and log in; browse,
search and book; view and cancel a booking; admin creates an event and adds seats; a regular user
can't reach the admin screen. Current counts are in the [test report](test-report/README.md).

### 10.3 Test database (as built)

- A dedicated database (e.g. `ticketing_test`) set by environment variable, in the same Docker
  Compose PostgreSQL container as the dev database.
- Migrations applied with Prisma Migrate (`prisma migrate deploy`) before the suite runs.
- Tables truncated between tests so each test starts clean.
- Integration tests run serially against the database to avoid tests interfering with each other.

### 10.4 Business rule → test traceability

This maps each rule to where it is tested. The concrete scenarios, with their ids, are in
[`docs/specs/`](specs/).

| Rule | Unit (service) | API (Supertest) | E2E |
|---|---|---|---|
| Unique event code (create and update) | ✓ | ✓ (409 + DB constraint) | |
| Event with any booking, cancelled included, can't be deleted (D3, D11) | | ✓ (FK restriction mapped to 409) | |
| Registration never creates an admin (D4) | ✓ | ✓ | |
| Cancellation restores seats exactly once, even under concurrent requests (D2) | | ✓ (parallel requests) | |
| Cancellation rejected if the event is rescheduled into the past concurrently (D2) | | ✓ (parallel requests) | |
| Booking or cancel waiting for the event lock while the event starts is rejected (D21) | | ✓ (held lock + controlled clock) | |
| Booking or cancel at exactly `startsAt` is rejected (D27) | ✓ | ✓ | |
| Total over `DECIMAL(12,2)` gives 422, seats unchanged (D23) | ✓ | ✓ | |
| Email and event-code normalisation on every path (D22) | ✓ | ✓ | |
| Seat counts stay in the safe range; overflow rejected with seats unchanged (D28) | ✓ | ✓ | |
| Transaction timeout gives 503, distinct from business errors (D29) | ✓ | ✓ | |
| `PUT` cannot change seats available (D16) | ✓ | ✓ | |
| Total price = unit price × tickets (D15) | ✓ | ✓ (DB check) | |
| Search by each filter in the brief (D8) | ✓ | ✓ | ✓ |
| Ticket count: integer, ≥ 1, ≤ seats available, seats unchanged on failure | ✓ | ✓ | |
| No booking past events | ✓ | ✓ | |
| Booking record contents and price snapshot | ✓ | ✓ | |
| Cancel: owner only, before start, returns seats, not twice | ✓ | ✓ | ✓ |
| No overbooking under concurrent requests | | ✓ (parallel requests) | |
| Admin-only endpoints reject non-admins | | ✓ | |
| Protected endpoints reject missing/invalid tokens | | ✓ | |
| Book disabled when sold out or started | | | ✓ (and component test) |
| Passwords limited to 72 UTF-8 bytes at register and login (D39) | | ✓ | (component test) |
| Search treats `%`, `_` and `\` literally (D39) | | ✓ | |
| Concurrent registrations of one email create one user (409 for the rest) | | ✓ | |

### 10.5 Testability of time

"Has the event started?" depends on the current time. Services should get the time from an injected
**clock** (a function returning `now`) rather than calling `new Date()` directly. Unit tests can then
fix the time and test the exact boundary without waiting or mocking globals. **Decided (D19).** In
booking and cancellation, `now` is read **after** the event lock is taken (D21) and used for the
start-time check, `bookedAt` and `cancelledAt`. PostgreSQL's `now()` is never used in business
rules. In integration tests, a controllable clock lets a test move time forward while a request is
waiting for a lock.

---

## 11. Cross-cutting concerns (as built)

- **Errors.** Services throw typed errors that extend `AppError` (`ValidationError` 400,
  `UnauthorizedError` 401, `ForbiddenError` 403, `NotFoundError` 404, `ConflictError` 409,
  `BusinessRuleError` 422). One Express error middleware maps them to the status codes and JSON shape
  in section 6. A transaction timeout or lock wait is a separate `ServiceBusyError` (not an
  `AppError`) mapped to 503 `SERVICE_BUSY` (D29, D29a), so the two can never be confused. Invalid
  JSON is 400 `INVALID_JSON`, an oversized body 413 `PAYLOAD_TOO_LARGE`. Unknown errors become 500
  with a generic message, and are logged.
- **Configuration.** Read and validated once at startup with Zod. The app refuses to start without
  `DATABASE_URL` and a `JWT_SECRET` of at least 32 characters, and the test suite refuses a database
  whose name doesn't end in `_test`. `npm ci` itself needs no `.env` (Prisma generate doesn't
  connect), but every command that talks to the database does.
- **Secrets.** `.env` files are git-ignored. A committed `.env.example` documents the variables.
- **Logging.** `console` for now. A logging library is not proposed.

---

## 12. Open questions (all resolved)

These are the things the brief did not decide. Each was answered before the code that depends on it
was written: early ones by aditya (D1 to D37), the API-level rest with recommended defaults in
deadline mode (D38). Each slice's scenarios in `docs/specs/` record the answer used. The questions
are kept, with their answers, so the history stays visible.

### Modules

- **Q-M1. As built:** `users` stays separate from `auth` (section 5.1).
- **Q-M2. Decided (D6):** add-seats lives in `events`.
- **Q-M3. Decided (D11):** FK `ON DELETE RESTRICT` only, with the database error mapped to 409.

### Events

- **Q-E1. Decided (D38):** upcoming means `startsAt > now`, soonest first, sold-out events included.
- **Q-E2. Decided (D8, D38):** search supports all five filters. Name and venue: partial,
  case-insensitive, with `%`, `_` and `\` matched literally (D39). Category: exact. Date and price
  ranges: inclusive, either end optional. Filters combine with AND. Upcoming events only. `from > to`,
  `minPrice > maxPrice`, an unknown category or an unknown parameter: 400.
- **Q-E3. Decided (D38):** soonest first, no pagination (§13).
- **Q-E4. Decided (D38):** the admin types the code: 2 to 32 letters, digits or hyphens, trimmed and
  uppercased (D22).
- **Q-E5. Decided (D16):** `PUT` never changes `seatsAvailable`. Only booking, cancellation and
  add-seats do.
- **Q-E6. Decided (D38):** no, 422.
- **Q-E7. Decided (D38):** full replacement of the editable fields; an unknown field (including
  `seatsAvailable`) is a 400.
- **Q-E8. Decided (D38):** a whole number from 1 to 2,147,483,647, the result must stay a safe
  integer (D28), and not on an event that has started (422).

### Bookings

- **Q-B1. Decided (D1, D2, D21):** event-first locking with a fresh clock read after the lock,
  conditional updates and CHECK constraint as a safety net (section 8.3).
- **Q-B2. Decided (D27):** at exactly `startsAt` the event has started; no booking or cancellation.
- **Q-B3. Decided (D20):** yes, a user may book the same event more than once.
- **Q-B4. Decided (D38):** yes, admins can book.
- **Q-B5. Decided (D3):** deleting an event that has bookings is blocked. No cascade.
  - **Q-B5a. Decided (D11):** yes, cancelled bookings block deletion too.
  - **Q-B5b. Accepted as a limitation:** with deletion blocked, an admin can't retire an event that
    has sold tickets. Listed in §13.
- **Q-B6. Decided (D38):** yes, cancelled bookings are included, each with an event summary (id, code,
  name, venue, start), newest first.
- **Q-B7. Decided (D38):** no limit other than seats available (and the 2,147,483,647 input range).

### Users and auth

- **Q-U1. Decided (D4)** and **Q-U2. Decided (D5)**, see section 9.3.
- **Q-U2a. Decided (D38):** 1 hour.
- **Q-U3. Decided (D38):** register returns 201 without a token.
- **Q-U4. Decided (D38):** `localStorage`.
- **Q-U5** to **Q-U7**: decided, see section 9.3.
- **Q-U8. Decided (D38):** rejected with 400.

### Data

- **Q-D1. Decided (D9, D13, D14):** `DECIMAL(10,2)` for prices, `DECIMAL(12,2)` for booking totals,
  currency INR.
- **Q-D2. Decided (D10, D12, D24):** concert, conference, sports, theatre, as a PostgreSQL enum
  with lowercase values.
- **Q-D3. Decided (D20):** no total capacity.
- **Q-D4. Decided (D19):** keep `cancelledAt`.
- **Q-D5. Decided (D26):** registration collects a name.
- **Q-D6. Decided (D13):** decimal strings.
- **Q-D7. Decided (D38):** yes, when `SEED_SAMPLE_EVENTS=true` (set in `.env.example`).

### Repository and process

- **Q-R1. Decided (slice 0 plan):** npm workspaces (section 3.1).
- **Q-R2. Not added:** module boundaries are kept by convention and review (section 4.4, §13).
- **Q-R3. Decided:** S1, S2, S3 and S5 (D7), S4 (D31), S6 (slice 0 plan: `process.loadEnvFile`),
  S7 (not needed: Vite proxy).
- **Q-R4. Decided (D34):** the assessment PDF is not committed.
- **Q-R5. Decided (D40):** Render plus Neon, one service; see [deployment.md](deployment.md).

### Assessment deliverables

- Every AI-assisted commit has a `Co-Authored-By:` trailer.
- `prompts/` holds the complete, **unedited** AI chat history, added by aditya.
- The README has setup steps for both apps, screenshots and the "My AI Usage" section.
- The test report is in [`docs/test-report/`](test-report/README.md).

---

## 13. Known limitations and future improvements

Deliberately left out of this version (D39). None affects the rules in the brief.

**Security hardening for production**

- No rate limiting on login and registration, and no security headers middleware (such as `helmet`).
- The JWT lives in `localStorage`, so an XSS bug could read it; an `httpOnly` cookie would avoid
  that but brings in CSRF protection (Q-U4). Tokens can't be revoked before they expire (1 hour).
- Registration answers 409 for an email that exists, so it reveals which emails are registered. Login
  doesn't, but its timing differs slightly for an unknown email.
- `.env.example` holds a placeholder `JWT_SECRET` and admin password for local use. A real deployment
  must set its own. The live demo deliberately publishes its demo admin login in the README
  (aditya's choice, so evaluators can log in); it guards demo data only.
- `npm audit` reports advisories in `effect`, a dependency of the Prisma **CLI** (development only,
  not in the running app). Prisma is not downgraded to silence it.

**Deployment (D40)**

- Free tiers: the service sleeps after 15 minutes idle and takes about a minute to wake, and
  migrations run at start rather than as a separate release step.

**Features**

- The admin screen lists upcoming events only; past events can't be seen or edited there.
- An event with bookings can't be deleted or retired (Q-B5b). A "cancel event" status would be the
  next step.
- No pagination on event lists or My Bookings.
- No `Retry-After` header on 503 `SERVICE_BUSY` (it was proposed in the database design).

**Engineering**

- Module boundaries are not enforced by a lint rule (Q-R2).
- Logging is `console` only.
