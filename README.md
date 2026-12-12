# Event Ticket Booking System

A full-stack event ticket booking application, built test-first as a TDD kata: a REST API (Node.js,
Express, TypeScript, PostgreSQL, Prisma) and a React single-page app (React, TypeScript, Vite,
Tailwind CSS).

> **Status:** slice 0 (project setup). The API and frontend are built in the following slices; see
> the [slice plan](docs/development-workflow.md#25-proposed-slice-order).

## Documentation

| Document                                                        | What it covers                                                       |
| --------------------------------------------------------------- | -------------------------------------------------------------------- |
| [Architecture](docs/architecture.md)                            | Modules, layers, API, authentication, testing strategy, decision log |
| [ADR 0001: Modular monolith](docs/adr/0001-modular-monolith.md) | Why a modular monolith, and the alternatives considered              |
| [Database design](docs/database-design.md)                      | ER diagram, data dictionary, constraints, concurrency and locking    |
| [Development workflow](docs/development-workflow.md)            | TDD cycle, test infrastructure, branches, commits, AI co-authorship  |
| [Slice 0 plan](docs/plans/slice-0.md)                           | How the project was set up, and why                                  |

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

# 2. Install dependencies exactly as locked
npm ci

# 3. Create local environment files from the committed templates
cp backend/.env.example backend/.env
cp backend/.env.test.example backend/.env.test

# 4. Start PostgreSQL (development and test databases)
docker compose up -d
```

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

## Scripts

Run from the repository root:

| Command                | What it does                                   |
| ---------------------- | ---------------------------------------------- |
| `npm run format`       | Format all files with Prettier                 |
| `npm run format:check` | Check formatting without changing files        |
| `npm run lint`         | Lint with ESLint (type-aware TypeScript rules) |

Build, test and coverage scripts are added as the slices that need them are built.

## Testing

Tests are written before the code they test (Red, Green, Refactor). The test levels, tools and
planned scenarios are described in the [architecture](docs/architecture.md#10-testing-strategy) and
[database design](docs/database-design.md#11-planned-database-integration-tests). The test report
and coverage summary will be added here as the test suite grows.

## Screenshots

Added once the frontend exists (slice 6).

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

**Chat history:** the complete, unedited AI conversations are kept in [`prompts/`](prompts/).

**Reflection:** to be written at the end of the project.
