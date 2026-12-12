# Database design: Event Ticket Booking System

| | |
|---|---|
| **Status** | Draft for review. Model and concurrency approach agreed (2026-12-12); decisions D14 to D20 applied. The cancellation transaction in §7.2 is a new proposal awaiting approval. No Prisma schema or migration will be written until aditya approves this document. |
| **Owner** | aditya |
| **Database** | PostgreSQL, accessed through Prisma, schema managed with Prisma Migrate |
| **Related** | [Architecture](architecture.md) (decision log D1 to D20), [ADR 0001](adr/0001-modular-monolith.md) |

Labels follow the architecture doc: **Decided** (aditya's call, with its decision number),
**Proposed** (a suggestion in this draft), **Open** (needs a decision). Open questions in this
document are numbered **DB-Q1** onwards and collected in section 10.

---

## 1. Requirements that shape the schema

From the assessment brief, plus decisions already taken:

| Requirement | Source | Where it lands |
|---|---|---|
| Event has unique ID, event code, name, venue, category, date and time, ticket price, seats available | Brief | `events` |
| No two events share an event code | Brief | `UNIQUE (code)` |
| Category from a predefined set: concert, conference, sports, theatre | D10, D12 | `event_category` enum |
| Tickets per booking: whole number ≥ 1, ≤ seats available, seats unchanged on failure | Brief | `CHECK (tickets >= 1)`, conditional update (section 7) |
| No overbooking under concurrent requests | D1 | Conditional update + `CHECK (seats_available >= 0)` |
| Booking stores user, event, tickets, total price at time of booking, booking time, status | Brief | `bookings` |
| Status is confirmed or cancelled | Brief | `booking_status` enum |
| Cancel once only, seats restored once only, in a transaction | Brief, D2 | Conditional status update (section 7) |
| Any booking (cancelled too) blocks event deletion, enforced by the database | D3, D11 | `bookings.event_id` FK `ON DELETE RESTRICT` |
| Admins only from a seed script | D4 | `users.role` defaults to `user` |
| Money as `DECIMAL(10,2)`, INR, decimal strings in the API | D9, D13 | `ticket_price`, `unit_price` |
| Booking totals as `DECIMAL(12,2)` | D14 | `total_price` |
| Unit price stored, total checked by the database | D15 | `unit_price`, `bookings_total_price_matches` |
| Inventory changes only through booking, cancellation and add-seats | D16 | No other code path writes `seats_available` |
| Free events allowed | D17 | `CHECK (ticket_price >= 0)` |
| Emails lowercase, event codes in one consistent case, both unique | D18 | Normalised before saving, `UNIQUE` constraints |
| `cancelled_at`, Prisma-generated UUIDs, injected application clock | D19 | `bookings.cancelled_at`, `@default(uuid())`, `$now` parameter |
| No total capacity, no event-detail snapshots, repeat bookings allowed | D20 | No extra columns, no unique index on `(user_id, event_id)` |

---

## 2. Entities

There are three entities. Each is owned by exactly one backend module.

| Entity | Table | Owning module | What it represents |
|---|---|---|---|
| User | `users` | `users` | A person who can log in. Either a regular user or an admin. |
| Event | `events` | `events` | Something people can book tickets for, and its remaining ticket inventory. |
| Booking | `bookings` | `bookings` | One purchase of one or more tickets for one event by one user, and its status. |

### 2.1 What is deliberately *not* an entity

- **No `seats` table.** The brief treats seats as a **count** ("number of seats available",
  "seats available decrease by that amount"). There is no seat selection, seat number or seat map.
  Modelling individual seats would add a table, more rows to lock, and rules the brief doesn't ask
  for. Ticket availability is therefore a single integer on the event. *(Agreed with the
  three-table model, 2026-12-12.)*
- **No `tickets` table.** A booking holds a ticket *count*. The brief never asks for individual
  ticket identities (e.g. QR codes per ticket).
- **No `categories` table.** Categories are a fixed set (D10, D12), so an enum is simpler than a
  lookup table. See DB-Q6 for the trade-off.
- **No audit/history table.** Booking history is preserved by never deleting bookings (section 6),
  not by a separate log.
- **No capacity or event snapshot columns (D20).** Events store only remaining seats, and bookings
  snapshot only the price.

---

## 3. ER diagram

GitHub renders this Mermaid diagram on the PR. Column types are PostgreSQL types.

```mermaid
erDiagram
    users ||--o{ bookings : "makes"
    events ||--o{ bookings : "is booked by"

    users {
        uuid id PK
        text email UK "unique, stored lowercase"
        text password_hash "bcrypt hash, never returned by API"
        text name "nullable, pending Q-D5"
        user_role role "user or admin, default user"
        timestamptz created_at
        timestamptz updated_at
    }

    events {
        uuid id PK
        text code UK "unique, stored in one case"
        text name
        text venue
        event_category category "concert, conference, sports, theatre"
        timestamptz starts_at "date and time, UTC"
        decimal ticket_price "DECIMAL(10,2), INR, CHECK >= 0"
        integer seats_available "CHECK >= 0"
        timestamptz created_at
        timestamptz updated_at
    }

    bookings {
        uuid id PK
        uuid user_id FK "ON DELETE RESTRICT"
        uuid event_id FK "ON DELETE RESTRICT"
        integer tickets "CHECK >= 1"
        decimal unit_price "DECIMAL(10,2), price snapshot"
        decimal total_price "DECIMAL(12,2), = unit_price x tickets"
        booking_status status "confirmed or cancelled"
        timestamptz booked_at
        timestamptz cancelled_at "nullable, set on cancel"
        timestamptz updated_at
    }
```

**Relationships**

| Relationship | Cardinality | Enforced by | On delete of parent |
|---|---|---|---|
| A user makes bookings | One user, zero or more bookings. Every booking has exactly one user. | `bookings.user_id` → `users.id`, `NOT NULL` | `RESTRICT`. There is no delete-user feature, so this only stops accidental data loss. |
| An event is booked by bookings | One event, zero or more bookings. Every booking has exactly one event. | `bookings.event_id` → `events.id`, `NOT NULL` | `RESTRICT` (D11). Any booking, cancelled or not, blocks the delete. |

There is no direct user–event relationship. Users and events are linked only through bookings. The
brief doesn't ask to record which admin created an event, so there is no `created_by` column.

---

## 4. Data dictionary

### 4.1 Enum types

| Type | Values | Notes |
|---|---|---|
| `user_role` | `user`, `admin` | Registration always creates `user` (D4). |
| `event_category` | `concert`, `conference`, `sports`, `theatre` | D12. Adding a value later is one migration (`ALTER TYPE ... ADD VALUE`). Removing one is harder. See DB-Q6. |
| `booking_status` | `confirmed`, `cancelled` | Wording from the brief. A booking is created `confirmed`. The only change allowed is `confirmed` → `cancelled`. |

**Proposed (DB-Q7):** enum values are lowercase in the database and the API, matching the brief's
own wording ("confirmed or cancelled", "concert"). Prisma allows lowercase enum values.

### 4.2 `users`

| Column | Type | Null | Default | Constraints | Notes |
|---|---|---|---|---|---|
| `id` | `uuid` | No | Prisma `uuid()` (D19) | **PK** `users_pkey` | Generated in the application. |
| `email` | `text` | No | | **UNIQUE** `users_email_key` | Lowercased before saving and before lookup at login (D18), so `Alice@x.com` and `alice@x.com` are the same account. Format checked by Zod, not the DB. |
| `password_hash` | `text` | No | | | bcrypt output (60 characters). The plain password is never stored. Never selected into API responses. |
| `name` | `text` | Pending Q-D5 | | | Only if registration collects a name. |
| `role` | `user_role` | No | `'user'` | | Only the seed script writes `admin` (D4). |
| `created_at` | `timestamptz` | No | `now()` | | |
| `updated_at` | `timestamptz` | No | `now()` | | Maintained by Prisma `@updatedAt`. |

### 4.3 `events`

| Column | Type | Null | Default | Constraints | Notes |
|---|---|---|---|---|---|
| `id` | `uuid` | No | Prisma `uuid()` (D19) | **PK** `events_pkey` | The brief's "unique ID". Used in URLs (`/api/events/:id`). |
| `code` | `text` | No | | **UNIQUE** `events_code_key` | The brief's "event code". Normalised to one case before saving and before the duplicate check (D18). Which case: DB-Q11. |
| `name` | `text` | No | | | Searchable (partial match rules: Q-E2). |
| `venue` | `text` | No | | | Searchable. |
| `category` | `event_category` | No | | enum | D12. |
| `starts_at` | `timestamptz` | No | | | The brief's "date and time". Stored as an absolute instant (UTC). "Has started" means `starts_at <= now` (Q-B2). |
| `ticket_price` | `DECIMAL(10,2)` | No | | **CHECK** `events_ticket_price_non_negative` (`>= 0`, D17) | Current price in INR. ₹0 allowed (free events). Changing it never affects existing bookings. Max ₹99,999,999.99. |
| `seats_available` | `integer` | No | | **CHECK** `events_seats_available_non_negative` (`>= 0`) | Remaining tickets. Written only by booking, cancellation and add-seats, always with atomic updates (D16, section 7). Never by `PUT /api/events/:id`. |
| `created_at` | `timestamptz` | No | `now()` | | |
| `updated_at` | `timestamptz` | No | `now()` | | Prisma `@updatedAt`. |

### 4.4 `bookings`

| Column | Type | Null | Default | Constraints | Notes |
|---|---|---|---|---|---|
| `id` | `uuid` | No | Prisma `uuid()` (D19) | **PK** `bookings_pkey` | Used in `/api/bookings/:id/cancel`. |
| `user_id` | `uuid` | No | | **FK** `bookings_user_id_fkey` → `users.id`, `ON DELETE RESTRICT`, `ON UPDATE RESTRICT` | Who booked. Also the owner check for cancellation. |
| `event_id` | `uuid` | No | | **FK** `bookings_event_id_fkey` → `events.id`, `ON DELETE RESTRICT`, `ON UPDATE RESTRICT` | D11. The constraint name is what the API maps to the "event has bookings" 409. |
| `tickets` | `integer` | No | | **CHECK** `bookings_tickets_positive` (`>= 1`) | Never changes after creation. |
| `unit_price` | `DECIMAL(10,2)` | No | | **CHECK** `bookings_unit_price_non_negative` (`>= 0`) | The event's `ticket_price` copied at booking time (D15). |
| `total_price` | `DECIMAL(12,2)` (D14) | No | | **CHECK** `bookings_total_price_matches` (`total_price = unit_price * tickets`, D15) | Required by the brief: price at booking time × tickets. Max ₹9,999,999,999.99. Never recalculated. |
| `status` | `booking_status` | No | `'confirmed'` | enum | `confirmed` → `cancelled` only. |
| `booked_at` | `timestamptz` | No | set by the application from the injected clock (D19) | | The brief's "date and time of booking". |
| `cancelled_at` | `timestamptz` | Yes | `NULL` | **CHECK** `bookings_cancelled_at_matches_status`: `(status = 'cancelled') = (cancelled_at IS NOT NULL)` | Kept (D19). Set from the injected clock on cancellation. Records *when* history changed. |
| `updated_at` | `timestamptz` | No | `now()` | | Prisma `@updatedAt`. |

---

## 5. Indexes

PostgreSQL creates indexes automatically for primary keys and `UNIQUE` constraints. It does
**not** index foreign key columns automatically. Every other index below is justified by a query in
the brief. No index is added "just in case", because each one slows writes slightly.

| Index | Columns | Kind | Serves |
|---|---|---|---|
| `users_pkey` | `users(id)` | PK (automatic) | Token → user lookups |
| `users_email_key` | `users(email)` | Unique (automatic) | Login, duplicate-email check |
| `events_pkey` | `events(id)` | PK (automatic) | Every `/api/events/:id/...` route, booking |
| `events_code_key` | `events(code)` | Unique (automatic) | Duplicate-code check |
| `events_starts_at_idx` | `events(starts_at)` | B-tree | `GET /api/events` (upcoming = `starts_at > now`, sorted by date), date-range search |
| `events_category_starts_at_idx` | `events(category, starts_at)` | B-tree | Category search, which will usually also filter to upcoming events. *Open (DB-Q15).* |
| `bookings_pkey` | `bookings(id)` | PK (automatic) | Cancel |
| `bookings_user_id_booked_at_idx` | `bookings(user_id, booked_at DESC)` | B-tree | `GET /api/bookings/me`, newest first (sort order is Q-B6) |
| `bookings_event_id_idx` | `bookings(event_id)` | B-tree | The `RESTRICT` check when an event is deleted. Without it, every event delete scans the whole bookings table. |

There is deliberately **no unique index on `(user_id, event_id)`**: a user may book the same event
more than once (D20).

**Not indexed, on purpose:**

- **Name and venue partial search.** A `LIKE '%term%'` or `ILIKE` match can't use a normal B-tree
  index. The proper fix is a trigram index (`pg_trgm` extension), which is a new extension and not
  worth it at assessment data sizes. A sequential scan over a few thousand events is fast. Noted so
  the trade-off can be explained.
- **Price range.** Price-range search will almost always be combined with "upcoming", so the
  `starts_at` index narrows it first.

---

## 6. How the design handles the four areas you highlighted

### 6.1 Booking history

- **Bookings are never deleted.** There is no delete-booking endpoint, and cancelling is a status
  change, not a delete.
- **Bookings can't be removed indirectly.** Both foreign keys are `ON DELETE RESTRICT`, so deleting
  an event (D11) or a user can never cascade into bookings.
- **Bookings are almost immutable.** After insert, only `status` (once, `confirmed` → `cancelled`),
  `cancelled_at` and `updated_at` ever change. `tickets`, prices, `user_id`, `event_id` and
  `booked_at` are written once.
- **Event details are live, by decision (D20):** a booking points to the event row. If an admin
  renames an event or changes its venue or date, old bookings show the new details. Only the *price*
  is snapshotted, because that is all the brief requires. Worth being ready to explain as a
  conscious trade-off.

### 6.2 Ticket availability

- **One source of truth:** `events.seats_available`. It is never computed from bookings at request
  time, so reads are cheap and the "is it sold out?" check is a single column.
- **It only changes through atomic SQL updates** (section 7): `- n` on booking, `+ n` on cancellation,
  `+ n` on add-seats. Application code never reads the count, changes it in JavaScript and writes it
  back, because that pattern loses updates under concurrency.
- **The database refuses a negative count** (`CHECK (seats_available >= 0)`), whatever the code does.
- **Sold out** is simply `seats_available = 0`. No extra flag is stored, so it can't drift.
- **`PUT /api/events/:id` never writes `seats_available` (D16).** Otherwise an admin submitting a
  form loaded a minute ago would overwrite every booking made in that minute (a lost update). Seats
  change only through booking, cancellation and add-seats. The update schema has no seats field,
  and the events repository's update method doesn't accept one.
- **Not stored: total capacity (D20).** So the database can't check that
  `seats_available + confirmed tickets = capacity`, and the UI can't show "sold X of Y".

### 6.3 Price snapshots

- The brief says the total uses "ticket price **at the time of booking**". So the booking copies the
  price instead of referencing it.
- **Both `unit_price` and `total_price` are stored (D15).** The brief only requires the total.
  Storing the unit price as well makes the snapshot explicit (what was the ticket price when this
  was bought?) and lets the database check the arithmetic with
  `CHECK (total_price = unit_price * tickets)`.
- **The snapshot is consistent under concurrency.** The price is read *after* the event row has been
  locked by the seat decrement, in the same transaction (section 7.1). An admin's price change running
  at the same moment waits for the lock, so the booking can never use a price from before the seats
  were taken and a total from after, or the reverse.
- **Arithmetic happens in `Decimal`**, in the service, never in JavaScript `number`. Prices leave the
  API as strings such as `"499.00"` (D13).
- **Precision (D14):** prices are `DECIMAL(10,2)` (up to ₹99,999,999.99), totals are
  `DECIMAL(12,2)` (up to ₹9,999,999,999.99), so a large booking doesn't overflow. A total can still
  exceed 12 digits in theory (a ₹9.99 crore ticket × 101 tickets). The database would reject that
  insert, the transaction rolls back, and no seats are taken. **Open (DB-Q12):** should the service
  check for this first and return a clear 422, or is a 500 acceptable for such an unrealistic case?

### 6.4 Cancellation

- **A cancellation is a status change** from `confirmed` to `cancelled`, with `cancelled_at` set
  (if accepted). The row stays, so history is kept.
- **Once only, enforced by the update itself:** the update only matches a row whose status is still
  `confirmed`. A second attempt matches nothing (section 7.2).
- **Seats are restored exactly once:** seats are released only if the status update changed exactly
  one row, inside the same transaction.
- **Ownership** (`user_id` = the caller) is checked by the bookings service before any write.
- **"Before the event starts" is checked against the locked event row**, inside the transaction, so
  a cancellation can't commit for an event that has started or been moved into the past (§7.2).
- **Any rejected cancel changes nothing**, because the whole transaction rolls back.
- **Cancelled bookings still block event deletion** (D11), because they're still rows that reference
  the event.

---

## 7. Concurrency: how the schema prevents overbooking

### 7.1 Booking

**The problem.** Two users each try to book the last 2 seats at the same moment. If the code reads
`seats_available = 2`, checks `2 >= 2` in JavaScript and then writes `0`, both requests pass the
check and 4 tickets are sold.

**The fix (D1): make the check and the change one statement.** Inside one transaction:

```sql
-- Step 1: take the seats, only if there are enough and the event hasn't started.
UPDATE events
SET    seats_available = seats_available - $tickets,
       updated_at      = $now
WHERE  id = $event_id
  AND  seats_available >= $tickets
  AND  starts_at > $now;
-- Prisma: events.updateMany({ where: { id, seatsAvailable: { gte: tickets }, startsAt: { gt: now } },
--                            data:  { seatsAvailable: { decrement: tickets } } })
-- Returns the number of rows changed: 1 = seats taken, 0 = rejected.

-- Step 2 (only if 1 row changed): read the price. Our transaction now holds the event row's lock,
-- so nobody can change the price until we commit.
SELECT ticket_price FROM events WHERE id = $event_id;

-- Step 3: write the booking with the snapshot.
INSERT INTO bookings (id, user_id, event_id, tickets, unit_price, total_price, status, booked_at)
VALUES ($id, $user_id, $event_id, $tickets, $price, $price * $tickets, 'confirmed', $now);

COMMIT;
```

If step 1 changes 0 rows, the transaction rolls back and nothing has changed (the brief's "seats
available must not change"). The service then reads the event once to report the right error: not
found (404), already started, or not enough seats.

**Why this works in PostgreSQL**, at its default *Read Committed* isolation level:

1. `UPDATE` takes a **row lock** on the event before changing it.
2. A second `UPDATE` on the same event **waits** for that lock.
3. When the first transaction commits, PostgreSQL **re-checks the second update's `WHERE` clause
   against the new row**. With 0 seats left, `seats_available >= 2` is now false, so the second
   update changes 0 rows and that booking is rejected.

So the database serialises bookings *per event* without any explicit locking code, and bookings for
different events never wait on each other.

**Second line of defence:** `CHECK (seats_available >= 0)`. If a future bug skipped the `WHERE`
condition, the database would reject the update instead of going negative.

**The time check is in the same statement.** `starts_at > $now` is part of the `WHERE` clause, so an
admin moving the event's date at the same moment can't slip in between the check and the booking.
`$now` comes from the application's injected clock (D19).

### 7.2 Cancellation (revised, Proposed: awaiting approval)

**Requirement (aditya):** a cancellation must not succeed if the event has started by the time the
cancellation commits, including when an admin reschedules the event at the same moment.

**Why the first draft wasn't safe.** It read the event's start time, then updated the booking. A
plain read takes no lock, so an admin's reschedule could commit between the check and the commit.
Even putting the start-time check into the booking update as a subquery
(`... AND EXISTS (SELECT 1 FROM events WHERE starts_at > now())`) doesn't fix it: the subquery reads
the event without locking it. This was reproduced on a scratch PostgreSQL 16 database (see 7.7):
the reschedule committed first, then the cancellation committed for an event that had already
started.

**Proposed fix: lock the event row first, then change the booking.** One transaction:

```sql
-- Step 0 (before the transaction, no lock needed): load the booking, return 404 if missing,
-- 403 if it isn't the caller's. tickets and event_id never change, so this read can't go stale.

BEGIN;

-- Step 1: give the seats back, but only if the event hasn't started.
-- This takes the event row's lock and checks the start time atomically.
UPDATE events
SET    seats_available = seats_available + $tickets,
       updated_at      = $now
WHERE  id = $event_id
  AND  starts_at > $now;
-- Prisma: events.updateMany({ where: { id, startsAt: { gt: now } },
--                            data:  { seatsAvailable: { increment: tickets } } })
-- 0 rows: event has started (or was moved into the past). ROLLBACK, reject the cancel.

-- Step 2: flip the status, but only if it's still confirmed.
UPDATE bookings
SET    status       = 'cancelled',
       cancelled_at = $now,
       updated_at   = $now
WHERE  id = $booking_id
  AND  status = 'confirmed';
-- 0 rows: already cancelled. ROLLBACK, which also undoes step 1's seat increase.

COMMIT;
```

**Why this is safe**, at PostgreSQL's default *Read Committed* level:

| Race | What happens |
|---|---|
| Admin reschedule commits first | Step 1 waits for the admin's row lock, then PostgreSQL re-checks `starts_at > $now` against the *new* start time. It fails, 0 rows, the cancel is rejected and nothing changes. |
| Cancel takes the lock first | The admin's update waits until the cancel commits. The cancel was valid at the moment it committed, because nobody could change the start time while it held the lock. The reschedule then applies. |
| Two cancels of the same booking | The second waits on the event lock at step 1. After the first commits, the second's step 1 succeeds (seats +n), but step 2 finds `cancelled`, changes 0 rows, and the rollback removes the extra seats. Seats are restored exactly once (D2). |
| Cancel vs event delete | The delete waits on the event lock. After the cancel commits, the delete still fails on `RESTRICT`, because the cancelled booking still references the event (D11). |

**Why seats first and status second?** The start-time check must happen under the event lock, and
the event lock must be taken before the booking lock so every operation locks in the same order
(7.5). Releasing seats in step 1 is what takes that lock, with no raw SQL. A rejected second step
just rolls it back.

**Locking implications:**

- **Cancellations now lock the event row**, like bookings already do. So bookings, cancellations,
  add-seats, admin edits and deletes for the *same* event run one after another. Operations on
  *different* events never wait on each other.
- **The lock is held for two short statements** and the commit. No network calls, password hashing
  or other slow work happens inside the transaction, so waits are milliseconds.
- **No explicit `SELECT ... FOR UPDATE`, no raw SQL, no higher isolation level, no retry loop.** The
  locking comes from the conditional `UPDATE`, which Prisma's `updateMany` supports.
- **Edge of the clock:** "now" is the injected clock's value when the transaction starts (D19). An
  event whose start falls in the few milliseconds between that value and the commit would still be
  cancellable. Nothing can be done about that with any clock, and the lock guarantees the *start
  time* can't change underneath us. This is the precise meaning of "has started by the time the
  cancellation commits" in this design.

**Alternatives considered:**

| Option | Verdict |
|---|---|
| `SELECT ... FOR UPDATE` on the event, check in the service, then the two updates | Correct and reads clearly, but needs raw SQL in Prisma and three statements instead of two. |
| `SERIALIZABLE` transaction with retry on serialization failure | Correct, but adds retry logic and is harder to test and explain. |
| Start-time check as a subquery in the booking update | **Not safe** (reproduced in 7.7). |

### 7.3 Add seats

```sql
UPDATE events SET seats_available = seats_available + $seats WHERE id = $event_id;
```

One atomic statement, so it can run alongside bookings without losing either change.

### 7.4 Event deletion racing a booking

- The booking insert's foreign key check takes a share lock on the event row. A delete needs an
  exclusive lock. So one waits for the other.
- If the booking commits first, the delete then fails with the `RESTRICT` violation (409, D11).
- If the delete commits first, the booking's seat update matches 0 rows and the booking fails as
  "event not found" (404).

Either way there is never a booking for a deleted event.

### 7.5 Lock order and deadlocks

Every write path takes the **event row lock first**:

| Operation | Locks, in order |
|---|---|
| Book | event row (conditional decrement), then inserts a new booking row |
| Cancel | event row (conditional increment), then the booking row (conditional status update) |
| Add seats | event row |
| Update event (`PUT`) | event row |
| Delete event | event row, then a `KEY SHARE` check on referencing bookings for `RESTRICT` |

Because no transaction holds a booking lock while waiting for an event lock, these operations are
not expected to deadlock each other. The delete's `KEY SHARE` check doesn't conflict with the lock a
cancel takes on a booking (a status change isn't a key change). This is reasoning about PostgreSQL's
lock modes, backed by the scratch-database runs in 7.7, and will be re-proven by integration tests.

### 7.6 Mapping database errors to API errors

The repository layer translates Prisma errors using the **constraint name**, so the mapping is
precise and doesn't rely on parsing messages:

| Database error | Prisma code | Constraint | API response |
|---|---|---|---|
| Unique violation | `P2002` | `events_code_key` | 409, duplicate event code |
| Unique violation | `P2002` | `users_email_key` | 409, email already registered |
| Foreign key violation on delete | `P2003` | `bookings_event_id_fkey` | 409, event has bookings (D11) |
| CHECK violation | (raw database error) | any `*_non_negative`, `*_positive`, `*_matches` | 500 and logged. The service should have prevented it, so this means a bug. |

The exact Prisma codes and error shapes for `RESTRICT` deletes and CHECK violations are **to be
verified with integration tests** when the schema is implemented. They are listed from Prisma's
documented behaviour, not yet tested here.

### 7.7 Verification so far, and how this will be tested

**Checked on a scratch PostgreSQL 16 database** (outside the repo, plain SQL, two concurrent
`psql` sessions with `pg_sleep` to force overlap). This is not the project's test suite, but it
backs the claims above:

| Scenario | Result |
|---|---|
| Two concurrent bookings of 2 tickets with 2 seats left | One succeeded, one rejected; seats = 0, 2 bookings total (one pre-existing) |
| Reschedule into the past commits while a cancel is waiting | Cancel rejected; seats and status unchanged |
| Cancel holds the lock, reschedule arrives | Reschedule waited about 0.7s, then applied after the cancel committed |
| Two concurrent cancels of one booking | One succeeded, one rejected; seats restored once (10 → 12 for 2 tickets) |
| Delete event during a cancel | Delete failed on `bookings_event_id_fkey` after the cancel committed |
| Unsafe variant: start-time check as an `EXISTS` subquery | **Cancel committed for an event that had already been moved into the past** |
| CHECK constraints | `total_price ≠ unit_price × tickets`, `cancelled` without `cancelled_at`, and negative seats were all rejected; a total of ₹199,999,999.98 fit in `DECIMAL(12,2)` |
| `ON DELETE RESTRICT` with only a cancelled booking | Delete rejected |

**In the project's test suite:**

- **Integration tests against the real test database**, because only a real PostgreSQL shows row
  locking: fire N booking requests in parallel at an event with fewer than N seats, then assert
  exactly the right number of bookings exist and `seats_available` is correct and never negative.
  The same for parallel cancels of one booking, and for a cancel racing a reschedule.
- **Constraint tests:** insert invalid rows directly through Prisma and assert the database rejects
  them, which proves the CHECK constraints exist in the migration.

---

## 8. Conventions (Proposed)

- **Table and column names are `snake_case` in PostgreSQL** (`seats_available`), mapped to
  `camelCase` in Prisma and TypeScript (`seatsAvailable`) with `@map` and `@@map`. Tables are plural.
- **Timestamps are `timestamptz`.** Worth knowing: Prisma's default `DateTime` maps to
  `timestamp(3)` *without* time zone. Every timestamp column must be declared `@db.Timestamptz(3)`
  explicitly.
- **IDs are native `uuid` columns** (`@db.Uuid`), not text.
- **Money is `@db.Decimal(10, 2)`** (D13).
- **Constraint names are explicit** and follow `table_column_kind`, so error mapping (7.6) can use them.
- **CHECK constraints** are added by editing the SQL of the Prisma Migrate migration, because
  Prisma's schema language can't declare them.

---

## 9. Requirement → schema traceability

| Business rule (brief) | Enforced by the database | Enforced by the service |
|---|---|---|
| Unique event code | `events_code_key` | Normalises case (D18), maps the unique violation to 409 |
| Inventory changes only via book, cancel, add-seats | — | Update schema and repository don't accept `seats_available` (D16) |
| Tickets ≥ 1, whole number | `bookings_tickets_positive`, `integer` type | Zod validation (400) |
| Tickets ≤ seats available, seats unchanged on failure | Conditional update + `events_seats_available_non_negative` | Error message chosen after a 0-row result |
| No booking past events | `starts_at > $now` in the conditional update | Same rule, reported as a clear error |
| Booking record contents | `NOT NULL` columns, FKs, enum | Builds the record |
| Total = price at booking × tickets | Stored snapshot, `bookings_total_price_matches` (D15) | `Decimal` arithmetic |
| Cancel: owner only | — | Service check against `user_id` |
| Cancel: before event starts | `starts_at > $now` in the conditional seat update, under the event lock | Reports the error after a 0-row result |
| Cancel: returns tickets, not twice | Conditional seat increment and conditional status update in one transaction | Rolls back unless both changed exactly one row |
| Event with bookings can't be deleted | `bookings_event_id_fkey` `RESTRICT` (D11) | Maps the error to 409 |

---

## 10. Open questions for this design

Answered questions from the previous draft: DB-Q1 (D14), DB-Q2 (D15), DB-Q3 (D17), DB-Q4 (D18),
DB-Q5 (D20), DB-Q8 (D19), DB-Q9 (D19), DB-Q10 (replaced by the §7.2 proposal), Q-D3 (D20),
Q-D4 (D19), Q-E5 (D16), Q-B3 (D20).

| # | Question | Options | Recommendation |
|---|---|---|---|
| **DB-Q13** | **Approve the revised cancellation transaction (§7.2)?** | (a) seat increment under the event lock first, then status update (b) `SELECT ... FOR UPDATE` with raw SQL (c) `SERIALIZABLE` with retry | (a) |
| **DB-Q11** | Which case for event codes, and trim whitespace? | (a) uppercase and trimmed (`" conf-26 "` → `"CONF-26"`) (b) lowercase and trimmed | (a): codes read as identifiers. Trimming applies to emails too. |
| **DB-Q14** | Where does normalisation happen? | (a) in the service (a business rule, unit-testable) (b) as a Zod transform in validation | (a) |
| **DB-Q12** | A total over ₹9,999,999,999.99 | (a) service rejects it first with a clear 422 (b) let the database reject it (500) | (a): cheap check, clear error |
| **DB-Q6** | Enforce categories with a PostgreSQL enum or a CHECK on text? | (a) Prisma enum → PostgreSQL enum (b) `text` + CHECK | (a) |
| **DB-Q7** | Enum values lowercase (`confirmed`, `concert`) in DB and API? | (a) lowercase everywhere (b) uppercase in DB, mapped in the API | (a) |
| **DB-Q15** | Keep the composite `events(category, starts_at)` index? | (a) keep (b) drop, `starts_at` alone is enough at this size | (b), add it later if needed |
| **Q-D5** | Does registration collect a name? | yes / no | Your call. Decides whether `users.name` exists. |
| **Q-B2** | At exactly `starts_at`, has the event started? | (a) yes: `starts_at <= now` counts as started (b) no | (a). The SQL above uses `starts_at > $now` for "not started". |
