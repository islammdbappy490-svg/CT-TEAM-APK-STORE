
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      message: "Method not allowed"
    });
  }

  try {
    const update = req.body;

    // Telegram webhook secret verification
    const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
    const receivedSecret = req.headers["x-telegram-bot-api-secret-token"];

    if (!secret || receivedSecret !== secret) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized"
      });
    }

    // Detect channel post
    const post = update.channel_post;

    if (post) {
      const channelId = post.chat.id;
      const messageId = post.message_id;

      const document = post.document;
      const video = post.video;

      if (document) {
        return res.status(200).json({
          success: true,
          type: "document",
          channelId,
          messageId,
          fileId: document.file_id,
          fileName: document.file_name || "Unknown"
        });
      }

      if (video) {
        return res.status(200).json({
          success: true,
          type: "video",
          channelId,
          messageId,
          fileId: video.file_id
        });
      }

      return res.status(200).json({
        success: true,
        type: "text",
        channelId,
        messageId
      });
    }

    return res.status(200).json({
      success: true,
      message: "Update received"
    });

  } catch (error) {
    console.error("Bot webhook error:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error"
    });
  }
}
