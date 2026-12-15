import Goal from '../models/Goal.js';
import User from '../models/User.js';
import { Notification, PushSubscription } from '../models/Notification.js';
import Checkin from '../models/Checkin.js';
import ProgressItem from '../models/ProgressItem.js';
import { PromptTemplate } from '../models/PromptTemplate.js';
import { runTick } from '../workers/notificationWorker.js';
import { getTelegramWebhookInfo } from '../services/messagingService.js';

function textOf(it) {
  if (!it) return '';
  return it.title || it.text || it.description || '';
}

// Mirror the frontend's dbGoalToCurriculum id synthesis so "done" lookups
// line up with the ProgressItem.itemId values the client writes.
function weekResources(goalId, monthNum, week, wi) {
  const wn = week.number || wi + 1;
  const wid = week.id || `${goalId}-m${monthNum}w${wn}`;
  if (Array.isArray(week.resources) && week.resources.length) {
    return week.resources.map((r) => ({ id: r.id, text: textOf(r) }));
  }
  if (Array.isArray(week.items) && week.items.length) {
    return week.items.map((it) => ({ id: it.id, text: textOf(it) }));
  }
  const out = [];
  if (week.learn) out.push({ id: `${wid}-learn`, text: week.learn });
  if (week.read) out.push({ id: `${wid}-read`, text: week.read });
  if (week.task) out.push({ id: `${wid}-task`, text: week.task });
  return out;
}

function firstIncomplete(goal, doneIds) {
  const goalId = String(goal._id);
  for (const m of goal.plan?.months || []) {
    const monthNum = m.number || 1;
    for (let wi = 0; wi < (m.weeks || []).length; wi += 1) {
      const week = m.weeks[wi];
      for (const r of weekResources(goalId, monthNum, week, wi)) {
        if (r.id && r.text && !doneIds.has(r.id)) {
          return { monthNum, weekTitle: week.title || `Week ${week.number || wi + 1}`, text: r.text };
        }
      }
    }
  }
  return null;
}

const CHANNEL_KEYS = [
  ['email', 'dailyEmail'],
  ['sms', 'sms'],
  ['whatsapp', 'whatsapp'],
  ['telegram', 'telegram'],
  ['push', 'webPush'],
];

// Generate today's daily nudge (one queued Notification per enabled
// channel) for active users, then dispatch everything due. Idempotent per
// UTC day. This replaces the previous stub which returned success without
// creating or sending anything — the reason no nudges ever arrived even
// with provider keys configured.
export const runScheduler = async (req, res, next) => {
  try {
    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);
    const endOfDay = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000);

    const users = await User.find({
      status: 'active',
      $or: [
        { 'settings.notifications.dailyEmail': true },
        { 'settings.notifications.sms': true },
        { 'settings.notifications.whatsapp': true },
        { 'settings.notifications.telegram': true },
        { 'settings.notifications.webPush': true },
      ],
    }).select('settings').lean();

    let created = 0;
    let skippedUsers = 0;
    for (const user of users) {
      const already = await Notification.exists({
        userId: user._id, type: 'daily_nudge',
        createdAt: { $gte: startOfDay, $lt: endOfDay },
      });
      if (already) { skippedUsers += 1; continue; }

      const goal = await Goal.findOne({ ownerId: user._id, status: 'active' }).sort({ updatedAt: -1 }).lean();
      if (!goal) { skippedUsers += 1; continue; }

      const done = await ProgressItem.find({ goalId: goal._id, done: true }).select('itemId').lean();
      const doneIds = new Set(done.map((d) => d.itemId));
      const next = firstIncomplete(goal, doneIds);
      const message = next
        ? `Month ${next.monthNum} · ${next.weekTitle}: ${next.text}`
        : `Every planned item in “${goal.title}” is done — review your month and claim your reward.`;
      const title = `${goal.title} — today's nudge`;

      for (const [channel, settingKey] of CHANNEL_KEYS) {
        if (!user.settings?.notifications?.[settingKey]) continue;
        await Notification.create({
          userId: user._id,
          goalId: goal._id,
          type: 'daily_nudge',
          channel,
          title,
          message,
          href: '/today',
          status: 'queued',
          scheduledFor: new Date(),
        });
        created += 1;
      }
    }

    const dispatch = await runTick(200);
    res.json({ success: true, tick: new Date().toISOString(), created, skippedUsers, dispatch });
  } catch (e) { console.error('Error in runScheduler:', e); next(e); }
};

export const dispatchNotifications = async (req, res, next) => {
  try {
    const result = await runTick(200);
    res.json({ success: true, dispatched: result.processed, ...result });
  } catch (e) { console.error('Error in dispatchNotifications:', e); next(e); }
};

// One-call health check for the notification stack: which providers are
// configured (presence only, never values), queue health, and recent
// failures with their recorded lastError. Replaces log-diving when a
// channel "doesn't work".
export const notificationDiagnostics = async (req, res, next) => {
  try {
    const configured = {
      email: !!(process.env.BREVO_API_KEY && process.env.BREVO_SENDER_EMAIL),
      sms: !!process.env.MOOLRE_API_KEY,
      telegram: !!process.env.TELEGRAM_BOT_TOKEN,
      whatsapp: !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID),
      push: !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY),
      googleCalendar: !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
      microsoftCalendar: !!(process.env.MICROSOFT_CLIENT_ID && process.env.MICROSOFT_CLIENT_SECRET),
      internalSecret: !!process.env.INTERNAL_SECRET,
    };

    const [byStatusRows, queuedDue, staleProcessing, recentFailed, pushSubscriptions] = await Promise.all([
      Notification.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
      Notification.countDocuments({ status: 'queued', scheduledFor: { $lte: new Date() } }),
      Notification.countDocuments({ status: 'processing', updatedAt: { $lte: new Date(Date.now() - 5 * 60 * 1000) } }),
      Notification.find({ status: 'failed' }).sort({ updatedAt: -1 }).limit(10).select('channel type attempts lastError updatedAt userId').lean(),
      PushSubscription.countDocuments({}),
    ]);

    let telegramWebhook = null;
    if (configured.telegram) {
      try {
        telegramWebhook = await getTelegramWebhookInfo();
      } catch (e) {
        telegramWebhook = { ok: false, reason: String(e.message).slice(0, 300) };
      }
    }

    res.json({
      success: true,
      configured,
      worker: {
        inProcess: process.env.DISABLE_NOTIFICATION_WORKER !== 'true',
        queuedDue,
        staleProcessing,
      },
      notificationsByStatus: Object.fromEntries(byStatusRows.map((s) => [s._id, s.n])),
      pushSubscriptions,
      recentFailed,
      telegramWebhook,
    });
  } catch (e) { console.error('Error in notificationDiagnostics:', e); next(e); }
};

export const getMetrics = async (req, res, next) => {  try {
    const [goals, checkins, notifications] = await Promise.all([
      Goal.countDocuments({}),
      Checkin.countDocuments({}),
      Notification.countDocuments({}),
    ]);
    const byStatus = await Notification.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]);
    res.json({ success: true, metrics: { goals, checkins, notifications, notificationsByStatus: Object.fromEntries(byStatus.map((s) => [s._id, s.n])) } });
  } catch (e) { console.error('Error in getMetrics:', e); next(e); }
};

export const listPrompts = async (req, res, next) => {
  try { res.json({ items: await PromptTemplate.find({}) }); } catch (e) { next(e); }
};

export const upsertPrompt = async (req, res, next) => {
  try {
    const { category, systemPrompt, outputSchema, active } = req.body;
    const p = await PromptTemplate.findOneAndUpdate({ category }, { category, systemPrompt, outputSchema, active, $inc: { version: 1 } }, { upsert: true, returnDocument: 'after' });
    res.json({ success: true, prompt: p });
  } catch (e) { next(e); }
};
