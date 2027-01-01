import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getDatabase,
  ref,
  get
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { firebaseConfig } from "./firebase-config.js";

const firebaseApp = initializeApp(firebaseConfig);
const db = getDatabase(firebaseApp);

const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();

const $ = id => document.getElementById(id);

let records = [];

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

async function load() {
  $("apps").innerHTML = '<div class="empty">LOADING APPLICATIONS...</div>';

  try {
    const snapshot = await get(ref(db, "apps"));

    records = snapshot.exists()
      ? Object.entries(snapshot.val())
          .map(([id, app]) => ({ id, ...app }))
          .filter(app => app.active !== false)
      : [];

    render(records);
  } catch (error) {
    console.error("App loading error:", error);
    $("apps").innerHTML =
      '<div class="empty">STORE CONNECTION FAILED. PLEASE TRY AGAIN.</div>';
    $("appCount").textContent = "0 APPS";
  }

  try {
    const settingsSnap = await get(ref(db, "settings"));
    const settings = settingsSnap.val() || {};

    $("premiumBtn").style.display =
      settings.premiumEnabled === false ? "none" : "block";

    $("premiumBtn").onclick = requestPremium;

    $("helpBtn").onclick = () => {
      const url = settings.helpUrl || "";

      if (!url) {
        alert("Support link is not configured.");
        return;
      }

      if (tg?.openLink) tg.openLink(url);
      else window.open(url, "_blank");
    };
  } catch (error) {
    console.error("Settings loading error:", error);
    $("premiumBtn").onclick = requestPremium;
    $("helpBtn").onclick = () => alert("Support link is not configured.");
  }
}

function render(list) {
  $("appCount").textContent = list.length + " APPS";

  if (!list.length) {
    $("apps").innerHTML =
      '<div class="empty">NO APPLICATIONS FOUND.</div>';
    return;
  }

  $("apps").innerHTML = list.map(app => `
    <article class="app">
      <span class="tag">● VERIFIED ARCHIVE</span>
      <h3>${escapeHtml(app.name || "Unnamed App")}</h3>
      <div class="tag">VERSION ${escapeHtml(app.version || "N/A")}</div>
      <p>${escapeHtml(app.description || "")}</p>
      <button data-id="${escapeHtml(app.id)}">DOWNLOAD APK</button>
    </article>
  `).join("");

  document.querySelectorAll("[data-id]").forEach(button => {
    button.onclick = () => download(button.dataset.id);
  });
}

async function requestPremium() {
  if (!tg?.initData) {
    alert("Please open the Store from the Telegram bot.");
    return;
  }

  const button = $("premiumBtn");
  button.disabled = true;

  try {
    const response = await fetch("/api/download", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "premium-request",
        initData: tg.initData
      })
    });

    const result = await response.json();

    if (!response.ok || !result.ok) {
      throw new Error(result.error || "Premium request failed.");
    }

    alert(result.message || "Premium request sent successfully.");
  } catch (error) {
    console.error("Premium request error:", error);
    alert(error.message || "Premium request failed.");
  } finally {
    button.disabled = false;
  }
}

async function download(id) {
  if (!tg?.initData) {
    alert("Please open the Store from the Telegram bot.");
    return;
  }

  try {
    const response = await fetch("/api/download", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "download",
        id,
        initData: tg.initData
      })
    });

    const result = await response.json();

    if (response.status === 403) {
      alert("Premium subscription required. Contact Admin.");
      return;
    }

    if (!response.ok || !result.ok || !result.downloadUrl) {
      throw new Error(result.error || "Download failed.");
    }

    window.location.href = result.downloadUrl;

  } catch (error) {
    console.error("Download error:", error);
    alert(error.message || "Download failed.");
  }
}

$("search").addEventListener("input", event => {
  const query = event.target.value.trim().toLowerCase();

  render(records.filter(app =>
    String(app.name || "").toLowerCase().includes(query)
  ));
});

load();
