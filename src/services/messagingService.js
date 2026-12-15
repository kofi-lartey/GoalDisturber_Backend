function guard(varName) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error(`NOT_CONFIGURED: ${varName} is not set (delivery skipped)`);
  }
}

export async function sendWhatsApp({ to, message }) {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_ID;
  if (!token || !phoneId) {
    guard('WHATSAPP_TOKEN/WHATSAPP_PHONE_ID');
    console.log('[WHATSAPP:dev]', to, message);
    return { ok: true, dev: true };
  }
  const res = await fetch(`https://graph.facebook.com/v20.0/${phoneId}/messages`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      text: { body: message },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`WhatsApp ${res.status}: ${JSON.stringify(data)}`);
  return { ok: true, data };
}

export async function sendTelegram({ chatId, message }) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    guard('TELEGRAM_BOT_TOKEN');
    console.log('[TELEGRAM:dev]', chatId, message);
    return { ok: true, dev: true };
  }
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text: message }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.ok === false) throw new Error(`Telegram ${res.status}: ${JSON.stringify(data)}`);
  return { ok: true, data };
}

function telegramWebhookUrl() {
  const base = process.env.TELEGRAM_WEBHOOK_BASE_URL || process.env.APP_BASE_URL || process.env.RENDER_EXTERNAL_URL;
  if (!base) return null;
  return `${String(base).replace(/\/+$/, '')}/api/v1/webhooks/telegram`;
}

// Idempotently point Telegram at our webhook so /start linking works
// without a manual setWebhook step. Sends do not depend on this (they use
// the Bot API directly); only inbound linking (/start, /stop, /status) does.
export async function registerTelegramWebhook() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    if (process.env.NODE_ENV === 'production') console.error('[TELEGRAM] TELEGRAM_BOT_TOKEN missing; webhook not registered');
    return { ok: false, reason: 'no-token' };
  }
  const url = telegramWebhookUrl();
  if (!url) {
    console.error('[TELEGRAM] APP_BASE_URL/RENDER_EXTERNAL_URL not set; cannot register webhook');
    return { ok: false, reason: 'no-base-url' };
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, drop_pending_updates: false }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.ok === false) throw new Error(`Telegram setWebhook ${res.status}: ${JSON.stringify(data)}`);
    console.log('[TELEGRAM] webhook registered:', url);
    return { ok: true, url };
  } catch (e) {
    console.error('[TELEGRAM] webhook registration failed:', e.message);
    return { ok: false, reason: e.message };
  }
}

export async function getTelegramWebhookInfo() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return { ok: false, reason: 'no-token' };
  const res = await fetch(`https://api.telegram.org/bot${token}/getWebhookInfo`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.ok === false) throw new Error(`Telegram getWebhookInfo ${res.status}: ${JSON.stringify(data)}`);
  return { ok: true, webhook: data.result || null };
}
