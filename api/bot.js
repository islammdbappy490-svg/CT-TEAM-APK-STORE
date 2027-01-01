import admin from "firebase-admin";

function db() {
  if (!admin.apps.length) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (!raw) throw new Error("Missing Firebase service account");

    admin.initializeApp({
      credential: admin.credential.cert(JSON.parse(raw)),
      databaseURL: process.env.FIREBASE_DATABASE_URL
    });
  }

  return admin.database();
}

async function sendStartMenu(message) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("Missing bot token");

  const webAppUrl =
    process.env.WEB_APP_URL ||
    "https://ct-team-apk-store.vercel.app/";

  const response = await fetch(
    `https://api.telegram.org/bot${token}/sendMessage`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: message.chat.id,
        text:
          "Welcome to CT TEAM APK STORE!\n\n" +
          "Open the Store below to browse available applications.",
        reply_markup: {
          inline_keyboard: [[
            {
              text: "🚀 OPEN CT TEAM APK STORE",
              web_app: { url: webAppUrl }
            }
          ]]
        }
      })
    }
  );

  const result = await response.json();

  if (!response.ok || !result.ok) {
    throw new Error(result.description || "Telegram sendMessage failed");
  }
}

async function saveUserMessage(message) {
  const user = message.from;

  if (!user?.id || message.chat?.type !== "private") return;

  const database = db();
  const uid = String(user.id);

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

  const userRef = database.ref("users/" + uid);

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
  ) {
    return;
  }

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

      const command = String(update.message.text || "")
        .trim()
        .split(/\s+/)[0]
        .split("@")[0];

      if (command === "/start") {
        await sendStartMenu(update.message);
      }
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
