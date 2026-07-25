// services.js - list, create, update, open/close

const express = require("express");
const data = require("../data");
const validate = require("../validate");
const { requireLogin } = require("../util");

const router = express.Router();

// shape
function toPublic(s, email) {
  const idx = s.queue.findIndex(function (e) { return e.email === email; });
  return {
    id: s.id,
    name: s.name,
    description: s.description,
    duration: s.duration,
    priority: s.priority,
    open: s.open,
    queueLength: s.queue.length,
    estimatedWait: data.estimateWait(s.queue.length, s.duration),
    queue: s.queue.map(function (e) { return e.name; }),
    myPosition: idx === -1 ? null : idx + 1
  };
}

// list
router.get("/", requireLogin(), function (req, res) {
  res.json({
    services: data.services.map(function (s) { return toPublic(s, req.user.email); })
  });
});

// one
router.get("/:id", requireLogin(), function (req, res) {
  const svc = data.getService(req.params.id);
  if (!svc) return res.status(404).json({ error: "Service not found." });
  res.json({ service: toPublic(svc, req.user.email) });
});

// create
router.post("/", requireLogin("admin"), function (req, res) {
  const errors = validate.checkService(req.body);
  if (Object.keys(errors).length > 0) {
    return res.status(400).json({ errors: errors });
  }

  let maxId = 0;
  data.services.forEach(function (s) { if (s.id > maxId) maxId = s.id; });

  const svc = {
    id: maxId + 1,
    name: req.body.name.trim(),
    description: req.body.description.trim(),
    duration: req.body.duration,
    priority: req.body.priority || "medium",
    open: true,
    queue: []
  };
  data.services.push(svc);
  data.addNotification(req.user.email, 'Service "' + svc.name + '" was created.');
  res.status(201).json({ service: toPublic(svc) });
});

// update
router.put("/:id", requireLogin("admin"), function (req, res) {
  const svc = data.getService(req.params.id);
  if (!svc) return res.status(404).json({ error: "Service not found." });

  const errors = validate.checkService(req.body);
  if (Object.keys(errors).length > 0) {
    return res.status(400).json({ errors: errors });
  }

  svc.name = req.body.name.trim();
  svc.description = req.body.description.trim();
  svc.duration = req.body.duration;
  if (req.body.priority) svc.priority = req.body.priority;

  data.addNotification(req.user.email, 'Service "' + svc.name + '" was updated.');
  res.json({ service: toPublic(svc) });
});

// toggle
router.patch("/:id/toggle", requireLogin("admin"), function (req, res) {
  const svc = data.getService(req.params.id);
  if (!svc) return res.status(404).json({ error: "Service not found." });

  svc.open = !svc.open;
  data.addNotification(req.user.email, "Queue for " + svc.name + " is now " + (svc.open ? "open" : "closed") + ".");
  res.json({ service: toPublic(svc) });
});

module.exports = router;
