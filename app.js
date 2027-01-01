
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

let settings = {};
let allApps = {};

const $ = id => document.getElementById(id);

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function safeUrl(value) {
  try {
    const url = new URL(String(value || ""));
    return ["https:", "http:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

function showBoot(message = "CONNECTING TO CT TEAM SERVER...") {
  let boot = $("bootScreen");

  if (!boot) {
    boot = document.createElement("div");
    boot.id = "bootScreen";
    boot.style.cssText = `
      position:fixed;inset:0;z-index:99999;
      background:#050807;color:#45ff9a;
      display:flex;flex-direction:column;
      align-items:center;justify-content:center;
      font-family:monospace;text-align:center;
      padding:25px;
    `;
    boot.innerHTML = `
      <div style="font-size:42px;font-weight:900;letter-spacing:5px">CT TEAM</div>
      <div id="bootMessage" style="margin-top:20px;font-size:12px">
        ${esc(message)}
      </div>
      <div style="width:190px;height:3px;background:#17452e;margin-top:22px">
        <div style="height:3px;width:65%;background:#45ff9a"></div>
      </div>
    `;
    document.body.appendChild(boot);
  } else {
    const text = $("bootMessage");
    if (text) text.textContent = message;
    boot.style.display = "flex";
  }
}

function hideBoot() {
  const boot = $("bootScreen");
  if (boot) {
    boot.style.opacity = "0";
    boot.style.transition = "opacity .3s";
    setTimeout(() => boot.remove(), 350);
  }
}

function showMessage(message) {
  alert(message);
}

function openAdminChat() {
  const username = String(settings.adminTelegramUsername || "")
    .trim()
    .replace(/^@/, "");

  if (!username) {
    showMessage("Admin Telegram username is not configured. Contact support.");
    return;
  }

  const url = "https://t.me/" + encodeURIComponent(username);

  if (tg?.openTelegramLink) {
    tg.openTelegramLink(url);
  } else {
    window.open(url, "_blank");
  }
}

function showPremiumPopup() {
  let modal = $("premiumModal");

  if (!modal) {
    modal = document.createElement("div");
    modal.id = "premiumModal";
    modal.style.cssText = `
      position:fixed;inset:0;z-index:9999;
      background:#000d;display:flex;
      align-items:center;justify-content:center;
      padding:20px;
    `;

    modal.innerHTML = `
      <div style="
        width:100%;max-width:350px;
        background:#0b1710;border:1px solid #45ff9a;
        padding:25px;text-align:center;
        color:#e8fff0;font-family:Arial;
      ">
        <div style="font-size:35px;color:#45ff9a">✦</div>
        <h2>PREMIUM ACCESS REQUIRED</h2>
        <p style="color:#91a99a;font-size:13px">
          Premium access is required to download this application.
        </p>
        <button id="premiumContactBtn" style="width:100%;margin-top:12px">
          GET PREMIUM ACCESS
        </button>
        <button id="premiumCloseBtn" style="
          width:100%;margin-top:10px;
          border-color:#32624a;background:#0a120e;color:#d6f5e1
        ">
          CLOSE
        </button>
      </div>
    `;

    document.body.appendChild(modal);

    $("premiumContactBtn").addEventListener("click", () => {
      openAdminChat();
    });

    $("premiumCloseBtn").addEventListener("click", () => {
      modal.remove();
    });
  }
}

function renderApps() {
  const container = $("apps");
  if (!container) return;

  const query = ($("search")?.value || "").trim().toLowerCase();

  const apps = Object.entries(allApps).filter(([id, app]) => {
    if (!app || app.active === false) return false;

    const text = [
      app.name,
      app.version,
      app.description,
      id
    ].join(" ").toLowerCase();

    return text.includes(query);
  });

  const count = $("appCount");
  if (count) count.textContent = `${apps.length} APPS`;

  if (!apps.length) {
    container.innerHTML = `
      <div class="empty">NO APPLICATIONS FOUND</div>
    `;
    return;
  }

  container.innerHTML = apps.map(([id, app]) => {
    const icon = safeUrl(app.iconUrl);
    const video = safeUrl(app.videoUrl);

    return `
      <article class="app">
        ${
          icon
            ? `<img src="${esc(icon)}" alt="${esc(app.name)}"
                 style="width:72px;height:72px;object-fit:cover;
                 border-radius:14px;border:1px solid #17452e">`
            : `<div style="
                 width:72px;height:72px;display:grid;
                 place-items:center;background:#10251a;
                 border:1px solid #45ff9a;color:#45ff9a;
                 font-size:25px;font-weight:bold
               ">CT</div>`
        }

        <h3>${esc(app.name || "Unnamed Application")}</h3>

        <div class="tag">VERSION: ${esc(app.version || "N/A")}</div>

        <p>${esc(app.description || "No description available.")}</p>

        ${
          video
            ? `<button class="secondary"
                 data-preview="${esc(id)}"
                 style="width:100%;margin-bottom:9px">
                 ▶ WATCH APP PREVIEW
               </button>`
            : ""
        }

        <button class="primary"
          data-download="${esc(id)}"
          style="width:100%">
          DOWNLOAD APK
        </button>
      </article>
    `;
  }).join("");

  container.querySelectorAll("[data-download]").forEach(button => {
    button.addEventListener("click", () => {
      download(button.dataset.download);
    });
  });

  container.querySelectorAll("[data-preview]").forEach(button => {
    button.addEventListener("click", () => {
      showPreview(button.dataset.preview);
    });
  });
}

function showPreview(id) {
  const app = allApps[id];
  const videoUrl = safeUrl(app?.videoUrl);

  if (!videoUrl) {
    showMessage("Preview video is not available.");
    return;
  }

  let modal = $("videoPreviewModal");

  if (modal) modal.remove();

  modal = document.createElement("div");
  modal.id = "videoPreviewModal";
  modal.style.cssText = `
    position:fixed;inset:0;z-index:10000;
    background:#000e;display:flex;
    align-items:center;justify-content:center;padding:18px;
  `;

  modal.innerHTML = `
    <div style="
      width:100%;max-width:550px;background:#0b1710;
      border:1px solid #45ff9a;padding:15px;
    ">
      <div style="
        display:flex;justify-content:space-between;
        align-items:center;color:#45ff9a;margin-bottom:12px
      ">
        <b>${esc(app.name || "APP PREVIEW")}</b>
        <button id="closePreview" style="padding:7px 12px">✕</button>
      </div>

      <video
        src="${esc(videoUrl)}"
        controls
        playsinline
        preload="metadata"
        style="width:100%;max-height:65vh;background:#000"
      ></video>
    </div>
  `;

  document.body.appendChild(modal);

  $("closePreview").addEventListener("click", () => {
    modal.remove();
  });
}

async function loadSettings() {
  try {
    const snapshot = await get(ref(db, "settings"));
    settings = snapshot.val() || {};
  } catch (error) {
    console.error("Settings error:", error);
    settings = {};
  }

  const premiumButton = $("premiumBtn");
  if (premiumButton) {
    premiumButton.style.display =
      settings.premiumEnabled === false ? "none" : "";
  }

  const helpButton = $("helpBtn");
  if (helpButton) {
    helpButton.onclick = () => {
      const helpUrl = safeUrl(settings.helpUrl);

      if (helpUrl) {
        if (tg?.openTelegramLink && helpUrl.includes("t.me/")) {
          tg.openTelegramLink(helpUrl);
        } else {
          window.open(helpUrl, "_blank");
        }
      } else {
        openAdminChat();
      }
    };
  }
}

async function loadApps() {
  const snapshot = await get(ref(db, "apps"));
  allApps = snapshot.val() || {};
  renderApps();
}

async function download(id) {
  if (!tg?.initData) {
    showMessage("Open this app from the Telegram bot.");
    return;
  }

  try {
    const response = await fetch("/api/download", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        action: "download",
        id,
        initData: tg.initData
      })
    });

    const result = await response.json();

    if (response.status === 403) {
      showPremiumPopup();
      return;
    }

    if (!response.ok || !result.ok || !result.downloadUrl) {
      throw new Error(result.error || "Download failed.");
    }

    window.location.href = result.downloadUrl;

  } catch (error) {
    showMessage(error.message || "Download failed.");
  }
}

async function startApp() {
  showBoot();

  try {
    await loadSettings();
    await loadApps();

    const premiumButton = $("premiumBtn");
    if (premiumButton) {
      premiumButton.onclick = openAdminChat;
    }

    const search = $("search");
    if (search) {
      search.addEventListener("input", renderApps);
    }

    hideBoot();

  } catch (error) {
    console.error("Store loading error:", error);

    showBoot("SERVER CONNECTION FAILED");

    const container = $("apps");
    if (container) {
      container.innerHTML = `
        <div class="empty">
          SERVER CONNECTION FAILED. PLEASE REFRESH.
        </div>
      `;
    }
  }
}

startApp();
