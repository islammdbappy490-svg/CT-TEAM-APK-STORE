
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
let settings = {};
let premiumBusy = false;

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function safeUrl(value) {
  try {
    const url = new URL(String(value || ""));
    return ["https:", "http:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

/* ---------------- BOOT SCREEN ---------------- */

function createBootScreen() {
  const boot = document.createElement("div");
  boot.id = "ctBoot";

  boot.innerHTML = `
    <div class="boot-box">
      <div class="boot-logo">CT</div>
      <h2>CT TEAM APK STORE</h2>
      <p class="boot-status">INITIALIZING SYSTEM...</p>
      <div class="boot-track"><span></span></div>
      <div class="boot-log">
        <p>[ OK ] SYSTEM START</p>
        <p>[ OK ] SECURITY CHECK</p>
        <p>[ OK ] ARCHIVE CONNECT</p>
        <p>[ OK ] TELEGRAM SESSION</p>
        <p>[ WAIT ] LOADING STORE...</p>
      </div>
    </div>
  `;

  const style = document.createElement("style");

  style.textContent = `
    #ctBoot {
      position:fixed;
      inset:0;
      z-index:99999;
      background:#020403;
      color:#00ff88;
      display:flex;
      align-items:center;
      justify-content:center;
      font-family:monospace;
      padding:20px;
      transition:opacity .5s ease;
    }

    .boot-box {
      width:100%;
      max-width:390px;
      text-align:center;
    }

    .boot-logo {
      width:85px;
      height:85px;
      border:2px solid #00ff88;
      display:grid;
      place-items:center;
      margin:0 auto 22px;
      font-size:32px;
      font-weight:900;
      box-shadow:0 0 25px #00ff8844;
    }

    .boot-box h2 {
      font-size:19px;
      letter-spacing:3px;
    }

    .boot-status {
      font-size:11px;
      color:#8bffbd;
      margin:22px 0 12px;
    }

    .boot-track {
      height:4px;
      background:#123322;
      overflow:hidden;
    }

    .boot-track span {
      display:block;
      height:100%;
      width:0;
      background:#00ff88;
      animation:ctProgress 5s linear forwards;
      box-shadow:0 0 12px #00ff88;
    }

    .boot-log {
      text-align:left;
      margin-top:22px;
      font-size:10px;
      line-height:1.8;
      color:#6aa987;
    }

    @keyframes ctProgress {
      to { width:100%; }
    }

    #ctBoot.hide {
      opacity:0;
      pointer-events:none;
    }
  `;

  document.head.appendChild(style);
  document.body.appendChild(boot);

  return boot;
}

/* ---------------- POPUP SYSTEM ---------------- */

function createModal() {
  if ($("ctModal")) return;

  const modal = document.createElement("div");
  modal.id = "ctModal";

  modal.innerHTML = `
    <div class="ct-modal-box">
      <button class="ct-close" id="ctClose">×</button>
      <div id="ctModalContent"></div>
    </div>
  `;

  const style = document.createElement("style");

  style.textContent = `
    #ctModal {
      position:fixed;
      inset:0;
      z-index:99990;
      background:#000c;
      display:none;
      align-items:center;
      justify-content:center;
      padding:18px;
    }

    .ct-modal-box {
      position:relative;
      width:100%;
      max-width:420px;
      max-height:85vh;
      overflow:auto;
      background:#07110b;
      border:1px solid #00d978;
      padding:25px 18px;
      box-shadow:0 0 35px #00ff8830;
      color:#eafff1;
    }

    .ct-close {
      position:absolute;
      right:12px;
      top:8px;
      border:0;
      background:transparent;
      color:#00ff88;
      font-size:28px;
      cursor:pointer;
    }

    .ct-modal-box h2 {
      color:#00ff88;
      font-size:19px;
      margin:8px 0 12px;
    }

    .ct-modal-box p {
      color:#a3b9aa;
      font-size:13px;
      line-height:1.6;
    }

    .ct-modal-action {
      width:100%;
      padding:13px;
      margin-top:18px;
      border:1px solid #00ff88;
      background:#00c96b;
      color:#001b0d;
      font-weight:900;
      cursor:pointer;
    }

    .ct-video {
      width:100%;
      aspect-ratio:16/9;
      border:1px solid #176b42;
      background:#000;
      margin-top:15px;
    }

    .ct-video iframe,
    .ct-video video {
      width:100%;
      height:100%;
      border:0;
    }
  `;

  document.head.appendChild(style);
  document.body.appendChild(modal);

  $("ctClose").onclick = closeModal;

  modal.addEventListener("click", event => {
    if (event.target === modal) closeModal();
  });
}

function showModal(html) {
  createModal();
  $("ctModalContent").innerHTML = html;
  $("ctModal").style.display = "flex";
}

function closeModal() {
  const modal = $("ctModal");
  if (!modal) return;

  const frame = modal.querySelector("iframe, video");
  if (frame) {
    frame.src = "";
    frame.pause?.();
  }

  modal.style.display = "none";
}

/* ---------------- PREMIUM POPUP ---------------- */

function showPremiumPopup() {
  showModal(`
    <h2>✦ PREMIUM ACCESS REQUIRED</h2>

    <p>
      This application is available to Premium members only.
      Submit a Premium Request to the Admin.
    </p>

    <button class="ct-modal-action" id="ctGetPremium">
      ✦ GET PREMIUM ACCESS
    </button>
  `);

  $("ctGetPremium").onclick = requestPremium;
}

/* ---------------- PREMIUM REQUEST ---------------- */

async function requestPremium() {
  if (premiumBusy) return;

  if (!tg?.initData) {
    alert("Please open the Store from the Telegram bot.");
    return;
  }

  premiumBusy = true;

  const button = $("ctGetPremium") || $("premiumBtn");

  if (button) {
    button.disabled = true;
    button.textContent = "SENDING REQUEST...";
  }

  try {
    const response = await fetch("/api/download", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        action: "premium-request",
        initData: tg.initData
      })
    });

    const result = await response.json();

    if (!response.ok || !result.ok) {
      throw new Error(result.error || "Premium request failed.");
    }

    showModal(`
      <h2>✓ REQUEST SUBMITTED</h2>
      <p>${escapeHtml(result.message || "Your Premium request has been sent to Admin.")}</p>
      <button class="ct-modal-action" id="ctDone">OK</button>
    `);

    $("ctDone").onclick = closeModal;

  } catch (error) {
    console.error("Premium request error:", error);
    alert(error.message || "Premium request failed.");
  } finally {
    premiumBusy = false;

    const mainButton = $("premiumBtn");
    if (mainButton) {
      mainButton.disabled = false;
      mainButton.textContent = "✦ GET PREMIUM ACCESS";
    }
  }
}

/* ---------------- APP PREVIEW ---------------- */

function getPreviewContent(value) {
  const url = safeUrl(value);

  if (!url) {
    return `<p>Preview video is not available.</p>`;
  }

  const parsed = new URL(url);
  let embedUrl = "";

  if (
    parsed.hostname === "youtu.be" ||
    parsed.hostname.endsWith("youtube.com")
  ) {
    let videoId = "";

    if (parsed.hostname === "youtu.be") {
      videoId = parsed.pathname.slice(1);
    } else if (parsed.pathname === "/watch") {
      videoId = parsed.searchParams.get("v") || "";
    } else if (parsed.pathname.startsWith("/embed/")) {
      videoId = parsed.pathname.split("/")[2] || "";
    }

    if (/^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
      embedUrl = "https://www.youtube-nocookie.com/embed/" +
        encodeURIComponent(videoId);
    }
  }

  if (parsed.hostname === "vimeo.com") {
    const videoId = parsed.pathname.split("/").filter(Boolean).pop();

    if (/^\d+$/.test(videoId || "")) {
      embedUrl = "https://player.vimeo.com/video/" + videoId;
    }
  }

  if (embedUrl) {
    return `
      <div class="ct-video">
        <iframe
          src="${escapeHtml(embedUrl)}"
          allow="accelerometer; autoplay; encrypted-media; picture-in-picture"
          allowfullscreen>
        </iframe>
      </div>
    `;
  }

  if (/\.(mp4|webm|ogg)(\?.*)?$/i.test(url)) {
    return `
      <div class="ct-video">
        <video controls playsinline>
          <source src="${escapeHtml(url)}">
        </video>
      </div>
    `;
  }

  return `
    <p>Open the preview using the link below.</p>
    <button class="ct-modal-action" id="ctOpenPreview">OPEN VIDEO</button>
  `;
}

function watchPreview(app) {
  const url = safeUrl(app.videoUrl);

  if (!url) {
    showModal(`
      <h2>PREVIEW UNAVAILABLE</h2>
      <p>Admin has not added a preview video for this application yet.</p>
    `);
    return;
  }

  showModal(`
    <h2>▶ ${escapeHtml(app.name || "APP PREVIEW")}</h2>
    ${getPreviewContent(url)}
  `);

  const openButton = $("ctOpenPreview");

  if (openButton) {
    openButton.onclick = () => {
      if (tg?.openLink) tg.openLink(url);
      else window.open(url, "_blank");
    };
  }
}

/* ---------------- APP RENDER ---------------- */

function render(list) {
  $("appCount").textContent = list.length + " APPS";

  if (!list.length) {
    $("apps").innerHTML =
      '<div class="empty">NO APPLICATIONS FOUND.</div>';
    return;
  }

  $("apps").innerHTML = list.map(app => {
    const icon = safeUrl(app.iconUrl);

    return `
      <article class="app">

        <span class="tag">● VERIFIED ARCHIVE</span>

        <div class="ct-app-heading">

          ${
            icon
              ? `<img class="ct-app-icon"
                  src="${escapeHtml(icon)}"
                  alt="${escapeHtml(app.name || "App icon")}"
                  loading="lazy"
                  onerror="this.style.display='none'">`
              : `<div class="ct-app-icon ct-no-icon">CT</div>`
          }

          <div class="ct-app-info">
            <h3>${escapeHtml(app.name || "Unnamed App")}</h3>
            <div class="tag">
              VERSION ${escapeHtml(app.version || "N/A")}
            </div>
          </div>

        </div>

        <p>${escapeHtml(app.description || "")}</p>

        <button class="ct-download" data-download="${escapeHtml(app.id)}">
          DOWNLOAD APK
        </button>

        <button class="ct-preview" data-preview="${escapeHtml(app.id)}">
          ▶ WATCH APP PREVIEW
        </button>

      </article>
    `;
  }).join("");

  document.querySelectorAll("[data-download]").forEach(button => {
    button.onclick = () => download(button.dataset.download);
  });

  document.querySelectorAll("[data-preview]").forEach(button => {
    button.onclick = () => {
      const app = records.find(item => item.id === button.dataset.preview);
      if (app) watchPreview(app);
    };
  });
}

/* ---------------- DOWNLOAD ---------------- */

async function download(id) {
  if (!tg?.initData) {
    alert("Please open the Store from the Telegram bot.");
    return;
  }

  const buttons = document.querySelectorAll("[data-download]");

  buttons.forEach(button => {
    if (button.dataset.download === id) {
      button.disabled = true;
      button.textContent = "CHECKING ACCESS...";
    }
  });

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
    console.error("Download error:", error);
    alert(error.message || "Download failed.");
  } finally {
    buttons.forEach(button => {
      if (button.dataset.download === id) {
        button.disabled = false;
        button.textContent = "DOWNLOAD APK";
      }
    });
  }
}

/* ---------------- SEARCH ---------------- */

$("search").addEventListener("input", event => {
  const query = event.target.value.trim().toLowerCase();

  render(records.filter(app =>
    String(app.name || "").toLowerCase().includes(query)
  ));
});

/* ---------------- SETTINGS ---------------- */

async function loadSettings() {
  try {
    const snapshot = await get(ref(db, "settings"));
    settings = snapshot.val() || {};

    $("premiumBtn").style.display =
      settings.premiumEnabled === false ? "none" : "block";

    $("premiumBtn").onclick = requestPremium;

    $("helpBtn").onclick = () => {
      const url = safeUrl(settings.helpUrl);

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
    $("helpBtn").onclick = () => {
      alert("Support link is not configured.");
    };
  }
}

/* ---------------- LOAD APPS ---------------- */

async function loadApps() {
  $("apps").innerHTML =
    '<div class="empty">LOADING APPLICATIONS...</div>';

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
}

/* ---------------- START ---------------- */

async function startStore() {
  const boot = createBootScreen();
  const startTime = Date.now();

  await Promise.all([
    loadApps(),
    loadSettings()
  ]);

  const remaining = Math.max(0, 5000 - (Date.now() - startTime));

  setTimeout(() => {
    boot.classList.add("hide");

    setTimeout(() => {
      boot.remove();
    }, 550);

  }, remaining);
}

startStore();
