// app.js - shared UI stuff used across pages

// navbar
function renderNavbar(activePage) {
  const s = getSession();
  if (!s) return;

  const userLinks = [
    ["dashboard.html", "Dashboard"],
    ["join-queue.html", "Join Queue"],
    ["queue-status.html", "My Queue"],
    ["history.html", "History"]
  ];
  const adminLinks = [
    ["admin-dashboard.html", "Dashboard"],
    ["admin-services.html", "Services"],
    ["admin-queues.html", "Queues"],
    ["admin-reports.html", "Reports"]
  ];

  const links = (s.role === "admin" ? adminLinks : userLinks)
    .map(function (l) {
      const cls = l[0] === activePage ? "active" : "";
      return '<a class="' + cls + '" href="' + l[0] + '">' + l[1] + "</a>";
    })
    .join("");

  const nav = document.createElement("nav");
  nav.className = "navbar";
  nav.innerHTML =
    '<div class="brand">Queue<span>Smart</span></div>' +
    '<div class="nav-links">' + links +
    '<div class="bell-wrap">' +
    '<button class="bell-btn" onclick="toggleNotifs()">&#128276;<span class="bell-count" id="bellCount"></span></button>' +
    '<div class="notif-panel" id="notifPanel"><h4>Notifications</h4><div id="notifList"></div></div>' +
    "</div>" +
    '<a href="#" onclick="logout()">Logout (' + s.name + ")</a>" +
    "</div>";
  document.body.prepend(nav);
  renderNotifs();
}

// bell
async function toggleNotifs() {
  const panel = document.getElementById("notifPanel");
  panel.classList.toggle("open");
  if (panel.classList.contains("open")) {
    await api("/notifications/read", "POST");
    document.getElementById("bellCount").style.display = "none";
  }
}

// notifs
async function renderNotifs() {
  const res = await api("/notifications");
  if (!res.ok) return;

  const notifs = res.data.notifications;
  const list = document.getElementById("notifList");
  const count = document.getElementById("bellCount");

  if (res.data.unread > 0) {
    count.textContent = res.data.unread;
    count.style.display = "inline";
  } else {
    count.style.display = "none";
  }

  if (notifs.length === 0) {
    list.innerHTML = '<div class="notif-empty">No notifications yet.</div>';
    return;
  }
  list.innerHTML = notifs
    .slice(0, 8)
    .map(function (n) {
      return '<div class="notif-item ' + (n.read ? "" : "unread") + '">' +
        n.text + '<span class="time">' + n.time + "</span></div>";
    })
    .join("");
}

// invalid
function setInvalid(inputEl, msg) {
  const group = inputEl.closest(".form-group");
  group.classList.add("invalid");
  group.querySelector(".error").textContent = msg;
}

// clear
function clearInvalid(inputEl) {
  inputEl.closest(".form-group").classList.remove("invalid");
}

// email
function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
