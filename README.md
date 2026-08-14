# QueueSmart – Final Project (Assignment 5)

COSC 4353 Group 8

Complete QueueSmart application: vanilla HTML/CSS/JS front end (A2), Node.js + Express REST API (A3), SQLite relational database (A4), plus an administrator reporting module with CSV export and a smart best-time-to-join suggestion (A5).

## How to run

```
npm install
npm start
```

Then open http://localhost:3000 and log in with the demo accounts (user@demo.com / user1234, admin@demo.com / admin1234). On first run the database file is created at `data/queuesmart.db` and seeded automatically. Seeding only happens when the database is empty, so restarting the server keeps whatever data is already saved. The front end in `public/` is unchanged from A3 and talks to the same API contract.

## Tests

```
npm test
npm run test:coverage
```


## Files

```
server.js              starts the server
src/app.js              express setup
src/db.js                opens the SQLite DB and applies schema.sql
src/schema.sql          table definitions (constraints, foreign keys, indexes)
src/data.js              data access layer (all SQL lives here)
src/crypto.js            password hashing (scrypt)
src/validate.js          input validation rules
src/util.js              requireLogin middleware
src/routes/auth.js      register / login / logout / me / profile
src/routes/services.js  list / create / update / open-close
src/routes/queues.js    join / leave / status / serve / move / remove
src/routes/extras.js    notifications + history
src/routes/reports.js   admin reports (JSON + CSV export)
src/csv.js               builds CSV text, no library needed
tests/                   jest + supertest tests
data/                    SQLite database file lives here (git-ignored)
```

## API

All routes below `/api`. Protected routes need `Authorization: Bearer <token>` (token comes from login/register). Validation errors return `400 { errors: { field: message } }`.

**Auth**
- `POST /api/auth/register` – name (max 60), valid email, password (min 8, hashed before storage)
- `POST /api/auth/login` – returns `{ token, user }`
- `GET /api/auth/me`
- `POST /api/auth/logout`
- `GET /api/auth/profile` – full name, email, phone, preferences
- `PUT /api/auth/profile` – update name/phone/preferences

**Services**
- `GET /api/services` – includes queue length + estimated wait
- `GET /api/services/:id`
- `POST /api/services` (admin) – name max 100, description required, duration 1–480
- `PUT /api/services/:id` (admin)
- `PATCH /api/services/:id/toggle` (admin) – open/close queue

**Queues**
- `GET /api/queues/me` – my position, wait, status (waiting/almost)
- `POST /api/queues/:id/join` (user)
- `POST /api/queues/leave` (user)
- `GET /api/queues/:id` (admin) – full queue with waits
- `POST /api/queues/:id/serve` (admin)
- `POST /api/queues/:id/move` (admin) – body `{ index, dir }` (dir is 1 or -1)
- `POST /api/queues/:id/remove` (admin) – body `{ index }`

**Notifications / History**
- `GET /api/notifications`, `POST /api/notifications/read`
- `GET /api/history`

**Reports (admin only)**
- `GET /api/reports/summary` – totals: joined, served, canceled, average wait
- `GET /api/reports/services` – service details and queue activity
- `GET /api/reports/users` – users and their queue participation
- `GET /api/reports/activity` – one row per queue entry
- Filters on all of the above: `?from=YYYY-MM-DD&to=YYYY-MM-DD&serviceId=N`
- Add `&format=csv` to any report to download it as a CSV file

**Smart feature**
- `GET /api/services/:id/best-time` – quietest hour to join, measured from past visits

## Notes

- Queue order is the `position` column on `queue_entries` (first come first served), same behavior as A2/A3.
- Wait time = position x expected duration.
- Notifications are triggered when a user joins, reaches the front of the line, gets served, or is removed.
- Priority is a property of the service (shown as a badge), not of individual users.
- Leaving/being removed from a queue doesn't delete the `queue_entries` row, it's marked `canceled` so history is auditable, and the remaining `waiting` rows are re-numbered.

## Reporting module (A5)

Administrators get a Reports page (`public/admin-reports.html`) with three reports: service
activity, user participation, and a full queue activity log. Each can be filtered by date range
and service, previewed in the browser, and downloaded as CSV. The CSV is built by `src/csv.js`,
which handles quoting and escaping, so no external library is required.

The reports read straight from the database. Average wait time is measured, not estimated: when
an administrator serves someone, `queue_entries.served_at` is stamped, and the wait is the gap
between `join_time` and `served_at`.

Access is restricted with `requireLogin("admin")`, so a normal user calling a report endpoint
gets a 403.

## Smart feature (A5): best time to join

On the Join Queue page each service shows a suggestion such as
"Best time to join: 3 PM (~15 min wait). Busiest around 12 PM (~90 min)."

How it works (`getBestTimeToJoin` in `src/data.js`): every completed visit for that service is
grouped by the hour the person joined, and the real wait for each visit is calculated from
`join_time` and `served_at`. Averaging within each hour bucket gives a wait profile across the
day, and the quietest hour is suggested. If the current hour is worse than the best hour, the
page also shows roughly how many minutes waiting could save.

What makes it smart: the estimate is learned from what actually happened rather than from the
service's configured duration, so it adapts on its own as usage patterns change. Each service
develops its own profile. Until a service has at least 8 completed visits the suggestion is
withheld and the page says there is not enough history yet, so a new service never shows a
misleading number.
