const BASE = process.env.MOOLRE_API_URL || 'https://api.moolre.com';
const KEY = process.env.MOOLRE_API_KEY;

export async function sendSms({ to, message }) {
  if (!KEY) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('NOT_CONFIGURED: MOOLRE_API_KEY is not set (SMS delivery skipped)');
    }
    console.log('[SMS:dev]', to, message);
    return { ok: true, dev: true };
  }
  const res = await fetch(`${BASE}/sms/send`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ to, message, sender: process.env.MOOLRE_SENDER_ID }),
  });
  if (!res.ok) throw new Error(`Moolre ${res.status}: ${await res.text()}`);
  return res.json();
}
