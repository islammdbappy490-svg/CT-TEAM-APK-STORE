import admin from "firebase-admin";
import { Readable } from "node:stream";
import {
  createHmac,
  createHash,
  randomBytes,
  timingSafeEqual
} from "node:crypto";

function getDB() {
  if (!admin.apps.length) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (!raw) throw new Error("Missing service account");

    admin.initializeApp({
      credential: admin.credential.cert(JSON.parse(raw)),
      databaseURL: process.env.FIREBASE_DATABASE_URL
    });
  }
  return admin.database();
}

// Verify Telegram Mini App initData on the server
function verifyTelegramInitData(initData) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token || !initData) return null;

  const params = new URLSearchParams(initData);
  const receivedHash = params.get("hash");

  if (!receivedHash || !/^[a-f0-9]{64}$/i.test(receivedHash)) {
    return null;
  }

  params.delete("hash");

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secretKey = createHmac("sha256", "WebAppData")
    .update(token)
    .digest();

  const calculatedHash = createHmac("sha256", secretKey)
    .update(dataCheckString)
    .digest();

  const receivedBuffer = Buffer.from(receivedHash, "hex");

  if (
    receivedBuffer.length !== calculatedHash.length ||
    !timingSafeEqual(receivedBuffer, calculatedHash)
  ) {
    return null;
  }

  const authDate = Number(params.get("auth_date"));
  const now = Math.floor(Date.now() / 1000);

  if (!Number.isFinite(authDate) || authDate > now + 60 || now - authDate > 3600) {
    return null;
  }

  try {
    const user = JSON.parse(params.get("user") || "{}");
    if (!user.id) return null;
    return user;
  } catch {
    return null;
  }
}

async function hasPremium(db, telegramId) {
  const snap = await db.ref(`premiumUsers/${telegramId}`).get();
  if (!snap.exists()) return false;

  const premium = snap.val();
  return premium.active === true &&
    (!premium.expiresAt || Number(premium.expiresAt) > Date.now());
}

function safeAppId(value) {
  const id = String(value || "");
  return /^[A-Za-z0-9_-]{5,100}$/.test(id) ? id : null;
}

export default async function handler(req, res) {
  const db = getDB();

  // STEP 1: Secure POST requests from Telegram Mini App
  if (req.method === "POST") {
    try {
      const { action, id, initData } = req.body || {};
      const user = verifyTelegramInitData(initData);

      if (!user) {
        return res.status(401).json({
          ok: false,
          error: "Telegram verification failed. Reopen the app from Telegram."
        });
      }

      const telegramId = String(user.id);

      // Premium request for Admin Panel
      if (action === "premium-request") {
        const existing = await db.ref("premiumRequests")
          .orderByChild("telegramId")
          .equalTo(telegramId)
          .get();

        let pending = false;
        existing.forEach(child => {
          if (child.val()?.status === "pending") pending = true;
        });

        if (pending) {
          return res.status(200).json({
            ok: true,
            message: "A request is already pending."
          });
        }

        await db.ref("premiumRequests").push({
          telegramId,
          username: String(user.username || ""),
          firstName: String(user.first_name || ""),
          status: "pending",
          createdAt: Date.now()
        });

        return res.status(200).json({ ok: true });
      }

      // Secure download ticket
      if (action !== "download") {
        return res.status(400).json({ ok: false, error: "Invalid action" });
      }

      const appId = safeAppId(id);
      if (!appId) {
        return res.status(400).json({ ok: false, error: "Invalid app ID" });
      }

      if (!(await hasPremium(db, telegramId))) {
        return res.status(403).json({
          ok: false,
          error: "Premium subscription required."
        });
      }

      const appSnap = await db.ref(`apps/${appId}`).get();
      if (!appSnap.exists() || appSnap.val()?.active === false) {
        return res.status(404).json({ ok: false, error: "App not found" });
      }

      const ticket = randomBytes(32).toString("hex");
      const ticketHash = createHash("sha256").update(ticket).digest("hex");

      await db.ref(`downloadTickets/${ticketHash}`).set({
        appId,
        telegramId,
        expiresAt: Date.now() + 60000,
        used: false
      });

      return res.status(200).json({
        ok: true,
        downloadUrl: `/api/download?id=${encodeURIComponent(appId)}&ticket=${ticket}`
      });

    } catch (error) {
      console.error("Download authorization error:", error);
      return res.status(500).json({ ok: false, error: "Server error" });
    }
  }

  // STEP 2: Consume one-time ticket and stream APK
  if (req.method === "GET") {
    try {
      const appId = safeAppId(req.query.id);
      const ticket = String(req.query.ticket || "");

      if (!appId || !/^[a-f0-9]{64}$/i.test(ticket)) {
        return res.status(400).send("Invalid download request");
      }

      const ticketHash = createHash("sha256").update(ticket).digest("hex");
      const ticketRef = db.ref(`downloadTickets/${ticketHash}`);

      const result = await ticketRef.transaction(current => {
        if (
          !current ||
          current.used === true ||
          current.appId !== appId ||
          Number(current.expiresAt) < Date.now()
        ) {
          return;
        }

        return { ...current, used: true, usedAt: Date.now() };
      });

      if (!result.committed || !result.snapshot.exists()) {
        return res.status(403).send("Download link expired or already used");
      }

      const ticketData = result.snapshot.val();

      // Recheck Premium at the moment of download
      if (!(await hasPremium(db, String(ticketData.telegramId)))) {
        return res.status(403).send("Premium subscription required");
      }

      const appSnap = await db.ref(`apps/${appId}`).get();
      if (!appSnap.exists() || appSnap.val()?.active === false) {
        return res.status(404).send("App not found");
      }

      const app = appSnap.val();
      const token = process.env.TELEGRAM_BOT_TOKEN;

      if (!token || !app.fileId) {
        return res.status(503).send("Download service unavailable");
      }

      const lookup = await fetch(
        "https://api.telegram.org/bot" + token +
        "/getFile?file_id=" + encodeURIComponent(app.fileId)
      );

      const info = await lookup.json();

      if (!lookup.ok || !info.ok || !info.result?.file_path) {
        return res.status(502).send("Telegram file lookup failed");
      }

      const fileURL =
        "https://api.telegram.org/file/bot" +
        token + "/" + info.result.file_path;

      const file = await fetch(fileURL);

      if (!file.ok || !file.body) {
        return res.status(502).send("APK download failed");
      }

      const safeName = String(app.name || "application")
        .replace(/[^a-zA-Z0-9_-]/g, "_")
        .slice(0, 60) || "application";

      res.setHeader("Content-Type", "application/vnd.android.package-archive");
      res.setHeader("Content-Disposition", `attachment; filename="${safeName}.apk"`);
      res.setHeader("Cache-Control", "private, no-store");

      await new Promise((resolve, reject) => {
        const stream = Readable.fromWeb(file.body);
        stream.on("error", reject);
        res.on("finish", resolve);
        res.on("error", reject);
        stream.pipe(res);
      });

    } catch (error) {
      console.error("APK download error:", error);
      if (!res.headersSent) return res.status(500).send("Download failed");
      res.destroy(error);
    }

    return;
  }

  return res.status(405).send("Method not allowed");
}
