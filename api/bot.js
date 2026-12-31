import { getDb } from './_firebase.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, message: 'Method not allowed' });
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || req.headers['x-telegram-bot-api-secret-token'] !== secret) {
    return res.status(401).json({ success: false, message: 'Unauthorized' });
  }
  try {
    const post = req.body?.channel_post;
    if (!post) return res.status(200).json({ success: true, ignored: true });
    const expectedChat = String(process.env.TELEGRAM_CHANNEL_ID || '');
    if (!expectedChat || String(post.chat?.id) !== expectedChat) {
      console.warn('Ignored channel post from an unconfigured chat.');
      return res.status(200).json({ success: true, ignored: true });
    }
    const doc = post.document;
    if (!doc || !String(doc.file_name || '').toLowerCase().endsWith('.apk')) {
      return res.status(200).json({ success: true, ignored: true, reason: 'Not an APK document' });
    }
    await getDb().ref('pendingUploads/' + post.message_id).set({
      fileId: doc.file_id,
      fileUniqueId: doc.file_unique_id,
      fileName: doc.file_name,
      fileSize: doc.file_size || null,
      messageId: post.message_id,
      channelId: String(post.chat.id),
      uploadedAt: Date.now(),
      status: 'pending'
    });
    return res.status(200).json({ success: true, saved: true });
  } catch (error) {
    console.error('Webhook processing failed:', error.message);
    return res.status(500).json({ success: false, message: 'Webhook processing failed' });
  }
}
