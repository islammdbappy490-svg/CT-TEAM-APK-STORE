
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      message: "Method not allowed"
    });
  }

  try {
    const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
    const receivedSecret =
      req.headers["x-telegram-bot-api-secret-token"];

    if (!secret || receivedSecret !== secret) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized"
      });
    }

    const update = req.body;
    const post = update?.channel_post;

    if (!post) {
      console.log("Telegram update received:", update?.update_id);

      return res.status(200).json({
        success: true,
        message: "Update received"
      });
    }

    const channelId = post.chat.id;
    const messageId = post.message_id;

    const document = post.document;
    const video = post.video;

    console.log("========== CT TEAM APK STORE ==========");
    console.log("CHANNEL ID:", channelId);
    console.log("CHANNEL NAME:", post.chat.title);
    console.log("MESSAGE ID:", messageId);
    console.log("POST TYPE:", document ? "DOCUMENT" : video ? "VIDEO" : "TEXT");
    console.log("=======================================");

    return res.status(200).json({
      success: true,
      channelId,
      messageId,
      type: document ? "document" : video ? "video" : "text",
      fileName: document?.file_name || null
    });

  } catch (error) {
    console.error("Bot webhook error:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });
  }
}
