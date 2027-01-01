
import admin from "firebase-admin";

function db() {
  if (!admin.apps.length) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (!raw) throw new Error("Missing FIREBASE_SERVICE_ACCOUNT_JSON");

    admin.initializeApp({
      credential: admin.credential.cert(JSON.parse(raw)),
      databaseURL: process.env.FIREBASE_DATABASE_URL
    });
  }

  return admin.database();
}

async function saveUserMessage(message) {
  const user = message.from;
  if (!user?.id || message.chat?.type !== "private") return;

  const database = db();
  const uid = String(user.id);
  const userRef = database.ref("users/" + uid);

  const text = String(
    message.text || message.caption || ""
  ).slice(0, 4000);

  const record = {
    messageId: message.message_id,
    text,
    type: message.photo ? "photo" :
          message.document ? "document" :
          message.video ? "video" :
          message.voice ? "voice" :
          message.text ? "text" : "other",
    createdAt: (message.date || Math.floor(Date.now() / 1000)) * 1000
  };

  await userRef.update({
    telegramId: uid,
    firstName: user.first_name || "",
    lastName: user.last_name || "",
    username: user.username || "",
    languageCode: user.language_code || "",
    lastMessage: text || "[" + record.type + "]",
    lastMessageAt: record.createdAt,
    lastSeen: Date.now()
  });

  await userRef.child("messageCount").transaction(
    count => (count || 0) + 1
  );

  await database.ref("inbox/" + uid + "/" + message.message_id)
    .set(record);
}

async function saveChannelAPK(post) {
  const doc = post.document;

  if (!doc || !String(doc.file_name || "").toLowerCase().endsWith(".apk")) {
    return;
  }

  const channelId = String(post.chat?.id ?? "");

  if (
    process.env.TELEGRAM_CHANNEL_ID &&
    channelId !== String(process.env.TELEGRAM_CHANNEL_ID)
  ) return;

  const record = {
    fileId: doc.file_id,
    fileUniqueId: doc.file_unique_id,
    fileName: doc.file_name,
    fileSize: doc.file_size || 0,
    mimeType: doc.mime_type || "application/vnd.android.package-archive",
    channelId,
    messageId: post.message_id,
    status: "pending",
    createdAt: Date.now()
  };

  const key = channelId + "_" + post.message_id;

  await db().ref("pendingUploads/" + key).set(record);
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({
      ok: false,
      error: "Method not allowed"
    });
  }

  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;

  if (
    !secret ||
    req.headers["x-telegram-bot-api-secret-token"] !== secret
  ) {
    return res.status(401).json({
      ok: false,
      error: "Unauthorized"
    });
  }

  try {
    const update = req.body || {};

    if (update.message) {
      await saveUserMessage(update.message);
    }

    if (update.channel_post) {
      await saveChannelAPK(update.channel_post);
    }

    return res.status(200).json({ ok: true });

  } catch (error) {
    console.error("Webhook error:", error);

    return res.status(500).json({
      ok: false,
      error: "Internal server error"
    });
  }
}
