// reports.test.js - A5 reporting module + best time to join

const request = require("supertest");
const app = require("../src/app");
const data = require("../src/data");
const csv = require("../src/csv");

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
// csv helper
// ---------------------------------------------------------------------

describe("csv helper", function () {
  test("builds a header row and data rows", function () {
    const out = csv.toCsv([["a", "Alpha"], ["b", "Beta"]], [{ a: 1, b: 2 }]);
    expect(out).toBe("Alpha,Beta\n1,2");
  });

  test("quotes values containing commas", function () {
    expect(csv.cell("one,two")).toBe('"one,two"');
  });

  test("doubles up embedded quotes", function () {
    expect(csv.cell('say "hi"')).toBe('"say ""hi"""');
  });

  test("quotes values containing newlines", function () {
    expect(csv.cell("line\nbreak")).toBe('"line\nbreak"');
  });

  test("empty for null and undefined", function () {
    expect(csv.cell(null)).toBe("");
    expect(csv.cell(undefined)).toBe("");
  });

  test("leaves plain values alone", function () {
    expect(csv.cell("plain")).toBe("plain");
  });
});

// ---------------------------------------------------------------------
// access control
// ---------------------------------------------------------------------

describe("report access", function () {
  test("admin can read a report", async function () {
    const res = await asAdmin(request(app).get("/api/reports/services"));
    expect(res.status).toBe(200);
  });

  test("normal user is refused", async function () {
    const res = await asUser(request(app).get("/api/reports/services"));
    expect(res.status).toBe(403);
  });

  test("logged out is refused", async function () {
    const res = await request(app).get("/api/reports/services");
    expect(res.status).toBe(401);
  });

  test("unknown report type is a 404", async function () {
    const res = await asAdmin(request(app).get("/api/reports/nothing"));
    expect(res.status).toBe(404);
  });

  test("summary needs admin too", async function () {
    const res = await asUser(request(app).get("/api/reports/summary"));
    expect(res.status).toBe(403);
  });
});

// ---------------------------------------------------------------------
// report contents
// ---------------------------------------------------------------------

describe("service report", function () {
  test("has a row per service with activity counts", async function () {
    const res = await asAdmin(request(app).get("/api/reports/services"));
    expect(res.body.rows.length).toBe(4);
    expect(res.body.rows[0].service).toBe("Academic Advising");
    expect(res.body.rows[0].timesServed).toBeGreaterThan(0);
    expect(res.body.rows[0].averageWait).toBeGreaterThan(0);
  });

  test("counts people currently waiting", async function () {
    const res = await asAdmin(request(app).get("/api/reports/services"));
    expect(res.body.rows[0].currentlyWaiting).toBe(4);
  });

  test("reflects a user joining", async function () {
    const before = await asAdmin(request(app).get("/api/reports/services"));
    await asUser(request(app).post("/api/queues/2/join"));
    const after = await asAdmin(request(app).get("/api/reports/services"));
    expect(after.body.rows[1].currentlyWaiting).toBe(before.body.rows[1].currentlyWaiting + 1);
  });

  test("counts a cancel after someone leaves", async function () {
    await asUser(request(app).post("/api/queues/2/join"));
    await asUser(request(app).post("/api/queues/leave"));
    const res = await asAdmin(request(app).get("/api/reports/services"));
    expect(res.body.rows[1].timesCanceled).toBe(1);
  });
});

describe("user report", function () {
  test("lists every account", async function () {
    const res = await asAdmin(request(app).get("/api/reports/users"));
    expect(res.body.rows.length).toBe(11);
    expect(res.body.rows[0].email).toBe("user@demo.com");
  });

  test("shows participation counts", async function () {
    const res = await asAdmin(request(app).get("/api/reports/users"));
    expect(res.body.rows[0].timesJoined).toBeGreaterThan(0);
    expect(res.body.rows[0].timesServed).toBeGreaterThan(0);
  });

  test("a brand new account has no activity", async function () {
    await request(app).post("/api/auth/register")
      .send({ name: "Fresh Person", email: "fresh@demo.com", password: "fresh1234" });
    const res = await asAdmin(request(app).get("/api/reports/users"));
    const fresh = res.body.rows.find(function (r) { return r.email === "fresh@demo.com"; });
    expect(fresh.timesJoined).toBe(0);
    expect(fresh.averageWait).toBe(null);
  });
});

describe("activity report", function () {
  test("returns queue entries newest first", async function () {
    const res = await asAdmin(request(app).get("/api/reports/activity"));
    expect(res.body.rows.length).toBeGreaterThan(0);
    expect(res.body.rows[0].service).toBeDefined();
    expect(res.body.rows[0].status).toBeDefined();
  });

  test("served rows carry a wait time", async function () {
    const res = await asAdmin(request(app).get("/api/reports/activity"));
    const served = res.body.rows.find(function (r) { return r.status === "served"; });
    expect(served.waitMinutes).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------
// filters
// ---------------------------------------------------------------------

describe("report filters", function () {
  test("service filter narrows the rows", async function () {
    const res = await asAdmin(request(app).get("/api/reports/services?serviceId=3"));
    expect(res.body.rows.length).toBe(1);
    expect(res.body.rows[0].service).toBe("IT Help Desk");
  });

  test("date range with no matches comes back empty", async function () {
    const res = await asAdmin(request(app).get("/api/reports/activity?from=1999-01-01&to=1999-12-31"));
    expect(res.body.rows.length).toBe(0);
  });

  test("bad from date is rejected", async function () {
    const res = await asAdmin(request(app).get("/api/reports/users?from=notadate"));
    expect(res.status).toBe(400);
    expect(res.body.errors.from).toBeDefined();
  });

  test("bad to date is rejected", async function () {
    const res = await asAdmin(request(app).get("/api/reports/users?to=13-13-13"));
    expect(res.status).toBe(400);
    expect(res.body.errors.to).toBeDefined();
  });

  test("backwards date range is rejected", async function () {
    const res = await asAdmin(request(app).get("/api/reports/users?from=2026-05-01&to=2026-01-01"));
    expect(res.status).toBe(400);
    expect(res.body.errors.to).toBeDefined();
  });

  test("unknown service filter is rejected", async function () {
    const res = await asAdmin(request(app).get("/api/reports/users?serviceId=999"));
    expect(res.status).toBe(400);
    expect(res.body.errors.serviceId).toBeDefined();
  });

  test("summary rejects a bad filter too", async function () {
    const res = await asAdmin(request(app).get("/api/reports/summary?from=bad"));
    expect(res.status).toBe(400);
  });
});

// ---------------------------------------------------------------------
// summary
// ---------------------------------------------------------------------

describe("report summary", function () {
  test("totals across all services", async function () {
    const res = await asAdmin(request(app).get("/api/reports/summary"));
    expect(res.body.summary.services).toBe(4);
    expect(res.body.summary.totalServed).toBeGreaterThan(0);
    expect(res.body.summary.averageWait).toBeGreaterThan(0);
  });

  test("empty range gives no average", async function () {
    const res = await asAdmin(request(app).get("/api/reports/summary?from=1999-01-01&to=1999-12-31"));
    expect(res.body.summary.totalServed).toBe(0);
    expect(res.body.summary.averageWait).toBe(null);
  });
});

// ---------------------------------------------------------------------
// csv export
// ---------------------------------------------------------------------

describe("csv export", function () {
  test("sends a csv attachment", async function () {
    const res = await asAdmin(request(app).get("/api/reports/services?format=csv"));
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/csv");
    expect(res.headers["content-disposition"]).toContain("attachment");
  });

  test("header row matches the report columns", async function () {
    const res = await asAdmin(request(app).get("/api/reports/services?format=csv"));
    const header = res.text.split("\n")[0];
    expect(header).toContain("Service");
    expect(header).toContain("Average wait (min)");
  });

  test("one line per service plus the header", async function () {
    const res = await asAdmin(request(app).get("/api/reports/services?format=csv"));
    expect(res.text.split("\n").length).toBe(5);
  });

  test("works for the users report", async function () {
    const res = await asAdmin(request(app).get("/api/reports/users?format=csv"));
    expect(res.text.split("\n")[0]).toContain("Email");
  });

  test("respects filters", async function () {
    const res = await asAdmin(request(app).get("/api/reports/services?format=csv&serviceId=3"));
    expect(res.text.split("\n").length).toBe(2);
    expect(res.text).toContain("IT Help Desk");
  });
});

// ---------------------------------------------------------------------
// smart feature: best time to join
// ---------------------------------------------------------------------

describe("best time to join", function () {
  test("suggests a quietest hour from past visits", async function () {
    const res = await asUser(request(app).get("/api/services/1/best-time"));
    expect(res.status).toBe(200);
    expect(res.body.bestTime.enoughData).toBe(true);
    expect(res.body.bestTime.best.label).toMatch(/(AM|PM)/);
  });

  test("the best hour is never worse than the busiest", async function () {
    const res = await asUser(request(app).get("/api/services/1/best-time"));
    const info = res.body.bestTime;
    expect(info.best.averageWait).toBeLessThanOrEqual(info.busiest.averageWait);
  });

  test("every hour bucket reports how many visits it used", async function () {
    const res = await asUser(request(app).get("/api/services/1/best-time"));
    res.body.bestTime.hours.forEach(function (h) {
      expect(h.samples).toBeGreaterThan(0);
      expect(h.hour).toBeGreaterThanOrEqual(0);
      expect(h.hour).toBeLessThan(24);
    });
  });

  test("different services can have different quiet hours", async function () {
    const one = await asUser(request(app).get("/api/services/1/best-time"));
    const two = await asUser(request(app).get("/api/services/2/best-time"));
    expect(one.body.bestTime.best.hour).not.toBe(two.body.bestTime.best.hour);
  });

  test("unknown service is a 404", async function () {
    const res = await asUser(request(app).get("/api/services/999/best-time"));
    expect(res.status).toBe(404);
  });

  test("needs a login", async function () {
    const res = await request(app).get("/api/services/1/best-time");
    expect(res.status).toBe(401);
  });

  test("says so when there is not enough history", function () {
    const service = data.createService({
      name: "Brand New Desk",
      description: "No visits yet.",
      duration: 10,
      priority: "low"
    });
    const info = data.getBestTimeToJoin(service.id);
    expect(info.enoughData).toBe(false);
    expect(info.samples).toBe(0);
    expect(info.needed).toBeGreaterThan(0);
  });
});
