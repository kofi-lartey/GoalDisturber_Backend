export async function sendWhatsApp({ to, message }) {
  if (!process.env.WHATSAPP_TOKEN) { console.log('[WHATSAPP:dev]', to, message); return { ok: true, dev: true }; }
  // TODO: implement provider call when keys provided
  return { ok: true };
}

export async function sendTelegram({ chatId, message }) {
  if (!process.env.TELEGRAM_BOT_TOKEN) { console.log('[TELEGRAM:dev]', chatId, message); return { ok: true, dev: true }; }
  const res = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text: message }),
  });
  if (!res.ok) throw new Error(`Telegram ${res.status}: ${await res.text()}`);
  return res.json();
}
