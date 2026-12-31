CT TEAM APK STORE - TELEGRAM CHANNEL STORAGE UPDATE

Files in this package replace admin.html, admin.js, app.js and add api/bot.js, api/download.js, package.json. Keep existing style.css, firebase-config.js and vercel.json.

Required Vercel Environment Variables:
TELEGRAM_BOT_TOKEN = current BotFather token
TELEGRAM_WEBHOOK_SECRET = same secret used in Telegram setWebhook
TELEGRAM_CHANNEL_ID = -1005694254772
FIREBASE_DATABASE_URL = https://ct-team-apk-store-default-rtdb.firebaseio.com
FIREBASE_SERVICE_ACCOUNT_JSON = full service account JSON (keep secret)

After committing files and deployment is Ready, set webhook again:
https://api.telegram.org/bot<BOT_TOKEN>/setWebhook?url=https://ct-team-apk-store.vercel.app/api/bot&secret_token=<WEBHOOK_SECRET>
Use POST with form data in Termux, do not paste secrets into chat.

Firebase RTDB rules must allow Admin SDK server access (Admin SDK bypasses RTDB rules). Client rules should remain restrictive. Existing admins/{uid} admin check must be readable by authenticated admins. Never make database globally writable.

Workflow: post an APK as a DOCUMENT to the configured Telegram channel. Bot webhook writes a pendingUploads record. Admin chooses it and adds it to apps. Download API looks up Telegram file and redirects to the Telegram file URL.

IMPORTANT LIMITATIONS: This version exposes downloads for every active app; premium gating is NOT implemented. Premium approval is intentionally not enabled. Telegram Bot API download size limits and file availability apply. Test with a non-sensitive APK first. Do not use for paid/premium distribution until server-side Telegram Mini App initData validation and premium authorization are implemented and tested.
