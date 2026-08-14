// crypto.js - password hashing (scrypt, built into Node's crypto module)
// Plain-text passwords are never stored. Each password gets a random salt.

const crypto = require("crypto");

const KEY_LEN = 64;

// hash
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(password), salt, KEY_LEN).toString("hex");
  return salt + ":" + hash;
}

// verify
function verifyPassword(password, stored) {
  if (typeof stored !== "string" || stored.indexOf(":") === -1) return false;

  const [salt, hash] = stored.split(":");
  let hashBuffer, testHash;
  try {
    hashBuffer = Buffer.from(hash, "hex");
    testHash = crypto.scryptSync(String(password), salt, KEY_LEN);
  } catch (e) {
    return false;
  }

  if (hashBuffer.length !== testHash.length) return false;
  return crypto.timingSafeEqual(hashBuffer, testHash);
}

module.exports = { hashPassword: hashPassword, verifyPassword: verifyPassword };
