// api.test.js

const request = require("supertest");
const app = require("../src/app");
const data = require("../src/data");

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

// auth
describe("auth", function () {
  test("register creates a user account and logs them in", async function () {
    const res = await request(app).post("/api/auth/register")
      .send({ name: "Jane Doe", email: "Jane@Example.com", password: "password1" });
    expect(res.status).toBe(201);
    expect(res.body.user).toEqual({ email: "jane@example.com", name: "Jane Doe", role: "user" });
    expect(res.body.token).toBeDefined();
  });

  test("register rejects bad input with field errors", async function () {
    const res = await request(app).post("/api/auth/register")
      .send({ name: "", email: "bad", password: "short" });
    expect(res.status).toBe(400);
    expect(res.body.errors).toHaveProperty("name");
    expect(res.body.errors).toHaveProperty("email");
    expect(res.body.errors).toHaveProperty("password");
  });

  test("register rejects taken email", async function () {
    const res = await request(app).post("/api/auth/register")
      .send({ name: "Copy", email: "user@demo.com", password: "password1" });
    expect(res.status).toBe(409);
  });

  test("login works and wrong password is 401", async function () {
    const ok = await request(app).post("/api/auth/login")
      .send({ email: "admin@demo.com", password: "admin1234" });
    expect(ok.status).toBe(200);
    expect(ok.body.user.role).toBe("admin");

    const bad = await request(app).post("/api/auth/login")
      .send({ email: "user@demo.com", password: "wrong" });
    expect(bad.status).toBe(401);
  });

  test("me requires a token and logout kills it", async function () {
    const noToken = await request(app).get("/api/auth/me");
    expect(noToken.status).toBe(401);

    await asUser(request(app).post("/api/auth/logout"));
    const after = await asUser(request(app).get("/api/auth/me"));
    expect(after.status).toBe(401);
  });
});

// services
describe("services", function () {
  test("list shows seeded services with waits", async function () {
    const res = await asUser(request(app).get("/api/services"));
    expect(res.status).toBe(200);
    expect(res.body.services).toHaveLength(4);
    const advising = res.body.services[0];
    expect(advising.queueLength).toBe(4);
    expect(advising.estimatedWait).toBe(60);
  });

  test("admin can create, invalid input is 400", async function () {
    const ok = await asAdmin(request(app).post("/api/services")
      .send({ name: "Career Center", description: "Resume help.", duration: 30 }));
    expect(ok.status).toBe(201);
    expect(ok.body.service.id).toBe(5);
    expect(ok.body.service.priority).toBe("medium");

    const bad = await asAdmin(request(app).post("/api/services")
      .send({ name: "", description: "", duration: 999 }));
    expect(bad.status).toBe(400);
    expect(bad.body.errors).toHaveProperty("duration");
  });

  test("regular users cannot create services", async function () {
    const res = await asUser(request(app).post("/api/services")
      .send({ name: "X", description: "Y", duration: 10 }));
    expect(res.status).toBe(403);
  });

  test("admin can update and toggle", async function () {
    const upd = await asAdmin(request(app).put("/api/services/3")
      .send({ name: "IT Help Desk", description: "Also printers.", duration: 12 }));
    expect(upd.status).toBe(200);
    expect(upd.body.service.duration).toBe(12);

    const tog = await asAdmin(request(app).patch("/api/services/4/toggle"));
    expect(tog.body.service.open).toBe(true);

    const missing = await asAdmin(request(app).put("/api/services/999")
      .send({ name: "X", description: "Y", duration: 10 }));
    expect(missing.status).toBe(404);
  });
});

// queues
describe("queues", function () {
  test("join, check status, leave", async function () {
    const join = await asUser(request(app).post("/api/queues/2/join"));
    expect(join.status).toBe(201);
    expect(join.body.position).toBe(3);
    expect(join.body.estimatedWait).toBe(60);

    const me = await asUser(request(app).get("/api/queues/me"));
    expect(me.body.inQueue).toBe(true);
    expect(me.body.status).toBe("waiting");

    await asUser(request(app).post("/api/queues/leave"));
    const after = await asUser(request(app).get("/api/queues/me"));
    expect(after.body.inQueue).toBe(false);
  });

  test("cannot join closed queue or two queues", async function () {
    const closed = await asUser(request(app).post("/api/queues/4/join"));
    expect(closed.status).toBe(409);

    await asUser(request(app).post("/api/queues/1/join"));
    const second = await asUser(request(app).post("/api/queues/2/join"));
    expect(second.status).toBe(409);
  });

  test("admins cannot join, users cannot view admin queue", async function () {
    const adminJoin = await asAdmin(request(app).post("/api/queues/1/join"));
    expect(adminJoin.status).toBe(403);

    const userView = await asUser(request(app).get("/api/queues/1"));
    expect(userView.status).toBe(403);
  });

  test("admin view shows per-person waits", async function () {
    const res = await asAdmin(request(app).get("/api/queues/1"));
    expect(res.body.queue[0]).toMatchObject({ position: 1, name: "Maria G.", estimatedWait: 15 });
    expect(res.body.queue[3].estimatedWait).toBe(60);
  });

  test("serve moves everyone up and my status becomes almost", async function () {
    await asUser(request(app).post("/api/queues/2/join"));
    await asAdmin(request(app).post("/api/queues/2/serve"));
    await asAdmin(request(app).post("/api/queues/2/serve"));

    const me = await asUser(request(app).get("/api/queues/me"));
    expect(me.body.position).toBe(1);
    expect(me.body.status).toBe("almost");

    const empty = await asAdmin(request(app).post("/api/queues/4/serve"));
    expect(empty.status).toBe(409);
  });

  test("admin can move and remove queue entries", async function () {
    const move = await asAdmin(request(app).post("/api/queues/1/move")
      .send({ index: 3, dir: -1 }));
    expect(move.body.queue).toEqual(["Maria G.", "James L.", "Tom R.", "Aisha K."]);

    const badMove = await asAdmin(request(app).post("/api/queues/1/move")
      .send({ index: 0, dir: -1 }));
    expect(badMove.status).toBe(409);

    const rm = await asAdmin(request(app).post("/api/queues/1/remove")
      .send({ index: 1 }));
    expect(rm.body.removed.name).toBe("James L.");

    const badRm = await asAdmin(request(app).post("/api/queues/1/remove")
      .send({ index: 99 }));
    expect(badRm.status).toBe(400);
  });
});

// notifications
describe("notifications", function () {
  test("joining triggers a notification, read clears unread", async function () {
    await asUser(request(app).post("/api/queues/1/join"));

    let res = await asUser(request(app).get("/api/notifications"));
    expect(res.body.unread).toBeGreaterThan(0);
    expect(res.body.notifications[0].text).toContain("joined the queue");

    await asUser(request(app).post("/api/notifications/read"));
    res = await asUser(request(app).get("/api/notifications"));
    expect(res.body.unread).toBe(0);
  });

  test("front-of-line and served users get notified", async function () {
    await asAdmin(request(app).patch("/api/services/4/toggle"));
    await asUser(request(app).post("/api/queues/4/join"));

    let res = await asUser(request(app).get("/api/notifications"));
    expect(res.body.notifications.some(function (n) {
      return n.text.indexOf("Almost your turn") !== -1;
    })).toBe(true);

    await asAdmin(request(app).post("/api/queues/4/serve"));
    res = await asUser(request(app).get("/api/notifications"));
    expect(res.body.notifications.some(function (n) {
      return n.text.indexOf("You've been served") !== -1;
    })).toBe(true);
  });
});

// history
describe("history", function () {
  test("seeded history comes back", async function () {
    const res = await asUser(request(app).get("/api/history"));
    expect(res.body.history).toHaveLength(3);
  });

  test("leaving and being served add entries", async function () {
    await asUser(request(app).post("/api/queues/1/join"));
    await asUser(request(app).post("/api/queues/leave"));

    const res = await asUser(request(app).get("/api/history"));
    expect(res.body.history[0]).toMatchObject({
      service: "Academic Advising",
      outcome: "Left queue"
    });
  });
});

// misc
describe("misc", function () {
  test("health check and unknown api route", async function () {
    const health = await request(app).get("/api/health");
    expect(health.body.ok).toBe(true);

    const missing = await asUser(request(app).get("/api/nope"));
    expect(missing.status).toBe(404);
  });
});
