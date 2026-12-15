import mongoose from 'mongoose';
import { pathToFileURL } from 'url';
import { Notification, NotificationPreference } from '../models/Notification.js';
import { Integration } from '../models/Integration.js';
import User from '../models/User.js';
import { sendEmail } from '../services/emailService.js';
import { sendSms } from '../services/smsService.js';
import { sendWhatsApp, sendTelegram } from '../services/messagingService.js';
import { sendPushToUser } from '../services/pushService.js';

const FREQ_MS = { daily: 24 * 60 * 60 * 1000, weekly: 7 * 24 * 60 * 60 * 1000, monthly: 30 * 24 * 60 * 60 * 1000, off: Infinity };

function channelEnabled(settings, channel) {
  const n = settings?.notifications || {};
  if (channel === 'email') return !!n.dailyEmail;
  if (channel === 'push') return !!n.webPush;
  if (channel === 'whatsapp') return !!n.whatsapp;
  if (channel === 'sms') return !!n.sms;
  if (channel === 'telegram') return !!n.telegram;
  return true;
}

function frequencyFor(settings, channel) {
  const n = settings?.notifications || {};
  if (channel === 'email') return n.emailFrequency || 'monthly';
  if (channel === 'sms') return n.smsFrequency || 'weekly';
  if (channel === 'telegram') return n.telegramFrequency || 'daily';
  if (channel === 'whatsapp') return n.whatsappFrequency || 'daily';
  return 'daily';
}

async function dismiss(n) {
  n.status = 'dismissed';
  n.sentAt = new Date();
  await n.save();
}

export const MAX_ATTEMPTS = 3;
export function backoffMs(attempts) {
  const exp = Math.max(0, (attempts || 1) - 1);
  return Math.min(60 * 60 * 1000, 5 * 60 * 1000 * 2 ** exp);
}

function parseHM(value) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(value || ''));
  if (!m) return null;
  const h = Number(m[1]); const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

// If the user's NotificationPreference quiet hours cover `now` (in their
// timezone), returns the Date quiet hours end; otherwise null. External
// channels only — in-app notifications are passive and never deferred.
export function quietDeferUntil(pref, now = new Date()) {
  const q = pref?.quietHours;
  const startM = parseHM(q?.start);
  const endM = parseHM(q?.end);
  if (startM === null || endM === null || startM === endM) return null;
  const tz = pref?.timezone || 'UTC';
  let mins;
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(now);
    const hour = Number(parts.find((p) => p.type === 'hour')?.value);
    const minute = Number(parts.find((p) => p.type === 'minute')?.value);
    mins = hour * 60 + minute;
  } catch {
    return null; // unknown timezone name: do not defer on a guess
  }
  const inQuiet = startM < endM ? (mins >= startM && mins < endM) : (mins >= startM || mins < endM);
  if (!inQuiet) return null;
  let deltaMin = (endM - mins + 1440) % 1440;
  if (deltaMin === 0) deltaMin = 1440;
  return new Date(now.getTime() + deltaMin * 60000);
}

// Destination addresses live on the user/integration records — never in
// n.href, which is an in-app link path such as '/today'. (Email and SMS were
// previously "sent" to that href string.)
async function resolveDestination(n, user) {
  if (n.channel === 'email') {
    if (!user?.email) throw new Error('No email address on user record');
    return user.email;
  }
  if (n.channel === 'sms' || n.channel === 'whatsapp') {
    const integration = await Integration.findOne({ userId: n.userId, provider: n.channel }).select('meta status').lean();
    const phone = integration?.meta?.phone || integration?.meta?.phoneNumber;
    if (!phone) throw new Error(`No ${n.channel} phone opted in (Integrations record missing meta.phone)`);
    return phone;
  }
  return null;
}

const dispatchOne = async (n) => {
  try {
    const user = await User.findById(n.userId).select('settings email telegramChatId telegramLinked').lean();
    const settings = user?.settings || {};

    if (!channelEnabled(settings, n.channel)) { await dismiss(n); return 'dismissed'; }

    if (n.channel !== 'inApp') {
      const pref = await NotificationPreference.findOne({ userId: n.userId }).select('quietHours timezone').lean();
      const deferUntil = quietDeferUntil(pref);
      if (deferUntil) {
        n.status = 'queued';
        n.scheduledFor = deferUntil;
        await n.save();
        return 'deferred';
      }
    }

    const freq = frequencyFor(settings, n.channel);
    const minInterval = FREQ_MS[freq] ?? FREQ_MS.daily;
    if (minInterval === Infinity) { await dismiss(n); return 'dismissed'; }

    const last = await Notification.findOne({
      userId: n.userId,
      channel: n.channel,
      status: { $in: ['unread', 'read', 'done', 'sent'] },
      sentAt: { $ne: null },
      _id: { $ne: n._id },
    }).sort({ sentAt: -1 }).lean();

    if (last?.sentAt && (Date.now() - new Date(last.sentAt).getTime()) < minInterval) { await dismiss(n); return 'dismissed'; }

    if (n.channel === 'email') {
      const to = await resolveDestination(n, user);
      await sendEmail({ to, subject: n.title, text: n.message });
    } else if (n.channel === 'sms') {
      const to = await resolveDestination(n, user);
      await sendSms({ to, message: n.message });
    } else if (n.channel === 'whatsapp') {
      const to = await resolveDestination(n, user);
      await sendWhatsApp({ to, message: n.message });
    } else if (n.channel === 'telegram') {
      if (!user?.telegramLinked || !user?.telegramChatId) { await dismiss(n); return 'dismissed'; }
      await sendTelegram({ chatId: user.telegramChatId, message: n.message });
    } else if (n.channel === 'push') {
      const result = await sendPushToUser(n.userId, { title: n.title, body: n.message, data: { href: n.href, notificationId: String(n._id) } });
      // sendPushToUser swallows per-endpoint errors into results[]; surface
      // total failure instead of marking the notification sent.
      if (!result.ok) {
        const firstError = result.results?.find((r) => !r.ok)?.error || result.reason || 'no delivery';
        throw new Error(`Push not delivered: ${firstError}`);
      }
    }
    // 'inApp' (and any unknown channel): queueing the Notification document
    // is itself the delivery — the in-app list reads it directly.

    n.status = 'unread';
    n.sentAt = new Date();
    n.lastError = undefined;
    await n.save();
    return 'sent';
  } catch (e) {
    console.error(`dispatch failed notification=${n._id} channel=${n.channel} user=${n.userId}:`, e.message);
    n.status = 'failed';
    n.attempts = (n.attempts || 0) + 1;
    n.lastError = String(e.message || e).slice(0, 500);
    await n.save().catch(() => {});
    return 'failed';
  }
};

// One dispatch pass. Candidates: due queued notifications, failed ones
// whose backoff has elapsed and attempts remain, and stale 'processing'
// claims left behind by a crashed worker. Atomic claim
// (-> processing) makes concurrent ticks/workers safe.
export async function runTick(limit = 50) {
  const summary = { processed: 0, sent: 0, failed: 0, dismissed: 0, deferred: 0 };
  if (mongoose.connection.readyState !== 1) return summary;
  const now = new Date();
  const staleCutoff = new Date(now.getTime() - 5 * 60 * 1000);

  const queued = await Notification.find({ status: 'queued', scheduledFor: { $lte: now } }).limit(limit).lean();
  const stale = await Notification.find({ status: 'processing', updatedAt: { $lte: staleCutoff } }).limit(10).lean();
  const failedDocs = await Notification.find({ status: 'failed', attempts: { $lt: MAX_ATTEMPTS } }).sort({ updatedAt: 1 }).limit(50).lean();
  const retryable = failedDocs.filter((d) => now.getTime() - new Date(d.updatedAt).getTime() >= backoffMs(d.attempts || 1));

  const claim = (candidate) => {
    const base = { _id: candidate._id };
    const filter = candidate.status === 'queued'
      ? { ...base, status: 'queued' }
      : candidate.status === 'failed'
        ? { ...base, status: 'failed' }
        : { ...base, status: 'processing', updatedAt: { $lte: staleCutoff } };
    return Notification.findOneAndUpdate(filter, { status: 'processing' }, { returnDocument: 'after' });
  };

  for (const candidate of [...queued, ...stale, ...retryable]) {
    const claimed = await claim(candidate);
    if (!claimed) continue;
    summary.processed += 1;
    const outcome = await dispatchOne(claimed);
    if (outcome === 'sent') summary.sent += 1;
    else if (outcome === 'failed') summary.failed += 1;
    else if (outcome === 'deferred') summary.deferred += 1;
    else summary.dismissed += 1;
  }
  return summary;
}

let timer = null;
export function startNotificationWorker(intervalMs = 5000) {
  if (timer) return timer;
  timer = setInterval(() => {
    runTick().then((s) => {
      if (s.processed > 0) console.log('notification tick:', s);
    }).catch((e) => console.error('notification tick failed:', e.message));
  }, intervalMs);
  if (typeof timer.unref === 'function') timer.unref();
  console.log('notification worker started (in-process tick)');
  return timer;
}

export function stopNotificationWorker() {
  if (timer) { clearInterval(timer); timer = null; }
}

// Standalone mode: `npm run worker` (separate process). When imported by
// server.js the HTTP process owns the tick instead and no second Mongo
// connection is opened.
const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  mongoose.connect(process.env.MONGODB_URI)
    .then(() => {
      console.log('worker started');
      startNotificationWorker();
      runTick().catch((e) => console.error('notification tick failed:', e.message));
    })
    .catch((e) => { console.error('worker DB connect failed:', e.message); process.exit(1); });
}
