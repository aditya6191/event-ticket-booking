# Slice 6 scenarios: frontend

| | |
|---|---|
| **Status** | Deadline mode (2026-12-13): written on the defaults sent to aditya; any can be overridden |
| **Goal** | The React app from the brief: auth pages, upcoming events with search, booking, My Bookings, admin screens |

## Decisions

| # | Question | Answer |
|---|---|---|
| Q-U4 | Token storage | `localStorage`, with the user returned by login. Logout clears it. A 401 from the API logs the user out. |
| S7 | CORS | None needed: Vite's dev server and preview proxy `/api` to the backend. |
| | Server errors | The API's `error.message` is shown as is; per-field `details` appear next to their inputs. |
| | Money and dates | Shown with `Intl` in `en-IN` (₹1,500.00) and the browser's time zone. Admin date inputs are local times, sent with the browser's offset. |
| | Mocking | Component tests mock the app's own `api/` module with `vi.mock`; no mocking library (development workflow §3.4). |

## Rules (unit)

| # | Given | Expect |
|---|---|---|
| F1 | Event with seats, starting later | Book enabled |
| F2 | Sold out (0 seats) | Book disabled, labelled "Sold out" |
| F3 | Started (`startsAt <= now`) | Book disabled, labelled "Started" |
| F4 | Confirmed booking for an event that hasn't started | Cancel shown |
| F5 | Cancelled booking, or event started | No Cancel |
| F6 | Ticket input empty, 0, 1.5, or above seats left | Inline error; nothing is sent |
| F22 | Password of 7 characters, 72 bytes (36 × "é"), or 73 bytes | Same rules as the server: too short / accepted / too long |

## API client (unit)

| # | Given | Expect |
|---|---|---|
| F7 | Logged in | Requests carry `Authorization: Bearer <token>` |
| F8 | Error response | Throws `ApiError` with `status`, `code`, `message`, `details` |
| F9 | 204 response | Resolves with nothing |

## Components (React Testing Library, API mocked)

| # | Screen | Scenario | Expect |
|---|---|---|---|
| F10 | Login | Valid credentials | Token stored, user taken to events |
| F11 | Login | 401 from the API | "Invalid email or password." shown |
| F12 | Register | Server field errors | Shown next to the fields |
| F13 | Events | Loaded | One card per event with name, venue, date, ₹ price, seats left; sold-out and started cards have Book disabled |
| F14 | Events | Search form submitted | API called with only the filled filters |
| F15 | Booking dialog | Valid count | `book(eventId, n)` called; success message; list refreshed |
| F16 | Booking dialog | API says not enough seats | The API's message shown, dialog stays open |
| F17 | My Bookings | Loaded | Each booking with event, tickets, total, status; Cancel only where allowed |
| F18 | My Bookings | Cancel clicked and confirmed | `cancel(id)` called and the row shows Cancelled |
| F19 | Navigation | Admin user | "Manage events" link shown; hidden for regular users |
| F20 | Admin | Create event form | Sends the typed values with the local offset; shows API field errors |
| F21 | Admin | Add seats, delete (with confirmation) | Calls the API; a 409 on delete shows its message |
| F23 | Register | Password over 72 bytes | Inline "too long" error; the API is not called |
