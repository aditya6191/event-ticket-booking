# Development workflow: TDD, testing, branches, commits and AI co-authorship

| | |
|---|---|
| **Status** | Proposal for review. Nothing here is set up yet. Questions are numbered **W-Q1** onwards (section 9). |
| **Owner** | aditya |
| **Related** | [Architecture](architecture.md) §10 (testing strategy), [Database design](database-design.md) §11 (planned integration tests) |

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
| A test report | Generated from the test runners (§3.5, W-Q3) |
| Complete, unedited AI chat history in `prompts/` | Exported by aditya at each milestone (§8) |
| First commit dated after receiving the assessment | Already true: the repository's first commit is from 2026-12-12 |

---

## 2. The TDD cycle

### 2.1 For each behaviour

1. **Scenarios first (aditya).** Before a slice starts, aditya confirms its scenarios: inputs,
   expected outcome, error cases. Claude drafts them from the brief and this design as a short
   Given/When/Then list in the chat; aditya edits or approves. Nothing is coded before that.
2. **Red.** Write the tests for one behaviour. Run them and see them fail **for the right reason**
   (an assertion failing, not a typo). Commit: `test(bookings): ...`.
3. **Green.** Write the least code that makes them pass. Run the whole affected suite. Commit:
   `feat(bookings): ...`.
4. **Refactor.** Clean up names, duplication and structure with all tests still green. Commit:
   `refactor(bookings): ...`. Skip this commit when there's genuinely nothing to improve. An empty
   refactor commit would be dishonest history.

### 2.2 What a valid "red" looks like in TypeScript (Proposed)

A test that imports a function that doesn't exist fails at compile time, which says nothing about
behaviour. Proposed rule: the red commit may add the **signature only** (types and a stub that
throws `new Error('Not implemented')`), so the type check passes and the tests fail on behaviour.
The commit body states what failed, for example `Red: 4 failing (ticket count validation)`.

### 2.3 Order within a slice: inside-out (Proposed)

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

### 2.5 Proposed slice order

Each slice is one branch and one PR (§5).

| # | Slice | Notes |
|---|---|---|
| 0 | Scaffolding | Backend and frontend skeletons, TypeScript strict mode, Docker Compose with dev and test databases, `.env.example`. `chore:`/`build:` commits only. |
| 1 | Test infrastructure | App factory for Supertest, test database setup and cleanup, controllable clock, data builders, one smoke test per runner. |
| 2 | Database schema | Constraint tests first (IT-17, red), then the Prisma schema and migration with CHECKs (green). |
| 3 | Users and auth | Register (name, normalised email), login, JWT middleware, role guard, admin seed script. |
| 4 | Events | Create, list upcoming, search, update (no seats), delete (409 with bookings), add seats. |
| 5 | Bookings | Book, my bookings, cancel, and the concurrency integration tests (IT-1 to IT-11). |
| 6 | Frontend | Auth pages, event list and search, booking dialog, My Bookings, admin screens. |
| 7 | End-to-end | Playwright journeys from architecture §10.2. |
| 8 | Delivery | README, screenshots, test report, "My AI Usage", `prompts/`. |

---

## 3. Testing infrastructure (Proposed, set up in slice 1)

### 3.1 Backend test runners

| Command | Runs | Database |
|---|---|---|
| `npm run test:unit` | Service and pure-function tests | None |
| `npm run test:integration` | Repository and Supertest API tests | Test database |
| `npm test` | Both | Test database |
| `npm run typecheck` | `tsc --noEmit` | None |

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
  is mocked with `vi.mock` on the frontend's own `api/` module. No extra mocking library.
- **Playwright:** starts the backend against the test database (seeded with an admin and events far
  in the future or past, since the browser can't use the controllable clock) and the built frontend,
  then runs the journeys.

### 3.5 Coverage and the test report (needs W-Q3)

The brief asks for a test report. Proposed: `@vitest/coverage-v8` for coverage (a new dev
dependency, so it needs approval), Vitest's JUnit or HTML reporter, and Playwright's HTML report. At
delivery, a summary goes in the README and the generated report goes in `docs/test-report/`.

### 3.6 Lint and formatting (needs W-Q4)

Clean code is assessed, and consistent formatting makes diffs readable. Neither ESLint nor Prettier
is in the approved stack yet. Until decided, `tsc --strict` is the only static check.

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
- **One branch and one PR per slice.** Names follow the type: `feat/auth`, `feat/bookings`,
  `chore/scaffolding`, `docs/...`. Branches Claude pushes from this environment are named
  `claude/...`, which can't be changed from here. The PR title carries the readable name.
- **Merge with a merge commit, never squash.** Squash merging collapses a branch into one commit
  and would erase the Red-Green-Refactor history the brief looks for. Rebase-merging also keeps the
  commits; a merge commit additionally keeps each slice grouped. **Recommended: merge commits
  only**, with squash merging switched off in the repository settings (W-Q5).
- **aditya merges.** Claude opens PRs and keeps them green, but never merges.
- **Pending setup:** the repository's default branch is still the docs branch. It needs switching
  to `main` in GitHub settings before slice 0.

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
- **Several tools, several trailers**, one line each.

### 7.2 The trailer text (needs W-Q1)

The brief's example (`Co-authored-by: AI Tool Name <AI@users.noreply.github.com>`) is a template.
The commits on PR 1 use `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`, followed by a
`Claude-Session:` link that this environment adds. Git treats the trailer key case-insensitively,
and GitHub shows co-authors from either spelling.

### 7.3 Checking it

Before each PR is opened, list the branch's commits with their trailers and confirm every
AI-assisted commit has one:

```
git log main..HEAD --format='%h %s%n    %(trailers:key=Co-authored-by,valueonly)'
```

A `commit-msg` hook could enforce this automatically, but that is extra tooling and isn't proposed
unless you want it.

### 7.4 The repository's first commit (needs W-Q2)

The placeholder README commit on `main` was created by Claude but has no trailer. Fixing it means
amending that commit and force-pushing `main`, then rebuilding PR 1's branch on top. Auto mode
blocked this earlier because it rewrites published history, so it needs your explicit approval. It
is safe now, while nothing but PR 1 depends on `main`, and gets harder with every merge.

---

## 8. AI history (`prompts/`) and the README

- **`prompts/` must hold every AI session used on the assessment, exactly as exported.** No
  summaries or edits. Only credentials, personal information and local file paths may be redacted.
  That includes the architecture sessions that produced these documents, the project's
  coordinator chat, and every implementation session.
- **Export at each milestone (Proposed), not only at the end.** Old sessions can expire or be
  archived. Exporting after each merged slice means nothing is lost. If a tool can't export, paste
  a complete copy of the conversation into a file in `prompts/` named after the tool, as the brief
  says. This is a step only aditya can do.
- **Privacy:** the repository is **public**. Anything in `prompts/` will be readable by anyone, so
  check exports for credentials or personal details before committing (redaction is allowed).
- **README "My AI Usage"** is started in slice 0 and kept up to date as each slice merges, so the
  reflection at the end is based on notes, not memory.

---

## 9. Decisions needed before slice 0

| # | Question | Options | Recommendation |
|---|---|---|---|
| **W-Q1** | Exact AI trailer text | (a) keep `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` (names the tool and model) (b) mirror the brief's template literally, e.g. `Co-authored-by: Claude <AI@users.noreply.github.com>` | (a) |
| **W-Q2** | Fix the missing trailer on the first commit | (a) amend and force-push `main` now, and rebuild PR 1 on top (needs your explicit go-ahead) (b) leave it and mention it in "My AI Usage" | (a), while it's cheap |
| **W-Q3** | Coverage and test report | (a) `@vitest/coverage-v8` + JUnit/HTML reporters + Playwright HTML report, summary in README (b) console output pasted into the README | (a) |
| **W-Q4** | Linting and formatting | (a) ESLint (typescript-eslint) + Prettier (b) Prettier only (c) neither, `tsc --strict` only | (a): clean code is assessed, and it catches unused code and unsafe `any` |
| **W-Q5** | PR merge method | (a) merge commits only, squash disabled (b) rebase-merge | (a) |
| **W-Q6** | Continuous integration | (a) GitHub Actions running type check and all test suites on every PR, with a PostgreSQL service (b) local runs only | (a): independent proof the tests pass, and a ready-made test report |
| **W-Q7** | Scenario approval format | (a) Given/When/Then list in the chat, approved before the red commit (b) a `docs/specs/<slice>.md` file committed with the tests | (b): the approved scenarios then live in the repository next to the tests |
| **W-Q8** | Commit the assessment PDF to `docs/` (architecture Q-R4)? | (a) yes (b) no, since the repository is public | Your call |

Still open from the other documents, and not blocking slice 0: DB-Q16 and DB-Q17 (database design
§12); S6 (environment config: `dotenv` or Node's `--env-file`) and S7 (CORS), architecture §2.1;
and the API-level questions in architecture §12, to settle at the start of the slice they affect.
