// auth.js - register, login, logout, me

const express = require("express");
const data = require("../data");
const validate = require("../validate");
const { requireLogin } = require("../util");

const router = express.Router();

// token
function makeToken() {
  return Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
}

// register
router.post("/register", function (req, res) {
  const errors = validate.checkRegister(req.body);
  if (Object.keys(errors).length > 0) {
    return res.status(400).json({ errors: errors });
  }

  const email = req.body.email.trim().toLowerCase();
  if (data.findUser(email)) {
    return res.status(409).json({ errors: { email: "An account with this email already exists." } });
  }

  const user = { email: email, password: req.body.password, name: req.body.name.trim(), role: "user" };
  data.users.push(user);
  data.addNotification(email, "Account created. Welcome to QueueSmart!");

  const token = makeToken();
  data.sessions[token] = { email: user.email, name: user.name, role: user.role };
  res.status(201).json({ token: token, user: data.sessions[token] });
});

// login
router.post("/login", function (req, res) {
  const errors = validate.checkLogin(req.body);
  if (Object.keys(errors).length > 0) {
    return res.status(400).json({ errors: errors });
  }

  const email = req.body.email.trim().toLowerCase();
  const user = data.findUser(email);
  if (!user || user.password !== req.body.password) {
    return res.status(401).json({ errors: { password: "Incorrect email or password." } });
  }

  const token = makeToken();
  data.sessions[token] = { email: user.email, name: user.name, role: user.role };
  res.json({ token: token, user: data.sessions[token] });
});

// me
router.get("/me", requireLogin(), function (req, res) {
  res.json({ user: req.user });
});

// logout
router.post("/logout", requireLogin(), function (req, res) {
  delete data.sessions[req.token];
  res.json({ ok: true });
});

module.exports = router;
