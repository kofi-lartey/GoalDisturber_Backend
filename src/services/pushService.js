export async function sendPush({ subscription, title, body }) {
  if (!process.env.VAPID_PRIVATE_KEY) { console.log('[PUSH:dev]', subscription?.endpoint, title); return { ok: true, dev: true }; }
  // TODO: implement web-push when keys provided
  return { ok: true };
}
