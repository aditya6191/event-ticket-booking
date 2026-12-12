# Slice 2 scenarios: database schema

| | |
|---|---|
| **Status** | Deadline mode (2026-12-13): the schema itself is approved (D36); these tests prove the migration matches it |
| **Goal** | The Prisma schema and first migration, with every constraint from [database design §4](../database-design.md) |

## Scenarios (IT-17, integration, real PostgreSQL)

Each test writes rows with raw SQL, bypassing the application, so it proves the database itself
enforces the rule.

| # | Write | Expect |
|---|---|---|
| S2-1 | A valid user, event and booking | Accepted |
| S2-2 | A user with no role | Role defaults to `user` (D4) |
| S2-3 | Duplicate email / duplicate event code | Rejected by `users_email_key` / `events_code_key` |
| S2-4 | Ticket price `-0.01` | Rejected by `events_ticket_price_non_negative` (D17) |
| S2-5 | Seats `-1` | Rejected by `events_seats_available_non_negative` |
| S2-6 | Seats `9,007,199,254,740,991` | Stored and read back exactly as `bigint` (D28) |
| S2-7 | Booking with 0 tickets | Rejected by `bookings_tickets_positive` |
| S2-8 | Negative unit price | Rejected by `bookings_unit_price_non_negative` |
| S2-9 | Total that isn't unit × tickets | Rejected by `bookings_total_price_matches` (D15) |
| S2-10 | `cancelled` without `cancelled_at`, or `confirmed` with it | Rejected by `bookings_cancelled_at_matches_status` |
| S2-11 | Booking for a missing user or event | Rejected by the foreign keys |
| S2-12 | Delete an event that has only a cancelled booking | Rejected by `bookings_event_id_fkey` (D11, IT-7 at the database level) |
| S2-13 | Unknown category `opera` | Rejected by the `event_category` enum (D24) |

## Infrastructure added

- `prisma migrate deploy` runs once before the integration tests (global setup).
- `resetDatabase()` truncates every table before each test.
- The `_test` guard from slice 1 runs before any of that.
