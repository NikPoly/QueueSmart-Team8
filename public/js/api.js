// api.js - talks to the backend (replaces the old data.js from A2)

// token
function getToken() {
  return localStorage.getItem("qs_token");
}

function setToken(token) {
  localStorage.setItem("qs_token", token);
}

// session
function getSession() {
  return JSON.parse(localStorage.getItem("qs_session"));
}

function setSession(user) {
  localStorage.setItem("qs_session", JSON.stringify(user));
}

// call
async function api(path, method, body) {
  const options = { method: method || "GET", headers: {} };
  if (getToken()) {
    options.headers["Authorization"] = "Bearer " + getToken();
  }
  if (body !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }

  const res = await fetch("/api" + path, options);
  let json = {};
  try { json = await res.json(); } catch (e) { /* empty */ }
  return { ok: res.ok, status: res.status, data: json };
}

// logout
async function logout() {
  await api("/auth/logout", "POST");
  localStorage.removeItem("qs_token");
  localStorage.removeItem("qs_session");
  window.location.href = "index.html";
}

// guard
function requireLogin(role) {
  const s = getSession();
  if (!s || !getToken()) {
    window.location.href = "index.html";
    return null;
  }
  if (role && s.role !== role) {
    window.location.href = s.role === "admin" ? "admin-dashboard.html" : "dashboard.html";
    return null;
  }
  return s;
}
