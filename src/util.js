// util.js - login/role check for protected routes

const data = require("./data");

// guard
function requireLogin(role) {
  return function (req, res, next) {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    const user = data.sessions[token];

    if (!user) {
      return res.status(401).json({ error: "Not logged in." });
    }
    if (role && user.role !== role) {
      return res.status(403).json({ error: "This action requires the " + role + " role." });
    }

    req.user = user;
    req.token = token;
    next();
  };
}

module.exports = { requireLogin: requireLogin };
