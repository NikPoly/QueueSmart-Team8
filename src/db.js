// db.js - opens the SQLite database and applies the schema.
//
// Uses Node's built-in `node:sqlite` module (stable enough for this project,
// no native build step / npm install required). Real, on-disk, relational
// storage with foreign keys, unique constraints, and CHECK constraints -
// not an in-memory array like A3.

const fs = require("fs");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");

// Tests use a fresh in-memory database per process so runs never touch
// each other or the real data file. The app itself persists to disk.
const isTest = process.env.NODE_ENV === "test";
const DB_PATH = process.env.QUEUESMART_DB || (isTest ? ":memory:" : path.join(__dirname, "..", "data", "queuesmart.db"));

if (DB_PATH !== ":memory:") {
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

const db = new DatabaseSync(DB_PATH);
db.exec("PRAGMA foreign_keys = ON;");

const schema = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");
db.exec(schema);

module.exports = db;
