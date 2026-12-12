# Test report

Generated on 2026-12-13 from a full local run after the final review fixes (Node 26.15.0, PostgreSQL 18.7 in Docker Compose).
CI runs the same suites on every push and uploads the HTML coverage and Playwright reports as the
`test-reports` build artefact.

## Summary

| Suite | Runner | Tests | Result |
|---|---|---|---|
| Backend unit (services, config, clock) | Vitest | 46 | All pass |
| Backend integration (API over HTTP, schema constraints, concurrency) against a real PostgreSQL | Vitest + Supertest | 120 | All pass |
| Frontend (rules, API client, pages and dialogs) | Vitest + React Testing Library | 31 | All pass |
| End-to-end journeys (real browser, frontend, API and database) | Playwright | 5 | All pass |
| **Total** | | **202** | **All pass** |

Format check, ESLint and the TypeScript type check (both packages) pass on the same commit.

## Coverage

| Package | Statements | Branches | Functions | Lines |
|---|---|---|---|---|
| Backend (`backend/src`) | 95.7% | 88.0% | 98.4% | 97.5% |
| Frontend (`frontend/src`) | 83.6% | 81.3% | 80.0% | 84.3% |

Excluded: `server.ts` and `main.tsx` (entry points with no logic), the generated Prisma client and
test helpers.

## What the integration tests prove

| Guarantee | Tests |
|---|---|
| Every CHECK, unique and foreign key constraint exists in the migration | IT-17 (14 tests) |
| Parallel bookings never oversell | IT-1 |
| Parallel cancels return seats once | IT-2 |
| A booking or cancel waiting for the event lock is rejected if the event starts meanwhile (clock read after the lock, D21) | IT-3, IT-4 |
| Booking and cancelling at exactly `startsAt` are rejected (D27) | IT-6 |
| A request stuck behind a lock gets 503 `SERVICE_BUSY` after about 4 s, before the lock is released, with nothing changed (D29a) | IT-19 |
| A business-rule failure behind the same lock is still its own 422, not 503 | IT-19 |
| Events with any booking, even cancelled, can't be deleted (409) | IT-7 |
| Deleting an event while a booking for it waits never leaves a booking without its event, in either order | IT-8 |
| Concurrent registrations of one email create one user; a lost race still gives 409 `EMAIL_TAKEN` | A7b, A7c |
| Passwords over 72 UTF-8 bytes are refused at registration and can't log in, even if their first 72 bytes match | A6, A6b, A4b |
| `%`, `_` and `\` in a search are ordinary characters, not wildcards | E13b |
| A body over 100 kB gives 413 `PAYLOAD_TOO_LARGE` | H3b |
| Totals and seat counts beyond their limits give 422 and change nothing | IT-9, IT-10 |
| Out-of-range inputs give 400 and change nothing | IT-10b |
| Seats above 2³¹ serialise correctly as JSON numbers | IT-10c |
| Malicious ids are treated as not found | IT-13 |
| `updated_at` changes on every write | IT-14 |
| Emails and event codes are normalised everywhere | IT-15, IT-16 |
| `PUT` can't change seats | IT-18 |

IT-8 controls the order by holding the event lock and queueing the two requests one after the
other. IT-5 (rescheduling into the past while a cancel waits) can no longer happen, because an event
can't be moved into the past (422); the "event starts while a request waits" case is IT-3 and IT-4.

## How to reproduce

```bash
docker compose up -d
npm run test:coverage   # backend and frontend, with coverage (HTML in */coverage/index.html)
npx -w frontend playwright install chromium   # once
npm run e2e             # Playwright journeys (HTML report in frontend/playwright-report/)
```
