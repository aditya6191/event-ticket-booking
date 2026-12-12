# Slice 4 scenarios: events

| | |
|---|---|
| **Status** | Deadline mode (2026-12-13): written on the defaults sent to aditya; any can be overridden |
| **Goal** | Create, list upcoming, search, update, delete and add seats |

## API-level answers (D35)

| # | Question | Answer |
|---|---|---|
| Q-E1 | "Upcoming" | `startsAt > now`, sorted by `startsAt` ascending, then code. Sold-out events are included. No pagination. |
| Q-E2 | Search | `name` and `venue`: partial, case-insensitive. `category`: exact. `from`/`to` (dates) and `minPrice`/`maxPrice`: inclusive, either end optional. All filters combined with AND. Only upcoming events. `from > to`, `minPrice > maxPrice`, unknown category or unknown parameter: 400. |
| Q-E4 | Event code | Typed by the admin. Trimmed and uppercased (D22), then 2 to 32 characters of `A-Z`, `0-9` and `-`. *(Format is a default chosen for the deadline.)* |
| Q-E6 | Past dates | Creating an event, or moving one, to `startsAt <= now`: 422 `EVENT_IN_PAST`. |
| Q-E7 | PUT | Full replacement of `code`, `name`, `venue`, `category`, `startsAt`, `ticketPrice`. Unknown fields, including `seatsAvailable`, are 400 (IT-18). |
| Q-E8 | Add seats | Integer 1 to 2,147,483,647 (D28). On an event that has started: 422 `EVENT_STARTED`. Over `Number.MAX_SAFE_INTEGER` total: 422 `SEAT_LIMIT_EXCEEDED` (IT-10). |
| | Money in and out | Decimal strings with up to 2 decimals, e.g. `"1500"` or `"1500.50"`; responses always have 2 (`"1500.50"`). 0 allowed (D17), at most `99999999.99`. |
| | `startsAt` input | ISO 8601 with an offset (`Z` or `+05:30`); a time with no offset is 400 (IT-12). |
| | Response | `{ id, code, name, venue, category, startsAt, ticketPrice, seatsAvailable }`, `seatsAvailable` a JSON number (D28). |
| | Errors | Duplicate code 409 `EVENT_CODE_TAKEN`; delete with any booking 409 `EVENT_HAS_BOOKINGS` (D11); unknown or malformed id 404 `EVENT_NOT_FOUND`. |
| | Access | All routes need a token; create, update, delete and add-seats need the admin role. |

## Service scenarios (unit, in-memory repository, fixed clock)

| # | Given | Expect |
|---|---|---|
| E1 | Create with code `" conf-26 "` | Stored as `CONF-26` |
| E2 | Create or update with a code another event has | `ConflictError EVENT_CODE_TAKEN` |
| E3 | Create or update with `startsAt` equal to or before now | `BusinessRuleError EVENT_IN_PAST` |
| E4 | Update keeps its own code | Allowed |
| E5 | Add seats to an event that has started (now = `startsAt`) | `EVENT_STARTED`, seats unchanged |
| E6 | Add seats past `Number.MAX_SAFE_INTEGER` | `SEAT_LIMIT_EXCEEDED`, seats unchanged |
| E7 | Add seats | Seats increase by exactly that many |
| E8 | Unknown id for update, delete or add seats | `NotFoundError EVENT_NOT_FOUND` |

## HTTP scenarios (Supertest, real test database)

| # | Request | Expect |
|---|---|---|
| E9 | Admin creates an event with `+05:30` start | 201, `startsAt` is the same instant in UTC, price `"1500.00"`, code uppercased (IT-12, IT-16) |
| E10 | Regular user creates / updates / deletes / adds seats | 403 |
| E11 | Invalid body: price `-1` or `1.234`, unknown category, seats `1.5` or `-1`, start with no offset, extra field | 400 with details |
| E12 | List | Only future events, soonest first, sold-out included |
| E13 | Search by each filter and by a combination | Only matching upcoming events; bounds inclusive |
| E13b | Search `name`/`venue` containing `%`, `_` or `\\` | Matched as ordinary characters, not SQL wildcards (`%` alone does not match every event) |
| E14 | Search with `minPrice > maxPrice`, `from > to`, or `category=opera` | 400 |
| E15 | PUT with `seatsAvailable` (IT-18) | 400, seats unchanged |
| E16 | PUT to another event's code (IT-16) | 409 |
| E17 | Delete without bookings / with only a cancelled booking (IT-7) | 204 / 409, both rows remain |
| E18 | Add seats near the limit (IT-10) | 422, seats unchanged |
| E19 | Seats above 2,147,483,647 in responses (IT-10c) | Correct JSON number |
| E20 | `id` of `1; DROP TABLE events` (IT-13) | 404, table untouched |
| E21 | Add seats changes `updated_at` (IT-14) | Later `updated_at` |
