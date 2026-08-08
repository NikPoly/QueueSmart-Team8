// queues.js - join, leave, my status, admin view/serve/move/remove
// queue order = position column (first come, first served), same as A2

const express = require("express");
const data = require("../data");
const { requireLogin } = require("../util");

const router = express.Router();

// front
function notifyFront(serviceId) {
  const view = data.getAdminQueueView(serviceId);
  if (view && view.entries.length > 0) {
    data.addNotification(view.entries[0].email, "Almost your turn at " + view.service.name + "! Please head over.");
  }
}

// me
router.get("/me", requireLogin(), function (req, res) {
  const status = data.getMyQueueStatus(req.user.email);
  if (!status) return res.json({ inQueue: false });

  const position = status.position;
  res.json({
    inQueue: true,
    service: { id: status.service.id, name: status.service.name, duration: status.service.duration },
    position: position,
    estimatedWait: data.estimateWait(position, status.service.duration),
    status: position === 1 ? "almost" : "waiting"
  });
});

// join
router.post("/:id/join", requireLogin("user"), function (req, res) {
  const svc = data.getService(req.params.id);
  if (!svc) return res.status(404).json({ error: "Service not found." });
  if (!svc.open) return res.status(409).json({ error: "This queue is currently closed." });

  const current = data.findServiceUserIsIn(req.user.email);
  if (current) {
    return res.status(409).json({ error: "You are already in the queue for " + current.name + "." });
  }

  const position = data.joinQueue(svc.id, req.user.email);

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
  const svc = data.findServiceUserIsIn(req.user.email);
  if (!svc) return res.status(404).json({ error: "You are not in a queue." });

  const result = data.leaveQueue(req.user.email);

  data.addHistory(req.user.email, svc.name, "Left queue");
  data.addNotification(req.user.email, "You left the queue for " + svc.name + ".");
  if (result.wasFirst) notifyFront(svc.id);

  res.json({ ok: true, service: { id: svc.id, name: svc.name } });
});

// view
router.get("/:id", requireLogin("admin"), function (req, res) {
  const svc = data.getService(req.params.id);
  if (!svc) return res.status(404).json({ error: "Service not found." });

  const view = data.getAdminQueueView(svc.id);
  res.json({
    service: { id: svc.id, name: svc.name, duration: svc.duration, open: svc.open },
    queue: view.entries
  });
});

// serve
router.post("/:id/serve", requireLogin("admin"), function (req, res) {
  const svc = data.getService(req.params.id);
  if (!svc) return res.status(404).json({ error: "Service not found." });

  const served = data.serveNext(svc.id);
  if (!served) return res.status(409).json({ error: "Queue is empty." });

  data.addHistory(served.email, svc.name, "Served");
  data.addNotification(served.email, "You've been served at " + svc.name + ". See you next time!");
  notifyFront(svc.id);

  res.json({ served: served });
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

  const names = data.moveEntry(svc.id, i, dir);
  if (!names) return res.status(409).json({ error: "Cannot move that entry." });

  res.json({ queue: names });
});

// remove
router.post("/:id/remove", requireLogin("admin"), function (req, res) {
  const svc = data.getService(req.params.id);
  if (!svc) return res.status(404).json({ error: "Service not found." });

  const i = req.body ? req.body.index : undefined;
  if (!Number.isInteger(i)) {
    return res.status(400).json({ error: "A valid index is required." });
  }

  const removed = data.removeEntry(svc.id, i);
  if (!removed) return res.status(400).json({ error: "A valid index is required." });

  data.addNotification(removed.email, "You were removed from the " + svc.name + " queue.");
  if (removed.wasFirst) notifyFront(svc.id);

  res.json({ removed: { name: removed.name, email: removed.email } });
});

module.exports = router;
