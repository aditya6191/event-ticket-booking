# Slice 7 scenarios: end-to-end journeys

| | |
|---|---|
| **Status** | Deadline mode (2026-12-13) |
| **Goal** | The critical journeys from architecture §10.2, through the real browser, frontend, API and database |

These are acceptance tests over features already built test-first in slices 3 to 6, so they were
expected to pass on first run (they did). They prove the pieces work together, not new behaviour.

| # | Journey | Expect |
|---|---|---|
| J1 | Register, log out, log back in with the email in another case | Logged in as the same user (D22) |
| J2 | Browse, search by venue and category, book 3 tickets | Sold-out event shows a disabled button; search narrows to one event; total ₹1,500.00; seats drop from 50 to 47 |
| J3 | Book, open My Bookings, cancel | Total ₹2,400.00; status becomes Cancelled; the Cancel button disappears |
| J4 | Admin creates an event, then adds seats | Code shown uppercased; seats go from 10 to 25 |
| J5 | Regular user opens `/admin` | No admin link; sent back to the events page |

The database is prepared by `backend/tests/e2e/prepare.ts`: migrations, empty tables, an admin
and three events in 2099, because the browser can't use the controllable clock.
