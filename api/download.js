
import admin from "firebase-admin";
import { Readable } from "node:stream";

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

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).send("Method not allowed");
  }

  try {
    const id = String(req.query.id || "");

    if (!/^[A-Za-z0-9_-]{5,100}$/.test(id)) {
      return res.status(400).send("Invalid app ID");
    }

    const snap = await getDB().ref("apps/" + id).get();

    if (!snap.exists() || snap.val().active === false) {
      return res.status(404).send("App not found");
    }

    const app = snap.val();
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

    res.setHeader(
      "Content-Type",
      "application/vnd.android.package-archive"
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${safeName}.apk"`
    );
    res.setHeader("Cache-Control", "private, no-store");

    await new Promise((resolve, reject) => {
      const stream = Readable.fromWeb(file.body);
      stream.on("error", reject);
      res.on("finish", resolve);
      res.on("error", reject);
      stream.pipe(res);
    });

  } catch (error) {
    console.error("Download error:", error);

    if (!res.headersSent) {
      return res.status(500).send("Download failed");
    }

    res.destroy(error);
  }
}
