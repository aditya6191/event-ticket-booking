# Slice 5 scenarios: bookings and concurrency

| | |
|---|---|
| **Status** | Deadline mode (2026-12-13): written on the defaults sent to aditya; any can be overridden |
| **Goal** | Book, my bookings, cancel, and the concurrency guarantees (D1, D2, D21, D27, D29, D29a) |

## API-level answers (D35)

| # | Question | Answer |
|---|---|---|
| Q-A1 | Business-rule failures | 422: `EVENT_STARTED`, `NOT_ENOUGH_SEATS`, `ALREADY_CANCELLED`, `TOTAL_TOO_LARGE` (D23). |
| Q-A2 | Someone else's booking | 403 `NOT_BOOKING_OWNER`. |
| Q-B4 | Can admins book? | Yes, like any user. |
| Q-B6 | My bookings | All of the caller's bookings, cancelled included, newest `bookedAt` first, each with the event's `code`, `name`, `venue`, `startsAt`. |
| Q-B7 | Ticket limit | None beyond seats available and the input range 1 to 2,147,483,647 (D28). |
| | Booking response | `{ id, eventId, tickets, unitPrice, totalPrice, status, bookedAt, cancelledAt, event: { id, code, name, venue, startsAt } }`. Money as decimal strings. |
| | Unknown or malformed ids | 404 `EVENT_NOT_FOUND` / `BOOKING_NOT_FOUND`. |
| | Timeouts | 503 `SERVICE_BUSY`, nothing changed (D29, D29a). |

## Service scenarios (unit, fakes, fixed clock)

| # | Given | Expect |
|---|---|---|
| B1 | Book 2 tickets at ₹1500 | Booking `confirmed`, unit `1500.00`, total `3000.00`, `bookedAt` = clock, seats −2 |
| B2 | Book more tickets than seats available | 422 `NOT_ENOUGH_SEATS`, seats unchanged |
| B3 | Book at exactly `startsAt` or later (D27) | 422 `EVENT_STARTED` |
| B4 | Total above ₹9,999,999,999.99 (D23) | 422 `TOTAL_TOO_LARGE`, seats unchanged |
| B5 | Cancel own confirmed booking before start | `cancelled`, `cancelledAt` = clock, seats restored |
| B6 | Cancel twice | Second is 422 `ALREADY_CANCELLED`, seats restored once |
| B7 | Cancel someone else's booking | 403 `NOT_BOOKING_OWNER`, nothing changes |
| B8 | Cancel at exactly `startsAt` | 422 `EVENT_STARTED` |
| B9 | Unknown event / booking | 404 |

## HTTP and concurrency scenarios (Supertest, real test database)

| # | Scenario | Expect |
|---|---|---|
| B10 | Book via API; invalid `tickets` (0, 1.5, `"5"`, 2,147,483,648, missing) | 201 / 400 with seats unchanged (IT-10b) |
| B11 | My bookings | Own bookings only, newest first, cancelled included, with event details |
| IT-1 | 5 parallel bookings of 1 ticket, 3 seats | Exactly 3 succeed, 2 get `NOT_ENOUGH_SEATS`, seats 0 |
| IT-2 | Two parallel cancels of one booking | One 200, one 422; seats restored once |
| IT-3 | Cancel waits for the event lock while the event starts | 422 `EVENT_STARTED`; booking still confirmed; seats unchanged |
| IT-4 | Booking waits for the event lock while the event starts | 422 `EVENT_STARTED`; no booking; seats unchanged |
| IT-6 | Book or cancel at exactly `startsAt` | 422 |
| IT-8 | Delete an event while a booking for it waits for the event lock, in both orders | Booking first: 201, then delete 409 `EVENT_HAS_BOOKINGS`. Delete first: 204, then booking 404. Never a booking without its event |
| IT-9 | Total over `DECIMAL(12,2)` | 422; seats unchanged; no booking |
| IT-11 | Cancel someone else's booking | 403; nothing changes |
| IT-14 | Book and cancel | `updated_at` changes on the rows written |
| IT-19 | Request waits for a lock held longer than 4 s | 503 `SERVICE_BUSY` after about 4 s, before the lock is released; nothing changed |

IT-5 (reschedule while a cancel waits) and IT-8 (delete during a booking) are not automated: they
depend on PostgreSQL's lock queue order between two requests, which a test can't control without
timing. Both rely on the same lock-then-validate path that IT-3 and IT-4 prove, and were checked by
hand on a scratch database (database design §7.8).
