# Development workflow: TDD, testing, branches, commits and AI co-authorship

| | |
|---|---|
| **Status** | Agreed (2026-12-12): decisions D30 to D37 in the architecture decision log. **Followed** for slices 0 to 8 and the final review fixes; brought up to date with what actually happened on 2026-12-13 (see §10). |
| **Owner** | aditya |
| **Related** | [Architecture](architecture.md) §10 (testing strategy), [Database design](database-design.md) §11 (integration tests), [Test report](test-report/README.md) |

The goal is to follow the assessment guidelines from the **very first implementation commit**, so
the history itself shows how the project was built.

---

## 1. What the brief requires of the process

| Requirement (brief) | How this workflow meets it |
|---|---|
| Tests before implementation, a clear Red-Green-Refactor pattern in the commit history, especially for backend logic | Separate `test:` (red), `feat:` (green) and `refactor:` commits per behaviour (§2); merges that keep every commit (§5) |
| High coverage with meaningful tests | Unit tests for every business rule, integration tests for every endpoint and database guarantee (§3) |
| Frequent commits with clear messages that narrate the journey | Small commits, Conventional Commit messages with a "why" body (§6) |
| A co-author trailer on every commit where AI was used | Trailer rules and a check before every PR (§7) |
| README with setup, screenshots and a "My AI Usage" section | Maintained as we go, finished in the last slice (§8) |
| A test report | Generated from the test runners, summarised in [`docs/test-report/`](test-report/README.md) (§3.5) |
| Complete, unedited AI chat history in `prompts/` | Exported and added by aditya (§8) |
| First commit dated after receiving the assessment | Already true: the repository's first commit is from 2026-12-12 |

---

## 2. The TDD cycle

### 2.1 For each behaviour

1. **Scenarios first (aditya).** Before a slice starts, Claude drafts its scenarios (inputs,
   expected outcome, error cases, and why each one matters) from the brief and this design in
   **`docs/specs/<slice>.md`** (D33). aditya edits or approves them, and the approved file is committed
   before the first red commit, so the repository records what is tested and why. Nothing is coded
   before that. A spec file also records the slice's API-level answers (D35).
2. **Red.** Write the tests for one behaviour. Run them and see them fail **for the right reason**
   (an assertion failing, not a typo). Commit: `test(bookings): ...`.
3. **Green.** Write the least code that makes them pass. Run the whole affected suite. Commit:
   `feat(bookings): ...`.
4. **Refactor.** Clean up names, duplication and structure with all tests still green. Commit:
   `refactor(bookings): ...`. **Only when there is something real to improve (D33).** Many cycles
   will be red then green with no refactor commit, and that's fine: the history should show how the
   code was actually developed, not a performed ritual.

### 2.2 What a valid "red" looks like in TypeScript (as practised)

A test that imports a function that doesn't exist fails at compile time, which says nothing about
behaviour. The rule used: the red commit may add the **signature only** (types and a stub that
throws `new Error('Not implemented')`), so the type check passes and the tests fail on behaviour.
The commit body states what failed, for example `Red: 4 failing (ticket count validation)`. Bug-fix
reds add only tests against existing code, so they fail on behaviour without a stub. One later red
commit (the frontend password check) imported a function that didn't exist yet, so its type check
failed until the green commit; it is left as it was rather than rewriting pushed history.

### 2.3 Order within a slice: inside-out (as practised)

1. **Service unit tests** for the business rules, with fake repositories and a fixed clock. Fast,
   and where most red-green cycles happen.
2. **Repository integration tests** against the real test database: constraints, locking reads,
   error mapping.
3. **API tests** with Supertest: routes, validation, status codes, auth and roles.
4. **Frontend component tests**, then a few **Playwright** journeys at the end.

### 2.4 What isn't test-driven

Project scaffolding and configuration (package setup, `tsconfig`, Vite, Docker Compose, test
runner config) has no behaviour to test first. It goes in its own small `chore:` or `build:`
commits, never mixed with feature commits, so the TDD history stays readable.

### 2.5 Slice order

The plan was one branch and one PR per slice (§5). Slices 0 and the docs had their own PRs; under
the deadline, slices 1 to 8 went into one PR (PR 4), each slice still with its own spec and its own
red and green commits (§10).

| # | Slice | Notes |
|---|---|---|
| 0 | Scaffolding | Repository tooling, backend package, TypeScript strict mode, Prettier, ESLint, Docker Compose with dev and test databases, `.env.example`, CI. No application code. See the [slice 0 plan](plans/slice-0.md). |
| 1 | Test infrastructure | App factory for Supertest, test database setup and cleanup, controllable clock, data builders, one smoke test per runner. |
| 2 | Database schema | Constraint tests first (IT-17, red), then the Prisma schema and migration with CHECKs (green). |
| 3 | Users and auth | Register (name, normalised email), login, JWT middleware, role guard, admin seed script. |
| 4 | Events | Create, list upcoming, search, update (no seats), delete (409 with bookings), add seats. |
| 5 | Bookings | Book, my bookings, cancel, and the concurrency integration tests (IT-1 to IT-19). |
| 6 | Frontend | Vite + React + Tailwind scaffold first, then auth pages, event list and search, booking dialog, My Bookings, admin screens. |
| 7 | End-to-end | Playwright journeys from architecture §10.2. |
| 8 | Delivery | README, screenshots, test report, "My AI Usage", `prompts/`. |

---

## 3. Testing infrastructure (as built, set up in slice 1)

### 3.1 Backend test runners

| Command | Runs | Database |
|---|---|---|
| `npm run test:unit` | Service and pure-function tests | None |
| `npm run test:integration` | Repository and Supertest API tests | Test database |
| `npm test` | Both | Test database |
| `npm run test:coverage` | Both, with coverage | Test database |
| `npm run typecheck` | `tsc --noEmit` | None |

Run with `-w backend` from the root, or from `backend/`. The root `npm test`, `npm run typecheck`,
`npm run lint`, `npm run format:check` and `npm run e2e` cover both packages.

- **One Vitest config with two projects** (unit, integration), so each can run on its own.
- **Integration tests run one file at a time** (`fileParallelism: false`), because they share one
  database. Concurrency tests create their own parallelism inside a test.
- **Global setup** applies migrations to the test database (`prisma migrate deploy`) once per run.
- **Each test starts clean:** tables are truncated before each test.
- **Supertest calls `createApp(deps)`**, the app factory, with no `listen()`. Tests pass in a
  controllable clock and a low bcrypt cost (for speed) through the same constructor injection the
  app uses.
- **Test data builders** are small hand-written functions (`buildEvent({ seatsAvailable: 2 })`).
  No factory library.

### 3.2 Concurrency tests

These must be deterministic, not "run it 100 times and hope". The test holds the event row lock in
its own transaction, starts the request under test, confirms it is waiting, changes the controllable
clock (for IT-3 and IT-4), then releases the lock and asserts the result. Prisma interactive
transactions have a default 5 second timeout, so these tests keep their waits well under that.

### 3.3 Databases

One PostgreSQL container from Docker Compose with two databases: `ticketing_dev` and
`ticketing_test`. The test suite refuses to run if its connection string doesn't point at a
database whose name ends in `_test`, so it can never truncate development data.

### 3.4 Frontend and end-to-end

- **Component tests:** Vitest with the `jsdom` environment and React Testing Library. The API layer
  is mocked with `vi.spyOn` on the frontend's own `api` object. No extra mocking library.
- **Playwright:** `npm run e2e` resets and seeds the test database (`backend/tests/e2e/prepare.ts`:
  an admin and events far in the future, since the browser can't use the controllable clock), starts the backend and the built frontend, then runs the journeys. The first
  run needs `npx -w frontend playwright install chromium`.

### 3.5 Coverage and the test report (Decided, D31)

`@vitest/coverage-v8` for coverage, Vitest's JUnit and HTML reporters, and Playwright's HTML report.
CI publishes them as build artefacts on every PR. The summary, with the latest counts and coverage,
is in [`docs/test-report/`](test-report/README.md) and the README.

### 3.6 Lint, formatting and CI (Decided, D31)

ESLint with typescript-eslint and Prettier, plus `tsc --strict`. GitHub Actions runs format check,
lint, type check and every test suite on each push to a PR. Details and the order they're added in
are in the [slice 0 plan](plans/slice-0.md).

---

## 4. Definition of done for a slice

- aditya approved the scenarios before the first red commit.
- Every behaviour has a red commit followed by a green commit.
- All test suites and the type check pass on the branch.
- Docs updated if the design changed (with aditya's approval).
- Every AI-assisted commit has the co-author trailer (§7.3 check).
- aditya reviewed and merged the PR.

---

## 5. Branches and pull requests

- **`main` is the integration branch.** Every merge into it leaves all tests green. Individual red
  commits inside a merged slice are expected: they are the TDD evidence.
- **One branch and one PR per slice** was the plan (see §10 for the deadline exception). Names follow the type: `feat/auth`, `feat/bookings`,
  `chore/scaffolding`, `docs/...`. Branches Claude pushes from this environment are named
  `claude/...`, which can't be changed from here. The PR title carries the readable name.
- **Merge with a merge commit, never squash (D30).** Squash merging collapses a branch into one
  commit and would erase the Red-Green-Refactor history the brief looks for. A merge commit keeps
  every commit and groups each slice. Squash merging should be switched off in the repository
  settings.
- **aditya merges.** Claude opens PRs and keeps them green, but never merges.
- **Done:** the default branch is `main`.
- **Lesson from the history fix:** force-pushing `main` automatically closed the first docs PR
  (GitHub closes a PR whose base no longer shares history with it, and it can't be reopened). Its
  content moved to a new PR unchanged. Rewriting `main` again should be avoided once work is merged.

---

## 6. Commit messages

[Conventional Commits](https://www.conventionalcommits.org/) style, which makes the TDD rhythm
visible in `git log --oneline`:

```
test(bookings): reject bookings once the event has started

Red: 2 failing. Covers booking at exactly starts_at and one second
after (D27).

Claude drafted the test cases from the approved scenarios; I reviewed
the boundary values.


Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

| Type | Used for |
|---|---|
| `test` | Red commits: new failing tests |
| `feat` | Green commits: code that makes them pass |
| `refactor` | Behaviour-preserving clean-up, tests green |
| `fix` | A bug found later, normally preceded by a `test` commit that reproduces it |
| `chore` / `build` | Scaffolding, configuration, dependencies |
| `docs` | Documentation only |

- Subject: imperative, at most 72 characters, scope is the module (`auth`, `users`, `events`,
  `bookings`, `frontend`, `db`).
- Body: why the change was made, the test status for `test`/`feat` commits, and one sentence on how
  AI was used.

---

## 7. AI co-authorship

### 7.1 Rules

- **Every commit where an AI tool contributed** (code, tests, docs, commit message, debugging)
  carries a co-author trailer. When in doubt, add it.
- **Format as the brief shows:** the message body, **two empty lines**, then the trailer as the last
  line(s). Git and GitHub read trailers from the final paragraph, so it must come last.
- **One sentence in the body says how AI was used**, as in the brief's example.
- **Commits aditya writes without AI** have no trailer, so the history stays honest both ways.

### 7.2 The trailer text (Decided, D32)

The brief's example (`Co-authored-by: AI Tool Name <AI@users.noreply.github.com>`) is a template.

- **Claude:** `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`, followed by a
  `Claude-Session:` link that this environment adds. Git treats the trailer key
  case-insensitively, and GitHub shows co-authors from either spelling.
- **No ChatGPT trailer** (aditya, 2026-12-12).

### 7.3 Checking it

Before each PR is opened, list the branch's commits with their trailers and confirm every
AI-assisted commit has one:

```
git log main..HEAD --format='%h %s%n    %(trailers:key=Co-authored-by,valueonly)'
```

A `commit-msg` hook could enforce this automatically; it was not added (extra tooling).

### 7.4 The repository's first commit (Done)

The placeholder README commit on `main` was amended to add the Claude trailer (same files, same
author date) and pushed with `--force-with-lease`, after checking that `main` held only that commit
and no other branch, PR review or comment depended on it. Every commit in the repository now
carries the trailer.

---

## 8. AI history (`prompts/`) and the README

- **`prompts/` must hold every AI session used on the assessment, exactly as exported.** No
  summaries or edits. Only credentials, personal information and local file paths may be redacted.
  That includes the architecture sessions that produced these documents, the project's
  coordinator chat, and every implementation session.
- **aditya preserves the histories throughout the project (D37)**, not only at the end. That
  Old sessions can expire or be archived, so exporting after each
  merged slice means nothing is lost. If a tool can't export, paste a complete copy of the
  conversation into a file in `prompts/` named after the tool, as the brief says.
- **Privacy:** the repository is **public**. Anything in `prompts/` will be readable by anyone, so
  check exports for credentials or personal details before committing (redaction is allowed).
- **README "My AI Usage"** is started in slice 0 and kept up to date as each slice merges, so the
  reflection at the end is based on notes, not memory.

---

## 9. Decisions

| # | Question | Outcome |
|---|---|---|
| W-Q1 | AI trailer text | Keep the Claude trailer; no ChatGPT trailer (D32) |
| W-Q2 | Fix the first commit's trailer | Done (§7.4) |
| W-Q3 | Coverage and test report | `@vitest/coverage-v8`, JUnit/HTML, Playwright HTML (D31) |
| W-Q4 | Lint and formatting | ESLint (typescript-eslint) + Prettier (D31) |
| W-Q5 | Merge method | Merge commits only (D30) |
| W-Q6 | CI | GitHub Actions (D31) |
| W-Q7 | Where scenarios live | `docs/specs/<slice>.md` (D33) |
| W-Q8 | Commit the PDF | No (D34) |
| W-Q9 | ChatGPT trailer | Not needed (D32) |

The slice 0 decisions (repository layout, environment loading and tool versions) are in the
[slice 0 plan](plans/slice-0.md).

---

## 10. How it actually went

| PR | Contents | Notes |
|---|---|---|
| 2 | Architecture, ADR, database design, this workflow | PR 1 was closed automatically by the `main` history fix (§5) |
| 3 | Slice 0: tooling only | Planned commit order from the slice 0 plan |
| 4 | Slices 1 to 8 | **Deadline mode (D38):** one branch and one PR instead of eight. Each slice still has its own spec in `docs/specs/`, written before its red commit, using recommended defaults for the open API questions instead of waiting for approval; aditya reviews them after the fact |
| 5 | Final review fixes (D39) | Each bug fix is a `test` commit that reproduces it, then a `fix` commit. Tests for behaviour that already worked (duplicate-email race, IT-8) are `test` commits on their own |

- There is one `refactor` commit. Refactor commits were only made when something needed cleaning
  up (D33), and most cycles didn't.
- The repository's first commit shows a later author time (13:06) than the commit after it
  (13:01), a side effect of the history fix in §7.4. The order in `git log` is the real order.
