import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getDatabase, ref, get, set, push, update, remove
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import {
  getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);
const auth = getAuth(app);
const $ = id => document.getElementById(id);

let userCache = {};
let inboxCache = {};
let appCache = {};
let requestCache = {};
let pendingCache = {};

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}
function msg(id, text) {
  const el = $(id);
  if (el) el.textContent = text;
}
function isAdminError(error) {
  return /permission_denied|PERMISSION_DENIED/i.test(String(error?.message || error));
}

$("login").addEventListener("click", async () => {
  const email = $("email").value.trim();
  const password = $("password").value;
  if (!email || !password) return msg("loginMsg", "Email and password required.");
  $("login").disabled = true;
  try {
    await signInWithEmailAndPassword(auth, email, password);
    msg("loginMsg", "Authenticated. Checking admin access...");
  } catch (error) {
    msg("loginMsg", "Login failed: " + error.message);
  } finally {
    $("login").disabled = false;
  }
});

onAuthStateChanged(auth, async user => {
  if (!user) {
    $("loginBox").classList.remove("hidden");
    $("dashboard").classList.add("hidden");
    return;
  }
  try {
    const adminSnap = await get(ref(db, "admins/" + user.uid));
    if (!adminSnap.exists() || adminSnap.val() !== true) {
      await signOut(auth);
      msg("loginMsg", "This account is not an authorized administrator.");
      return;
    }
    $("loginBox").classList.add("hidden");
    $("dashboard").classList.remove("hidden");
    await loadDashboard();
  } catch (error) {
    msg("loginMsg", isAdminError(error)
      ? "Admin permission denied. Check Firebase Database Rules."
      : "Could not verify admin access: " + error.message);
  }
});

async function loadDashboard() {
  try {
    const paths = ["apps", "premiumRequests", "settings", "users", "inbox", "premiumUsers", "pendingUploads"];
    const snaps = await Promise.all(paths.map(path => get(ref(db, path))));
    const data = Object.fromEntries(paths.map((path, i) => [path, snaps[i].val() || {}]));

    appCache = data.apps;
    requestCache = data.premiumRequests;
    userCache = data.users;
    inboxCache = data.inbox;
    window.__premiumCache = data.premiumUsers;
    pendingCache = data.pendingUploads;

    $("totalUsers").textContent = Object.keys(userCache).length;
    $("totalApps").textContent = Object.keys(appCache).length;
    $("pending").textContent = Object.values(requestCache).filter(x => x?.status === "pending").length;
    $("pendingApk").textContent = Object.keys(pendingCache).length;

    $("premiumEnabled").value = String(data.settings.premiumEnabled !== false);
    $("helpUrl").value = data.settings.helpUrl || "";
    $("subscriptionUrl").value = data.settings.subscriptionUrl || data.settings.helpUrl || "";

    renderRequests();
    renderUsers();
    renderPendingUploads();
    renderCatalogue();
  } catch (error) {
    const detail = isAdminError(error)
      ? "Firebase Rules-এ users, inbox, premiumUsers, pendingUploads ও premiumRequests-এর admin read/write permission চেক করো।"
      : error.message;
    msg("loginMsg", "Dashboard load failed: " + detail);
  }
}

function renderRequests() {
  const rows = Object.entries(requestCache);
  $("requests").innerHTML = rows.map(([id, x]) => `
    <div class="request">
      <b>${esc(x.username ? "@" + x.username : "Telegram ID " + (x.telegramId || "Unknown"))}</b>
      <span> — ${esc(x.status || "pending")}</span>
      ${x.status === "pending" ? `
        <div>
          <button data-approve="${esc(id)}">APPROVE</button>
          <button class="danger" data-reject="${esc(id)}">REJECT</button>
        </div>` : ""}
    </div>`).join("") || "No requests.";
  document.querySelectorAll("[data-approve]").forEach(b =>
    b.addEventListener("click", () => approveRequest(b.dataset.approve)));
  document.querySelectorAll("[data-reject]").forEach(b =>
    b.addEventListener("click", () => decideRequest(b.dataset.reject, "rejected")));
}

async function approveRequest(id) {
  const request = requestCache[id];
  if (!request?.telegramId) return alert("Request has no Telegram ID.");
  const raw = prompt("Premium duration in days (0 = no expiry):", "30");
  if (raw === null) return;
  const days = Number(raw);
  if (!Number.isInteger(days) || days < 0 || days > 3650) return alert("Enter 0–3650 days.");
  const premium = {
    active: true,
    expiresAt: days === 0 ? null : Date.now() + days * 86400000,
    updatedAt: Date.now(),
    updatedBy: auth.currentUser.uid
  };
  try {
    await update(ref(db, "premiumUsers/" + request.telegramId), premium);
    await decideRequest(id, "approved");
  } catch (error) {
    alert("Could not approve: " + error.message);
  }
}

async function decideRequest(id, status) {
  try {
    await update(ref(db, "premiumRequests/" + id), {
      status, reviewedAt: Date.now(), reviewedBy: auth.currentUser.uid
    });
    await loadDashboard();
  } catch (error) {
    alert("Request update failed: " + error.message);
  }
}

function renderPendingUploads() {
  const rows = Object.entries(pendingCache);
  $("pendingUploads").innerHTML = rows.map(([id, x]) => `
    <div class="request">
      <b>${esc(x.fileName || "APK file")}</b>
      <p class="muted">Channel: ${esc(x.channelId || "")} · Message: ${esc(x.messageId || "")}</p>
      <label>APP NAME</label>
      <input id="pending-name-${esc(id)}" value="${esc((x.fileName || "Application").replace(/\.apk$/i, ""))}">
      <label>VERSION</label>
      <input id="pending-version-${esc(id)}" placeholder="1.0.0">
      <label>DESCRIPTION</label>
      <input id="pending-desc-${esc(id)}" placeholder="Short description">
      <button data-pending-approve="${esc(id)}">ADD TO STORE</button>
      <button class="danger" data-pending-reject="${esc(id)}">DISMISS</button>
    </div>`).join("") || "No pending APK uploads.";
  document.querySelectorAll("[data-pending-approve]").forEach(b =>
    b.addEventListener("click", () => approvePendingUpload(b.dataset.pendingApprove)));
  document.querySelectorAll("[data-pending-reject]").forEach(b =>
    b.addEventListener("click", () => dismissPendingUpload(b.dataset.pendingReject)));
}

async function approvePendingUpload(id) {
  const item = pendingCache[id];
  const name = $("pending-name-" + id)?.value.trim();
  const version = $("pending-version-" + id)?.value.trim();
  const description = $("pending-desc-" + id)?.value.trim();
  if (!item?.fileId || !name) return alert("APK file ID or app name is missing.");
  try {
    await set(push(ref(db, "apps")), {
      name, version, description,
      fileId: item.fileId,
      fileName: item.fileName || "",
      fileSize: item.fileSize || 0,
      active: true,
      createdAt: Date.now(),
      createdBy: auth.currentUser.uid
    });
    await remove(ref(db, "pendingUploads/" + id));
    await loadDashboard();
  } catch (error) {
    alert("Could not add APK: " + error.message);
  }
}

async function dismissPendingUpload(id) {
  if (!confirm("Dismiss this pending APK upload?")) return;
  try {
    await remove(ref(db, "pendingUploads/" + id));
    await loadDashboard();
  } catch (error) {
    alert("Could not dismiss: " + error.message);
  }
}

function renderUsers() {
  const q = ($("userSearch").value || "").trim().toLowerCase();
  const rows = Object.entries(userCache).filter(([id, u]) => {
    const searchable = [id, u.username, u.firstName, u.lastName, u.lastMessage].join(" ").toLowerCase();
    return searchable.includes(q);
  });
  $("users").innerHTML = rows.map(([id, u]) => {
    const premium = window.__premiumCache?.[id];
    const active = premium?.active === true && (!premium.expiresAt || premium.expiresAt > Date.now());
    return `<div class="request">
      <b>${esc([u.firstName, u.lastName].filter(Boolean).join(" ") || "Telegram user")}</b>
      <p class="muted">ID: ${esc(id)} · ${esc(u.username ? "@" + u.username : "No username")}</p>
      <p>Last message: ${esc(u.lastMessage || "No text message")}</p>
      <p>Messages recorded: ${esc(u.messageCount || 0)} · Premium: <b>${active ? "ON" : "OFF"}</b></p>
      <button data-inbox="${esc(id)}">VIEW MESSAGES</button>
      <button data-premium-on="${esc(id)}">PREMIUM ON</button>
      <button class="danger" data-premium-off="${esc(id)}">PREMIUM OFF</button>
    </div>`;
  }).join("") || "No users found.";
  document.querySelectorAll("[data-inbox]").forEach(b =>
    b.addEventListener("click", () => showInbox(b.dataset.inbox)));
  document.querySelectorAll("[data-premium-on]").forEach(b =>
    b.addEventListener("click", () => setPremium(b.dataset.premiumOn, true)));
  document.querySelectorAll("[data-premium-off]").forEach(b =>
    b.addEventListener("click", () => setPremium(b.dataset.premiumOff, false)));
}

async function setPremium(telegramId, active) {
  let expiresAt = null;
  if (active) {
    const raw = prompt("Premium duration in days (0 = no expiry):", "30");
    if (raw === null) return;
    const days = Number(raw);
    if (!Number.isInteger(days) || days < 0 || days > 3650) return alert("Enter 0–3650 days.");
    expiresAt = days === 0 ? null : Date.now() + days * 86400000;
  }
  try {
    await set(ref(db, "premiumUsers/" + telegramId), {
      active, expiresAt, updatedAt: Date.now(), updatedBy: auth.currentUser.uid
    });
    await loadDashboard();
  } catch (error) {
    alert("Premium update failed: " + error.message);
  }
}

function showInbox(telegramId) {
  const messages = Object.values(inboxCache[telegramId] || {}).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  $("inbox").innerHTML = `<h3>Telegram ID: ${esc(telegramId)}</h3>` +
    (messages.map(m => `<div class="request">
      <small>${esc(m.type || "message")} · ${m.createdAt ? new Date(m.createdAt).toLocaleString() : ""}</small>
      <p>${esc(m.text || "[No text content saved]")}</p>
    </div>`).join("") || "No messages saved for this user.");
}

function renderCatalogue() {
  const rows = Object.entries(appCache);
  $("catalogue").innerHTML = rows.map(([id, x]) => `
    <div class="catalogue-item">
      <b>${esc(x.name || "Unnamed")}</b> — ${esc(x.version || "")}
      <span>${x.active === false ? "INACTIVE" : "ACTIVE"}</span>
      <button data-toggle-app="${esc(id)}">${x.active === false ? "ACTIVATE" : "DISABLE"}</button>
      <button class="danger" data-delete="${esc(id)}">DELETE</button>
    </div>`).join("") || "No apps.";
  document.querySelectorAll("[data-toggle-app]").forEach(b =>
    b.addEventListener("click", async () => {
      const id = b.dataset.toggleApp;
      try {
        await update(ref(db, "apps/" + id), { active: appCache[id]?.active === false });
        await loadDashboard();
      } catch (error) { alert("App update failed: " + error.message); }
    }));
  document.querySelectorAll("[data-delete]").forEach(b =>
    b.addEventListener("click", async () => {
      if (!confirm("Delete this app record?")) return;
      try { await remove(ref(db, "apps/" + b.dataset.delete)); await loadDashboard(); }
      catch (error) { alert("Delete failed: " + error.message); }
    }));
}

$("userSearch").addEventListener("input", renderUsers);
$("refresh").addEventListener("click", loadDashboard);

$("saveSettings").addEventListener("click", async () => {
  try {
    await update(ref(db, "settings"), {
      premiumEnabled: $("premiumEnabled").value === "true",
      helpUrl: $("helpUrl").value.trim(),
      subscriptionUrl: $("subscriptionUrl").value.trim()
    });
    msg("settingsMsg", "Settings saved.");
  } catch (error) {
    msg("settingsMsg", "Save failed: " + error.message);
  }
});
