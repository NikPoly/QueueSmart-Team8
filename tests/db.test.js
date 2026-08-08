// db.test.js - A4 database integration: persistence, constraints, encryption

const request = require("supertest");
const app = require("../src/app");
const data = require("../src/data");
const db = require("../src/db");

let userToken;
let adminToken;

beforeEach(async function () {
  data.seed();
  const u = await request(app).post("/api/auth/login")
    .send({ email: "user@demo.com", password: "user1234" });
  userToken = u.body.token;
  const a = await request(app).post("/api/auth/login")
    .send({ email: "admin@demo.com", password: "admin1234" });
  adminToken = a.body.token;
});

function asUser(req) { return req.set("Authorization", "Bearer " + userToken); }
function asAdmin(req) { return req.set("Authorization", "Bearer " + adminToken); }

// ---------------------------------------------------------------------
// password encryption
// ---------------------------------------------------------------------
describe("password encryption", function () {
  test("passwords are never stored in plain text", async function () {
    await request(app).post("/api/auth/register")
      .send({ name: "Secure User", email: "secure@example.com", password: "plaintext1" });

    const row = db.prepare("SELECT password_hash FROM users WHERE email = ?").get("secure@example.com");
    expect(row.password_hash).toBeDefined();
    expect(row.password_hash).not.toBe("plaintext1");
    expect(row.password_hash.indexOf("plaintext1")).toBe(-1);
    expect(row.password_hash.split(":").length).toBe(2); // salt:hash
  });

  test("seeded demo accounts are also hashed on disk", function () {
    const row = db.prepare("SELECT password_hash FROM users WHERE email = ?").get("user@demo.com");
    expect(row.password_hash).not.toBe("user1234");
  });
});

// ---------------------------------------------------------------------
// unique constraints
// ---------------------------------------------------------------------
describe("unique email constraint", function () {
  test("API layer rejects a duplicate email with 409", async function () {
    const res = await request(app).post("/api/auth/register")
      .send({ name: "Copy", email: "user@demo.com", password: "password1" });
    expect(res.status).toBe(409);
  });

  test("database itself enforces uniqueness as a safety net", function () {
    expect(function () {
      data.createUser({ email: "user@demo.com", password: "password1", name: "Dup" });
    }).toThrow(/UNIQUE constraint failed/);
  });
});

// ---------------------------------------------------------------------
// field validation / data types at the DB level
// ---------------------------------------------------------------------
describe("database-level validation", function () {
  test("service duration outside 1-480 is rejected even if it reaches the DB", function () {
    expect(function () {
      db.prepare("INSERT INTO services (name, description, duration, priority) VALUES (?, ?, ?, ?)")
        .run("Bad Service", "desc", 9999, "medium");
    }).toThrow(/CHECK constraint failed/);
  });

  test("invalid role is rejected by the DB", function () {
    expect(function () {
      db.prepare("INSERT INTO users (email, password_hash, role) VALUES (?, ?, ?)")
        .run("weird@example.com", "salt:hash", "superadmin");
    }).toThrow(/CHECK constraint failed/);
  });

  test("queue entry requires a real user (foreign key)", function () {
    const queue = db.prepare("SELECT id FROM queues WHERE service_id = 1").get();
    expect(function () {
      db.prepare("INSERT INTO queue_entries (queue_id, user_id, position) VALUES (?, ?, ?)")
        .run(queue.id, 999999, 1);
    }).toThrow(/FOREIGN KEY constraint failed/);
  });
});

// ---------------------------------------------------------------------
// persistence and retrieval across requests
// ---------------------------------------------------------------------
describe("persistence across requests", function () {
  test("a service created in one request is retrievable in a later request", async function () {
    const created = await asAdmin(request(app).post("/api/services")
      .send({ name: "Persisted Service", description: "desc", duration: 10 }));
    expect(created.status).toBe(201);

    const fetched = await asUser(request(app).get("/api/services/" + created.body.service.id));
    expect(fetched.status).toBe(200);
    expect(fetched.body.service.name).toBe("Persisted Service");
  });

  test("joining a queue persists and is visible on a fresh GET", async function () {
    await asUser(request(app).post("/api/queues/3/join"));

    const me = await asUser(request(app).get("/api/queues/me"));
    expect(me.body.inQueue).toBe(true);
    expect(me.body.service.name).toBe("IT Help Desk");

    const adminView = await asAdmin(request(app).get("/api/queues/3"));
    expect(adminView.body.queue.some(function (e) { return e.email === "user@demo.com"; })).toBe(true);
  });
});

// ---------------------------------------------------------------------
// UserProfile endpoints
// ---------------------------------------------------------------------
describe("profile endpoints", function () {
  test("get profile returns name/email and null optional fields by default", async function () {
    const res = await asUser(request(app).get("/api/auth/profile"));
    expect(res.status).toBe(200);
    expect(res.body.profile).toMatchObject({ name: "Demo User", email: "user@demo.com", phone: null });
  });

  test("profile updates persist and are reflected on next fetch", async function () {
    const upd = await asUser(request(app).put("/api/auth/profile")
      .send({ name: "Updated Name", phone: "555-1234", preferences: "sms" }));
    expect(upd.status).toBe(200);
    expect(upd.body.profile).toMatchObject({ name: "Updated Name", phone: "555-1234", preferences: "sms" });

    const again = await asUser(request(app).get("/api/auth/profile"));
    expect(again.body.profile.name).toBe("Updated Name");
  });

  test("profile update rejects an over-long name", async function () {
    const res = await asUser(request(app).put("/api/auth/profile")
      .send({ name: "a".repeat(61) }));
    expect(res.status).toBe(400);
    expect(res.body.errors).toHaveProperty("name");
  });

  test("profile requires login", async function () {
    const res = await request(app).get("/api/auth/profile");
    expect(res.status).toBe(401);
  });
});
