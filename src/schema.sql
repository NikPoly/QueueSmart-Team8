-- schema.sql - QueueSmart relational schema (SQLite)
-- Required tables per A4 spec: UserCredentials, UserProfile, Service,
-- Queue, QueueEntry, Notification, History.

PRAGMA foreign_keys = ON;

-- UserCredentials: authentication only. Passwords are stored as
-- salt:scrypt-hash, never plain text (see src/crypto.js).
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT NOT NULL UNIQUE CHECK (length(email) <= 254),
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('user','admin')) DEFAULT 'user',
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- UserProfile: one-to-one with users. Optional contact info / preferences.
CREATE TABLE IF NOT EXISTS user_profiles (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  full_name   TEXT NOT NULL CHECK (length(full_name) > 0 AND length(full_name) <= 60),
  phone       TEXT CHECK (phone IS NULL OR length(phone) <= 20),
  preferences TEXT
);

-- Service: services offered by the organization.
CREATE TABLE IF NOT EXISTS services (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL CHECK (length(name) > 0 AND length(name) <= 100),
  description TEXT NOT NULL CHECK (length(description) > 0 AND length(description) <= 500),
  duration    INTEGER NOT NULL CHECK (duration BETWEEN 1 AND 480),
  priority    TEXT NOT NULL CHECK (priority IN ('low','medium','high')) DEFAULT 'medium',
  open        INTEGER NOT NULL DEFAULT 1 CHECK (open IN (0,1)),
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Queue: one active queue per service (1:1 in this app's design).
CREATE TABLE IF NOT EXISTS queues (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  service_id   INTEGER NOT NULL UNIQUE REFERENCES services(id) ON DELETE CASCADE,
  status       TEXT NOT NULL CHECK (status IN ('open','closed')) DEFAULT 'open',
  created_date TEXT NOT NULL DEFAULT (datetime('now'))
);

-- QueueEntry: a user waiting (or previously waiting) in a queue.
CREATE TABLE IF NOT EXISTS queue_entries (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  queue_id  INTEGER NOT NULL REFERENCES queues(id) ON DELETE CASCADE,
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  position  INTEGER NOT NULL CHECK (position > 0),
  join_time TEXT NOT NULL DEFAULT (datetime('now')),
  served_at TEXT,
  status    TEXT NOT NULL CHECK (status IN ('waiting','served','canceled')) DEFAULT 'waiting'
);
CREATE INDEX IF NOT EXISTS idx_queue_entries_queue ON queue_entries (queue_id, status, position);
CREATE INDEX IF NOT EXISTS idx_queue_entries_user ON queue_entries (user_id, status);

-- Notification: system messages sent to a user.
CREATE TABLE IF NOT EXISTS notifications (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message   TEXT NOT NULL CHECK (length(message) > 0),
  timestamp TEXT NOT NULL DEFAULT (datetime('now')),
  status    TEXT NOT NULL CHECK (status IN ('sent','viewed')) DEFAULT 'sent'
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, status);

-- History: a record of completed queue activity (served / left queue).
CREATE TABLE IF NOT EXISTS history (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  service_name TEXT NOT NULL,
  outcome      TEXT NOT NULL,
  timestamp    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_history_user ON history (user_id, timestamp);
