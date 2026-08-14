// reports.js - admin reporting module (JSON for the page, CSV for download)

const express = require("express");
const data = require("../data");
const csv = require("../csv");
const { requireLogin } = require("../util");

const router = express.Router();

// columns for each report type
const COLUMNS = {
  users: [
    ["name", "Name"],
    ["email", "Email"],
    ["role", "Role"],
    ["timesJoined", "Queues joined"],
    ["timesServed", "Times served"],
    ["timesCanceled", "Times left"],
    ["averageWait", "Average wait (min)"]
  ],
  services: [
    ["service", "Service"],
    ["priority", "Priority"],
    ["expectedDuration", "Expected duration (min)"],
    ["status", "Status"],
    ["timesJoined", "Queues joined"],
    ["timesServed", "Users served"],
    ["timesCanceled", "Users left"],
    ["currentlyWaiting", "Currently waiting"],
    ["averageWait", "Average wait (min)"]
  ],
  activity: [
    ["service", "Service"],
    ["name", "Name"],
    ["email", "Email"],
    ["position", "Position"],
    ["joinTime", "Joined"],
    ["servedAt", "Served"],
    ["waitMinutes", "Wait (min)"],
    ["status", "Status"]
  ]
};

// filters
function readFilters(req) {
  return { from: req.query.from, to: req.query.to, serviceId: req.query.serviceId };
}

// rows
function buildRows(type, filters) {
  if (type === "users") return data.userReport(filters);
  if (type === "services") return data.serviceReport(filters);
  if (type === "activity") return data.activityReport(filters);
  return null;
}

// valid
function checkFilters(req) {
  const errors = {};
  const pattern = /^\d{4}-\d{2}-\d{2}$/;

  if (req.query.from && !pattern.test(req.query.from)) {
    errors.from = "From date must look like YYYY-MM-DD.";
  }
  if (req.query.to && !pattern.test(req.query.to)) {
    errors.to = "To date must look like YYYY-MM-DD.";
  }
  if (req.query.from && req.query.to && req.query.from > req.query.to) {
    errors.to = "To date must be on or after the from date.";
  }
  if (req.query.serviceId && !data.getService(req.query.serviceId)) {
    errors.serviceId = "Service not found.";
  }

  return errors;
}

// summary
router.get("/summary", requireLogin("admin"), function (req, res) {
  const errors = checkFilters(req);
  if (Object.keys(errors).length > 0) {
    return res.status(400).json({ errors: errors });
  }
  res.json({ summary: data.reportSummary(readFilters(req)) });
});

// report
router.get("/:type", requireLogin("admin"), function (req, res) {
  const type = req.params.type;
  if (!COLUMNS[type]) {
    return res.status(404).json({ error: "Unknown report type." });
  }

  const errors = checkFilters(req);
  if (Object.keys(errors).length > 0) {
    return res.status(400).json({ errors: errors });
  }

  const rows = buildRows(type, readFilters(req));

  if (req.query.format === "csv") {
    const name = "queuesmart-" + type + "-" + new Date().toISOString().slice(0, 10) + ".csv";
    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", 'attachment; filename="' + name + '"');
    return res.send(csv.toCsv(COLUMNS[type], rows));
  }

  res.json({ columns: COLUMNS[type], rows: rows });
});

module.exports = router;
