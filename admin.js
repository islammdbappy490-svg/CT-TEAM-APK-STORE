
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
let premiumCache = {};

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  }[c]));
}

function msg(id, text) {
  if ($(id)) $(id).textContent = text;
}

function validUrl(value) {
  if (!value) return "";
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

// LOGIN
$("login").addEventListener("click", async () => {
  const email = $("email").value.trim();
  const password = $("password").value;

  if (!email || !password) {
    return msg("loginMsg", "Email and password required.");
  }

  $("login").disabled = true;

  try {
    await signInWithEmailAndPassword(auth, email, password);
    msg("loginMsg", "Checking admin access...");
  } catch (error) {
    msg("loginMsg", "Login failed: " + error.message);
  } finally {
    $("login").disabled = false;
  }
});

// AUTH CHECK
onAuthStateChanged(auth, async user => {
  if (!user) {
    $("loginBox").classList.remove("hidden");
    $("dashboard").classList.add("hidden");
    return;
  }

  try {
    const adminSnap = await get(ref(db, "admins/" + user.uid));

    if (adminSnap.val() !== true) {
      await signOut(auth);
      msg("loginMsg", "This account is not an authorized administrator.");
      return;
    }

    $("loginBox").classList.add("hidden");
    $("dashboard").classList.remove("hidden");

    await loadDashboard();
  } catch (error) {
    msg("loginMsg", "Admin verification failed: " + error.message);
  }
});

// LOAD DASHBOARD
async function loadDashboard() {
  try {
    const paths = [
      "apps",
      "premiumRequests",
      "settings",
      "users",
      "inbox",
      "premiumUsers",
      "pendingUploads"
    ];

    const snaps = await Promise.all(
      paths.map(path => get(ref(db, path)))
    );

    const data = {};
    paths.forEach((path, index) => {
      data[path] = snaps[index].val() || {};
    });

    appCache = data.apps;
    requestCache = data.premiumRequests;
    userCache = data.users;
    inboxCache = data.inbox;
    premiumCache = data.premiumUsers;
    pendingCache = data.pendingUploads;

    $("totalUsers").textContent = Object.keys(userCache).length;
    $("totalApps").textContent = Object.keys(appCache).length;
    $("pending").textContent =
      Object.values(requestCache).filter(x => x?.status === "pending").length;
    $("pendingApk").textContent = Object.keys(pendingCache).length;

    $("premiumEnabled").value =
      String(data.settings.premiumEnabled !== false);

    $("helpUrl").value = data.settings.helpUrl || "";
    $("subscriptionUrl").value = data.settings.subscriptionUrl || "";
    $("adminTelegramUsername").value =
      data.settings.adminTelegramUsername || "";

    renderRequests();
    renderUsers();
    renderPendingUploads();
    renderCatalogue();

  } catch (error) {
    msg("loginMsg", "Dashboard load failed: " + error.message);
  }
}

// PREMIUM REQUESTS
function renderRequests() {
  $("requests").innerHTML = Object.entries(requestCache).map(([id, x]) => `
    <div class="request">
      <b>${esc(x.username ? "@" + x.username : "Telegram ID " + (x.telegramId || ""))}</b>
      <p>Status: ${esc(x.status || "pending")}</p>
      ${x.status === "pending" ? `
        <button data-approve="${esc(id)}">APPROVE</button>
        <button class="danger" data-reject="${esc(id)}">REJECT</button>
      ` : ""}
    </div>
  `).join("") || "No requests.";

  document.querySelectorAll("[data-approve]").forEach(button => {
    button.onclick = () => approveRequest(button.dataset.approve);
  });

  document.querySelectorAll("[data-reject]").forEach(button => {
    button.onclick = () => decideRequest(button.dataset.reject, "rejected");
  });
}

async function approveRequest(id) {
  const request = requestCache[id];
  if (!request?.telegramId) return alert("Telegram ID missing.");

  const raw = prompt("Premium duration in days (0 = no expiry):", "30");
  if (raw === null) return;

  const days = Number(raw);
  if (!Number.isInteger(days) || days < 0 || days > 3650) {
    return alert("Enter 0–3650 days.");
  }

  try {
    await update(ref(db, "premiumUsers/" + request.telegramId), {
      active: true,
      expiresAt: days === 0 ? null : Date.now() + days * 86400000,
      updatedAt: Date.now(),
      updatedBy: auth.currentUser.uid
    });

    await decideRequest(id, "approved");
  } catch (error) {
    alert("Approval failed: " + error.message);
  }
}

async function decideRequest(id, status) {
  try {
    await update(ref(db, "premiumRequests/" + id), {
      status,
      reviewedAt: Date.now(),
      reviewedBy: auth.currentUser.uid
    });

    await loadDashboard();
  } catch (error) {
    alert("Request update failed: " + error.message);
  }
}

// PENDING TELEGRAM APK UPLOADS
function renderPendingUploads() {
  $("pendingUploads").innerHTML =
    Object.entries(pendingCache).map(([id, x]) => `
      <div class="request">
        <b>${esc(x.fileName || "APK file")}</b>
        <p class="muted">
          Channel: ${esc(x.channelId || "")}
          · Message: ${esc(x.messageId || "")}
        </p>

        <label>APP NAME</label>
        <input id="pending-name-${esc(id)}"
          value="${esc((x.fileName || "Application").replace(/\\.apk$/i, ""))}">

        <label>VERSION</label>
        <input id="pending-version-${esc(id)}" placeholder="1.0.0">

        <label>DESCRIPTION</label>
        <textarea id="pending-desc-${esc(id)}"
          placeholder="Short description"></textarea>

        <label>APP ICON URL</label>
        <input id="pending-icon-${esc(id)}"
          placeholder="https://example.com/icon.png">

        <label>PREVIEW VIDEO URL</label>
        <input id="pending-video-${esc(id)}"
          placeholder="https://example.com/video">

        <button data-pending-approve="${esc(id)}">ADD TO STORE</button>
        <button class="danger" data-pending-reject="${esc(id)}">DISMISS</button>
      </div>
    `).join("") || "No pending APK uploads.";

  document.querySelectorAll("[data-pending-approve]").forEach(button => {
    button.onclick = () => approvePendingUpload(button.dataset.pendingApprove);
  });

  document.querySelectorAll("[data-pending-reject]").forEach(button => {
    button.onclick = () => dismissPendingUpload(button.dataset.pendingReject);
  });
}

async function approvePendingUpload(id) {
  const item = pendingCache[id];

  const name = $("pending-name-" + id)?.value.trim();
  const version = $("pending-version-" + id)?.value.trim();
  const description = $("pending-desc-" + id)?.value.trim();
  const iconUrlRaw = $("pending-icon-" + id)?.value.trim();
  const videoUrlRaw = $("pending-video-" + id)?.value.trim();

  const iconUrl = validUrl(iconUrlRaw);
  const videoUrl = validUrl(videoUrlRaw);

  if (!item?.fileId || !name) {
    return alert("APK file ID or app name is missing.");
  }

  if (iconUrl === null) return alert("Invalid Icon URL.");
  if (videoUrl === null) return alert("Invalid Video URL.");

  try {
    await set(push(ref(db, "apps")), {
      name,
      version,
      description,
      iconUrl,
      videoUrl,
      fileId: item.fileId,
      fileName: item.fileName || "",
      fileSize: item.fileSize || 0,
      active: true,
      createdAt: Date.now(),
      createdBy: auth.currentUser.uid
    });

    await remove(ref(db, "pendingUploads/" + id));
    await loadDashboard();

    alert("App added to store.");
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

// TELEGRAM USERS
function renderUsers() {
  const q = ($("userSearch").value || "").trim().toLowerCase();

  const rows = Object.entries(userCache).filter(([id, user]) => {
    const searchable = [
      id, user.username, user.firstName,
      user.lastName, user.lastMessage
    ].join(" ").toLowerCase();

    return searchable.includes(q);
  });

  $("users").innerHTML = rows.map(([id, user]) => {
    const premium = premiumCache[id];
    const active = premium?.active === true &&
      (!premium.expiresAt || premium.expiresAt > Date.now());

    return `
      <div class="request">
        <b>${esc(
          [user.firstName, user.lastName].filter(Boolean).join(" ")
          || "Telegram user"
        )}</b>

        <p class="muted">
          ID: ${esc(id)} ·
          ${esc(user.username ? "@" + user.username : "No username")}
        </p>

        <p>Last message: ${esc(user.lastMessage || "No text message")}</p>
        <p>Messages: ${esc(user.messageCount || 0)}</p>
        <p>Premium: <b>${active ? "ON" : "OFF"}</b></p>

        <button data-inbox="${esc(id)}">VIEW MESSAGES</button>
        <button data-premium-on="${esc(id)}">PREMIUM ON</button>
        <button class="danger" data-premium-off="${esc(id)}">PREMIUM OFF</button>
      </div>
    `;
  }).join("") || "No users found.";

  document.querySelectorAll("[data-inbox]").forEach(button => {
    button.onclick = () => showInbox(button.dataset.inbox);
  });

  document.querySelectorAll("[data-premium-on]").forEach(button => {
    button.onclick = () => setPremium(button.dataset.premiumOn, true);
  });

  document.querySelectorAll("[data-premium-off]").forEach(button => {
    button.onclick = () => setPremium(button.dataset.premiumOff, false);
  });
}

async function setPremium(telegramId, active) {
  let expiresAt = null;

  if (active) {
    const raw = prompt("Premium duration in days (0 = no expiry):", "30");
    if (raw === null) return;

    const days = Number(raw);
    if (!Number.isInteger(days) || days < 0 || days > 3650) {
      return alert("Enter 0–3650 days.");
    }

    expiresAt = days === 0 ? null : Date.now() + days * 86400000;
  }

  try {
    await set(ref(db, "premiumUsers/" + telegramId), {
      active,
      expiresAt,
      updatedAt: Date.now(),
      updatedBy: auth.currentUser.uid
    });

    await loadDashboard();
  } catch (error) {
    alert("Premium update failed: " + error.message);
  }
}

// USER INBOX
function showInbox(telegramId) {
  const messages = Object.values(inboxCache[telegramId] || {})
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

  $("inbox").innerHTML = `
    <h3>Telegram ID: ${esc(telegramId)}</h3>
    ${messages.map(message => `
      <div class="request">
        <small>
          ${esc(message.type || "message")} ·
          ${message.createdAt
            ? new Date(message.createdAt).toLocaleString()
            : ""}
        </small>
        <p>${esc(message.text || "[No text content saved]")}</p>
      </div>
    `).join("") || "No messages saved for this user."}
  `;
}

// APP CATALOGUE
function renderCatalogue() {
  $("catalogue").innerHTML =
    Object.entries(appCache).map(([id, item]) => `
      <div class="catalogue-item">
        <b>${esc(item.name || "Unnamed")}</b>
        <p>Version: ${esc(item.version || "")}</p>
        <p>Status: ${item.active === false ? "INACTIVE" : "ACTIVE"}</p>

        <label>APP ICON URL</label>
        <input id="icon-${esc(id)}"
          value="${esc(item.iconUrl || "")}"
          placeholder="https://example.com/icon.png">

        <label>PREVIEW VIDEO URL</label>
        <input id="video-${esc(id)}"
          value="${esc(item.videoUrl || "")}"
          placeholder="https://example.com/video">

        <button data-save-media="${esc(id)}">SAVE ICON & VIDEO</button>
        <button data-toggle-app="${esc(id)}">
          ${item.active === false ? "ACTIVATE" : "DISABLE"}
        </button>
        <button class="danger" data-delete="${esc(id)}">DELETE</button>
      </div>
    `).join("") || "No apps loaded.";

  document.querySelectorAll("[data-save-media]").forEach(button => {
    button.onclick = () => saveAppMedia(button.dataset.saveMedia);
  });

  document.querySelectorAll("[data-toggle-app]").forEach(button => {
    button.onclick = async () => {
      const id = button.dataset.toggleApp;

      try {
        await update(ref(db, "apps/" + id), {
          active: appCache[id]?.active === false
        });

        await loadDashboard();
      } catch (error) {
        alert("App update failed: " + error.message);
      }
    };
  });

  document.querySelectorAll("[data-delete]").forEach(button => {
    button.onclick = async () => {
      if (!confirm("Delete this app record?")) return;

      try {
        await remove(ref(db, "apps/" + button.dataset.delete));
        await loadDashboard();
      } catch (error) {
        alert("Delete failed: " + error.message);
      }
    };
  });
}

async function saveAppMedia(id) {
  const iconUrlRaw = $("icon-" + id).value.trim();
  const videoUrlRaw = $("video-" + id).value.trim();

  const iconUrl = validUrl(iconUrlRaw);
  const videoUrl = validUrl(videoUrlRaw);

  if (iconUrl === null) return alert("Invalid Icon URL.");
  if (videoUrl === null) return alert("Invalid Video URL.");

  try {
    await update(ref(db, "apps/" + id), {
      iconUrl,
      videoUrl,
      mediaUpdatedAt: Date.now()
    });

    await loadDashboard();
    alert("Icon and video link saved.");
  } catch (error) {
    alert("Save failed: " + error.message);
  }
}

// SETTINGS
$("saveSettings").addEventListener("click", async () => {
  const username = $("adminTelegramUsername").value
    .trim().replace(/^@/, "");

  const helpUrl = validUrl($("helpUrl").value.trim());
  const subscriptionUrl = validUrl($("subscriptionUrl").value.trim());

  if (helpUrl === null) return msg("settingsMsg", "Invalid Help URL.");
  if (subscriptionUrl === null) {
    return msg("settingsMsg", "Invalid Subscription URL.");
  }

  if (username && !/^[a-zA-Z0-9_]{5,32}$/.test(username)) {
    return msg("settingsMsg", "Invalid Telegram username.");
  }

  try {
    await update(ref(db, "settings"), {
      premiumEnabled: $("premiumEnabled").value === "true",
      adminTelegramUsername: username,
      helpUrl,
      subscriptionUrl
    });

    msg("settingsMsg", "Settings saved.");
  } catch (error) {
    msg("settingsMsg", "Save failed: " + error.message);
  }
});

// SEARCH + REFRESH
$("userSearch").addEventListener("input", renderUsers);
$("refresh").addEventListener("click", loadDashboard);
