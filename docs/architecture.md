# Architecture: Event Ticket Booking System

| | |
|---|---|
| **Status** | Draft for review. Nothing here is final until aditya approves it. |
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
| Data access | Prisma (ORM and migrations) |
| Authentication | JWT (token-based), bcrypt (password hashing) |
| Testing | Vitest (unit and integration), Supertest (HTTP API tests), Playwright (end-to-end) |

The brief's constraints are met: Node/TypeScript with Express, a real (not in-memory) database, JWT
auth, React with Tailwind.

### 2.1 Gaps in the stack that need a decision

Building the features in the brief needs a few things the stack above does not cover. Each one is
listed with the options. **None of these will be added without approval.**

| # | Need | Why it's needed | Options |
|---|---|---|---|
| S1 | Client-side routing | Login, Register, Events, My Bookings and Admin are separate screens in an SPA | (a) React Router (b) hand-rolled routing on `window.history` |
| S2 | Request validation | Every endpoint must reject bad input with a clear error | (a) Zod, which gives schemas and TypeScript types from one definition (b) hand-written validator functions per module |
| S3 | React component tests | Vitest runs them, but rendering and querying components needs a helper | (a) React Testing Library + jsdom (b) cover UI only through Playwright |
| S4 | Coverage and test report | The brief asks for a test report and high coverage | (a) `@vitest/coverage-v8` plus a Vitest reporter (HTML or JUnit) (b) paste console output into the README |
| S5 | Local PostgreSQL | Dev and integration tests need a running database | (a) Docker Compose file (b) a locally installed PostgreSQL, documented in the README |
| S6 | Environment config | DB URL, JWT secret, token lifetime | (a) `dotenv` (b) Node's built-in `--env-file` flag (Node 20.6+), no dependency |
| S7 | CORS | Only needed if frontend and backend run on different origins in production | (a) `cors` package (b) avoid it: Vite dev proxy locally, and serve the built SPA from Express or the same domain in production |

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
├── docs/               This document, ADRs, the assessment brief
├── prompts/            AI chat history (required deliverable)
└── README.md
```

**Open (Q-R1):** two separate packages (above) or npm workspaces with a shared root `package.json`?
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
- **Endpoints:** create, list upcoming, search, update, delete, and (proposed) add-seats.
- **Rules enforced here:** unique event code; any rules on add-seats input.
- **Exposes to `bookings`:** read an event, and **reserve / release seats** inside a transaction it is given.

**Placement question (Q-M2):** the brief lists `POST /api/events/:id/add-seats` under *Bookings*, but
it only changes an event's seat inventory and is admin-only. The proposal is to put it in `events`,
because `events` owns `seatsAvailable`. If it lived in `bookings`, two modules would write the same column.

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

**Open (Q-A1):** use 409 Conflict or 422 Unprocessable Content for business-rule failures? Either is
defensible. The important part is choosing one and using it everywhere.

**Open (Q-A2):** for "cancel someone else's booking", return 403 (honest) or 404 (does not reveal
that the booking exists)?

### 6.4 Frontend structure (Proposed)

```
frontend/src/
├── api/              One fetch wrapper (base URL, token header, error parsing) + one file per module
├── auth/             Auth context: current user, token, login/logout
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

## 7. Data model (Proposed)

```
User
  id             UUID, primary key
  email          unique
  passwordHash
  name           (Open: Q-D5, is a name collected at registration?)
  role           USER | ADMIN
  createdAt

Event
  id             UUID, primary key      ← "unique ID"
  code           unique                 ← "event code"
  name
  venue
  category       (Open: Q-D2)
  startsAt       timestamp with time zone, stored in UTC
  ticketPrice    (Open: Q-D1)
  seatsAvailable integer, >= 0 (database CHECK constraint)
  createdAt, updatedAt

Booking
  id             UUID, primary key
  userId         → User
  eventId        → Event                (Open: Q-B5, behaviour on event delete)
  tickets        integer, >= 1
  totalPrice     ticketPrice × tickets, copied at booking time
  status         CONFIRMED | CANCELLED
  bookedAt       timestamp with time zone
  cancelledAt    nullable timestamp     (not required by the brief; Open: Q-D4)
```

Design notes:

- **Price snapshot.** `totalPrice` is stored, not computed from the event, because the brief says it
  uses the ticket price *at the time of booking*. If an admin later changes the price, existing
  bookings are unaffected.
- **Database constraints as a safety net:** unique `code`, `CHECK (seatsAvailable >= 0)`,
  `CHECK (tickets >= 1)`. The service still validates first so the user gets a clear error, but the
  database guarantees the invariant even if a bug slips through.
- **Times in UTC.** All "has the event started?" checks compare UTC timestamps on the server.

---

## 8. Database access

### 8.1 Rules (Proposed)

- **One `PrismaClient`** for the process, created in `shared/db`.
- **Only repositories import Prisma.** Services and controllers never do.
- **Schema changes only through Prisma Migrate**, committed to the repo.
- **Separate databases** for development and tests, so tests can wipe data freely.

### 8.2 Transactions

Two operations touch two tables and must be all-or-nothing:

| Operation | Steps that must happen together |
|---|---|
| Book | decrease `Event.seatsAvailable` by `tickets` **and** insert `Booking` |
| Cancel | set `Booking.status = CANCELLED` **and** increase `Event.seatsAvailable` by `tickets` |

The `bookings` service runs these through a **transaction helper** from `shared/db`. The `events`
module exposes `reserveSeats(tx, eventId, n)` and `releaseSeats(tx, eventId, n)`, which accept the
transaction handle. So both modules take part in one database transaction without `bookings` touching
the events table directly.

**Trade-off to note:** passing a transaction handle across a module boundary couples the two modules
to the same database. That is acceptable, and expected, in a monolith with one database. It would need
redesigning if the modules were ever split into services (see the ADR).

### 8.3 Concurrency and overbooking (needs a decision: Q-B1)

**This is the biggest risk in the design.** The rule "tickets must not exceed seats available, and
seats must not change on an invalid request" is easy to break under concurrent requests:

> Event has 2 seats. Two users each book 2 tickets at the same moment. Both requests read
> `seatsAvailable = 2`, both pass the check, both write. Result: 4 tickets sold, `seatsAvailable = -2`
> (or 0, depending on how the write is done). Either way the event is overbooked.

A plain "read, check in JavaScript, then write" does **not** prevent this, even inside a transaction,
at PostgreSQL's default isolation level (Read Committed).

| Option | How it works | Pros | Cons |
|---|---|---|---|
| **A. Conditional atomic update** | `UPDATE events SET seats = seats - n WHERE id = $1 AND seats >= n`. If 0 rows changed, reject. Prisma supports this with `updateMany` and a `gte` filter plus `decrement`. | One statement, no locks held, no raw SQL, easy to explain | The service must then find out *why* it failed (not found, started, or not enough seats) with a follow-up read to give a clear error |
| B. Row lock | `SELECT ... FOR UPDATE` on the event row inside the transaction, then check and write | Check logic stays readable in the service | Needs raw SQL in Prisma; holds a lock for the whole transaction |
| C. Serializable isolation | Run the transaction at `SERIALIZABLE`, retry on serialization failure | Database guarantees correctness | Needs retry logic, harder to test and explain |
| D. Optimistic locking | `version` column, update only if version unchanged, retry otherwise | Common pattern | Extra column, retry logic, more moving parts than A |

**Recommendation: Option A**, backed by the `CHECK (seatsAvailable >= 0)` constraint as a last line
of defence. It is the simplest correct option and the easiest to defend in an interview.

The same race exists for **double cancellation**: two cancel requests for one booking could both see
`CONFIRMED` and return the tickets twice. The same technique fixes it:
`UPDATE bookings SET status = 'CANCELLED' WHERE id = $1 AND status = 'CONFIRMED'`, and only release
seats if exactly one row changed.

**Testing it:** an integration test fires several booking requests in parallel against a real test
database and asserts the final seat count and number of bookings. Unit tests with fakes cannot prove
this, so it must be an integration test.

---

## 9. Authentication and authorization

### 9.1 Flow (Proposed)

1. **Register:** validate input → check email not taken → bcrypt-hash the password → create user with
   role `USER` → respond with the user (never the hash). **Open (Q-U3):** also log the user in by
   returning a token?
2. **Login:** find user by email → `bcrypt.compare` → on success, sign a JWT → respond with the token
   and basic user info. On failure, return one generic "invalid email or password" message so the API
   does not reveal which emails are registered.
3. **Protected request:** `requireAuth` middleware reads the `Bearer` token, verifies signature and
   expiry, and attaches `{ userId, role }` to the request. Invalid or missing token → 401.
4. **Admin request:** `requireRole('ADMIN')` runs after `requireAuth`. Wrong role → 403.
5. **Ownership** ("only the user who made it can cancel") is a **business rule**, so it is checked in
   the `bookings` service, not in middleware.

### 9.2 Token contents (Proposed)

`{ sub: userId, role, iat, exp }`. Signed with HS256 and a secret from environment config. No personal
data in the token.

### 9.3 Decisions needed

- **Q-U1. How does an admin come into existence?** The brief has admin-only endpoints but no way to
  create an admin. Registration must not let users pick their own role. Options: (a) a seed script
  that creates an admin from environment variables, (b) a CLI command to promote a user, (c) a fixed
  admin email list in config. **(a) is the simplest to set up for reviewers.**
- **Q-U2. Token lifetime and refresh.** The brief only asks for token-based auth. Options: (a) one
  access token with a fixed expiry (e.g. 1 hour or 1 day) and no refresh: user logs in again when it
  expires, (b) short access token plus a refresh token, which adds an endpoint, storage and rotation
  logic not in the brief. **(a) is proposed** to stay inside the brief's scope.
- **Q-U4. Where the frontend stores the token.** (a) `localStorage`: survives reload, but readable by
  any script if there is ever an XSS bug, (b) memory only: safer, but the user is logged out on
  reload, (c) an `httpOnly` cookie set by the server: not readable by scripts, but brings CSRF
  protection and cookie config into scope, and changes how the API sends the token. This is a real
  security trade-off to be ready to discuss.
- **Q-U5. Role freshness.** If the role is read from the token, a user demoted from admin stays admin
  until the token expires. Reading the role from the database on each request avoids that at the cost
  of a query. With short-lived tokens and no demotion feature, reading from the token is likely fine.
- **Q-U6. Password and email rules.** Minimum password length? Email compared case-insensitively
  (`Alice@x.com` vs `alice@x.com`)?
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

### 10.2 Test levels

| Level | Tool | What it covers | Database |
|---|---|---|---|
| Unit | Vitest | Services: every business rule, with fake repositories | None |
| API / integration | Vitest + Supertest | Routes, validation, status codes, auth and role guards, error format, Prisma repositories, transactions, concurrency | Real PostgreSQL test database |
| Frontend component | Vitest (+ S3) | Form validation, Book/Cancel button states, admin-only UI | None, API mocked |
| End-to-end | Playwright | A few critical journeys through the real UI and API | Real test database |

Proposed end-to-end journeys (a small number, since they are slow): register and log in; browse,
search and book; view and cancel a booking; admin creates an event and adds seats.

### 10.3 Test database (Proposed)

- A dedicated database (e.g. `ticketing_test`) set by environment variable.
- Migrations applied before the suite runs.
- Tables truncated between tests so each test starts clean.
- Integration tests run serially against the database to avoid tests interfering with each other.

### 10.4 Business rule → test traceability (Draft)

This maps each rule in the brief to where it will be tested. **The concrete scenarios and edge
cases are for aditya to define.** The questions in section 12 will add to this list.

| Rule | Unit (service) | API (Supertest) | E2E |
|---|---|---|---|
| Unique event code (create and update) | ✓ | ✓ (409 + DB constraint) | |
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
fix the time and test the exact boundary without waiting or mocking globals. This is a small pattern,
flagged here for approval.

---

## 11. Cross-cutting concerns (Proposed)

- **Errors.** Services throw typed domain errors (`NotFoundError`, `ConflictError`,
  `BusinessRuleError`, `ForbiddenError`, `ValidationError`). One Express error middleware maps them to
  the status codes and JSON shape in section 6. Unknown errors become 500 with a generic message, and
  are logged.
- **Configuration.** Read and validated once at startup. The app refuses to start without
  `DATABASE_URL` and `JWT_SECRET`.
- **Secrets.** `.env` files are git-ignored. A committed `.env.example` documents the variables.
- **Logging.** `console` for now. A logging library is not proposed.

---

## 12. Open questions

These are things the brief does not decide. Implementation will not assume an answer.

### Events

- **Q-E1.** What does "upcoming" mean for `GET /api/events`: `startsAt > now`? Include sold-out events
  (the UI needs them, to show a disabled Book button)?
- **Q-E2.** Search semantics. Name and venue: partial, case-insensitive match? Category: exact match?
  Date and price ranges: inclusive bounds? Can filters be combined (AND)? Does search include past
  events?
- **Q-E3.** Sorting and pagination for list and search. Not in the brief. Sort by date ascending? No
  pagination?
- **Q-E4.** Event code: who chooses it (admin types it, or generated)? Any format? Is uniqueness
  case-insensitive (`ABC1` vs `abc1`)?
- **Q-E5.** Can `PUT /api/events/:id` change `seatsAvailable` directly, or only through add-seats? If
  directly, can it go below the number of tickets already booked?
- **Q-E6.** Can an event be created, or moved by update, to a date in the past?
- **Q-E7.** Is `PUT` a full replacement (all fields required) or partial update?
- **Q-E8.** Add seats: must be a whole number ≥ 1? Any upper limit? Allowed on past events?

### Bookings

- **Q-B1.** Concurrency strategy (section 8.3). Recommendation: conditional atomic update.
- **Q-B2.** At the exact start time, is the event "passed"? (Proposed: `startsAt <= now` counts as
  started, for both booking and cancellation.)
- **Q-B3.** Can a user book the same event more than once? The brief doesn't forbid it.
- **Q-B4.** Can admins book tickets like regular users?
- **Q-B5.** **Deleting an event that has bookings.** Options: (a) block the delete with a 409 while
  there are confirmed bookings, (b) cascade-delete its bookings, which silently erases users' booking
  records, (c) soft-delete the event and keep bookings, (d) mark its bookings cancelled. This is a
  business rule and needs your call.
- **Q-B6.** Does `GET /api/bookings/me` include cancelled bookings? Should each booking include the
  event's details (name, date, venue) so the page can render it in one request? Sort order?
- **Q-B7.** Is there an upper limit on tickets per booking (other than seats available)? The brief
  names none, so none is planned unless you add one.

### Users and auth

- **Q-U1** to **Q-U7**: see section 9.3.

### Data

- **Q-D1.** Money type. Options: integer minor units (e.g. paise/cents), or PostgreSQL `NUMERIC`
  (Prisma `Decimal`). Never floating point. Which currency? Integer minor units are simplest to compute
  and test.
- **Q-D2.** Category: a fixed list (database enum of concert, conference, sports, theatre), or free
  text? The brief says "e.g.", so the list may not be complete.
- **Q-D3.** Should events also store total capacity? The brief only asks for seats available, so
  "sold X of Y" can't be shown without it.
- **Q-D4.** Store `cancelledAt` on bookings? Not required, but useful for auditing.
- **Q-D5.** Does registration collect a name, or only email and password?

### Repository and process

- **Q-R1.** Two separate packages or npm workspaces (section 3.1).
- **Q-R2.** Automated module-boundary lint rule (section 4.4).
- **Q-R3.** The stack gaps S1 to S7 in section 2.1.
- **Q-R4.** The brief says the submitted repo may be public. Should the assessment PDF itself be
  committed to `docs/`, or kept out of a public repo?
- **Q-R5.** Deployment (optional brownie points). Not designed here. It would affect S7 (CORS) and
  where the SPA is served from.

### Assessment deliverables to plan for

Not design decisions, but they shape how work is done from the first commit:

- Every AI-assisted commit needs a `Co-authored-by:` trailer.
- `prompts/` must hold the complete, **unedited** AI chat history, including the sessions used to
  write this document.
- README needs setup steps for both apps, screenshots, and the "My AI Usage" section.
- A test report must be produced (see S4).
