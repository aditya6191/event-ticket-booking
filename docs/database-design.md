# Database design: Event Ticket Booking System

| | |
|---|---|
| **Status** | Draft for review. No Prisma schema or migration will be written until aditya approves this. |
| **Owner** | aditya |
| **Database** | PostgreSQL, accessed through Prisma, schema managed with Prisma Migrate |
| **Related** | [Architecture](architecture.md) (decisions D1 to D13), [ADR 0001](adr/0001-modular-monolith.md) |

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
| Money as `DECIMAL(10,2)`, INR | D9, D13 | `ticket_price`, `total_price` |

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
  for. Ticket availability is therefore a single integer on the event. *(Proposed, based on the
  brief's wording.)*
- **No `tickets` table.** A booking holds a ticket *count*. The brief never asks for individual
  ticket identities (e.g. QR codes per ticket).
- **No `categories` table.** Categories are a fixed set (D10, D12), so an enum is simpler than a
  lookup table. See DB-Q6 for the trade-off.
- **No audit/history table.** Booking history is preserved by never deleting bookings (section 6),
  not by a separate log.

---

## 3. ER diagram

GitHub renders this Mermaid diagram on the PR. Column types are PostgreSQL types.

```mermaid
erDiagram
    users ||--o{ bookings : "makes"
    events ||--o{ bookings : "is booked by"

    users {
        uuid id PK
        text email UK "unique, normalisation: DB-Q4"
        text password_hash "bcrypt hash, never returned by API"
        text name "nullable, pending Q-D5"
        user_role role "user or admin, default user"
        timestamptz created_at
        timestamptz updated_at
    }

    events {
        uuid id PK
        text code UK "unique event code"
        text name
        text venue
        event_category category "concert, conference, sports, theatre"
        timestamptz starts_at "date and time, UTC"
        decimal ticket_price "DECIMAL(10,2), INR, current price"
        integer seats_available "CHECK >= 0"
        timestamptz created_at
        timestamptz updated_at
    }

    bookings {
        uuid id PK
        uuid user_id FK "ON DELETE RESTRICT"
        uuid event_id FK "ON DELETE RESTRICT"
        integer tickets "CHECK >= 1"
        decimal unit_price "DECIMAL(10,2), snapshot, proposed: DB-Q2"
        decimal total_price "snapshot, precision: DB-Q1"
        booking_status status "confirmed or cancelled"
        timestamptz booked_at
        timestamptz cancelled_at "nullable, proposed: Q-D4"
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

**Proposed:** enum values are lowercase in the database and the API, matching the brief's own
wording ("confirmed or cancelled", "concert"). Prisma allows lowercase enum values. See DB-Q7.

### 4.2 `users`

| Column | Type | Null | Default | Constraints | Notes |
|---|---|---|---|---|---|
| `id` | `uuid` | No | generated (DB-Q8) | **PK** `users_pkey` | |
| `email` | `text` | No | | **UNIQUE** `users_email_key` | Case handling open (DB-Q4, Q-U6). Format checked by Zod, not the DB. |
| `password_hash` | `text` | No | | | bcrypt output (60 characters). The plain password is never stored. Never selected into API responses. |
| `name` | `text` | Pending Q-D5 | | | Only if registration collects a name. |
| `role` | `user_role` | No | `'user'` | | Only the seed script writes `admin` (D4). |
| `created_at` | `timestamptz` | No | `now()` | | |
| `updated_at` | `timestamptz` | No | `now()` | | Maintained by Prisma `@updatedAt`. |

### 4.3 `events`

| Column | Type | Null | Default | Constraints | Notes |
|---|---|---|---|---|---|
| `id` | `uuid` | No | generated (DB-Q8) | **PK** `events_pkey` | The brief's "unique ID". Used in URLs (`/api/events/:id`). |
| `code` | `text` | No | | **UNIQUE** `events_code_key` | The brief's "event code". Chosen by the admin (Q-E4). Case handling open (DB-Q4). |
| `name` | `text` | No | | | Searchable (partial match rules: Q-E2). |
| `venue` | `text` | No | | | Searchable. |
| `category` | `event_category` | No | | enum | D12. |
| `starts_at` | `timestamptz` | No | | | The brief's "date and time". Stored as an absolute instant (UTC). "Has started" means `starts_at <= now` (Q-B2). |
| `ticket_price` | `DECIMAL(10,2)` | No | | **CHECK** `events_ticket_price_non_negative` (`>= 0`, see DB-Q3) | Current price in INR. Changing it never affects existing bookings. Max ₹99,999,999.99. |
| `seats_available` | `integer` | No | | **CHECK** `events_seats_available_non_negative` (`>= 0`) | Remaining tickets. Changed only by atomic updates (section 7). |
| `created_at` | `timestamptz` | No | `now()` | | |
| `updated_at` | `timestamptz` | No | `now()` | | Prisma `@updatedAt`. |

### 4.4 `bookings`

| Column | Type | Null | Default | Constraints | Notes |
|---|---|---|---|---|---|
| `id` | `uuid` | No | generated (DB-Q8) | **PK** `bookings_pkey` | Used in `/api/bookings/:id/cancel`. |
| `user_id` | `uuid` | No | | **FK** `bookings_user_id_fkey` → `users.id`, `ON DELETE RESTRICT`, `ON UPDATE RESTRICT` | Who booked. Also the owner check for cancellation. |
| `event_id` | `uuid` | No | | **FK** `bookings_event_id_fkey` → `events.id`, `ON DELETE RESTRICT`, `ON UPDATE RESTRICT` | D11. The constraint name is what the API maps to the "event has bookings" 409. |
| `tickets` | `integer` | No | | **CHECK** `bookings_tickets_positive` (`>= 1`) | Never changes after creation. |
| `unit_price` | `DECIMAL(10,2)` | No | | **CHECK** `bookings_unit_price_non_negative` | **Proposed (DB-Q2).** The event's `ticket_price` copied at booking time. |
| `total_price` | `DECIMAL(10,2)` or wider (DB-Q1) | No | | **CHECK** `bookings_total_price_matches` (`total_price = unit_price * tickets`) if DB-Q2 is accepted | Required by the brief: price at booking time × tickets. Never recalculated. |
| `status` | `booking_status` | No | `'confirmed'` | enum | `confirmed` → `cancelled` only. |
| `booked_at` | `timestamptz` | No | set by the application (DB-Q9) | | The brief's "date and time of booking". |
| `cancelled_at` | `timestamptz` | Yes | `NULL` | **CHECK** `bookings_cancelled_at_matches_status`: `(status = 'cancelled') = (cancelled_at IS NOT NULL)` | **Proposed (Q-D4).** Not required by the brief, but records *when* history changed. |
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
| `events_category_starts_at_idx` | `events(category, starts_at)` | B-tree | Category search, which will usually also filter to upcoming events. *Proposed, could be dropped at this data size.* |
| `bookings_pkey` | `bookings(id)` | PK (automatic) | Cancel |
| `bookings_user_id_booked_at_idx` | `bookings(user_id, booked_at DESC)` | B-tree | `GET /api/bookings/me`, newest first (sort order is Q-B6) |
| `bookings_event_id_idx` | `bookings(event_id)` | B-tree | The `RESTRICT` check when an event is deleted. Without it, every event delete scans the whole bookings table. |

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
- **Known gap (DB-Q5):** a booking points to the *live* event row. If an admin renames an event or
  changes its venue or date, old bookings will show the new details. Only the *price* is
  snapshotted, because that is all the brief requires.

### 6.2 Ticket availability

- **One source of truth:** `events.seats_available`. It is never computed from bookings at request
  time, so reads are cheap and the "is it sold out?" check is a single column.
- **It only changes through atomic SQL updates** (section 7): `- n` on booking, `+ n` on cancellation,
  `+ n` on add-seats. Application code never reads the count, changes it in JavaScript and writes it
  back, because that pattern loses updates under concurrency.
- **The database refuses a negative count** (`CHECK (seats_available >= 0)`), whatever the code does.
- **Sold out** is simply `seats_available = 0`. No extra flag is stored, so it can't drift.
- **Risk tied to Q-E5:** if `PUT /api/events/:id` could set `seats_available` directly, an admin
  submitting a form loaded a minute ago would overwrite every booking made in that minute (a lost
  update). **Recommendation:** `PUT` must not change `seats_available`. Seats change only through
  booking, cancellation and add-seats. This needs your decision under Q-E5.
- **Not stored:** total capacity (Q-D3). Without it, the database can't check that
  `seats_available + confirmed tickets = capacity`, and the UI can't show "sold X of Y".

### 6.3 Price snapshots

- The brief says the total uses "ticket price **at the time of booking**". So the booking copies the
  price instead of referencing it.
- **Proposed (DB-Q2): store `unit_price` as well as `total_price`.** The brief only requires the
  total. Storing the unit price as well:
  - makes the snapshot explicit (what was the ticket price when this was bought?),
  - lets the database check the arithmetic: `CHECK (total_price = unit_price * tickets)`,
  - costs one column.
- **The snapshot is consistent under concurrency.** The price is read *after* the event row has been
  locked by the seat decrement, in the same transaction (section 7.1). An admin's price change running
  at the same moment waits for the lock, so the booking can never use a price from before the seats
  were taken and a total from after, or the reverse.
- **Arithmetic happens in `Decimal`**, in the service, never in JavaScript `number`. Prices leave the
  API as strings such as `"499.00"` (D13).
- **Precision gap (DB-Q1):** `DECIMAL(10,2)` holds up to ₹99,999,999.99. `ticket_price` fits that
  easily, but `total_price = ticket_price × tickets` can exceed it (e.g. ₹5,00,000 × 200 tickets). The
  database would then reject the insert with an overflow error. Options are listed in DB-Q1.

### 6.4 Cancellation

- **A cancellation is a status change** from `confirmed` to `cancelled`, with `cancelled_at` set
  (if accepted). The row stays, so history is kept.
- **Once only, enforced by the update itself:** the update only matches a row whose status is still
  `confirmed`. A second attempt matches nothing (section 7.2).
- **Seats are restored exactly once:** seats are released only if the status update changed exactly
  one row, inside the same transaction.
- **Ownership** (`user_id` = the caller) and **"before the event starts"** are checked by the
  bookings service in the same transaction before the update, so a rejected cancel changes nothing.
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
`$now` comes from the application's injected clock (DB-Q9).

### 7.2 Cancellation

```sql
-- Inside one transaction, after the service has checked ownership and that the event hasn't started.
UPDATE bookings
SET    status       = 'cancelled',
       cancelled_at = $now,
       updated_at   = $now
WHERE  id = $booking_id
  AND  status = 'confirmed';
-- 1 row changed: continue. 0 rows: already cancelled, stop. Nothing else changes.

UPDATE events
SET    seats_available = seats_available + $tickets
WHERE  id = $event_id;

COMMIT;
```

Two simultaneous cancels of the same booking: the second waits on the booking's row lock, then
re-checks `status = 'confirmed'`, finds `cancelled`, changes 0 rows, and never restores seats. Seats
come back exactly once (D2).

**Small remaining window:** ownership and "event hasn't started" are read just before the update.
If an admin moved the event's start into the past in that same instant, a cancel could still go
through. This is a very unlikely race involving an admin edit, and it can't corrupt data (seats and
status stay consistent). Closing it would mean adding the start-time condition to the update via a
join. **Proposed:** accept it and document it. Flagged here so it's a choice, not an oversight.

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

### 7.5 Deadlocks

Lock order is always **booking row, then event row** (cancel) or **event row only** (book, add
seats, update, delete). No transaction takes an event lock and then waits for a booking lock held by
someone else, so the operations above are not expected to deadlock each other. (A delete's
`RESTRICT` check takes a `KEY SHARE` lock on referencing bookings, which doesn't conflict with the
lock a cancel holds on a booking.) This is reasoning about PostgreSQL's lock modes, not yet proven
by a test.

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

### 7.7 How this will be tested

- **Integration tests against the real test database**, because only a real PostgreSQL shows row
  locking: fire N booking requests in parallel at an event with fewer than N seats, then assert
  exactly the right number of bookings exist and `seats_available` is correct and never negative.
  The same for parallel cancels of one booking.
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
| Unique event code | `events_code_key` | Pre-check for a clear error, unique constraint for races |
| Tickets ≥ 1, whole number | `bookings_tickets_positive`, `integer` type | Zod validation (400) |
| Tickets ≤ seats available, seats unchanged on failure | Conditional update + `events_seats_available_non_negative` | Error message chosen after a 0-row result |
| No booking past events | `starts_at > $now` in the conditional update | Same rule, reported as a clear error |
| Booking record contents | `NOT NULL` columns, FKs, enum | Builds the record |
| Total = price at booking × tickets | Stored snapshot, `bookings_total_price_matches` (if DB-Q2) | `Decimal` arithmetic |
| Cancel: owner only | — | Service check against `user_id` |
| Cancel: before event starts | — | Service check against `starts_at` |
| Cancel: returns tickets, not twice | Conditional status update in a transaction | Releases seats only after 1 row changed |
| Event with bookings can't be deleted | `bookings_event_id_fkey` `RESTRICT` (D11) | Maps the error to 409 |

---

## 10. Open questions for this design

| # | Question | Options | Recommendation |
|---|---|---|---|
| **DB-Q1** | **Booking total can overflow `DECIMAL(10,2)`.** | (a) `total_price` as `DECIMAL(12,2)`, keep prices at `(10,2)` (b) keep `(10,2)` and reject bookings whose total wouldn't fit, with a clear error (c) cap ticket price or tickets per booking (a new business rule) | (a): smallest change, no new rule. It slightly widens D13 for totals only, so it's your call. |
| **DB-Q2** | Store `unit_price` on bookings as well as `total_price`? | (a) yes, with a CHECK that total = unit × tickets (b) total only, as the brief states | (a) |
| **DB-Q3** | Can a ticket price be ₹0 (free event)? | (a) `>= 0` (b) `> 0` | No recommendation: this is a business rule. The draft uses `>= 0` as a placeholder. |
| **DB-Q4** | Case-insensitive uniqueness for email and event code (Q-U6, Q-E4)? | (a) normalise before saving (lowercase emails, uppercase codes) with a normal unique index (b) unique index on `lower(column)`, which Prisma can't declare (raw SQL in the migration) (c) the `citext` extension (d) case-sensitive | (a) for both: simple, no extension, and the stored value is what gets compared |
| **DB-Q5** | Should bookings snapshot event details (name, venue, start time) as well as price? | (a) no, show live event details (brief only asks for price) (b) yes, copy them at booking time | (a), to stay within the brief. Worth being ready to explain the gap. |
| **DB-Q6** | Enforce categories with a PostgreSQL enum or a CHECK constraint on text? | (a) Prisma enum → PostgreSQL enum: typed in TypeScript, easy to add values (b) `text` + CHECK: easier to remove values, but no generated TypeScript type | (a) |
| **DB-Q7** | Enum values lowercase (`confirmed`, `concert`) in DB and API? | (a) lowercase everywhere, matching the brief (b) uppercase in the DB (`CONFIRMED`), mapped to lowercase in the API | (a): no mapping code |
| **DB-Q8** | Who generates UUIDs? | (a) Prisma (`@default(uuid())`), in the application (b) PostgreSQL (`gen_random_uuid()`) | (a): the default Prisma way, works for the seed script and tests alike |
| **DB-Q9** | Which clock is "now"? | (a) the application's injected clock, passed into queries as `$now` and used for `booked_at` / `cancelled_at` (b) the database's `now()` | (a): one clock for everything, and unit tests can fix the time (architecture §10.5) |
| **DB-Q10** | Accept the small cancel-vs-reschedule race (7.2)? | (a) accept and document (b) put the start-time check into the update | (a) |
| **Q-D4** | Keep `cancelled_at`? | yes / no | Yes (audit trail, one nullable column) |
| **Q-D3** | Store total capacity on events? | yes / no | Your call. Needed only for "sold X of Y" or an integrity check. |
| **Q-D5** | Does registration collect a name? | yes / no | Your call. Decides whether `users.name` exists. |
| **Q-E5** | Can `PUT` change `seats_available`? | yes / no | **No** (lost-update risk, 6.2) |
| **Q-B3** | Can a user book the same event more than once? | yes / no | Your call. Allowed by this schema. Forbidding it would need a partial unique index. |
