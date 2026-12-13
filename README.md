# Event Ticket Booking System

A full-stack event ticket booking application, built test-first as a TDD kata: a REST API (Node.js,
Express, TypeScript, PostgreSQL, Prisma) and a React single-page app (React, TypeScript, Vite,
Tailwind CSS).

**Features:** registration and login with JWT, upcoming events with search by name, venue,
category, date range and price range, booking with a ticket count, My Bookings with cancellation,
and admin screens to create, edit and delete events and add seats. Overbooking is prevented by
locking the event row, validating, then writing, all in one short transaction, backed by database
CHECK constraints.

**Live demo:** https://event-ticket-booking-frontend-1chd.onrender.com (API:
https://event-ticket-booking-6tev.onrender.com/api/health). Free hosting: the first visit after 15
minutes idle takes about a minute while the API wakes up. How it is deployed: [docs/deployment.md](docs/deployment.md).

**Demo admin** (demo data only): `admin@example.com` / `admin12345`. Or register your own account
to book tickets as a regular user.

![Upcoming events](docs/screenshots/events.png)

## Documentation

| Document                                                        | What it covers                                                       |
| --------------------------------------------------------------- | -------------------------------------------------------------------- |
| [Architecture](docs/architecture.md)                            | Modules, layers, API, authentication, testing strategy, decision log |
| [ADR 0001: Modular monolith](docs/adr/0001-modular-monolith.md) | Why a modular monolith, and the alternatives considered              |
| [Database design](docs/database-design.md)                      | ER diagram, data dictionary, constraints, concurrency and locking    |
| [Development workflow](docs/development-workflow.md)            | TDD cycle, test infrastructure, branches, commits, AI co-authorship  |
| [Slice 0 plan](docs/plans/slice-0.md)                           | How the project was set up, and why                                  |
| [Specs](docs/specs/)                                            | The test scenarios and API decisions for each slice                  |
| [Deployment](docs/deployment.md)                                | Render + Neon free tiers: how it is deployed and how to set it up    |
| [Test report](docs/test-report/README.md)                       | Test counts, coverage and what the integration tests prove           |

## Prerequisites

| Tool                                          | Version                      | Why                                            |
| --------------------------------------------- | ---------------------------- | ---------------------------------------------- |
| [Node.js](https://nodejs.org/)                | 26.15.0 (pinned in `.nvmrc`) | Runs the backend and the tooling               |
| npm                                           | 11.21.3 (bundled with Node)  | Installs dependencies from `package-lock.json` |
| [Docker](https://docs.docker.com/get-docker/) | with Docker Compose          | Runs the local PostgreSQL 18.7 database        |

With [nvm](https://github.com/nvm-sh/nvm), run `nvm install` then `nvm use` in the repository root to
get the pinned Node version. `npm install` refuses to run on any other Node or npm version
(`engine-strict` in `.npmrc`).

## Local setup

```bash
# 1. Use the pinned Node version
nvm use

# 2. Create local environment files from the committed templates
#    (Windows PowerShell: Copy-Item works the same way, with backslashes)
cp backend/.env.example backend/.env
cp backend/.env.test.example backend/.env.test

# 3. Install dependencies exactly as locked (also generates the Prisma client)
npm ci

# 4. Start PostgreSQL (development and test databases)
docker compose up -d

# 5. Create the tables, then the admin account and sample events
npm run db:deploy -w backend
npm run db:seed -w backend

# 6. Run the API (http://localhost:3000) and the frontend (http://localhost:5173), in two terminals
npm run dev -w backend
npm run dev -w frontend
```

Open http://localhost:5173 and log in as the admin from `backend/.env` (`admin@example.com` /
`admin12345` by default), or register a regular account. The Vite dev server proxies `/api` to the
backend, so no CORS set-up is needed. Admins can only be created by the seed script; registration
always creates a regular user.

The database container listens on **localhost:5433** (not 5432, to avoid clashing with a
PostgreSQL you may already have installed). It holds two databases:

| Database         | Used by                                                      |
| ---------------- | ------------------------------------------------------------ |
| `ticketing_dev`  | Local development (`backend/.env`)                           |
| `ticketing_test` | Integration tests (`backend/.env.test`), wiped between tests |

Useful commands:

```bash
docker compose ps        # is the database healthy?
docker compose stop      # stop it, keeping the data
docker compose down -v   # remove it and its data; the next "up" recreates both databases
```

`npm ci` works before the `.env` files exist, but every command that uses the database needs
`DATABASE_URL`. If Prisma says **"Connection url is empty"**, step 2 was skipped: create
`backend/.env` (and `backend/.env.test` for the tests) from the templates.

## Scripts

Run from the repository root:

| Command                        | What it does                                                                                                                               |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm test`                     | Backend unit and integration tests, then frontend tests                                                                                    |
| `npm run test:coverage`        | The same, with coverage reports                                                                                                            |
| `npm run e2e`                  | Playwright journeys (prepares the test database first). The first time, install the browser: `npx -w frontend playwright install chromium` |
| `npm run typecheck`            | TypeScript strict type check of both packages                                                                                              |
| `npm run lint`                 | ESLint with type-aware TypeScript rules                                                                                                    |
| `npm run format:check`         | Prettier check (`npm run format` to fix)                                                                                                   |
| `npm run test:unit -w backend` | Backend unit tests only (no database needed)                                                                                               |
| `npm run build -w backend`     | Compile the API to `backend/dist` (`npm start -w backend` runs it)                                                                         |
| `npm run build -w frontend`    | Production build of the frontend to `frontend/dist`                                                                                        |

### Environment variables (`backend/.env`)

| Variable                                      | Purpose                                                                                          |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `NODE_ENV`                                    | `development`, `test` or `production`                                                            |
| `PORT`                                        | API port                                                                                         |
| `DATABASE_URL`                                | PostgreSQL connection string. With `NODE_ENV=test` it must point at a database ending in `_test` |
| `JWT_SECRET`                                  | At least 32 characters. Tokens last 1 hour                                                       |
| `BCRYPT_COST`                                 | 12 normally, 4 in tests                                                                          |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | The admin account the seed script creates                                                        |
| `SEED_SAMPLE_EVENTS`                          | `true` to add sample events when the table is empty                                              |

## Testing

Tests are written before the code they test: each behaviour has a `test:` commit that fails for
the right reason, then a `feat:` (or `fix:`) commit that makes it pass. The scenarios for each slice are in
[`docs/specs/`](docs/specs/).

| Suite                                        | Tests | Coverage (statements) |
| -------------------------------------------- | ----- | --------------------- |
| Backend unit + integration (real PostgreSQL) | 166   | 95.7%                 |
| Frontend (React Testing Library)             | 31    | 83.6%                 |
| End-to-end (Playwright)                      | 5     |                       |

The full [test report](docs/test-report/README.md) lists what each integration test proves,
including the concurrency guarantees (parallel bookings never oversell, the clock is read after the
event lock, a stuck lock gives 503 in about 4 s).

## Screenshots

|                                                                     |                                                                         |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| ![Search](docs/screenshots/search.png) Search and filter            | ![Booking](docs/screenshots/booking-dialog.png) Choosing a ticket count |
| ![My bookings](docs/screenshots/my-bookings.png) My Bookings        | ![Admin](docs/screenshots/admin.png) Admin: manage events               |
| ![New event](docs/screenshots/admin-new-event.png) Admin: new event | ![Login](docs/screenshots/login.png) Log in                             |

<img src="docs/screenshots/mobile.png" alt="Mobile layout" width="300">

## Known limitations

Left out on purpose; the full list is in [architecture §13](docs/architecture.md#13-known-limitations-and-future-improvements).

- **Not production-hardened:** no rate limiting or security headers, the JWT is kept in
  `localStorage` and can't be revoked before it expires (1 hour), and registration reveals whether
  an email is already registered. `.env.example` values are for local use only.
- **Free hosting:** the deployed service sleeps after 15 minutes idle; the first visit then takes about a minute ([deployment](docs/deployment.md)).
- **Admin features:** past events aren't listed on the admin screen, and an event with bookings
  can't be deleted or retired.
- No pagination. `npm audit` reports advisories in a development-only dependency of the Prisma CLI.

## My AI Usage

> Started in slice 0 and kept up to date as the project progresses. The final reflection is written
> at the end.

**Tools used**

- **Claude (Anthropic), through Claude Code.** Every commit Claude contributed to carries a
  `Co-Authored-By: Claude` trailer.

**How it was used so far**

- **Design:** turning the assessment brief into the architecture document, ADR, database design and
  development workflow, under my direction. I made the architectural decisions and business-rule
  calls; Claude drafted the documents, listed open questions and proposed options.
- **Verification before coding:** checking the concurrency design (locking, cancellation racing a
  reschedule, waiting for a lock while an event starts) on a scratch PostgreSQL database, and
  checking Prisma 7 behaviour and Node 26 compatibility in a throwaway project. Two design issues
  were found this way and fixed before implementation.
- **Slice 0 set-up:** writing the configuration files commit by commit, with the reasoning in each
  commit message.
- **Slices 1 to 8 (implementation):** Claude wrote the scenario specs, the failing tests and then
  the code for each slice, against the approved design. With the deadline close, I asked Claude to
  go fast on sensible defaults for the remaining open API questions; those defaults are recorded in
  each slice's spec so I could review and override them.

**Chat history:** the complete, unedited AI conversations are kept in [`prompts/`](prompts/),
including the [Claude Code project thread](https://claude.ai/code/project/thread/cshk_0172DAk67sUXwezTNUhA5E2WBi1JmDgPkr333dF4W3Y2ka).

**Reflection:** to be written at the end of the project.
