const BASE = process.env.BREVO_API_URL || 'https://api.brevo.com/v3';
const KEY = process.env.BREVO_API_KEY;

export async function sendEmail({ to, subject, html, text }) {
  if (!KEY) { console.log('[EMAIL:dev]', to, subject); return { ok: true, dev: true }; }
  const res = await fetch(`${BASE}/smtp/email`, {
    method: 'POST',
    headers: { 'api-key': KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ sender: { email: process.env.BREVO_SENDER_EMAIL, name: process.env.BREVO_SENDER_NAME || 'GoalDistuber' }, to: [{ email: to }], subject, htmlContent: html, textContent: text }),
  });
  if (!res.ok) throw new Error(`Brevo ${res.status}: ${await res.text()}`);
  return res.json();
}
