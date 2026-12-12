# Deployment: one service for the API and the React app

| | |
|---|---|
| **Goal** | Deploy the app on free tiers: one Render web service (Express serves the API *and* the built React app) and a Neon PostgreSQL database |
| **Why one service** | One URL and one origin, so no CORS (architecture S7) and no proxy between two hosts. `express.static` is part of Express, so no new library |
| **Status** | Proposed to aditya (2026-12-13), built on the recommended option while waiting |

## Decisions

| # | Question | Answer |
|---|---|---|
| DP-1 | How does the backend find the built frontend? | An optional `STATIC_DIR` environment variable. When it is unset (development, tests) nothing changes |
| DP-2 | Which paths go to the React app? | Any `GET` outside `/api` that isn't a file is answered with `index.html`, so React Router can handle `/bookings`, `/admin`, and so on after a reload |
| DP-3 | What about unknown API paths? | Unchanged: `/api/...` with no route stays a JSON 404 |

## Scenarios (Supertest, no database)

| # | Given `STATIC_DIR` holds `index.html` and `assets/app.js` | Expect |
|---|---|---|
| D1 | `GET /` | 200, the `index.html` content |
| D2 | `GET /assets/app.js` | 200, the file, with a JavaScript content type |
| D3 | `GET /bookings` (a client-side route) | 200, the `index.html` content |
| D4 | `GET /api/does-not-exist` | 404 JSON `NOT_FOUND`, never `index.html` |
| D5 | No `STATIC_DIR` | `GET /` is the JSON 404, as before |
| D6 | Config with `STATIC_DIR` set / unset | `staticDir` is that path / `undefined` |
