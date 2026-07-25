// extras.js - notifications + history

const express = require("express");
const data = require("../data");
const { requireLogin } = require("../util");

const router = express.Router();

// notifications
router.get("/notifications", requireLogin(), function (req, res) {
  const list = data.notifications[req.user.email] || [];
  res.json({
    notifications: list,
    unread: list.filter(function (n) { return !n.read; }).length
  });
});

// read
router.post("/notifications/read", requireLogin(), function (req, res) {
  const list = data.notifications[req.user.email] || [];
  list.forEach(function (n) { n.read = true; });
  res.json({ ok: true });
});

// history
router.get("/history", requireLogin(), function (req, res) {
  res.json({ history: data.history[req.user.email] || [] });
});

module.exports = router;
