
import {
  initializeApp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";

import {
  getDatabase,
  ref,
  get,
  push,
  set
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

import { firebaseConfig } from "./firebase-config.js";

// Firebase
const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

// Telegram Mini App
const tg = window.Telegram?.WebApp;

tg?.ready();
tg?.expand();

// Helpers
const $ = id => document.getElementById(id);

let records = [];

// Load applications
async function load() {
  try {
    const snap = await get(ref(db, "apps"));

    records = snap.exists()
      ? Object.entries(snap.val())
          .map(([id, value]) => ({
            id,
            ...value
          }))
          .filter(item => item.active !== false)
      : [];

    render(records);

    const settingsSnap = await get(ref(db, "settings"));
    const cfg = settingsSnap.val() || {};

    $("premiumBtn").style.display =
      cfg.premiumEnabled === false ? "none" : "block";

    $("helpBtn").onclick = () => {
      if (cfg.helpUrl) {
        if (tg?.openLink) {
          tg.openLink(cfg.helpUrl);
        } else {
          window.open(cfg.helpUrl, "_blank");
        }
      } else {
        alert("Support link is not configured.");
      }
    };

    $("premiumBtn").onclick = requestPremium;

  } catch (error) {
    console.error("Store loading error:", error);

    $("apps").innerHTML =
      '<div class="empty">STORE CONNECTION FAILED. CHECK FIREBASE CONFIGURATION.</div>';
  }
}

// Escape HTML
function esc(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]
  );
}

// Render application list
function render(list) {
  $("appCount").textContent = list.length + " APPS";

  $("apps").innerHTML = list.length
    ? list.map(item => `
        <article class="app">

          <span class="tag">
            ● VERIFIED ARCHIVE
          </span>

          <h3>${esc(item.name || "Unnamed App")}</h3>

          <div class="tag">
            VERSION ${esc(item.version || "N/A")}
          </div>

          <p>${esc(item.description || "")}</p>

          <button
            type="button"
            data-id="${esc(item.id)}">
            DOWNLOAD APK
          </button>

        </article>
      `).join("")
    : '<div class="empty">NO APPLICATIONS FOUND.</div>';

  document.querySelectorAll("[data-id]").forEach(button => {
    button.onclick = () => download(button.dataset.id);
  });
}

// Download APK in external browser
function download(id) {
  if (!id) {
    alert("Invalid application.");
    return;
  }

  const url =
    window.location.origin +
    "/api/download?id=" +
    encodeURIComponent(id);

  if (tg?.openLink) {
    tg.openLink(url);
  } else {
    window.open(url, "_blank");
  }
}

// Premium request
async function requestPremium() {
  const user = tg?.initDataUnsafe?.user;

  if (!user?.id) {
    alert("Open this app from the Telegram bot.");
    return;
  }

  try {
    await set(
      push(ref(db, "premiumRequests")),
      {
        telegramId: String(user.id),
        username: user.username || "",
        status: "pending",
        createdAt: Date.now()
      }
    );

    alert("Premium request submitted for admin review.");

  } catch (error) {
    console.error("Premium request error:", error);
    alert("Premium request failed. Please try again.");
  }
}

// Search applications
$("search").addEventListener("input", event => {
  const query = event.target.value.toLowerCase().trim();

  render(
    records.filter(item =>
      (item.name || "").toLowerCase().includes(query)
    )
  );
});

// Start
load();
