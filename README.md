# QueueSmart – Backend (Assignment 4)

COSC 4353 Group 8

Node.js + Express backend for QueueSmart, now backed by a real SQLite relational database instead of the in-memory arrays used in Assignment 3. 

## How to run

```
npm install
npm start
```

Then open http://localhost:3000 and log in with the demo accounts (user@demo.com / user1234, admin@demo.com / admin1234). On first run the database file is created at `data/queuesmart.db` and seeded automatically (`src/data.js`'s `seed()` runs once at startup). The front end in `public/` is unchanged from A3 and talks to the same API contract.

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

## Notes

- Queue order is the `position` column on `queue_entries` (first come first served), same behavior as A2/A3.
- Wait time = position x expected duration.
- Notifications are triggered when a user joins, reaches the front of the line, gets served, or is removed.
- Priority is a property of the service (shown as a badge), not of individual users.
- Leaving/being removed from a queue doesn't delete the `queue_entries` row, it's marked `canceled` so history is auditable, and the remaining `waiting` rows are re-numbered.
