# QueueSmart – Backend (Assignment 3)

COSC 4353 Group 8

Node.js + Express backend for QueueSmart. All data is stored in memory (no database in A3), so it resets when the server restarts.

## How to run

```
npm install
npm start
```

Then open http://localhost:3000 and log in with the demo accounts (user@demo.com / user1234, admin@demo.com / admin1234). The front end is served from `public/` on the same port and gets all of its data from the API using fetch (see `public/js/api.js`). The queue status page polls the backend every 5 seconds so positions update live when an admin serves the queue.

## Tests

```
npm test
npm run test:coverage
```

## Files

```
server.js              starts the server
src/app.js             express setup
src/data.js            in-memory data + helpers
src/validate.js        input validation rules
src/util.js            requireLogin middleware
src/routes/auth.js     register / login / logout / me
src/routes/services.js list / create / update / open-close
src/routes/queues.js   join / leave / status / serve / move / remove
src/routes/extras.js   notifications + history
tests/                 jest + supertest tests
```

## API

All routes below `/api`. Protected routes need `Authorization: Bearer <token>` (token comes from login/register). Validation errors return `400 { errors: { field: message } }`.

**Auth**
- `POST /api/auth/register` – name (max 60), valid email, password (min 8)
- `POST /api/auth/login` – returns `{ token, user }`
- `GET /api/auth/me`
- `POST /api/auth/logout`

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

- Queue order is the array order (first come first served), same as the A2 front end.
- Wait time = position x expected duration.
- Notifications are triggered when a user joins, reaches the front of the line, gets served, or is removed.
- Priority is a property of the service (shown as a badge), not of individual users.
