# Architecture: Event Ticket Booking System

| | |
|---|---|
| **Status** | Draft for review. Decisions taken so far are in the [decision log](#decision-log). Everything else is still Proposed or Open. The database design is in [database-design.md](database-design.md). |
| **Owner** | aditya |
| **Source of requirements** | The assessment brief, *TDD Kata: Event Ticket Booking System* (PDF) |
| **Related decisions** | [ADR 0001: Modular monolith](adr/0001-modular-monolith.md) |

This document describes how the application will be structured before any code is written. It records
what has been **decided**, what is **proposed** (a suggestion that still needs approval), and what is
**open** (a question the brief does not answer). Section 12 collects every open question in one place.

Labels used throughout:

- **Decided**: chosen by aditya.
- **Proposed**: a suggestion from this draft. Needs approval before implementation.
- **Open**: the brief is silent or ambiguous. Needs a decision, not an assumption.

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
| D38 | **Deadline mode (aditya, 2026-12-13):** the remaining open API questions (Q-A1, Q-A2, Q-E1 to Q-E8, Q-B4, Q-B6, Q-B7, Q-U2a to Q-U8, Q-D7) were settled with recommended defaults so implementation could continue without waiting. Each slice's spec in `docs/specs/` records the answer used; any can be overridden. | [specs](specs/) |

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

Building the features in the brief needed a few things the original stack did not cover. **Nothing
marked Open will be added without approval.**

| # | Need | Why it's needed | Status |
|---|---|---|---|
| S1 | Client-side routing | Login, Register, Events, My Bookings and Admin are separate screens in an SPA | **Decided (D7):** React Router |
| S2 | Request validation | Every endpoint must reject bad input with a clear error | **Decided (D7):** Zod. Schemas live in each module's `*.validation.ts` and are called from the controller, so services receive already-validated input |
| S3 | React component tests | Vitest runs them, but rendering and querying components needs a helper | **Decided (D7):** React Testing Library (it needs a DOM environment such as jsdom, which comes with it in practice; flagged so it is not a surprise) |
| S4 | Coverage and test report | The brief asks for a test report and high coverage | **Decided (D31):** `@vitest/coverage-v8`, Vitest JUnit/HTML reporters, Playwright HTML report |
| S5 | Local PostgreSQL | Dev and integration tests need a running database | **Decided (D7):** Docker Compose |
| S6 | Environment config | DB URL, JWT secret, token lifetime | **Open, proposed in the [slice 0 plan](plans/slice-0.md):** (a) `dotenv` (b) Node's built-in `process.loadEnvFile()` / `--env-file`, no dependency. Prisma 7 no longer loads `.env` by itself, so this is needed from the first Prisma command. |
| S7 | CORS | Only needed if frontend and backend run on different origins in production | **Open:** (a) `cors` package (b) avoid it: Vite dev proxy locally, and serve the built SPA from Express or the same domain in production |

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

### 3.1 Repository layout (Proposed)

A single Git repository with two independent packages. No monorepo tooling, each package has its own
`package.json`.

```
/
├── backend/            Express API
├── frontend/           React SPA
├── docker-compose.yml  Local PostgreSQL (dev and test databases)
├── docs/               This document, ADRs, the assessment brief
├── prompts/            AI chat history (required deliverable)
└── README.md
```

**Open (Q-R1), proposed in the [slice 0 plan](plans/slice-0.md):** two separate packages (above) or npm workspaces with a shared root `package.json`?
Workspaces would let the frontend import shared API types, but adds setup. The simpler option is
proposed.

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

### 4.2 Folder structure (Proposed)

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
│   ├── shared/
│   │   ├── errors/             Domain error classes (NotFound, Conflict, ValidationError, ...)
│   │   ├── http/               Error-handling middleware, auth middleware, role guard
│   │   └── db/                 The single PrismaClient instance, transaction helper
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
│           └── __tests__/
└── tests/
    └── integration/            Supertest tests against a real test database
```

### 4.3 Wiring (Proposed)

Dependencies are wired **by hand** in `composition-root.ts` using constructor injection. No DI
container library. The app is small enough that a container would add indirection without benefit,
and hand wiring is easy to explain.

### 4.4 Module boundary rules (Proposed)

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

4. Enforcement is by convention and code review. **Open (Q-R2):** add an ESLint rule to enforce
   boundaries automatically (e.g. `eslint-plugin-boundaries` or the built-in `no-restricted-imports`)?
   The built-in rule needs no new dependency.

---

## 5. Module responsibilities

### 5.1 `users`

- **Owns:** the `User` record (persistence and lookup).
- **Exposes:** `createUser`, `findByEmail`, `findById`.
- **Endpoints:** none in the brief.
- **Does not:** hash passwords or issue tokens (that is `auth`).

**Discussion point (Q-M1):** with no endpoints, `users` is a thin module. Keeping it separate from
`auth` is still worthwhile because "who a user is" and "how they prove it" change for different
reasons (Single Responsibility). The alternative is folding it into `auth` to reduce files. Keeping it
separate is the current plan, since it was part of the chosen module list.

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
- **Exposes to `bookings`:** read an event, and **reserve / release seats** inside a transaction it is given.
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
- **Local development (Proposed):** Vite's dev server proxies `/api` to the Express port, so the
  browser sees one origin and CORS is not needed (see S7).

### 6.2 Response and error format (Proposed)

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

### 6.3 Status codes (Proposed)

| Situation | Status |
|---|---|
| Created (register, create event, booking) | 201 |
| OK (reads, update, cancel, add seats) | 200 |
| Deleted | 204 |
| Malformed or invalid input (e.g. `tickets: 0`, `tickets: 1.5`) | 400 |
| Missing or invalid token | 401 |
| Valid token but wrong role, or cancelling someone else's booking | 403 |
| Event or booking doesn't exist | 404 |
| Duplicate event code, duplicate email | 409 |
| Business rule broken on valid input (not enough seats, event already started, already cancelled) | 409 or 422, see Q-A1 |
| Booking total too large for `DECIMAL(12,2)` (D23) | 422 |
| Transaction timed out or couldn't start, e.g. waiting for an event lock (D29) | 503 `SERVICE_BUSY` |

**Open (Q-A1):** use 409 Conflict or 422 Unprocessable Content for business-rule failures? Either is
defensible. The important part is choosing one and using it everywhere.

**Open (Q-A2):** for "cancel someone else's booking", return 403 (honest) or 404 (does not reveal
that the booking exists)?

### 6.4 Frontend structure (Proposed)

```
frontend/src/
├── api/              One fetch wrapper (base URL, token header, error parsing) + one file per module
├── auth/             Auth context: current user, token, login/logout
├── routes/           React Router route table, protected-route and admin-route guards
├── features/
│   ├── auth/         Login and Register pages
│   ├── events/       Event list, search/filter, event card, book dialog
│   ├── bookings/     My Bookings page
│   └── admin/        Event form, add-seats form
├── components/       Shared UI (buttons, inputs, layout)
└── main.tsx
```

- Uses the browser's `fetch` API. No HTTP client library.
- Server data is loaded with small custom hooks. **Open (Q-F1):** a data-fetching library (e.g.
  TanStack Query) would handle caching and refetching after a booking, but it is new technology. The
  proposal is to start without one.
- "Book" disabled state: computed from `seatsAvailable === 0` or `startsAt <= now`. The server
  enforces the same rules, so a stale page can't overbook.
- "Cancel" shown when `status === confirmed` and the event has not started.
- Admin screens are shown only when the logged-in user's role is admin. This is UX only. The API
  enforces the role on every admin request.

---

## 7. Data model

The full database design, with the ER diagram, data dictionary, constraints, indexes and how the
schema supports concurrent bookings, is in **[database-design.md](database-design.md)**. It is under
review, and no Prisma schema or migration will be written until it is approved.

Summary: three tables (`users`, `events`, `bookings`) and three enums (`user_role`,
`event_category`, `booking_status`). A booking references one user and one event, both with
`ON DELETE RESTRICT`. Ticket availability is a counter on the event. A booking stores its own price
snapshot: `unitPrice` and `totalPrice`, with a database check that one equals the other times
`tickets` (D15). Cancellation is a status change, never a delete.

**Money in code.** Prisma returns `DECIMAL` columns as `Decimal` objects, not JavaScript numbers.
`totalPrice` must be computed with `Decimal` arithmetic (`unitPrice.mul(tickets)`), never by
converting to `number` first, or the floating-point problem comes back in the application layer.
Prices go over JSON as decimal strings (D13), so they stay exact end to end.

**Constraints Prisma can't declare.** Prisma's schema language has no `CHECK` constraints. They are
added by editing the SQL of the Prisma Migrate migration that creates the table, which Prisma
supports. This is worth knowing for the interview: the schema file alone won't show them.

---

## 8. Database access

### 8.1 Rules (Proposed)

- **One `PrismaClient`** for the process, created in `shared/db`.
- **Only repositories import Prisma.** Services and controllers never do.
- **Schema changes only through Prisma Migrate** (Decided, D7), committed to the repo.
- **Separate databases** for development and tests, so tests can wipe data freely. Both run in the
  Docker Compose PostgreSQL container (D7).
- **Seed script** (`prisma/seed.ts`, run with Prisma's seed command) creates the admin user from
  environment variables (D4). Whether it also creates sample events is **Open (Q-D7)**.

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

### 9.1 Flow (Proposed)

1. **Register:** validate input (name, email, password; D26) → normalise the email: trim, lowercase
   (D22) → check email not taken → bcrypt-hash the password → create user with role `user`, always
   (D4) → respond with the user (never the hash). The register schema has no
   `role` field, so a client can't set it. **Open (Q-U8):** if a client sends `role` anyway, reject
   the request with 400, or silently ignore the field? **Open (Q-U3):** also log the user in by
   returning a token?
2. **Login:** normalise the email the same way (D22) → find user by email → `bcrypt.compare` → on success, sign a JWT → respond with the token
   and basic user info. On failure, return one generic "invalid email or password" message so the API
   does not reveal which emails are registered.
3. **Protected request:** `requireAuth` middleware reads the `Bearer` token, verifies signature and
   expiry, and attaches `{ userId, role }` to the request. Invalid or missing token → 401.
4. **Admin request:** `requireRole('admin')` runs after `requireAuth`. Wrong role → 403.
5. **Ownership** ("only the user who made it can cancel") is a **business rule**, so it is checked in
   the `bookings` service, not in middleware.

### 9.2 Token contents (Proposed)

`{ sub: userId, role, iat, exp }`. Signed with HS256 and a secret from environment config. No personal
data in the token.

### 9.3 Decisions needed

- **Q-U1. How does an admin come into existence? Decided (D4):** a seed script creates the admin
  from environment variables. Registration never creates an admin.
- **Q-U2. Token lifetime and refresh. Decided (D5):** short-lived access tokens, no refresh tokens.
  The user logs in again when the token expires. **Still open:** the exact expiry, decided during
  auth work.
- **Q-U4. Where the frontend stores the token. Open, deferred to auth work (D5).** (a) `localStorage`: survives reload, but readable by
  any script if there is ever an XSS bug, (b) memory only: safer, but the user is logged out on
  reload, (c) an `httpOnly` cookie set by the server: not readable by scripts, but brings CSRF
  protection and cookie config into scope, and changes how the API sends the token. This is a real
  security trade-off to be ready to discuss. Note that with short-lived tokens and no refresh,
  option (b) would log users out on every page reload, so in practice the choice is (a) or (c).
- **Q-U5. Role freshness.** If the role is read from the token, a user demoted from admin stays admin
  until the token expires. Reading the role from the database on each request avoids that at the cost
  of a query. With short-lived tokens and no demotion feature, reading from the token is likely fine.
- **Q-U6. Password and email rules.** Emails: **Decided (D18, D22)**, trimmed and lowercased in the
  service before saving and before lookup at login. **Still open:** minimum password length or other password rules.
- **Q-U7. bcrypt cost factor.** 10 to 12 is typical. Lower it in tests to keep the suite fast?
- **Logout** is client-side only (discard the token). Server-side revocation is out of scope unless
  you want it.

---

## 10. Testing strategy

### 10.1 TDD workflow

- aditya defines the expected behaviour and test scenarios first. Tests are written to those
  scenarios, they fail (**Red**), the minimum code makes them pass (**Green**), then the code is
  cleaned up with tests still passing (**Refactor**).
- **Commit at each step** so the history shows the cycle, e.g. `test: ...` (red), `feat: ...` (green),
  `refactor: ...`. The brief specifically looks for this.
- The detailed workflow (TDD cycle, test infrastructure, branches, commits, AI co-authorship) is
  proposed in [development-workflow.md](development-workflow.md).

### 10.2 Test levels

| Level | Tool | What it covers | Database |
|---|---|---|---|
| Unit | Vitest | Services: every business rule, with fake repositories | None |
| API / integration | Vitest + Supertest | Routes, validation, status codes, auth and role guards, error format, Prisma repositories, transactions, concurrency | Real PostgreSQL test database |
| Frontend component | Vitest + React Testing Library | Form validation, Book/Cancel button states, admin-only UI | None, API mocked |
| End-to-end | Playwright | A few critical journeys through the real UI and API | Real test database |

Proposed end-to-end journeys (a small number, since they are slow): register and log in; browse,
search and book; view and cancel a booking; admin creates an event and adds seats.

### 10.3 Test database (Proposed)

- A dedicated database (e.g. `ticketing_test`) set by environment variable, in the same Docker
  Compose PostgreSQL container as the dev database.
- Migrations applied with Prisma Migrate (`prisma migrate deploy`) before the suite runs.
- Tables truncated between tests so each test starts clean.
- Integration tests run serially against the database to avoid tests interfering with each other.

### 10.4 Business rule → test traceability (Draft)

This maps each rule in the brief to where it will be tested. **The concrete scenarios and edge
cases are for aditya to define.** The questions in section 12 will add to this list.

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

### 10.5 Testability of time

"Has the event started?" depends on the current time. Services should get the time from an injected
**clock** (a function returning `now`) rather than calling `new Date()` directly. Unit tests can then
fix the time and test the exact boundary without waiting or mocking globals. **Decided (D19).** In
booking and cancellation, `now` is read **after** the event lock is taken (D21) and used for the
start-time check, `bookedAt` and `cancelledAt`. PostgreSQL's `now()` is never used in business
rules. In integration tests, a controllable clock lets a test move time forward while a request is
waiting for a lock.

---

## 11. Cross-cutting concerns (Proposed)

- **Errors.** Services throw typed domain errors (`NotFoundError`, `ConflictError`,
  `BusinessRuleError`, `ForbiddenError`, `ValidationError`). One Express error middleware maps them to
  the status codes and JSON shape in section 6. A transaction timeout is a separate
  `TransactionTimeoutError` mapped to 503 (D29), checked after domain errors so the two can never be
  confused. Unknown errors become 500 with a generic message, and are logged.
- **Configuration.** Read and validated once at startup. The app refuses to start without
  `DATABASE_URL` and `JWT_SECRET`.
- **Secrets.** `.env` files are git-ignored. A committed `.env.example` documents the variables.
- **Logging.** `console` for now. A logging library is not proposed.

---

## 12. Open questions

These are things the brief does not decide. Implementation will not assume an answer. **API-level
questions are settled at the start of the slice they affect (D35)**, as part of that slice's
scenarios in `docs/specs/`. Questions
already answered are marked **Decided** with a link to the decision log, so the history stays visible.

### Modules

- **Q-M1.** Keep `users` separate from `auth` (current plan) or fold it in (section 5.1).
- **Q-M2. Decided (D6):** add-seats lives in `events`.
- **Q-M3. Decided (D11):** FK `ON DELETE RESTRICT` only, with the database error mapped to 409.

### Events

- **Q-E1.** What does "upcoming" mean for `GET /api/events`: `startsAt > now`? Include sold-out events
  (the UI needs them, to show a disabled Book button)?
- **Q-E2.** **Decided (D8):** search supports all five filters in the brief (name, venue, category,
  date range, price range). **Still open, the matching rules:** Name and venue: partial,
  case-insensitive match? Category: exact match? Date and price ranges: inclusive bounds, and can one
  side be left open (e.g. only a minimum price)? Are filters combined with AND? Does search include
  past events? How are invalid filters handled (e.g. min price above max price, unknown category)?
- **Q-E3.** Sorting and pagination for list and search. Not in the brief. Sort by date ascending? No
  pagination?
- **Q-E4.** Event code: who chooses it (admin types it, or generated)? Any format? Case: **Decided
  (D22)**, trimmed and uppercased.
- **Q-E5. Decided (D16):** `PUT` never changes `seatsAvailable`. Only booking, cancellation and
  add-seats do.
- **Q-E6.** Can an event be created, or moved by update, to a date in the past?
- **Q-E7.** Is `PUT` a full replacement (all fields required) or partial update?
- **Q-E8.** Add seats: must be a whole number ≥ 1? Any upper limit? Allowed on past events?

### Bookings

- **Q-B1. Decided (D1, D2, D21):** event-first locking with a fresh clock read after the lock,
  conditional updates and CHECK constraint as a safety net (section 8.3).
- **Q-B2. Decided (D27):** at exactly `startsAt` the event has started; no booking or cancellation.
- **Q-B3. Decided (D20):** yes, a user may book the same event more than once.
- **Q-B4.** Can admins book tickets like regular users?
- **Q-B5. Decided (D3):** deleting an event that has bookings is blocked. No cascade.
  - **Q-B5a. Decided (D11):** yes, cancelled bookings block deletion too.
  - **Q-B5b (Open):** with deletion blocked, an admin has no way to retire an event that has sold
    tickets. Is that acceptable for this assessment, or is some other action wanted later (out of
    scope for now)?
- **Q-B6.** Does `GET /api/bookings/me` include cancelled bookings? Should each booking include the
  event's details (name, date, venue) so the page can render it in one request? Sort order?
- **Q-B7.** Is there an upper limit on tickets per booking (other than seats available)? The brief
  names none, so none is planned unless you add one.

### Users and auth

- **Q-U1. Decided (D4)** and **Q-U2. Decided (D5)**, see section 9.3.
- **Q-U2a.** Exact token expiry. Deferred to auth work.
- **Q-U4.** Token storage on the frontend. Deferred to auth work.
- **Q-U5** to **Q-U7**: see section 9.3.
- **Q-U8.** Reject or ignore a `role` field sent to register (section 9.1).

### Data

- **Q-D1. Decided (D9, D13, D14):** `DECIMAL(10,2)` for prices, `DECIMAL(12,2)` for booking totals,
  currency INR.
- **Q-D2. Decided (D10, D12, D24):** concert, conference, sports, theatre, as a PostgreSQL enum
  with lowercase values.
- **Q-D3. Decided (D20):** no total capacity.
- **Q-D4. Decided (D19):** keep `cancelledAt`.
- **Q-D5. Decided (D26):** registration collects a name.
- **Q-D6. Decided (D13):** decimal strings.
- **Q-D7.** Does the seed script also create sample events for reviewers?

### Repository and process

- **Q-R1.** Two separate packages or npm workspaces (section 3.1).
- **Q-R2.** Automated module-boundary lint rule (section 4.4). ESLint is adopted (D31), so this can use the built-in `no-restricted-imports` rule. Proposed in the slice 0 plan.
- **Q-R3.** Stack gaps: S1, S2, S3 and S5 **Decided (D7)**, S4 **Decided (D31)**. S6 (env config)
  is in the slice 0 plan; S7 (CORS) waits for the frontend slice.
- **Q-R4. Decided (D34):** the assessment PDF is not committed.
- **Q-R5.** Deployment (optional brownie points). Not designed here. It would affect S7 (CORS) and
  where the SPA is served from.

### Assessment deliverables to plan for

Not design decisions, but they shape how work is done from the first commit:

- Every AI-assisted commit needs a `Co-authored-by:` trailer.
- `prompts/` must hold the complete, **unedited** AI chat history, including the sessions used to
  write this document.
- README needs setup steps for both apps, screenshots, and the "My AI Usage" section.
- A test report must be produced (see S4).
