// data.js - in-memory data (no database in A3)

// users
const users = [
  { email: "user@demo.com", password: "user1234", name: "Demo User", role: "user" },
  { email: "admin@demo.com", password: "admin1234", name: "Demo Admin", role: "admin" }
];

// services
const services = [];

// sessions
const sessions = {};

// notifications
const notifications = {};

// history
const history = {};

// seed
function seed() {
  users.length = 2;
  services.length = 0;
  services.push(
    {
      id: 1,
      name: "Academic Advising",
      description: "Meet with an advisor about degree plans and enrollment.",
      duration: 15,
      priority: "high",
      open: true,
      queue: [
        { email: "maria@demo.com", name: "Maria G." },
        { email: "james@demo.com", name: "James L." },
        { email: "aisha@demo.com", name: "Aisha K." },
        { email: "tom@demo.com", name: "Tom R." }
      ]
    },
    {
      id: 2,
      name: "Financial Aid Office",
      description: "Questions about FAFSA, scholarships, and payments.",
      duration: 20,
      priority: "medium",
      open: true,
      queue: [
        { email: "derek@demo.com", name: "Derek P." },
        { email: "lena@demo.com", name: "Lena S." }
      ]
    },
    {
      id: 3,
      name: "IT Help Desk",
      description: "Password resets, wifi issues, and laptop support.",
      duration: 10,
      priority: "low",
      open: true,
      queue: [
        { email: "chris@demo.com", name: "Chris B." },
        { email: "priya@demo.com", name: "Priya N." },
        { email: "omar@demo.com", name: "Omar F." }
      ]
    },
    {
      id: 4,
      name: "Campus Health Clinic",
      description: "Walk-in visits with a campus nurse.",
      duration: 25,
      priority: "high",
      open: false,
      queue: []
    }
  );

  for (const key in sessions) delete sessions[key];
  for (const key in notifications) delete notifications[key];
  for (const key in history) delete history[key];

  history["user@demo.com"] = [
    { date: "2026-07-01", service: "IT Help Desk", outcome: "Served" },
    { date: "2026-06-24", service: "Academic Advising", outcome: "Served" },
    { date: "2026-06-18", service: "Financial Aid Office", outcome: "Left queue" }
  ];
}

// lookups
function findUser(email) {
  return users.find(function (u) { return u.email === email; });
}

function getService(id) {
  return services.find(function (s) { return s.id === parseInt(id, 10); });
}

// wait
function estimateWait(position, duration) {
  return position * duration;
}

// notify
function addNotification(email, text) {
  if (!notifications[email]) notifications[email] = [];
  const now = new Date();
  const time = "Today " + now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  notifications[email].unshift({ time: time, text: text, read: false });
}

// history
function addHistory(email, service, outcome) {
  if (!history[email]) history[email] = [];
  history[email].unshift({
    date: new Date().toISOString().slice(0, 10),
    service: service,
    outcome: outcome
  });
}

seed();

module.exports = {
  users: users,
  services: services,
  sessions: sessions,
  notifications: notifications,
  history: history,
  seed: seed,
  findUser: findUser,
  getService: getService,
  estimateWait: estimateWait,
  addNotification: addNotification,
  addHistory: addHistory
};
