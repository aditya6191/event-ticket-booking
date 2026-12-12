# Database design: Event Ticket Booking System

| | |
|---|---|
| **Status** | **Approved** by aditya (2026-12-12), with decisions up to D29 applied. D29a (4 second lock timeout, §7.7) approved the same day. **Implemented** in `backend/prisma/` (schema, migration `20261212200514_init` with the hand-written CHECK constraints) and brought up to date with the code on 2026-12-13. |
| **Owner** | aditya |
| **Database** | PostgreSQL, accessed through Prisma, schema managed with Prisma Migrate |
| **Related** | [Architecture](architecture.md) (decision log D1 to D39), [ADR 0001](adr/0001-modular-monolith.md) |

Decisions carry their number from the architecture doc's decision log. The questions raised while
designing were numbered **DB-Q1** onwards; all are answered (section 12). Where the implementation
differs from what was first written here, the text says so.

---

## 1. Requirements that shape the schema

From the assessment brief, plus decisions already taken:

| Requirement | Source | Where it lands |
|---|---|---|
| Event has unique ID, event code, name, venue, category, date and time, ticket price, seats available | Brief | `events` |
| No two events share an event code | Brief | `UNIQUE (code)` |
| Category from a predefined set: concert, conference, sports, theatre | D10, D12 | `event_category` enum |
| Tickets per booking: whole number ≥ 1, ≤ seats available, seats unchanged on failure | Brief | `CHECK (tickets >= 1)`, validation under the event lock (section 7) |
| No overbooking under concurrent requests | D1, D21 | Event row lock, conditional update, `CHECK (seats_available >= 0)` |
| Booking stores user, event, tickets, total price at time of booking, booking time, status | Brief | `bookings` |
| Status is confirmed or cancelled | Brief | `booking_status` enum |
| Cancel once only, seats restored once only, never after the event starts | Brief, D2, D21 | Event row lock, fresh time after the lock, conditional status update (section 7) |
| Any booking (cancelled too) blocks event deletion, enforced by the database | D3, D11 | `bookings.event_id` FK `ON DELETE RESTRICT` |
| Admins only from a seed script | D4 | `users.role` defaults to `user` |
| Money as `DECIMAL(10,2)`, INR, decimal strings in the API | D9, D13 | `ticket_price`, `unit_price` |
| Booking totals as `DECIMAL(12,2)` | D14 | `total_price` |
| Unit price stored, total checked by the database | D15 | `unit_price`, `bookings_total_price_matches` |
| Inventory changes only through booking, cancellation and add-seats | D16 | No other code path writes `seats_available` |
| Free events allowed | D17 | `CHECK (ticket_price >= 0)` |
| Emails trimmed + lowercase, event codes trimmed + uppercase, both unique | D18, D22 | Normalised in the service, `UNIQUE` constraints |
| `cancelled_at`, Prisma-generated UUIDs, injected application clock | D19 | `bookings.cancelled_at`, `@default(uuid())`, `$now` parameter |
| No total capacity, no event-detail snapshots, repeat bookings allowed | D20 | No extra columns, no unique index on `(user_id, event_id)` |
| Total too large for `DECIMAL(12,2)`: clear 422, seats unchanged | D23 | Service check under the lock, before any write |
| PostgreSQL enums, lowercase values | D24 | `user_role`, `event_category`, `booking_status` |
| Registration collects a name | D26 | `users.name NOT NULL` |
| At exactly `starts_at` the event has started | D27 | Booking and cancel allowed only while `now < starts_at` |
| Seats as `bigint`, safe API range, overflow rejected without touching inventory | D28 | `events.seats_available bigint`, §7.5 |
| 5 second transaction timeout, 503, distinct from business errors | D29 | §7.7 |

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
  lookup table (D24).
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
        text email UK "unique, trimmed and lowercase"
        text password_hash "bcrypt hash, never returned by API"
        text name "required"
        user_role role "user or admin, default user"
        timestamptz created_at
        timestamptz updated_at
    }

    events {
        uuid id PK
        text code UK "unique, trimmed and uppercase"
        text name
        text venue
        event_category category "concert, conference, sports, theatre"
        timestamptz starts_at "date and time, UTC"
        decimal ticket_price "DECIMAL(10,2), INR, CHECK >= 0"
        bigint seats_available "CHECK >= 0"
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
| `event_category` | `concert`, `conference`, `sports`, `theatre` | D12. Adding a value later is one migration (`ALTER TYPE ... ADD VALUE`). Removing one is harder. |
| `booking_status` | `confirmed`, `cancelled` | Wording from the brief. A booking is created `confirmed`. The only change allowed is `confirmed` → `cancelled`. |

**Decided (D24):** PostgreSQL enums, with lowercase values in the database and the API, matching
the brief's own wording ("confirmed or cancelled", "concert"). Prisma allows lowercase enum values.

### 4.2 `users`

| Column | Type | Null | Default | Constraints | Notes |
|---|---|---|---|---|---|
| `id` | `uuid` | No | Prisma `uuid()` (D19) | **PK** `users_pkey` | Generated in the application. |
| `email` | `text` | No | | **UNIQUE** `users_email_key` | Trimmed and lowercased in the service before saving and before lookup at login (D18, D22), so `Alice@x.com` and `alice@x.com` are the same account. Format checked by Zod, not the DB. |
| `password_hash` | `text` | No | | | bcrypt output (60 characters). The plain password is never stored. Never selected into API responses. |
| `name` | `text` | No | | | Collected at registration (D26). Trimmed, non-empty (checked by Zod). |
| `role` | `user_role` | No | `'user'` | | Only the seed script writes `admin` (D4). |
| `created_at` | `timestamptz` | No | `now()` | | |
| `updated_at` | `timestamptz` | No | `now()` | | Maintained by Prisma `@updatedAt`. |

### 4.3 `events`

| Column | Type | Null | Default | Constraints | Notes |
|---|---|---|---|---|---|
| `id` | `uuid` | No | Prisma `uuid()` (D19) | **PK** `events_pkey` | The brief's "unique ID". Used in URLs (`/api/events/:id`). |
| `code` | `text` | No | | **UNIQUE** `events_code_key` | The brief's "event code". Trimmed and uppercased in the service before saving and before the duplicate check, on create and update (D18, D22). |
| `name` | `text` | No | | | Searchable (partial, case-insensitive, wildcards escaped: Q-E2). |
| `venue` | `text` | No | | | Searchable. |
| `category` | `event_category` | No | | enum | D12. |
| `starts_at` | `timestamptz` | No | | | The brief's "date and time". Stored as an absolute instant (UTC). "Has started" means `now >= starts_at`, so at exactly `starts_at` it has started (D27). |
| `ticket_price` | `DECIMAL(10,2)` | No | | **CHECK** `events_ticket_price_non_negative` (`>= 0`, D17) | Current price in INR. ₹0 allowed (free events). Changing it never affects existing bookings. Max ₹99,999,999.99. |
| `seats_available` | `bigint` (D28) | No | | **CHECK** `events_seats_available_non_negative` (`>= 0`) | Remaining tickets. JavaScript `bigint` in the domain, JSON number in the API (safe range, §7.5). Written only by booking, cancellation and add-seats, always with atomic updates (D16, section 7). Never by `PUT /api/events/:id`. |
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
| `bookings_pkey` | `bookings(id)` | PK (automatic) | Cancel |
| `bookings_user_id_booked_at_idx` | `bookings(user_id, booked_at DESC)` | B-tree | `GET /api/bookings/me`, newest first (Q-B6) |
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
- **Category.** No `(category, starts_at)` index for now (D25). `starts_at` narrows category
  searches first. It can be added later if a measured query needs it.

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
- **It only changes under the event row lock** (section 7): `- n` on booking, `+ n` on
  cancellation, `+ n` on add-seats, always as relative SQL updates (`seats_available - n`), never by
  writing back a number computed in JavaScript.
- **It is a `bigint`, and the API keeps it within JavaScript's safe integer range** (section 7.5, D28).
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
- **The snapshot is consistent under concurrency.** The price is read from the locked event row, in
  the same transaction that writes the booking (section 7.2). An admin's price change running at the
  same moment waits for the lock.
- **Arithmetic is exact, never in JavaScript `number`.** As built, the repository turns `DECIMAL`
  values into decimal strings and `shared/money.ts` computes the total in integer paise (`bigint`).
  Prices leave the API as strings such as `"499.00"` (D13).
- **Precision (D14):** prices are `DECIMAL(10,2)` (up to ₹99,999,999.99), totals are
  `DECIMAL(12,2)` (up to ₹9,999,999,999.99), so a large booking doesn't overflow. A total can still
  exceed that in theory (a ₹9.99 crore ticket × 101 tickets). **Decided (D23):** the service checks
  this under the lock, before writing anything, and returns a clear **422**. Seats are unchanged.

### 6.4 Cancellation

- **A cancellation is a status change** from `confirmed` to `cancelled`, with `cancelled_at` set from
  the injected clock (D19). The row stays, so history is kept.
- **Ownership** is checked twice: by the service before the transaction (`user_id` never changes, so
  that read can't go stale), and again by the `user_id` condition in the cancel `UPDATE`.
- **"Before the event starts" is checked after taking the event lock, against a fresh `now`** (D21),
  so a cancellation can't succeed for an event that started, or was moved into the past, while the
  request was waiting (§7.3).
- **Once only:** the status is re-read under the event lock, and the `UPDATE` only matches a
  `confirmed` row. A second attempt is rejected and restores nothing.
- **Any rejected cancel changes nothing**, because the whole transaction rolls back.
- **Cancelled bookings still block event deletion** (D11), because they're still rows that reference
  the event.

---

## 7. Concurrency: how the schema prevents overbooking

### 7.1 The pattern: lock the event, then read the clock, then validate, then write (D21)

Every booking and cancellation runs as one short transaction at PostgreSQL's default
**Read Committed** isolation level, in this order:

1. **Lock the event row** with `SELECT ... FOR UPDATE`.
2. **Read a fresh `now` from the injected clock**, *after* the lock is held.
3. **Validate** in the service, against the locked row and that fresh `now`.
4. **Write** with conditional updates, which double as a safety net.
5. **Commit**, which releases the lock.

**Why the lock comes before the clock (aditya's point, 2026-12-12).** If `now` were captured before
waiting for the lock, a transaction could wait while the event starts and then validate against a
time that is already out of date. PostgreSQL's own `now()` has the same problem, because it returns
the *transaction's start time*, not the current time. Both were reproduced on a scratch database
(7.8): a cancel with its time taken before the lock, or from `now()`, committed after the event had
started. With the time read after the lock, the same cancel was rejected.

**What this guarantees.** While the lock is held, nobody else can change the event (its start time,
price or seats), so the validation result can't go stale before commit. The only gap left is the
few milliseconds between reading the clock and committing, which no design can remove. aditya
confirmed this is acceptable: the guarantee is that **validation happens after the lock is
acquired**, not that the commit timestamp is exact.

**Why `SELECT ... FOR UPDATE` replaces the earlier "conditional update first" design.** The earlier
design took the lock with the conditional `UPDATE` itself, but that statement needs `now` as a
parameter *before* it runs, so the time would always be captured before the lock. Locking with a
separate read first is the only way to read the clock after the lock. Prisma has no `FOR UPDATE`
in its query API, so this one statement is parameterised raw SQL (7.6).

**Keeping transactions short.** Only database statements run inside the transaction: no password
hashing, no network calls, no logging I/O. Input validation (Zod) runs *before* the transaction, so
invalid requests never take a lock.

### 7.2 Booking

```sql
-- Before the transaction: Zod has checked tickets is an integer, 1 <= tickets <= 2,147,483,647 (D28),
-- and the event id is a UUID.

BEGIN;

-- 1. Lock the event row. 0 rows: 404, event not found.
SELECT id, starts_at, ticket_price, seats_available
FROM   events
WHERE  id = $event_id::uuid
FOR UPDATE;

-- 2. now := clock.now()            (application, after the lock)
-- 3. Service validates, in this order:
--      now >= starts_at                          -> reject: event has started (D27)
--      tickets > seats_available                 -> reject: not enough seats
--      ticket_price * tickets > 9,999,999,999.99 -> reject: 422, total too large (D23)
--    Any rejection: ROLLBACK. Nothing was written, so seats are unchanged.

-- 4. Take the seats. The WHERE condition can't fail under the lock; it is a safety net.
UPDATE events
SET    seats_available = seats_available - $tickets
WHERE  id = $event_id::uuid AND seats_available >= $tickets;
-- Prisma: events.updateMany({ where: { id, seatsAvailable: { gte: tickets } },
--                            data: { seatsAvailable: { decrement: tickets } } })  -> expect count 1

-- 5. Record the booking with the price snapshot read under the lock.
INSERT INTO bookings (id, user_id, event_id, tickets, unit_price, total_price, status, booked_at)
VALUES ($id, $user_id, $event_id, $tickets, $ticket_price, $ticket_price * $tickets, 'confirmed', $now);

COMMIT;
```

- **Overbooking is impossible:** two bookings for the same event run one after the other, and the
  second validates against the seats the first left behind (D1).
- **The price snapshot is consistent:** `ticket_price` was read under the lock, so an admin's price
  change can't land between reading the price and writing the booking.
- **Defence in depth:** the conditional `UPDATE` and `CHECK (seats_available >= 0)` still refuse to
  oversell if a future change ever skipped the lock or the validation.

### 7.3 Cancellation

```sql
-- Before the transaction: load the booking by id (no lock).
--   Not found              -> 404
--   user_id != caller      -> reject, not the owner (403: Q-A2 in the architecture doc)
-- user_id, event_id and tickets never change, so this read can't go stale.

BEGIN;

-- 1. Lock the event row first (same order as every other write path).
SELECT id, starts_at FROM events WHERE id = $event_id::uuid FOR UPDATE;

-- 2. Re-read the booking's status. Every write to a booking's status happens while holding its
--    event's lock, so this read is current.
SELECT status FROM bookings WHERE id = $booking_id::uuid;

-- 3. now := clock.now()            (application, after the lock)
-- 4. Service validates:
--      status = 'cancelled'      -> reject: already cancelled
--      now >= starts_at          -> reject: event has started (D27)
--    Any rejection: ROLLBACK.

-- 5. Cancel. The conditions can't fail under the lock; they are a safety net, and the user_id
--    condition repeats the ownership check inside the transaction.
UPDATE bookings
SET    status = 'cancelled', cancelled_at = $now
WHERE  id = $booking_id::uuid AND status = 'confirmed' AND user_id = $caller_id::uuid;
-- expect count 1

-- 6. Return the seats.
UPDATE events SET seats_available = seats_available + $tickets WHERE id = $event_id::uuid;

COMMIT;
```

| Race | What happens |
|---|---|
| Admin reschedules into the past while the cancel waits for the lock | The cancel gets the lock after the reschedule commits, reads the new start time and a fresh `now`, and is rejected. |
| The event's start time passes while the cancel waits for the lock | The fresh `now` is read after the wait, so the cancel is rejected (verified in 7.8). |
| Two cancels of the same booking | The second waits on the event lock, then re-reads the status, sees `cancelled` and is rejected. Seats come back once (D2). |
| Cancel vs event delete | The delete waits for the lock, then still fails on `RESTRICT`, because the cancelled booking still references the event (D11). |

### 7.4 Add seats

```sql
BEGIN;
SELECT id, seats_available FROM events WHERE id = $event_id::uuid FOR UPDATE;   -- 0 rows: 404
-- Service: seats_available + $seats > 9,007,199,254,740,991 -> reject with 422 (D28)
UPDATE events SET seats_available = seats_available + $seats WHERE id = $event_id::uuid;
COMMIT;
```

The check uses only the event's own row, so `events` needs nothing from `bookings` (D28).

### 7.5 Seat counts: `bigint`, safe API range and overflow (D28)

**Decision:** `events.seats_available` is a PostgreSQL **`bigint`** (maximum
9,223,372,036,854,775,807) instead of `integer`. `bookings.tickets` stays `integer`. This keeps
the modules independent: nothing has to count confirmed tickets across the `events`/`bookings`
boundary to prevent overflow.

**Safe range for API values.** JavaScript numbers are exact only up to `Number.MAX_SAFE_INTEGER`
(9,007,199,254,740,991, about 9 × 10^15). Every seat or ticket count the API accepts or returns stays
within that range:

| Value | Direction | Allowed range | Enforced by |
|---|---|---|---|
| `tickets` (book) | in | integer, 1 to 2,147,483,647 | Zod (400) |
| `seatsAvailable` (create event) | in | integer, 0 to 2,147,483,647 | Zod (400) |
| `seats` (add seats) | in | integer, 1 to 2,147,483,647 | Zod (400) |
| `seatsAvailable` after add-seats | stored | at most 9,007,199,254,740,991 | Service check under the lock (422) |
| `seatsAvailable` | out | JSON number, 0 to 9,007,199,254,740,991 | Response mapper (see below) |

Inputs are capped at the `integer` range on purpose. A JSON number larger than
`Number.MAX_SAFE_INTEGER` is already rounded by `JSON.parse` before Zod sees it, so a cap well below
that guarantees every accepted input is exactly what the client sent.

**Handling overflow without touching inventory.**

- **Add seats:** under the event lock, the service rejects the request with **422** if the result
  would exceed `Number.MAX_SAFE_INTEGER`. Nothing has been written yet, so the transaction rolls back
  and seats are unchanged (IT-10).
- **Book:** only decreases the count, so it can't overflow.
- **Cancel:** restores at most the booking's tickets (2,147,483,647 or fewer). Seats can then end
  slightly above the safe range only if an event already sits within one booking of
  `Number.MAX_SAFE_INTEGER`, which takes over four million maximum-size add-seats requests. Even then
  the database is correct (`bigint` has huge headroom). The response mapper refuses to send an unsafe
  number and returns a logged 500 instead of a wrong value. This edge case is accepted and documented,
  not designed around.
- **Database safety net:** if `bigint` itself ever overflowed, PostgreSQL raises SQLSTATE `22003`
  and the transaction rolls back, so inventory can't be corrupted.

**`BigInt` in Prisma and JavaScript.**

- Prisma maps `BigInt` columns to JavaScript **`bigint`** values, both in normal queries and in
  `$queryRaw` results (verified with Prisma 7.10.1, see 7.8b; a repository test will pin it).
- **`JSON.stringify` throws on `bigint`.** The app does **not** patch `BigInt.prototype.toJSON`
  globally. That hack hides the conversion and silently applies everywhere. Instead, each module's
  response mapper converts explicitly with a small shared `toSafeNumber(value: bigint): number`
  helper, which throws if the value is outside the safe range.
- **Inside the domain, seats stay `bigint`.** Comparisons and arithmetic use `bigint`
  (`event.seatsAvailable >= BigInt(tickets)`). TypeScript rejects mixing `bigint` and `number`, so a
  missing conversion is a compile error, not a runtime bug.
- **Prisma writes:** `decrement` and `increment` take `BigInt(tickets)` or `BigInt(seats)`.

### 7.6 Raw SQL with Prisma (parameterised), and `updated_at`

**Raw SQL is used only for the locking reads** (`SELECT ... FOR UPDATE`) and the inventory sum,
because Prisma's query API has no row-locking option. Everything that *writes* goes through the
normal Prisma client.

Rules for every raw query:

- **Only Prisma's tagged-template form**, `tx.$queryRaw\`... WHERE id = ${eventId}::uuid FOR UPDATE\``.
  Values in `${}` are sent as bind parameters, never pasted into the SQL text, so they can't inject SQL.
- **Never `$queryRawUnsafe` / `$executeRawUnsafe`**, and never `Prisma.raw()` or string
  concatenation with request data.
- **Run inside the interactive transaction** (`tx`, not the global client), or the lock is released
  immediately.
- **Use database names** (`events`, `seats_available`), because raw SQL bypasses Prisma's `@map`.
- **UUID parameters work without a cast** with Prisma 7's `pg` adapter (verified, 7.8b). The SQL
  examples above show `::uuid` for clarity; either form is fine.
- **Map results in the repository** into the same domain types the rest of the code uses (decimal
  strings for money, `Date` for timestamps, `bigint` for seats). Verified: raw queries return `uuid` as
  `string`, `bigint` as `bigint` and `timestamptz` as `Date` (7.8b).

**`updated_at`.** Prisma's `@updatedAt` is filled in by the Prisma client on its own `update` and
`updateMany` calls. Raw SQL bypasses it. Because raw SQL here only *reads*, every write still goes
through the Prisma client, so `updated_at` stays maintained. If a raw `UPDATE` is ever added, it must
set `updated_at` explicitly. An integration test checks that booking, cancelling and add-seats change
`events.updated_at` and `bookings.updated_at`.

**Business time vs. technical time.** `booked_at`, `cancelled_at` and every "has the event started?"
check use the **injected clock** (D19). `created_at` and `updated_at` are technical metadata, set by
the database default and by Prisma. They are never used in business rules, so they don't need the
injected clock.

### 7.7 Lock order, deadlocks and timeouts

Every write path that touches an event takes the **event row lock first**:

| Operation | Locks, in order |
|---|---|
| Book | event row (`FOR UPDATE`), then inserts a new booking |
| Cancel | event row (`FOR UPDATE`), then the booking row (`UPDATE`) |
| Add seats | event row (`FOR UPDATE`) |
| Update event (`PUT`) | event row (`UPDATE`) |
| Delete event | event row (`DELETE`), then a `KEY SHARE` check on referencing bookings for `RESTRICT` |

No transaction holds a booking lock while waiting for an event lock, so these operations aren't
expected to deadlock each other. Operations on *different* events never wait on each other.

**Locking implications.** All writes to one event, from any user, run one at a time. That is the
point: it is what makes the checks reliable. The cost is small because each transaction is a few
short statements.

**Transaction timeout (D29).** Every interactive transaction is started with an explicit
`timeout: 5000` (5 seconds, Prisma's default, written out so it's visible in the code). If the
transaction hasn't finished by then, Prisma rolls it back. Nothing is committed, so inventory and
bookings are unchanged. The API returns **503 Service Unavailable** with error code `SERVICE_BUSY`
so clients know to try again. (A `Retry-After` header was suggested here but not implemented; see
architecture §13.) Failing to get a connection
within `maxWait` (Prisma's default of 2 seconds) is treated the same way.

**Design issue found and fixed (2026-12-12, D29a approved).** Testing Prisma 7.10.1
showed that the transaction `timeout` **does not interrupt a query that is waiting for a lock**. With
a 500 ms timeout and another transaction holding the event lock for 4 seconds, the waiting request
only failed after about 3.9 seconds, when the lock was released and Prisma then refused to commit
(`P2028`, "A commit cannot be executed on an expired transaction"). Data stayed correct (nothing
committed), but the request was held for as long as the lock holder took, not 5 seconds. A stuck
lock holder would hold requests indefinitely.

**Fix:** the transaction helper starts every transaction with
`SET LOCAL lock_timeout = '4s'`, a fixed SQL string with no user input. PostgreSQL then cancels a lock
wait after 4 seconds with SQLSTATE `55P03` (`lock_not_available`), which Prisma reports as `P2010`.
The helper maps that to the same `ServiceBusyError` and 503. Verified: with
`lock_timeout = '400ms'`, the waiting request failed after about 430 ms with `55P03`. 4 seconds sits
below the 5 second transaction timeout, so the lock wait is what fails first. `SET LOCAL` only lasts
for that transaction, so it never leaks to other requests sharing the connection.

**Guarantees (aditya, 2026-12-12):** whichever limit fires, the transaction is rolled back, no
partial change survives (seats and bookings are exactly as before), and the client gets 503
`SERVICE_BUSY`. IT-19 tests both.

**Timeouts are kept separate from business-rule failures:**

| Failure | Raised by | Type in the code | HTTP |
|---|---|---|---|
| Event started, not enough seats, already cancelled, total too large, seat limit | The service, after validating under the lock | `AppError` subclasses (`BusinessRuleError`, `NotFoundError`, `ForbiddenError`) | 4xx (404, 403, 422) |
| Transaction timed out or couldn't start | Prisma (`P2028`, transaction API error) | Translated by the shared transaction helper into `ServiceBusyError` | 503 |
| Waited too long for a lock (D29a) | PostgreSQL (`55P03`, reported by Prisma as `P2010`) | Also `ServiceBusyError` | 503 |
| Anything else | | Unknown | 500, logged |

The error middleware checks `AppError` first, then `ServiceBusyError`, then falls back to
500. A business error thrown inside the transaction rolls it back and reaches the middleware
unchanged, so it can never be reported as a timeout, and a timeout can never look like a business
rule failure. IT-19 checks both directions.

### 7.8 Verification before implementation (scratch PostgreSQL 16)

Checked outside the repo, with plain SQL and concurrent `psql` sessions using `pg_sleep` to force
overlap. `clock_timestamp()` stood in for the injected clock. This is not the project's test suite,
but it backs the claims above.

| Scenario | Result |
|---|---|
| Two concurrent bookings of 2 tickets with 2 seats left | One succeeded, one rejected; seats = 0 |
| Reschedule into the past commits while a cancel waits | Cancel rejected; seats and status unchanged |
| Cancel holds the lock, reschedule arrives | Reschedule waited, then applied after the cancel committed |
| Two concurrent cancels of one booking | One succeeded, one rejected; seats restored once |
| Delete event during a cancel | Delete failed on `bookings_event_id_fkey` after the cancel committed |
| Start-time check as an `EXISTS` subquery (no lock) | **Unsafe:** cancel committed for an event already moved into the past |
| **Event starts while a cancel waits for the lock; time read after the lock** | **Cancel rejected** |
| Same, with the time captured before waiting for the lock | **Unsafe:** cancel committed after the event started |
| Same, with PostgreSQL `now()` (transaction start time) | **Unsafe:** cancel committed after the event started |
| CHECK constraints | Wrong total, `cancelled` without `cancelled_at`, negative seats: all rejected. ₹199,999,999.98 fits in `DECIMAL(12,2)` |
| Overflow | `integer` past 2,147,483,647 and a total past `DECIMAL(12,2)` both raise SQLSTATE `22003` (seats have since moved to `bigint`, D28) |
| `ON DELETE RESTRICT` with only a cancelled booking | Delete rejected |

### 7.8b Prisma 7.10.1 behaviour checked on Node 26 (scratch project)

A throwaway project outside the repo, with Prisma 7.10.1, `@prisma/adapter-pg`, Node 26.15.0 and
the scratch PostgreSQL 16 database:

| Check | Result |
|---|---|
| `BigInt` column returned by a normal query and by `$queryRaw` | JavaScript `bigint` in both (a value above `Number.MAX_SAFE_INTEGER` kept exactly) |
| `JSON.stringify` on a row with a `bigint` | Throws `TypeError`, confirming the explicit conversion is needed |
| `updateMany` with `decrement` | Changed `updated_at` (`@updatedAt` applies to `updateMany`) |
| `$queryRaw` result types | `uuid` → `string`, `timestamptz` → `Date` |
| UUID parameter without `::uuid` | Works |
| Business error thrown inside `$transaction` | Reaches the caller as the same error class |
| Transaction exceeding its `timeout` | `P2028` at commit; nothing committed |
| Transaction `timeout` while waiting on a lock | **Not interrupted:** waited until the lock was released (design issue, D29a) |
| `SET LOCAL lock_timeout` | Lock wait cancelled on time with `55P03` (`P2010`) |

### 7.9 Mapping database errors to API errors

The repository layer translates Prisma errors using the **constraint name** or SQLSTATE, so the
mapping is precise and doesn't rely on parsing messages:

| Database error | Prisma code | Constraint / SQLSTATE | API response |
|---|---|---|---|
| Unique violation | `P2002` | `events_code_key` | 409, duplicate event code |
| Unique violation | `P2002` | `users_email_key` | 409, email already registered |
| Foreign key violation on delete | `P2003` | `bookings_event_id_fkey` | 409, event has bookings (D11) |
| Transaction timed out or couldn't start | `P2028` | | 503 `SERVICE_BUSY` (D29) |
| Lock wait cancelled by `lock_timeout` | `P2010` | `55P03` | 503 `SERVICE_BUSY` (D29a) |
| CHECK violation or overflow | raw database error | `*_non_negative`, `*_positive`, `*_matches`, `22003` | 500 and logged. Validation should have prevented it, so this means a bug. |

`P2028` and `P2010`/`55P03` were observed with Prisma 7.10.1 (7.8b). `P2002` and `P2003` are taken
from Prisma's documentation and haven't been tested yet. Repository integration tests will pin all of
them.

---

## 8. Timestamps and time zones

- **Every timestamp column is `timestamptz`**, declared as `@db.Timestamptz(3)` in Prisma. Prisma's
  default `DateTime` maps to `timestamp(3)` *without* time zone, which would store wall-clock times
  with no zone and make "has it started?" depend on server settings.
- **`timestamptz` stores an absolute instant.** Comparisons such as `starts_at > now` don't depend
  on the database session's time zone or the Node process's `TZ`.
- **Millisecond precision everywhere:** `timestamptz(3)` matches JavaScript `Date`, so a value
  written and read back compares equal.
- **The API speaks ISO 8601 with an offset.** Responses use UTC (`2026-12-25T13:30:00.000Z`).
  Requests that create or update an event must include an offset (`Z` or `+05:30`). Zod rejects
  a time without one, because `2026-12-25T19:00` alone is ambiguous.
- **The frontend converts for display.** It shows times in the browser's local zone (IST for most
  users) and converts the admin form's local date and time to an instant with an offset before
  sending it.
- **The boundary is exact (D27):** an event has started when `now >= starts_at`. At exactly
  `starts_at`, booking and cancellation are both rejected.

---

## 9. Conventions

- **Table and column names are `snake_case` in PostgreSQL** (`seats_available`), mapped to
  `camelCase` in Prisma and TypeScript (`seatsAvailable`) with `@map` and `@@map`. Tables are plural.
- **IDs are native `uuid` columns** (`@db.Uuid`) generated by Prisma (`@default(uuid())`, D19).
- **Money is `@db.Decimal(10, 2)`**, except `bookings.total_price`, which is `@db.Decimal(12, 2)` (D13, D14).
- **Enums are PostgreSQL enums with lowercase values** (D24).
- **`bigint` columns are `BigInt` in Prisma** and `bigint` in TypeScript, converted to JSON numbers only by `toSafeNumber` in response mappers (D28). No global `BigInt.prototype.toJSON` patch.
- **Constraint names are explicit** and follow `table_column_kind`, so error mapping (7.9) can use them.
- **CHECK constraints** are added by editing the SQL of the Prisma Migrate migration, because
  Prisma's schema language can't declare them. A test proves each one exists.
- **Normalisation happens in the service layer (D22)**, through one shared function per field, used
  on every path that writes or looks up the value:

| Field | Rule | Used in |
|---|---|---|
| Email | trim, then lowercase | register (before the duplicate check and insert), login (before lookup) |
| Event code | trim, then uppercase | create event, update event (before the duplicate check and write) |

---

## 10. Requirement → schema traceability

| Business rule | Enforced by the database | Enforced by the service |
|---|---|---|
| Unique event code | `events_code_key` | Normalises (D22), maps the unique violation to 409 |
| Unique email | `users_email_key` | Normalises (D22), maps the unique violation to 409 |
| Inventory changes only via book, cancel, add-seats | — | Update schema and repository don't accept `seats_available` (D16) |
| Tickets ≥ 1, whole number | `bookings_tickets_positive`, `integer` type | Zod validation (400) |
| Tickets ≤ seats available, seats unchanged on failure | Conditional update + `events_seats_available_non_negative` | Validates under the event lock |
| No booking once the event has started | — | `now >= starts_at` under the event lock, with a fresh `now` (D21, D27) |
| Total too large | `DECIMAL(12,2)` overflow (`22003`) | Rejects first with 422, seats unchanged (D23) |
| Booking record contents | `NOT NULL` columns, FKs, enums | Builds the record |
| Total = price at booking × tickets | `bookings_total_price_matches` (D15) | Exact paise arithmetic on the locked price (`shared/money.ts`) |
| Cancel: owner only | `user_id` condition in the cancel `UPDATE` | Checks `user_id` before the transaction |
| Cancel: before the event starts | — | `now >= starts_at` under the event lock, with a fresh `now` (D21, D27) |
| Cancel: returns tickets, not twice | Conditional status update | Re-reads status under the event lock |
| Seat counts stay in the safe range | `bigint` column, `22003` as a last resort | Zod input bounds, add-seats limit under the lock, `toSafeNumber` on output (D28) |
| Event with bookings can't be deleted | `bookings_event_id_fkey` `RESTRICT` (D11) | Maps the error to 409 |

---

## 11. Database integration tests

These run against the real PostgreSQL test database, because only a real database shows locking,
constraints and time-zone behaviour. Concurrency tests drive two transactions at once by holding a
lock in the test and controlling the injected clock, so they're deterministic, not timing-based.

**As built:** every case below is an integration test in `backend/tests/integration/` and is named
by its id there, except IT-5 and IT-12. IT-12 is covered by the events API tests (a `+05:30` start
is read back in UTC; a time with no offset is a 400). IT-5 can no longer happen as written, because
an event can't be moved into the past (Q-E6, 422); the "event starts while the cancel waits" part is
IT-3.

| # | Scenario | Expected |
|---|---|---|
| IT-1 | N parallel bookings for an event with fewer than N seats | Exactly as many succeed as seats allow; seats end at 0 or above; booking count matches |
| IT-2 | Two parallel cancels of one booking | One succeeds, one is rejected; seats restored once |
| IT-3 | **Cancel waits for the event lock while the event starts.** The test holds the lock, the clock reads before `starts_at`, the cancel starts and blocks, the test moves the clock to `starts_at`, then releases the lock | Cancel rejected; booking still `confirmed`; seats unchanged. This test fails if the clock is read before the lock. |
| IT-4 | **Booking waits for the event lock while the event starts** (same set-up as IT-3) | Booking rejected; seats unchanged; no booking row |
| IT-5 | Admin reschedules into the past while a cancel waits | Cancel rejected |
| IT-6 | Booking or cancel at exactly `starts_at` | Rejected (D27) |
| IT-7 | Delete an event with only a cancelled booking | 409; event and booking still exist |
| IT-8 | Delete an event while a booking for it is in progress | Either the booking fails as not found, or the delete fails with 409. Never a booking for a missing event |
| IT-9 | Booking whose total exceeds `DECIMAL(12,2)` | 422; seats unchanged; no booking row |
| IT-10 | Add seats that would push `seats_available` past 9,007,199,254,740,991 (event seeded near the limit) | 422; seats unchanged |
| IT-10b | Inputs out of range: `tickets` or `seats` of 0, 2,147,483,648, 1.5, `"5"`, or 1e20 | 400; nothing changes |
| IT-10c | An event with more than 2,147,483,647 seats is listed and booked | Correct JSON number in responses; no `BigInt` serialisation error |
| IT-11 | Cancel someone else's booking | Rejected; status and seats unchanged |
| IT-12 | Event created with a `+05:30` start time | Read back as the same instant in UTC; a time with no offset is rejected |
| IT-13 | Malicious strings as ids (e.g. `'1; DROP TABLE events'`) | Rejected as invalid ids or not found; tables untouched |
| IT-14 | Book, cancel, add-seats | `updated_at` changes on the rows written |
| IT-15 | Register `"  Alice@Example.COM "`, then log in as `alice@example.com`; register `ALICE@example.com` again | Login works; the duplicate is 409 |
| IT-16 | Create event `" conf-26 "`, then create or update another event to `CONF-26` | Stored as `CONF-26`; the duplicate is 409 on both create and update |
| IT-17 | Each CHECK and FK constraint, by writing an invalid row directly | Database rejects it (proves the migration contains it) |
| IT-18 | `PUT /api/events/:id` with a `seatsAvailable` field | 400 (Q-E7: unknown field); seats unchanged |
| IT-19 | A request waits for the event lock longer than the lock timeout because the test holds the lock | 503 `SERVICE_BUSY` after about 4 s, not when the lock is released; nothing changed. A business rule failure in the same set-up (event already started) still returns its own 4xx, not 503 |

---

## 12. Open questions for this design

**None.** The last two were answered: DB-Q16 by D28 (`bigint` seats, safe API range) and DB-Q17 by
D29 (5 second timeout, 503). Earlier answers: DB-Q11 and DB-Q14 (D22), DB-Q12 (D23), DB-Q6 and DB-Q7
(D24), DB-Q15 (D25), Q-D5 (D26), Q-B2 (D27), DB-Q13 (superseded by D21).

Small defaults, now pinned by tests:

- **Name rules (D26):** required, trimmed, non-empty, maximum 100 characters in the Zod schema.
- **Lock mode:** `FOR UPDATE` rather than the weaker `FOR NO KEY UPDATE`. Both work here;
  `FOR UPDATE` is the familiar one.
- **Prisma error codes and raw-query result types:** verified (7.8b) and confirmed by the
  integration tests.
