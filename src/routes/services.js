// services.js - list, create, update, open/close

const express = require("express");
const data = require("../data");
const validate = require("../validate");
const { requireLogin } = require("../util");

const router = express.Router();

// shape
function toPublic(s, email) {
  const summary = data.getQueueSummary(s.id);
  const myPosition = email ? data.getPositionInService(s.id, email) : null;
  return {
    id: s.id,
    name: s.name,
    description: s.description,
    duration: s.duration,
    priority: s.priority,
    open: s.open,
    queueLength: summary.count,
    estimatedWait: data.estimateWait(summary.count, s.duration),
    queue: summary.names,
    myPosition: myPosition
  };
}

// list
router.get("/", requireLogin(), function (req, res) {
  res.json({
    services: data.listServices().map(function (s) { return toPublic(s, req.user.email); })
  });
});

// one
router.get("/:id", requireLogin(), function (req, res) {
  const svc = data.getService(req.params.id);
  if (!svc) return res.status(404).json({ error: "Service not found." });
  res.json({ service: toPublic(svc, req.user.email) });
});

// besttime
router.get("/:id/best-time", requireLogin(), function (req, res) {
  const svc = data.getService(req.params.id);
  if (!svc) return res.status(404).json({ error: "Service not found." });
  res.json({ service: { id: svc.id, name: svc.name }, bestTime: data.getBestTimeToJoin(svc.id) });
});

// create
router.post("/", requireLogin("admin"), function (req, res) {
  const errors = validate.checkService(req.body);
  if (Object.keys(errors).length > 0) {
    return res.status(400).json({ errors: errors });
  }

  const svc = data.createService({
    name: req.body.name.trim(),
    description: req.body.description.trim(),
    duration: req.body.duration,
    priority: req.body.priority || "medium"
  });
  data.addNotification(req.user.email, 'Service "' + svc.name + '" was created.');
  res.status(201).json({ service: toPublic(svc, req.user.email) });
});

// update
router.put("/:id", requireLogin("admin"), function (req, res) {
  const existing = data.getService(req.params.id);
  if (!existing) return res.status(404).json({ error: "Service not found." });

  const errors = validate.checkService(req.body);
  if (Object.keys(errors).length > 0) {
    return res.status(400).json({ errors: errors });
  }

  const svc = data.updateService(req.params.id, {
    name: req.body.name.trim(),
    description: req.body.description.trim(),
    duration: req.body.duration,
    priority: req.body.priority
  });

  data.addNotification(req.user.email, 'Service "' + svc.name + '" was updated.');
  res.json({ service: toPublic(svc, req.user.email) });
});

// toggle
router.patch("/:id/toggle", requireLogin("admin"), function (req, res) {
  const existing = data.getService(req.params.id);
  if (!existing) return res.status(404).json({ error: "Service not found." });

  const svc = data.toggleService(req.params.id);
  data.addNotification(req.user.email, "Queue for " + svc.name + " is now " + (svc.open ? "open" : "closed") + ".");
  res.json({ service: toPublic(svc, req.user.email) });
});

module.exports = router;
