// queues.js - join, leave, my status, admin view/serve/move/remove
// queue order = array order (first come, first served), same as A2

const express = require("express");
const data = require("../data");
const { requireLogin } = require("../util");

const router = express.Router();

// find
function findMyService(email) {
  return data.services.find(function (s) {
    return s.queue.some(function (e) { return e.email === email; });
  });
}

// front
function notifyFront(svc) {
  if (svc.queue.length > 0) {
    data.addNotification(svc.queue[0].email, "Almost your turn at " + svc.name + "! Please head over.");
  }
}

// me
router.get("/me", requireLogin(), function (req, res) {
  const svc = findMyService(req.user.email);
  if (!svc) return res.json({ inQueue: false });

  const position = svc.queue.findIndex(function (e) { return e.email === req.user.email; }) + 1;
  res.json({
    inQueue: true,
    service: { id: svc.id, name: svc.name, duration: svc.duration },
    position: position,
    estimatedWait: data.estimateWait(position, svc.duration),
    status: position === 1 ? "almost" : "waiting"
  });
});

// join
router.post("/:id/join", requireLogin("user"), function (req, res) {
  const svc = data.getService(req.params.id);
  if (!svc) return res.status(404).json({ error: "Service not found." });
  if (!svc.open) return res.status(409).json({ error: "This queue is currently closed." });

  const current = findMyService(req.user.email);
  if (current) {
    return res.status(409).json({ error: "You are already in the queue for " + current.name + "." });
  }

  svc.queue.push({ email: req.user.email, name: req.user.name });
  const position = svc.queue.length;

  data.addNotification(req.user.email, "You joined the queue for " + svc.name + ".");
  if (position === 1) {
    data.addNotification(req.user.email, "Almost your turn at " + svc.name + "! Please head over.");
  }

  res.status(201).json({
    service: { id: svc.id, name: svc.name },
    position: position,
    estimatedWait: data.estimateWait(position, svc.duration),
    status: position === 1 ? "almost" : "waiting"
  });
});

// leave
router.post("/leave", requireLogin("user"), function (req, res) {
  const svc = findMyService(req.user.email);
  if (!svc) return res.status(404).json({ error: "You are not in a queue." });

  const wasFirst = svc.queue[0].email === req.user.email;
  svc.queue = svc.queue.filter(function (e) { return e.email !== req.user.email; });

  data.addHistory(req.user.email, svc.name, "Left queue");
  data.addNotification(req.user.email, "You left the queue for " + svc.name + ".");
  if (wasFirst) notifyFront(svc);

  res.json({ ok: true, service: { id: svc.id, name: svc.name } });
});

// view
router.get("/:id", requireLogin("admin"), function (req, res) {
  const svc = data.getService(req.params.id);
  if (!svc) return res.status(404).json({ error: "Service not found." });

  res.json({
    service: { id: svc.id, name: svc.name, duration: svc.duration, open: svc.open },
    queue: svc.queue.map(function (e, i) {
      return {
        position: i + 1,
        name: e.name,
        email: e.email,
        estimatedWait: data.estimateWait(i + 1, svc.duration)
      };
    })
  });
});

// serve
router.post("/:id/serve", requireLogin("admin"), function (req, res) {
  const svc = data.getService(req.params.id);
  if (!svc) return res.status(404).json({ error: "Service not found." });
  if (svc.queue.length === 0) return res.status(409).json({ error: "Queue is empty." });

  const served = svc.queue.shift();
  data.addHistory(served.email, svc.name, "Served");
  data.addNotification(served.email, "You've been served at " + svc.name + ". See you next time!");
  notifyFront(svc);

  res.json({ served: { name: served.name, email: served.email } });
});

// move
router.post("/:id/move", requireLogin("admin"), function (req, res) {
  const svc = data.getService(req.params.id);
  if (!svc) return res.status(404).json({ error: "Service not found." });

  const i = req.body ? req.body.index : undefined;
  const dir = req.body ? req.body.dir : undefined;
  if (!Number.isInteger(i) || (dir !== 1 && dir !== -1)) {
    return res.status(400).json({ error: "index and dir (1 or -1) are required." });
  }

  const j = i + dir;
  if (i < 0 || i >= svc.queue.length || j < 0 || j >= svc.queue.length) {
    return res.status(409).json({ error: "Cannot move that entry." });
  }

  const tmp = svc.queue[i];
  svc.queue[i] = svc.queue[j];
  svc.queue[j] = tmp;

  res.json({ queue: svc.queue.map(function (e) { return e.name; }) });
});

// remove
router.post("/:id/remove", requireLogin("admin"), function (req, res) {
  const svc = data.getService(req.params.id);
  if (!svc) return res.status(404).json({ error: "Service not found." });

  const i = req.body ? req.body.index : undefined;
  if (!Number.isInteger(i) || i < 0 || i >= svc.queue.length) {
    return res.status(400).json({ error: "A valid index is required." });
  }

  const wasFirst = i === 0;
  const removed = svc.queue.splice(i, 1)[0];
  data.addNotification(removed.email, "You were removed from the " + svc.name + " queue.");
  if (wasFirst) notifyFront(svc);

  res.json({ removed: { name: removed.name, email: removed.email } });
});

module.exports = router;
