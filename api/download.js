import { getDb } from './_firebase.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).send('Method not allowed');
  try {
    const id = String(req.query.id || '');
    if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) return res.status(400).send('Invalid app id');
    const snap = await getDb().ref('apps/' + id).get();
    if (!snap.exists()) return res.status(404).send('App not found');
    const app = snap.val();
    if (app.active === false || app.premium === true) return res.status(403).send('This app is not publicly downloadable');
    if (!app.fileId) return res.status(404).send('APK file is not linked');
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (!token) throw new Error('Missing TELEGRAM_BOT_TOKEN');
    const infoResponse = await fetch(`https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(app.fileId)}`);
    const info = await infoResponse.json();
    if (!info.ok || !info.result?.file_path) return res.status(502).send('Telegram file lookup failed');
    const fileResponse = await fetch(`https://api.telegram.org/file/bot${token}/${info.result.file_path}`);
    if (!fileResponse.ok) return res.status(502).send('Telegram file download failed');
    const bytes = Buffer.from(await fileResponse.arrayBuffer());
    const safeName = String(app.fileName || (app.name || 'application') + '.apk').replace(/[\r\n"\\]/g, '_');
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.setHeader('Content-Length', String(bytes.length));
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).send(bytes);
  } catch (error) {
    console.error('Download failed:', error.message);
    return res.status(500).send('Download service error');
  }
}
