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
  insertEntryDated: db.prepare(
    "INSERT INTO queue_entries (queue_id, user_id, position, join_time, served_at, status) VALUES (?, ?, ?, ?, ?, ?)"
  ),
  setEntryServed: db.prepare("UPDATE queue_entries SET status = 'served', served_at = datetime('now') WHERE id = ?"),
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
  q.setEntryServed.run(served.id);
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
// smart feature - best time to join
// ---------------------------------------------------------------------

// how many past visits we need before a suggestion is worth showing
const MIN_SAMPLES = 8;

const qSmart = {
  servedEntries: db.prepare(
    "SELECT qe.join_time, qe.served_at FROM queue_entries qe " +
    "JOIN queues q ON q.id = qe.queue_id " +
    "WHERE q.service_id = ? AND qe.status = 'served' AND qe.served_at IS NOT NULL"
  )
};

// parse a stored "YYYY-MM-DD HH:MM:SS" UTC string into a Date
function parseStored(text) {
  return new Date(text.replace(" ", "T") + "Z");
}

// turn a Date into the storage format
function toStored(date) {
  return date.toISOString().slice(0, 19).replace("T", " ");
}

// label
function hourLabel(hour) {
  const suffix = hour < 12 ? "AM" : "PM";
  let h = hour % 12;
  if (h === 0) h = 12;
  return h + " " + suffix;
}

// getBestTimeToJoin: groups every past served visit by the hour the person
// joined, averages how long each group actually waited, and returns the
// quietest hour. This is measured from real data, not the fixed duration.
function getBestTimeToJoin(serviceId) {
  const rows = qSmart.servedEntries.all(parseInt(serviceId, 10));
  if (rows.length < MIN_SAMPLES) {
    return { enoughData: false, samples: rows.length, needed: MIN_SAMPLES };
  }

  const buckets = {};
  rows.forEach(function (row) {
    const joined = parseStored(row.join_time);
    const waited = (parseStored(row.served_at) - joined) / 60000;
    const hour = joined.getHours();
    if (!buckets[hour]) buckets[hour] = { hour: hour, total: 0, samples: 0 };
    buckets[hour].total += waited;
    buckets[hour].samples += 1;
  });

  const hours = Object.keys(buckets)
    .map(function (key) {
      const b = buckets[key];
      return {
        hour: b.hour,
        label: hourLabel(b.hour),
        averageWait: Math.round(b.total / b.samples),
        samples: b.samples
      };
    })
    .sort(function (a, b) { return a.hour - b.hour; });

  const ranked = hours.slice().sort(function (a, b) { return a.averageWait - b.averageWait; });
  const best = ranked[0];
  const busiest = ranked[ranked.length - 1];

  const nowHour = new Date().getHours();
  const current = hours.find(function (h) { return h.hour === nowHour; }) || null;

  return {
    enoughData: true,
    samples: rows.length,
    hours: hours,
    best: best,
    busiest: busiest,
    current: current,
    savedMinutes: current ? Math.max(0, current.averageWait - best.averageWait) : null
  };
}

// ---------------------------------------------------------------------
// reports
// ---------------------------------------------------------------------

const qReport = {
  users: db.prepare(
    "SELECT u.email, p.full_name AS name, u.role, " +
    "COUNT(e.id) AS joined, " +
    "SUM(CASE WHEN e.status = 'served' THEN 1 ELSE 0 END) AS served, " +
    "SUM(CASE WHEN e.status = 'canceled' THEN 1 ELSE 0 END) AS canceled, " +
    "AVG(CASE WHEN e.served_at IS NOT NULL THEN (julianday(e.served_at) - julianday(e.join_time)) * 1440 END) AS avg_wait " +
    "FROM users u " +
    "JOIN user_profiles p ON p.user_id = u.id " +
    "LEFT JOIN (SELECT qe.*, q.service_id FROM queue_entries qe JOIN queues q ON q.id = qe.queue_id) e " +
    "  ON e.user_id = u.id AND date(e.join_time) BETWEEN ? AND ? AND (? = 0 OR e.service_id = ?) " +
    "GROUP BY u.id ORDER BY u.id"
  ),
  services: db.prepare(
    "SELECT s.id, s.name, s.priority, s.duration, s.open, " +
    "COUNT(e.id) AS joined, " +
    "SUM(CASE WHEN e.status = 'served' THEN 1 ELSE 0 END) AS served, " +
    "SUM(CASE WHEN e.status = 'canceled' THEN 1 ELSE 0 END) AS canceled, " +
    "SUM(CASE WHEN e.status = 'waiting' THEN 1 ELSE 0 END) AS waiting, " +
    "AVG(CASE WHEN e.served_at IS NOT NULL THEN (julianday(e.served_at) - julianday(e.join_time)) * 1440 END) AS avg_wait " +
    "FROM services s " +
    "LEFT JOIN queues q ON q.service_id = s.id " +
    "LEFT JOIN queue_entries e ON e.queue_id = q.id AND date(e.join_time) BETWEEN ? AND ? " +
    "WHERE (? = 0 OR s.id = ?) " +
    "GROUP BY s.id ORDER BY s.id"
  ),
  activity: db.prepare(
    "SELECT s.name AS service, p.full_name AS name, u.email, e.position, " +
    "e.join_time, e.served_at, e.status " +
    "FROM queue_entries e " +
    "JOIN queues q ON q.id = e.queue_id " +
    "JOIN services s ON s.id = q.service_id " +
    "JOIN users u ON u.id = e.user_id " +
    "JOIN user_profiles p ON p.user_id = u.id " +
    "WHERE date(e.join_time) BETWEEN ? AND ? AND (? = 0 OR s.id = ?) " +
    "ORDER BY e.join_time DESC"
  )
};

// range
function range(filters) {
  filters = filters || {};
  const from = filters.from || "0001-01-01";
  const to = filters.to || "9999-12-31";
  const serviceId = filters.serviceId ? parseInt(filters.serviceId, 10) : 0;
  return [from, to, serviceId, serviceId];
}

function round(value) {
  return value === null || value === undefined ? null : Math.round(value);
}

// userReport: every user with how much they used the queues
function userReport(filters) {
  const args = range(filters);
  return qReport.users.all(args[0], args[1], args[2], args[3]).map(function (r) {
    return {
      name: r.name,
      email: r.email,
      role: r.role,
      timesJoined: r.joined,
      timesServed: r.served || 0,
      timesCanceled: r.canceled || 0,
      averageWait: round(r.avg_wait)
    };
  });
}

// serviceReport: every service with its queue activity
function serviceReport(filters) {
  const args = range(filters);
  return qReport.services.all(args[0], args[1], args[2], args[3]).map(function (r) {
    return {
      service: r.name,
      priority: r.priority,
      expectedDuration: r.duration,
      status: r.open ? "Open" : "Closed",
      timesJoined: r.joined,
      timesServed: r.served || 0,
      timesCanceled: r.canceled || 0,
      currentlyWaiting: r.waiting || 0,
      averageWait: round(r.avg_wait)
    };
  });
}

// activityReport: one row per queue entry
function activityReport(filters) {
  const args = range(filters);
  return qReport.activity.all(args[0], args[1], args[2], args[3]).map(function (r) {
    const waited = r.served_at
      ? Math.round((parseStored(r.served_at) - parseStored(r.join_time)) / 60000)
      : null;
    return {
      service: r.service,
      name: r.name,
      email: r.email,
      position: r.position,
      joinTime: r.join_time,
      servedAt: r.served_at || "",
      status: r.status,
      waitMinutes: waited
    };
  });
}

// summary: headline numbers for the top of the report page
function reportSummary(filters) {
  const services = serviceReport(filters);
  let joined = 0;
  let served = 0;
  let canceled = 0;
  let waitTotal = 0;
  let waitCount = 0;

  services.forEach(function (s) {
    joined += s.timesJoined;
    served += s.timesServed;
    canceled += s.timesCanceled;
    if (s.averageWait !== null && s.timesServed > 0) {
      waitTotal += s.averageWait * s.timesServed;
      waitCount += s.timesServed;
    }
  });

  return {
    totalJoined: joined,
    totalServed: served,
    totalCanceled: canceled,
    averageWait: waitCount > 0 ? Math.round(waitTotal / waitCount) : null,
    services: services.length
  };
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

  seedPastVisits(ids);
}

// how busy each hour typically is - people already in line when you arrive
const HOUR_LOAD = { 8: 0, 9: 1, 10: 4, 11: 5, 12: 3, 13: 5, 14: 2, 15: 1, 16: 0 };

// seedPastVisits: writes two weeks of completed visits so the reports and the
// best-time suggestion have real history to work from. Waits are derived from
// how many people were ahead, so quiet hours really are quicker.
function seedPastVisits(ids) {
  const emails = Object.keys(ids);
  const services = q.listServiceRows.all();
  const hours = Object.keys(HOUR_LOAD).map(Number);
  let pick = 0;

  for (let day = 14; day >= 1; day--) {
    services.forEach(function (svc) {
      const queue = q.getQueueByService.get(svc.id);

      hours.forEach(function (hour, i) {
        // shift the busy pattern per service so each has its own quiet hour
        const ahead = HOUR_LOAD[hours[(i + svc.id) % hours.length]];
        const joined = new Date();
        joined.setDate(joined.getDate() - day);
        joined.setHours(hour, 0, 0, 0);

        const waited = (ahead + 1) * svc.duration;
        const servedAt = new Date(joined.getTime() + waited * 60000);

        const email = emails[pick % emails.length];
        pick += 1;

        q.insertEntryDated.run(
          queue.id,
          ids[email],
          ahead + 1,
          toStored(joined),
          toStored(servedAt),
          "served"
        );
      });
    });
  }
}

// only seed a brand new database - otherwise a restart would erase real data
function seedIfEmpty() {
  const row = db.prepare("SELECT COUNT(*) AS n FROM users").get();
  if (row.n === 0) seed();
}

seedIfEmpty();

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

  getBestTimeToJoin: getBestTimeToJoin,

  userReport: userReport,
  serviceReport: serviceReport,
  activityReport: activityReport,
  reportSummary: reportSummary,

  seed: seed,
  seedIfEmpty: seedIfEmpty
};
