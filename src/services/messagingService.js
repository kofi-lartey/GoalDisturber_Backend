export async function sendWhatsApp({ to, message }) {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_ID;
  if (!token || !phoneId) { console.log('[WHATSAPP:dev]', to, message); return { ok: true, dev: true }; }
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
  if (!token) { console.log('[TELEGRAM:dev]', chatId, message); return { ok: true, dev: true }; }
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text: message }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.ok === false) throw new Error(`Telegram ${res.status}: ${JSON.stringify(data)}`);
  return { ok: true, data };
}
