# Slice 0 plan: project scaffolding

| | |
|---|---|
| **Status** | **Approved** by aditya (2026-12-12), with versions re-checked (§2.1). Work starts once the docs PR is merged. |
| **Goal** | A repository where tooling, the local database and CI all work, with **no application code yet**. Slice 1 then starts test-first. |
| **Related** | [Development workflow](../development-workflow.md), [Architecture](../architecture.md) §3 and §4 |

---

## 1. What slice 0 includes, and what it deliberately leaves out

**Includes:** repository layout, Node version pin, the backend package (with no source files yet),
TypeScript strict settings, Prettier, ESLint, Docker Compose PostgreSQL with dev and test databases,
environment variable templates, a CI workflow, and README setup notes.

**Leaves out, and why:**

| Not in slice 0 | Arrives in | Why later |
|---|---|---|
| Express, Vitest, Supertest, `tsx`, Zod | Slice 1 | The first source file (the app factory and a health route) should be written test-first. Installing a framework with no code that uses it would be speculative. |
| Prisma, `@prisma/adapter-pg`, `pg` | Slice 2 | The schema is test-driven by the constraint tests (IT-17). Prisma 7 also brings its own config file, so it's clearer to add it with the schema it configures. |
| `bcrypt`, `jsonwebtoken` | Slice 3 | Only auth needs them. |
| Frontend (Vite, React, Tailwind, React Router, React Testing Library, jsdom) | Slice 6 | Nothing in slices 1 to 5 uses a frontend. Scaffolding it now would mean maintaining unused config for weeks. |
| Playwright | Slice 7 | Needs both apps running. |
| `prompts/` folder | aditya's first export | The folder must contain only unedited chat histories, so it shouldn't start with a placeholder file written by Claude. |

Adding each tool in the slice that first needs it means every dependency in the history arrives
with the code that justifies it, which is easier to explain in an interview.

---

## 2. Decisions this plan needs (P1 to P7)

| # | Decision | Options | Recommendation and why |
|---|---|---|---|
| **P1** | Repository layout (architecture Q-R1) | (a) **npm workspaces**: a root `package.json` listing `backend` (and later `frontend`), one lockfile (b) two fully separate packages | **(a).** ESLint, Prettier and TypeScript are shared, so they're installed and configured once at the root. CI runs one `npm ci`. Each package still has its own dependencies and scripts. |
| **P2** | Node.js version | (a) **Node 26** (Active LTS) (b) Node 24 (Maintenance LTS) | **(a), confirmed in §2.1.** It is the current LTS line, supported until April 2029, and every dependency supports it. Pinned to an exact version in `.nvmrc`, `engines` and CI. |
| **P3** | TypeScript version | (a) **TypeScript 6.0.x** (b) TypeScript 7.0 (the new native compiler, the npm `latest`) | **(a).** 6.0.3 is a stable release of the established compiler. typescript-eslint 8.75 (the latest) supports TypeScript `>=4.8.4 <6.1.0`, so type-aware linting doesn't work on 7.0 yet. Moving to 7 later is a one-line change once typescript-eslint supports it. |
| **P4** | Module system | (a) **ES modules** (`"type": "module"`, TypeScript `module: "NodeNext"`) (b) CommonJS | **(a).** Prisma 7 ships as ES modules only. `NodeNext` makes TypeScript follow Node's real ESM rules, which means relative imports are written with a `.js` extension (`import { createApp } from './app.js'`). This is set now so slice 2 doesn't have to change the module system. Prisma's generated-client settings get checked against it in slice 2. |
| **P5** | Loading `.env` files (architecture S6) | (a) **Node's built-in `process.loadEnvFile()`** (b) the `dotenv` package | **(a).** Node 20.12+ can load `.env` files itself, so no dependency is needed. Prisma 7 no longer loads `.env` automatically, and its `prisma.config.ts` can call the same built-in. Real environment variables, such as in CI, still take precedence over the file. |
| **P6** | PostgreSQL version | (a) **PostgreSQL 18** (b) PostgreSQL 19 (released 2026-11-19) | **(a).** 18 is the stable choice: it has a year of patch releases behind it, and nothing in the design needs 19. The scratch concurrency checks ran on 16, and the locking behaviour used is the same across these versions. The integration tests in slice 2 onwards will prove it on 18. |
| **P7** | Dev runner for TypeScript (needed from slice 1) | (a) **`tsx`** for `npm run dev`, `tsc` for the production build (b) Node's built-in type stripping | **(a).** Node's type stripping only accepts "erasable" TypeScript syntax and needs `.ts` import paths, which conflicts with P4's `.js` imports and with some generated code. `tsx` is a dev-only dependency with no such limits. Decided now so `tsconfig` fits it; installed in slice 1. |

### 2.1 Version check (2026-12-12)

aditya asked for Node 26's LTS status and compatibility to be double-checked, with Node 24 as the
fallback. Checked against the official Node.js release schedule and the npm registry:

- **Node 26 is LTS.** Codename "Lithium", Active LTS since 2026-10-28, Maintenance LTS from
  2027-10-20, end of life 2029-04-30. Latest release: **26.15.0** (2026-12-07), bundled with
  **npm 11.21.3**. Node 24 is now in Maintenance LTS, so 26 is the current stable line.
- **Every planned dependency supports Node 26**, judging by the `engines` field each package
  publishes. That covers slice 0 and all later slices.

| Dependency | Supported Node versions | Node 26 |
|---|---|---|
| eslint 10, @eslint/js 10 | ^20.19, ^22.13, >=24 | ✓ |
| typescript-eslint 8.75 | ^18.18, ^20.9, >=21.1 | ✓ |
| prettier 3.10, typescript 6.0.3, globals 17, tsx 4.23 | >=14 to >=18 | ✓ |
| express 5.3, supertest 7.3, bcrypt 6, jsonwebtoken 9, pg | >=12 to >=18 | ✓ |
| vitest 5.1 (and coverage-v8) | ^22.12, ^24, >=26 | ✓ |
| prisma 7.10.1, @prisma/client 7.10.1 | ^20.19, ^22.12, >=24 | ✓ |
| vite 8.4, @vitejs/plugin-react 6.3 | ^20.19, >=22.12 | ✓ |
| react-router 8.5 | >=22.22 | ✓ |
| jsdom 31.2 | ^22.22.2, ^24.15, >=26 | ✓ |
| @playwright/test 1.66, @testing-library/react 16.3 | >=18 to >=20 | ✓ |

- **Smoke test on Node 26.15.0** in a throwaway project outside the repo: installed the backend
  dependencies for slices 0 to 3 at these versions, then ran `tsc` (strict, `NodeNext`), ESLint with
  type-aware rules, a Vitest + Supertest + coverage run, `tsx`, a `bcrypt` hash (a native module),
  and `prisma generate` / `db push` with Prisma 7.10.1. All worked. The frontend packages were
  checked by `engines` only, and get the same treatment in slice 6.
- **TypeScript:** 6.0.3 is a stable release; 7.0 is newer but typescript-eslint doesn't support it
  yet (P3).
- **PostgreSQL:** 18 rather than the brand-new 19 (P6).

### 2.2 Consistent versions locally and in CI

| What | How it's kept consistent |
|---|---|
| Node | `.nvmrc` holds the exact version (`26.15.0`). CI reads the same file (`node-version-file: .nvmrc`). `engines` in `package.json` says `>=26.15.0 <27`. |
| npm | Comes bundled with that Node version (11.21.3), so it's the same everywhere. `engines` also names it. |
| Wrong version installed locally | `.npmrc` sets `engine-strict=true`, so `npm install` refuses to run on a Node or npm outside `engines`, instead of only warning. |
| Dependencies | `package-lock.json` is committed in commit 3 and updated in the same commit as each dependency change. CI uses `npm ci`, which installs exactly the lockfile and fails if it doesn't match `package.json`. |
| Pre-release traps | The Prisma CLI is installed with an exact version (§4), because its npm `latest` tag is a release candidate. |
| PostgreSQL | Docker Compose and the CI service container use the same image tag, pinned to an exact 18.x minor version when the file is written. |

**npm 11.21 blocks install scripts by default.** Packages that run a script on install (found so
far: `esbuild` via `tsx`, `bcrypt`, `prisma` and `@prisma/engines`) are skipped until approved with
`npm install-scripts approve <package>`. npm then records the exact approved versions under
`allowScripts` in `package.json`, which is committed and reviewed like any other change. This is a
supply-chain safeguard: a dependency can't run code on your machine just by being installed. None
of the slice 0 tools need an install script. The first approvals arrive with `tsx` in slice 1, each
one explained in its commit.

---

## 3. Folder structure at the end of slice 0

```
event-ticket-booking/
├── .github/
│   └── workflows/
│       └── ci.yml                 CI: install, format check, lint
├── backend/
│   ├── .env.example               Dev variables template (committed)
│   ├── .env.test.example          Test variables template (committed)
│   ├── package.json               Backend package: "type": "module", engines, scripts
│   └── tsconfig.json              Strict TypeScript settings (no source files yet)
├── docker/
│   └── postgres/
│       └── init/
│           └── 01-create-test-database.sql   Creates ticketing_test on first start
├── docs/                          Architecture, ADR, database design, workflow, plans, specs
├── .gitignore
├── .npmrc                         engine-strict=true
├── .nvmrc                         Node 26.15.0
├── .prettierignore
├── .prettierrc.json
├── docker-compose.yml             Local PostgreSQL 18
├── eslint.config.js               Flat ESLint config, shared by all packages
├── package.json                   Workspaces, shared dev tools, repo-wide scripts
├── package-lock.json
└── README.md
```

`backend/src/` doesn't exist yet. Its first file is written test-first in slice 1, following the
layout in architecture §4.2.

---

## 4. Dependencies added in slice 0

All are **dev dependencies at the root**, because they're tools for every package, not runtime code.
Versions are the latest stable releases on npm as of 2026-12-12 (TypeScript is deliberately the
latest 6.0 release, see P3), installed with the normal `^` range and fixed by the committed
`package-lock.json`. CI uses `npm ci`, which installs exactly what the lockfile says (§2.2).

| Package | Version | Why |
|---|---|---|
| `typescript` | 6.0.3 | Compiler and type checker (P3) |
| `@types/node` | 26.x | Types for Node's built-in APIs. Goes in `backend`, since only the backend runs on Node. |
| `prettier` | 3.10.2 | Formatting (D31) |
| `eslint` | 10.17.0 | Linting (D31) |
| `@eslint/js` | 10.0.1 | ESLint's recommended JavaScript rules |
| `typescript-eslint` | 8.75.0 | TypeScript parser and type-aware rules |
| `eslint-config-prettier` | 10.2.0 | Turns off ESLint rules that conflict with Prettier, so the two never fight |
| `globals` | 17.15.0 | Tells ESLint which global variables exist in Node (`process`, and so on) |

**Pinned for later slices**, noted now so there are no surprises:

- **Prisma: `prisma@7.10.1` and `@prisma/client@7.10.1`, installed with exact versions.** npm's
  `latest` tag for the `prisma` CLI currently points at a **Prisma 8 release candidate**
  (`8.0.0-rc.43`), while `@prisma/client`'s `latest` is 7.10.1. A plain `npm install prisma` would
  install a pre-release CLI that doesn't match the client.
- **Prisma 7 also requires a driver adapter:** `@prisma/adapter-pg` and `pg`. They aren't optional
  extras. They are how Prisma 7 connects to PostgreSQL (it no longer uses its own query engine
  binary).

---

## 5. Configuration, and the reasoning behind each choice

### 5.1 TypeScript (`backend/tsconfig.json`)

| Setting | Value | Why |
|---|---|---|
| `strict` | `true` | Turns on every strictness check, including null checks. Catches bugs at compile time. |
| `noUncheckedIndexedAccess` | `true` | `array[i]` is typed as possibly `undefined`, which forces handling missing values |
| `exactOptionalPropertyTypes` | `true` | An optional property can't be explicitly set to `undefined` by accident |
| `noImplicitOverride`, `noFallthroughCasesInSwitch` | `true` | Small extra safety checks |
| `module` / `moduleResolution` | `NodeNext` | Node's real ES module rules (P4) |
| `target` | `ES2023` | Matches what Node 26 runs natively, and what Prisma 7 documents |
| `verbatimModuleSyntax` | `true` | Type-only imports must say `import type`, so the compiled output is predictable |
| `outDir` / `rootDir` | `dist` / `src` | The production build goes to `dist`, never mixed with source |
| `sourceMap` | `true` | Stack traces point at TypeScript lines |

### 5.2 Prettier

- Defaults, plus `printWidth: 100` and `singleQuote: true`. Using defaults means fewer settings to
  argue about or explain.
- **`.prettierignore` excludes `docs/` and `prompts/`.** `prompts/` must stay exactly as exported
  (the brief rejects edited history), so no tool may ever rewrite it. `docs/` is excluded so
  formatting doesn't churn the hand-written Markdown tables.

### 5.3 ESLint (`eslint.config.js`)

- `@eslint/js` recommended rules, then typescript-eslint's **`recommendedTypeChecked`** set (rules
  that use type information, such as `no-floating-promises`, which catches an `async` call whose
  errors would be silently lost, a common Express bug), then `eslint-config-prettier` last.
- The module-boundary rule (architecture Q-R2) uses ESLint's built-in `no-restricted-imports` and
  is added in **slice 3**, when the first two modules exist. Until then there's nothing to restrict.
- Ignores `dist/`, `coverage/`, `docs/`, `prompts/`, and later the Prisma generated client.

### 5.4 Environment variables

- **Templates are committed; real files are not.** `backend/.env.example` and
  `backend/.env.test.example` are committed. Developers copy them to `.env` and `.env.test`, which
  `.gitignore` excludes.
- **Variables arrive with the slice that uses them.** Slice 0 has only `DATABASE_URL` (so the README
  can show how to connect to the container) and `PORT` (used from slice 1). `JWT_SECRET`,
  `JWT_EXPIRES_IN`, `BCRYPT_COST` and the seed admin's details arrive in slice 3.
- **Validation happens in code, at start-up**, in a config module written test-first in slice 1
  (Zod). The app refuses to start with a missing or malformed variable.

```
# backend/.env.example
NODE_ENV=development
PORT=3000
DATABASE_URL=postgresql://ticketing:ticketing@localhost:5433/ticketing_dev
```

```
# backend/.env.test.example
NODE_ENV=test
DATABASE_URL=postgresql://ticketing:ticketing@localhost:5433/ticketing_test
```

### 5.5 Docker Compose

```yaml
services:
  postgres:
    image: postgres:18
    environment:
      POSTGRES_USER: ticketing
      POSTGRES_PASSWORD: ticketing
      POSTGRES_DB: ticketing_dev
    ports:
      - '5433:5432'
    volumes:
      - postgres-data:/var/lib/postgresql
      - ./docker/postgres/init:/docker-entrypoint-initdb.d:ro
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U ticketing -d ticketing_dev']
      interval: 5s
      timeout: 3s
      retries: 10

volumes:
  postgres-data:
```

Why it's set up this way:

- **One container, two databases.** `POSTGRES_DB` creates `ticketing_dev`. The init script creates
  `ticketing_test`. One container is lighter than two, and the test suite's `_test` name check
  (development workflow §3.3) keeps the two apart.
- **Host port 5433, not 5432.** Many machines already run a local PostgreSQL on 5432. Using 5433
  avoids a confusing clash.
- **Credentials in plain text are fine here.** They only protect a throwaway local container and
  are not used anywhere else. Real deployments would use secrets.
- **Init scripts run only on the very first start**, when the volume is empty. If the script
  changes, `docker compose down -v` wipes the volume and re-runs it. This goes in the README.
- **The volume is mounted at `/var/lib/postgresql`**, not the older `/var/lib/postgresql/data`.
  The PostgreSQL 18 images changed where data lives. This will be checked when the container first
  starts in this slice.
- **The health check** lets scripts and CI wait until the database actually accepts connections.

### 5.6 CI (`.github/workflows/ci.yml`)

- Runs on every pull request and on pushes to `main`.
- Steps in slice 0: check out, set up Node from `.nvmrc` with npm caching, `npm ci`,
  `npm run format:check`, `npm run lint`.
- **It grows with the project:** slice 1 adds the type check and unit tests; slice 2 adds a
  PostgreSQL 18 service container and the integration tests; later slices add coverage and report
  uploads, the frontend and Playwright. Each addition lands in the slice that needs it.
- The type check isn't in slice 0's CI because `tsc` fails when there are no source files yet. It
  starts in slice 1 with the first file.
- The action versions are set to their current major releases when the file is written.

---

## 6. Commit order

Each commit is small, does one thing, and leaves the repository working. All are `chore`, `build`
or `ci` commits: there's no behaviour to test first in this slice (development workflow §2.4). Each
one carries the Claude co-author trailer (D32).

| # | Commit | Files | Why in this position | How it's verified before committing |
|---|---|---|---|---|
| 1 | `chore: ignore build output, dependencies and env files` | `.gitignore` | First, so `node_modules`, `dist`, `coverage` and `.env` can never be committed by accident | `git status` stays clean after creating those paths |
| 2 | `chore: pin Node.js 26.15.0 and enforce engine versions` | `.nvmrc`, `.npmrc` | Every later step depends on the Node version | `node --version` matches; `npm install` refuses a different Node version |
| 3 | `build: set up npm workspaces with a backend package` | `package.json`, `backend/package.json`, `package-lock.json` | Establishes the layout (P1) and ES modules (P4) before any tool is installed into it | `npm install` succeeds; `npm ls --workspaces` lists `backend` |
| 4 | `build(backend): add strict TypeScript configuration` | `tsconfig.json`, root and backend `package.json` (adds `typescript`, `@types/node`) | Lint and the later code both build on it | `npx tsc --showConfig` prints the expected settings |
| 5 | `build: add Prettier` | `.prettierrc.json`, `.prettierignore`, `package.json` scripts | Formatting before linting, so later files are formatted from the start | `npm run format:check` passes; confirms `docs/` and `prompts/` are ignored |
| 6 | `build: add ESLint with type-aware typescript-eslint rules` | `eslint.config.js`, `package.json` | Needs TypeScript (commit 4) and Prettier's config (commit 5) | `npm run lint` passes on the config files |
| 7 | `chore(db): add Docker Compose PostgreSQL with dev and test databases` | `docker-compose.yml`, `docker/postgres/init/01-create-test-database.sql`, `backend/.env.example`, `backend/.env.test.example` | Independent of the Node tooling, but needed before slice 1's test database work | `docker compose up -d`, wait for healthy, `psql` lists both `ticketing_dev` and `ticketing_test`. Claude's environment has the Docker CLI but no running Docker daemon, so if one can't be started there, aditya runs this check locally and the PR says which was done. |
| 8 | `ci: check formatting and linting on every pull request` | `.github/workflows/ci.yml` | Last tooling step, once there's something for CI to run | The slice 0 PR's own CI run passes |
| 9 | `docs: add local setup instructions to the README` | `README.md` | Written last, so it describes what actually exists | Following the README from a fresh clone works |

After commit 9: open the slice 0 PR, confirm CI is green, and aditya reviews and merges it
(merge commit, D30).

---

## 7. What you'll be able to explain after slice 0

- Why the repository is a workspace monorepo, and what lives at the root versus in a package.
- Why every dependency arrives in the slice that first uses it.
- What each strict TypeScript setting protects against.
- How Prettier and ESLint divide the work, and why `prompts/` is excluded from both.
- How the local database is created, why there are two databases, and why port 5433.
- How environment variables are loaded without a library, and why templates are committed but real
  files aren't.
- Why the Prisma CLI must be pinned instead of installed as `latest`, and why TypeScript is on 6.0.
- How CI grows slice by slice instead of starting fully formed.
