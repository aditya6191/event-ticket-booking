# Test report

Generated on 2026-12-13 from a full local run (Node 26.15.0, PostgreSQL 18.7 in Docker Compose).
CI runs the same suites on every push and uploads the HTML coverage and Playwright reports as the
`test-reports` build artefact.

## Summary

| Suite | Runner | Tests | Result |
|---|---|---|---|
| Backend unit (services, config, clock) | Vitest | 46 | All pass |
| Backend integration (API over HTTP, schema constraints, concurrency) against a real PostgreSQL | Vitest + Supertest | 112 | All pass |
| Frontend (rules, API client, pages and dialogs) | Vitest + React Testing Library | 29 | All pass |
| End-to-end journeys (real browser, frontend, API and database) | Playwright | 5 | All pass |
| **Total** | | **192** | **All pass** |

## Coverage

| Package | Statements | Branches | Functions | Lines |
|---|---|---|---|---|
| Backend (`backend/src`) | 94.4% | 85.9% | 97.5% | 96.2% |
| Frontend (`frontend/src`) | 85.5% | 81.7% | 81.4% | 86.1% |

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
| Totals and seat counts beyond their limits give 422 and change nothing | IT-9, IT-10 |
| Out-of-range inputs give 400 and change nothing | IT-10b |
| Seats above 2³¹ serialise correctly as JSON numbers | IT-10c |
| Malicious ids are treated as not found | IT-13 |
| `updated_at` changes on every write | IT-14 |
| Emails and event codes are normalised everywhere | IT-15, IT-16 |
| `PUT` can't change seats | IT-18 |

Not automated: IT-5 and IT-8 depend on PostgreSQL's lock-queue order between two requests, which a
test can't control without timing. They rely on the same lock-then-validate path IT-3 and IT-4
prove, and were checked by hand on a scratch database (database design §7.8).

## How to reproduce

```bash
docker compose up -d
npm run test:coverage   # backend and frontend, with coverage (HTML in */coverage/index.html)
npx -w frontend playwright install chromium   # once
npm run e2e             # Playwright journeys (HTML report in frontend/playwright-report/)
```
