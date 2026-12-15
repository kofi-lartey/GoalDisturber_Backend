const BASE = process.env.BREVO_API_URL || 'https://api.brevo.com/v3';
const KEY = process.env.BREVO_API_KEY;

// Missing configuration must be loud in production: returning fake success
// made the worker mark notifications "sent" when nothing was delivered.
function notConfigured(varName) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error(`NOT_CONFIGURED: ${varName} is not set (email delivery skipped)`);
  }
  return true;
}

export async function sendEmail({ to, subject, html, text }) {
  if (!KEY) {
    notConfigured('BREVO_API_KEY');
    console.log('[EMAIL:dev]', to, subject);
    return { ok: true, dev: true };
  }
  const sender = process.env.BREVO_SENDER_EMAIL;
  if (!sender) throw new Error('NOT_CONFIGURED: BREVO_SENDER_EMAIL is not set (Brevo rejects mail without a sender)');
  const res = await fetch(`${BASE}/smtp/email`, {
    method: 'POST',
    headers: { 'api-key': KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ sender: { email: sender, name: process.env.BREVO_SENDER_NAME || 'GoalDistuber' }, to: [{ email: to }], subject, htmlContent: html, textContent: text }),
  });
  if (!res.ok) throw new Error(`Brevo ${res.status}: ${await res.text()}`);
  return res.json();
}
