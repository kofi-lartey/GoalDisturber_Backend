import { PushSubscription } from '../models/Notification.js';

let webpush = null;
let configured = false;

async function getWebPush() {
  if (webpush) return webpush;
  try {
    const mod = await import('web-push');
    webpush = mod.default || mod;
    return webpush;
  } catch {
    return null;
  }
}

async function ensureConfigured() {
  if (configured) return true;
  const wp = await getWebPush();
  if (!wp) return false;
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || 'mailto:admin@goaldisturber.com';
  if (!pub || !priv) return false;
  wp.setVapidDetails(subject, pub, priv);
  configured = true;
  return true;
}

export async function sendPush({ subscription, title, body, data }) {
  const wp = await getWebPush();
  if (!wp || !(await ensureConfigured())) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('NOT_CONFIGURED: VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY not set or web-push unavailable (push delivery skipped)');
    }
    console.log('[PUSH:dev]', subscription?.endpoint, title);
    return { ok: true, dev: true };
  }
  const payload = JSON.stringify({ title, body, data: data || {} });
  const res = await wp.sendNotification(subscription, payload);
  return { ok: true, statusCode: res.statusCode };
}

export async function sendPushToUser(userId, { title, body, data }) {
  const subs = await PushSubscription.find({ userId }).lean();
  if (!subs.length) return { ok: false, reason: 'no-subscriptions' };
  const results = [];
  for (const sub of subs) {
    try {
      const r = await sendPush({ subscription: { endpoint: sub.endpoint, keys: sub.keys }, title, body, data });
      results.push({ endpoint: sub.endpoint, ok: true, ...r });
    } catch (e) {
      if (e?.statusCode === 404 || e?.statusCode === 410) {
        await PushSubscription.deleteOne({ _id: sub._id }).catch(() => {});
      }
      results.push({ endpoint: sub.endpoint, ok: false, error: e?.message || String(e) });
    }
  }
  return { ok: results.some(r => r.ok), results };
}
