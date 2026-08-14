// app.js - express setup

const path = require("path");
const express = require("express");
const cors = require("cors");

const app = express();

app.use(cors());
app.use(express.json());

// api
app.use("/api/auth", require("./routes/auth"));
app.use("/api/services", require("./routes/services"));
app.use("/api/queues", require("./routes/queues"));
app.use("/api/reports", require("./routes/reports"));
app.use("/api", require("./routes/extras"));

// health
app.get("/api/health", function (req, res) {
  res.json({ ok: true });
});

// frontend
app.use(express.static(path.join(__dirname, "..", "public")));

// 404
app.use("/api", function (req, res) {
  res.status(404).json({ error: "Not found." });
});

// badjson
app.use(function (err, req, res, next) {
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Invalid JSON body." });
  }
  next(err);
});

module.exports = app;
