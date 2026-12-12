# ADR 0001: Structure the backend as a modular monolith

| | |
|---|---|
| **Status** | Accepted (modular monolith chosen by aditya, 2026-12-12). Implemented as described; the related questions are answered in the architecture doc (§12). |
| **Date** | 2026-12-12 |
| **Decider** | aditya |
| **Related** | [Architecture](../architecture.md), [Database design](../database-design.md) |

## Context

We are building the backend for the Event Ticket Booking System described in the assessment brief.
The relevant facts:

- **Scope is small and well defined:** 11 endpoints across four areas (auth, users, events,
  bookings), one database, one team of one.
- **The core rules cross areas.** Booking a ticket must decrease an event's seats and create a
  booking record **atomically**. Cancelling must do the reverse. Getting this wrong means overbooking.
- **The assessment rewards** TDD, clean code, SOLID and clear separation of concerns, and the design
  will be discussed in an interview.
- **The stack is fixed:** Node.js, Express, TypeScript, PostgreSQL, Prisma (with Prisma Migrate),
  Zod for request validation.
- Running it locally must be easy for reviewers (backend and frontend setup instructions are a
  deliverable).

We need a structure that keeps the code organised by business capability, makes business rules easy
to test in isolation, and keeps the booking and seat changes consistent.

## Decision

Build the backend as **a single deployable Express application** with **one PostgreSQL database**,
internally split into four modules: `auth`, `users`, `events` and `bookings`.

Each module:

- Contains its own routes, controller, service (business logic), repository (Prisma access),
  validation and tests.
- Exposes a small public API through its `index.ts`. Other modules use only that.
- Never reads or writes another module's tables through its own repository.

Allowed dependencies: `auth → users` and `bookings → events`. No cycles.

Operations that span modules (booking, cancelling) run in **one database transaction**, with the
owning module (`events`) exposing functions that take part in a transaction started by the caller
(`bookings`): `lockForUpdate`, `reserveSeats` and `releaseSeats`. Within that transaction
(decisions D1, D2, D21 in the architecture doc):

- The event row is **locked first** (`SELECT ... FOR UPDATE`), then a **fresh time** is read from
  the injected clock, then the service validates (seats, start time, status, ownership), then the
  writes happen. So concurrent bookings can't oversell, a booking is cancelled and its seats restored
  exactly once, and neither booking nor cancellation succeeds for an event that started while the
  request was waiting.
- Conditional updates and `CHECK` constraints (`seats_available >= 0`, total = unit price × tickets)
  stay in place as a safety net.

The single shared database also lets the schema protect cross-module rules directly: the
`Booking → Event` foreign key is `ON DELETE RESTRICT`, so an event with bookings cannot be deleted
and booking history is never cascade-deleted.

## Alternatives considered

### 1. Layered monolith (organised by technical layer)

```
src/controllers/  src/services/  src/repositories/  src/routes/
```

- **Pros:** very common in Express tutorials, quick to start, few decisions.
- **Cons:** code for one feature is spread across four folders. Nothing stops any service from
  calling any repository, so boundaries erode as the app grows. It is harder to see what "the
  bookings feature" is.
- **Why not:** the modular monolith keeps the same layers, but *inside* each module. We keep the
  benefits of layering and gain clear feature boundaries for little extra cost.

### 2. Microservices (a service per module)

- **Pros:** independent deployment and scaling, hard boundaries, each service can own its database.
- **Cons:**
  - Booking needs seats and a booking record to change together. Across services that requires a
    distributed pattern (saga, outbox, compensating actions) instead of one database transaction. That
    is the riskiest part of the app made much harder.
  - Several processes, network calls between them, service discovery, more failure modes, harder
    local setup for reviewers, harder end-to-end testing.
  - None of the benefits matter at this scale: there is no independent team, scaling need or
    deployment cadence to justify it.
- **Why not:** all cost, no benefit for this problem. A modular monolith keeps the door open: modules
  with clean boundaries are the natural seams if the system ever had to be split.

### 3. NestJS modules

- **Pros:** framework-enforced modules, built-in dependency injection, decorators for validation and
  guards. The brief explicitly allows NestJS.
- **Cons:** Express was chosen. NestJS brings its own conventions, decorators and DI container to
  learn and explain. Much of the structure would come from the framework rather than from our own
  design choices.
- **Why not:** the stack decision is Express. With Express, the module structure is something we
  design, wire and can explain line by line, which suits an interview discussion.

### 4. Serverless functions (one function per endpoint)

- **Pros:** no server to manage, scales automatically, cheap to host.
- **Cons:** business logic tends to be duplicated or scattered across handlers, cold starts, database
  connection management is awkward with Prisma, local development and integration testing are harder.
- **Why not:** it optimises for hosting, which is optional in the brief, at the cost of structure and
  testability, which are central to it.

## Consequences

### Positive

- **One process, one database, one deploy.** Simple to run locally, test and explain.
- **Booking consistency is straightforward:** short PostgreSQL transactions that lock one event row
  protect against overbooking, double cancellation and cancel-vs-reschedule races, with no
  distributed coordination and no retry loops (architecture §8.3, database design §7). This is only
  possible because all modules share one database.
- **Database constraints can guard cross-module invariants** (seat count never negative, events
  with bookings can't be deleted, booking totals match unit price × tickets) because every module
  shares one schema.
- **Business rules live in services** that receive repositories by constructor injection, so they can
  be unit-tested with fakes. This makes a clear Red-Green-Refactor history easy.
- **Code is grouped by business capability**, so each module maps directly to a section of the brief.
- **A credible path to evolve:** clean module boundaries are where services would be split if ever needed.

### Negative and risks

- **Boundaries are enforced by convention**, not by the runtime. A developer can still import another
  module's internals. Mitigation: code review and `index.ts` as the only entry point. A lint rule
  (Q-R2) was not added; it is listed as a future improvement.
- **Cross-module checks need care to avoid cycles.** Blocking deletion of an event with bookings
  means `events` must learn about bookings without depending on the `bookings` module. Decision D11
  solves this with the shared schema: the foreign key's `ON DELETE RESTRICT` enforces the rule and
  the events repository maps the database error to a clear API error. The trade-off is that this rule
  lives in the database rather than in a service, so it is proven by integration tests, not unit tests.
  The same reasoning settled seat overflow (D28): seats are a `bigint` with a range check on the
  event's own row, rather than counting confirmed tickets across the module boundary.
- **Shared database coupling.** Passing a transaction handle from `bookings` into `events` ties both
  modules to the same database. That is a conscious trade-off: it is what gives us simple, correct
  transactions. Splitting into services later would require redesigning these operations.
- **One failure domain.** A crash takes down every module. Acceptable for this application.
- **Writes to one event are serialised.** Event-first locking means bookings, cancellations and admin
  edits for the same event run one at a time. Acceptable at this scale, and it is what makes the
  checks reliable. It also means the locking reads need one piece of parameterised raw SQL, because
  Prisma has no `FOR UPDATE` option.
- **Some ceremony for a small app.** Four layers per module means more files than a flat Express app.
  The `users` module in particular is thin (no endpoints of its own). We accept this for clarity and
  testability.

## Compliance

This decision is followed when:

- Every backend file under `src/modules/` belongs to exactly one module.
- Cross-module imports go only through a module's `index.ts`.
- Only repository files import Prisma.
- Services import no Express types.
