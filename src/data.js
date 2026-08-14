// data.js - data access layer on top of the SQLite database (src/db.js).
// Routes call these functions instead of touching in-memory arrays like A3.

const db = require("./db");
const crypto = require("./crypto");

// sessions are short-lived login tokens, not one of the required
// persisted tables, so they stay in memory (as in A3).
const sessions = {};

// ---------------------------------------------------------------------
// prepared statements
// ---------------------------------------------------------------------
const q = {
  insertUser: db.prepare("INSERT INTO users (email, password_hash, role) VALUES (?, ?, ?)"),
  insertProfile: db.prepare("INSERT INTO user_profiles (user_id, full_name, phone, preferences) VALUES (?, ?, ?, ?)"),
  updateProfile: db.prepare("UPDATE user_profiles SET full_name = ?, phone = ?, preferences = ? WHERE user_id = ?"),
  findUserByEmail: db.prepare(
    "SELECT u.id, u.email, u.password_hash, u.role, p.full_name, p.phone, p.preferences " +
    "FROM users u JOIN user_profiles p ON p.user_id = u.id WHERE u.email = ?"
  ),
  findUserById: db.prepare(
    "SELECT u.id, u.email, u.password_hash, u.role, p.full_name, p.phone, p.preferences " +
    "FROM users u JOIN user_profiles p ON p.user_id = u.id WHERE u.id = ?"
  ),

  insertService: db.prepare("INSERT INTO services (name, description, duration, priority) VALUES (?, ?, ?, ?)"),
  insertQueueForService: db.prepare("INSERT INTO queues (service_id) VALUES (?)"),
  updateServiceRow: db.prepare("UPDATE services SET name = ?, description = ?, duration = ?, priority = ? WHERE id = ?"),
  setServiceOpen: db.prepare("UPDATE services SET open = ? WHERE id = ?"),
  setQueueStatusByService: db.prepare("UPDATE queues SET status = ? WHERE service_id = ?"),
  getServiceRow: db.prepare("SELECT * FROM services WHERE id = ?"),
  listServiceRows: db.prepare("SELECT * FROM services ORDER BY id"),
  getQueueByService: db.prepare("SELECT * FROM queues WHERE service_id = ?"),

  countWaiting: db.prepare("SELECT COUNT(*) AS n FROM queue_entries WHERE queue_id = ? AND status = 'waiting'"),
  listWaiting: db.prepare(
    "SELECT qe.id, qe.position, qe.user_id, u.email, p.full_name AS name " +
    "FROM queue_entries qe " +
    "JOIN users u ON u.id = qe.user_id " +
    "JOIN user_profiles p ON p.user_id = u.id " +
    "WHERE qe.queue_id = ? AND qe.status = 'waiting' ORDER BY qe.position ASC"
  ),
  insertEntry: db.prepare("INSERT INTO queue_entries (queue_id, user_id, position) VALUES (?, ?, ?)"),
  findWaitingEntryForUser: db.prepare(
    "SELECT qe.*, q.service_id FROM queue_entries qe " +
    "JOIN queues q ON q.id = qe.queue_id " +
    "WHERE qe.user_id = ? AND qe.status = 'waiting'"
  ),
  setEntryStatus: db.prepare("UPDATE queue_entries SET status = ? WHERE id = ?"),
  setEntryPosition: db.prepare("UPDATE queue_entries SET position = ? WHERE id = ?"),

  insertNotification: db.prepare("INSERT INTO notifications (user_id, message) VALUES (?, ?)"),
  listNotifications: db.prepare(
    "SELECT n.id, n.message, n.status, n.timestamp FROM notifications n " +
    "JOIN users u ON u.id = n.user_id WHERE u.email = ? ORDER BY n.id DESC"
  ),
  markNotificationsViewed: db.prepare(
    "UPDATE notifications SET status = 'viewed' " +
    "WHERE status = 'sent' AND user_id = (SELECT id FROM users WHERE email = ?)"
  ),

  insertHistory: db.prepare("INSERT INTO history (user_id, service_name, outcome) VALUES (?, ?, ?)"),
  insertHistoryDated: db.prepare("INSERT INTO history (user_id, service_name, outcome, timestamp) VALUES (?, ?, ?, ?)"),
  listHistory: db.prepare(
    "SELECT h.service_name, h.outcome, h.timestamp FROM history h " +
    "JOIN users u ON u.id = h.user_id WHERE u.email = ? ORDER BY h.id DESC"
  )
};

// ---------------------------------------------------------------------
// shaping helpers
// ---------------------------------------------------------------------

function shapeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    passwordHash: row.password_hash,
    role: row.role,
    name: row.full_name,
    phone: row.phone || null,
    preferences: row.preferences || null
  };
}

function shapeService(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    duration: row.duration,
    priority: row.priority,
    open: !!row.open
  };
}

function formatTime(isoLike) {
  // stored as SQLite "datetime('now')" text (UTC, "YYYY-MM-DD HH:MM:SS")
  const d = new Date(isoLike.replace(" ", "T") + "Z");
  if (isNaN(d.getTime())) return isoLike;
  return "Today " + d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

// ---------------------------------------------------------------------
// users
// ---------------------------------------------------------------------

function findUser(email) {
  return shapeUser(q.findUserByEmail.get(String(email).toLowerCase()));
}

function findUserById(id) {
  return shapeUser(q.findUserById.get(id));
}

// createUser: hashes the password, creates credentials + profile rows
function createUser(input) {
  const email = input.email.trim().toLowerCase();
  const hash = crypto.hashPassword(input.password);
  const role = input.role || "user";

  const info = q.insertUser.run(email, hash, role);
  const userId = info.lastInsertRowid;
  q.insertProfile.run(userId, input.name.trim(), input.phone || null, input.preferences || null);

  return findUserById(userId);
}

function verifyPassword(user, password) {
  return !!user && crypto.verifyPassword(password, user.passwordHash);
}

function updateProfile(email, updates) {
  const user = findUser(email);
  if (!user) return null;
  const name = updates.name !== undefined ? updates.name : user.name;
  const phone = updates.phone !== undefined ? updates.phone : user.phone;
  const preferences = updates.preferences !== undefined ? updates.preferences : user.preferences;
  q.updateProfile.run(name, phone, preferences, user.id);
  return findUserById(user.id);
}

// ---------------------------------------------------------------------
// services + queues
// ---------------------------------------------------------------------

function listServices() {
  return q.listServiceRows.all().map(shapeService);
}

function getService(id) {
  const row = q.getServiceRow.get(parseInt(id, 10));
  return row ? shapeService(row) : null;
}

function getQueueForService(serviceId) {
  return q.getQueueByService.get(serviceId);
}

function getQueueSummary(serviceId) {
  const queue = getQueueForService(serviceId);
  const waiting = q.listWaiting.all(queue.id);
  return { queueId: queue.id, count: waiting.length, names: waiting.map(function (e) { return e.name; }) };
}

function estimateWait(position, duration) {
  return position * duration;
}

function createService(input) {
  const info = q.insertService.run(input.name.trim(), input.description.trim(), input.duration, input.priority || "medium");
  const serviceId = info.lastInsertRowid;
  q.insertQueueForService.run(serviceId);
  return getService(serviceId);
}

function updateService(id, input) {
  const svc = getService(id);
  if (!svc) return null;
  q.updateServiceRow.run(input.name.trim(), input.description.trim(), input.duration, input.priority || svc.priority, id);
  return getService(id);
}

function toggleService(id) {
  const svc = getService(id);
  if (!svc) return null;
  const nowOpen = svc.open ? 0 : 1;
  q.setServiceOpen.run(nowOpen, id);
  q.setQueueStatusByService.run(nowOpen ? "open" : "closed", id);
  return getService(id);
}

// ---------------------------------------------------------------------
// queue entries
// ---------------------------------------------------------------------

// findServiceUserIsIn: the service (with duration) a user currently waits in
function findServiceUserIsIn(email) {
  const user = findUser(email);
  if (!user) return null;
  const entry = q.findWaitingEntryForUser.get(user.id);
  if (!entry) return null;
  return getService(entry.service_id);
}

// getMyQueueStatus: service + 1-based position the user currently waits at
function getMyQueueStatus(email) {
  const user = findUser(email);
  if (!user) return null;
  const entry = q.findWaitingEntryForUser.get(user.id);
  if (!entry) return null;
  const waiting = q.listWaiting.all(entry.queue_id);
  const idx = waiting.findIndex(function (e) { return e.user_id === user.id; });
  return { service: getService(entry.service_id), position: idx + 1 };
}

// getPositionInService: this user's 1-based position within one specific
// service's queue (used to render "myPosition" on the services list)
function getPositionInService(serviceId, email) {
  const queue = getQueueForService(serviceId);
  const waiting = q.listWaiting.all(queue.id);
  const idx = waiting.findIndex(function (e) { return e.email === email; });
  return idx === -1 ? null : idx + 1;
}

function joinQueue(serviceId, email) {
  const user = findUser(email);
  const queue = getQueueForService(serviceId);
  const position = q.countWaiting.get(queue.id).n + 1;
  q.insertEntry.run(queue.id, user.id, position);
  return position;
}

function leaveQueue(email) {
  const user = findUser(email);
  const entry = q.findWaitingEntryForUser.get(user.id);
  if (!entry) return null;

  const wasFirst = entry.position === 1;
  q.setEntryStatus.run("canceled", entry.id);
  reindexQueue(entry.queue_id);

  return { serviceId: entry.service_id, wasFirst: wasFirst };
}

// reindexQueue: renumbers positions 1..n for the remaining waiting entries
function reindexQueue(queueId) {
  const waiting = q.listWaiting.all(queueId);
  waiting.forEach(function (entry, i) {
    if (entry.position !== i + 1) q.setEntryPosition.run(i + 1, entry.id);
  });
}

function getAdminQueueView(serviceId) {
  const svc = getService(serviceId);
  if (!svc) return null;
  const queue = getQueueForService(serviceId);
  const waiting = q.listWaiting.all(queue.id);
  return {
    service: svc,
    entries: waiting.map(function (e, i) {
      return {
        position: i + 1,
        name: e.name,
        email: e.email,
        estimatedWait: estimateWait(i + 1, svc.duration)
      };
    })
  };
}

function serveNext(serviceId) {
  const queue = getQueueForService(serviceId);
  const waiting = q.listWaiting.all(queue.id);
  if (waiting.length === 0) return null;

  const served = waiting[0];
  q.setEntryStatus.run("served", served.id);
  reindexQueue(queue.id);
  return { name: served.name, email: served.email };
}

function moveEntry(serviceId, index, dir) {
  const queue = getQueueForService(serviceId);
  const waiting = q.listWaiting.all(queue.id);
  const j = index + dir;
  if (index < 0 || index >= waiting.length || j < 0 || j >= waiting.length) return null;

  const a = waiting[index];
  const b = waiting[j];
  q.setEntryPosition.run(b.position, a.id);
  q.setEntryPosition.run(a.position, b.id);

  return q.listWaiting.all(queue.id).map(function (e) { return e.name; });
}

function removeEntry(serviceId, index) {
  const queue = getQueueForService(serviceId);
  const waiting = q.listWaiting.all(queue.id);
  if (index < 0 || index >= waiting.length) return null;

  const removed = waiting[index];
  const wasFirst = index === 0;
  q.setEntryStatus.run("canceled", removed.id);
  reindexQueue(queue.id);

  return { name: removed.name, email: removed.email, wasFirst: wasFirst };
}

// ---------------------------------------------------------------------
// notifications + history
// ---------------------------------------------------------------------

function addNotification(email, text) {
  const user = findUser(email);
  if (!user) return;
  q.insertNotification.run(user.id, text);
}

function getNotifications(email) {
  return q.listNotifications.all(email).map(function (n) {
    return { time: formatTime(n.timestamp), text: n.message, read: n.status === "viewed" };
  });
}

function markNotificationsRead(email) {
  q.markNotificationsViewed.run(email);
}

function addHistory(email, serviceName, outcome) {
  const user = findUser(email);
  if (!user) return;
  q.insertHistory.run(user.id, serviceName, outcome);
}

function getHistory(email) {
  return q.listHistory.all(email).map(function (h) {
    return { date: h.timestamp.slice(0, 10), service: h.service_name, outcome: h.outcome };
  });
}

// ---------------------------------------------------------------------
// seed / reset
// ---------------------------------------------------------------------

function resetAll() {
  db.exec(
    "DELETE FROM history;" +
    "DELETE FROM notifications;" +
    "DELETE FROM queue_entries;" +
    "DELETE FROM queues;" +
    "DELETE FROM services;" +
    "DELETE FROM user_profiles;" +
    "DELETE FROM users;" +
    "DELETE FROM sqlite_sequence;"
  );
}

function seed() {
  resetAll();

  function makeUser(email, password, name, role) {
    const hash = crypto.hashPassword(password);
    const info = q.insertUser.run(email, hash, role || "user");
    const userId = info.lastInsertRowid;
    q.insertProfile.run(userId, name, null, null);
    return userId;
  }

  const ids = {};
  ids["user@demo.com"] = makeUser("user@demo.com", "user1234", "Demo User", "user");
  ids["admin@demo.com"] = makeUser("admin@demo.com", "admin1234", "Demo Admin", "admin");

  [
    ["maria@demo.com", "Maria G."],
    ["james@demo.com", "James L."],
    ["aisha@demo.com", "Aisha K."],
    ["tom@demo.com", "Tom R."],
    ["derek@demo.com", "Derek P."],
    ["lena@demo.com", "Lena S."],
    ["chris@demo.com", "Chris B."],
    ["priya@demo.com", "Priya N."],
    ["omar@demo.com", "Omar F."]
  ].forEach(function (pair) {
    ids[pair[0]] = makeUser(pair[0], "demo1234", pair[1], "user");
  });

  function makeService(name, description, duration, priority, open, members) {
    const info = q.insertService.run(name, description, duration, priority);
    const serviceId = info.lastInsertRowid;
    q.insertQueueForService.run(serviceId);
    if (!open) {
      q.setServiceOpen.run(0, serviceId);
      q.setQueueStatusByService.run("closed", serviceId);
    }

    const queue = q.getQueueByService.get(serviceId);
    members.forEach(function (email, i) {
      q.insertEntry.run(queue.id, ids[email], i + 1);
    });
    return serviceId;
  }

  makeService("Academic Advising", "Meet with an advisor about degree plans and enrollment.", 15, "high", true,
    ["maria@demo.com", "james@demo.com", "aisha@demo.com", "tom@demo.com"]);
  makeService("Financial Aid Office", "Questions about FAFSA, scholarships, and payments.", 20, "medium", true,
    ["derek@demo.com", "lena@demo.com"]);
  makeService("IT Help Desk", "Password resets, wifi issues, and laptop support.", 10, "low", true,
    ["chris@demo.com", "priya@demo.com", "omar@demo.com"]);
  makeService("Campus Health Clinic", "Walk-in visits with a campus nurse.", 25, "high", false, []);

  q.insertHistoryDated.run(ids["user@demo.com"], "Financial Aid Office", "Left queue", "2026-06-18 09:00:00");
  q.insertHistoryDated.run(ids["user@demo.com"], "Academic Advising", "Served", "2026-06-24 09:00:00");
  q.insertHistoryDated.run(ids["user@demo.com"], "IT Help Desk", "Served", "2026-07-01 09:00:00");
}

seed();

module.exports = {
  sessions: sessions,

  findUser: findUser,
  findUserById: findUserById,
  createUser: createUser,
  verifyPassword: verifyPassword,
  updateProfile: updateProfile,

  listServices: listServices,
  getService: getService,
  getQueueSummary: getQueueSummary,
  createService: createService,
  updateService: updateService,
  toggleService: toggleService,
  estimateWait: estimateWait,

  findServiceUserIsIn: findServiceUserIsIn,
  getMyQueueStatus: getMyQueueStatus,
  getPositionInService: getPositionInService,
  joinQueue: joinQueue,
  leaveQueue: leaveQueue,
  getAdminQueueView: getAdminQueueView,
  serveNext: serveNext,
  moveEntry: moveEntry,
  removeEntry: removeEntry,

  addNotification: addNotification,
  getNotifications: getNotifications,
  markNotificationsRead: markNotificationsRead,
  addHistory: addHistory,
  getHistory: getHistory,

  seed: seed
};
