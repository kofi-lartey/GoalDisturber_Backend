import mongoose from 'mongoose';
import { NotificationPreference, Notification, PushSubscription, Device, WebhookEvent } from '../models/Notification.js';
import { ApiError } from '../utils/ApiError.js';
import { Integration } from '../models/Integration.js';
import User from '../models/User.js';

export const getPrefs = async (req, res, next) => {
  try {
    let p = await NotificationPreference.findOne({ userId: req.user._id });
    if (!p) p = await NotificationPreference.create({ userId: req.user._id });
    res.json({ success: true, preferences: p });
  } catch (e) { console.error('Error in getPrefs:', e); next(e); }
};

export const updatePrefs = async (req, res, next) => {
  try {
    const p = await NotificationPreference.findOneAndUpdate({ userId: req.user._id }, { ...req.body, userId: req.user._id, updatedAt: new Date() }, { upsert: true, returnDocument: 'after' });
    res.json({ success: true, preferences: p });
  } catch (e) { console.error('Error in updatePrefs:', e); next(e); }
};

export const listNotifications = async (req, res, next) => {
  try {
    const { status, type, cursor, limit = 20 } = req.query;
    const filter = { userId: req.user._id };
    if (status) filter.status = status;
    if (type) filter.type = type;
    const lim = Math.min(parseInt(limit) || 20, 100);
    if (cursor) filter._id = { $lt: new mongoose.Types.ObjectId(cursor) };
    const items = await Notification.find(filter).sort({ _id: -1 }).limit(lim + 1);
    const hasMore = items.length > lim;
    const page = hasMore ? items.slice(0, lim) : items;
    const nextCursor = hasMore ? page[page.length - 1]._id.toString() : null;
    res.json({ items: page, nextCursor });
  } catch (e) { console.error('Error in listNotifications:', e); next(e); }
};

export const unreadCount = async (req, res, next) => {
  try {
    const count = await Notification.countDocuments({ userId: req.user._id, status: 'unread' });
    res.json({ count });
  } catch (e) { console.error('Error in unreadCount:', e); next(e); }
};

export const patchNotification = async (req, res, next) => {
  try {
    const n = await Notification.findOne({ _id: req.params.id, userId: req.user._id });
    if (!n) throw new ApiError(404, 'Not found', 'NOT_FOUND');
    if (req.body.status) { n.status = req.body.status; if (req.body.status === 'read') n.readAt = new Date(); }
    await n.save();
    res.json({ success: true, notification: n });
  } catch (e) { console.error('Error in patchNotification:', e); next(e); }
};

export const markAllRead = async (req, res, next) => {
  try {
    await Notification.updateMany({ userId: req.user._id, status: 'unread' }, { status: 'read', readAt: new Date() });
    res.json({ success: true });
  } catch (e) { console.error('Error in markAllRead:', e); next(e); }
};

export const getAlerts = async (req, res, next) => {
  try {
    res.json({ items: [] });
  } catch (e) { console.error('Error in getAlerts:', e); next(e); }
};

export const getVapidPublicKey = async (req, res, next) => {
  try {
    const key = process.env.VAPID_PUBLIC_KEY;
    if (!key) return res.status(503).json({ error: { code: 'NOT_CONFIGURED', message: 'VAPID_PUBLIC_KEY not configured' } });
    res.json({ publicKey: key });
  } catch (e) { console.error('Error in getVapidPublicKey:', e); next(e); }
};

export const registerPush = async (req, res, next) => {
  try {
    const { endpoint, keys, userAgent, platform } = req.body;
    const sub = await PushSubscription.findOneAndUpdate({ endpoint }, { userId: req.user._id, endpoint, keys, userAgent, platform: platform || 'web' }, { upsert: true, returnDocument: 'after' });
    res.status(201).json({ success: true, subscription: sub });
  } catch (e) { console.error('Error in registerPush:', e); next(e); }
};

export const deletePush = async (req, res, next) => {
  try {
    await PushSubscription.deleteOne({ _id: req.params.id, userId: req.user._id });
    res.status(204).send();
  } catch (e) { console.error('Error in deletePush:', e); next(e); }
};

export const registerDevice = async (req, res, next) => {
  try {
    const { platform, appVersion, pushToken, capabilities } = req.body;
    const d = await Device.create({ userId: req.user._id, platform, appVersion, pushToken, capabilities, lastSeenAt: new Date() });
    res.status(201).json({ success: true, device: d });
  } catch (e) { console.error('Error in registerDevice:', e); next(e); }
};

export const updateDevice = async (req, res, next) => {
  try {
    const d = await Device.findOne({ _id: req.params.deviceId, userId: req.user._id });
    if (!d) throw new ApiError(404, 'Not found', 'NOT_FOUND');
    if (req.body.pushToken !== undefined) d.pushToken = req.body.pushToken;
    if (req.body.capabilities) d.capabilities = req.body.capabilities;
    if (req.body.appVersion) d.appVersion = req.body.appVersion;
    d.lastSeenAt = new Date();
    await d.save();
    res.json({ success: true, device: d });
  } catch (e) { console.error('Error in updateDevice:', e); next(e); }
};

export const deleteDevice = async (req, res, next) => {
  try {
    await Device.deleteOne({ _id: req.params.deviceId, userId: req.user._id });
    res.status(204).send();
  } catch (e) { console.error('Error in deleteDevice:', e); next(e); }
};

export const testNudge = async (req, res, next) => {
  try {
    const channel = req.body.channel || 'inApp';
    const n = await Notification.create({
      userId: req.user._id,
      type: 'test',
      channel,
      title: req.body.title || 'Test nudge',
      message: req.body.message || 'This is a test notification',
      href: req.body.href || '/today',
      status: 'queued',
      scheduledFor: new Date(),
    });
    res.status(201).json({ success: true, notification: n });
  } catch (e) { console.error('Error in testNudge:', e); next(e); }
};

export const telegramWebhook = async (req, res, next) => {
  try {
    const update = req.body;
    const message = update?.message;
    if (!message?.text) return res.sendStatus(200);

    const chatId = String(message.chat?.id || message.from?.id);
    const text = message.text.trim();

    // Handle /start <token>
    if (text.startsWith('/start')) {
      const token = text.split(/\s+/)[1];
      if (!token) {
        // No token â€” just greet
        await sendTelegramMessage(chatId, 'Welcome to GoalDistuber! Link your account from Settings to receive daily task reminders.');
        return res.sendStatus(200);
      }

      // Find pending integration by token
      const integration = await Integration.findOne({
        provider: 'telegram',
        status: 'pending',
        'meta.token': token,
        'meta.expiresAt': { $gt: new Date() },
      });

      if (!integration) {
        await sendTelegramMessage(chatId, 'âŒ This link is invalid or has expired. Please generate a new one from GoalDistuber Settings.');
        return res.sendStatus(200);
      }

      const user = await User.findById(integration.userId);
      if (!user) {
        await sendTelegramMessage(chatId, 'âŒ Account not found. Please try again.');
        return res.sendStatus(200);
      }

      // Link the chat
      user.telegramChatId = chatId;
      user.telegramLinked = true;
      user.telegramLinkedAt = new Date();
      if (!user.settings) user.settings = {};
      if (!user.settings.notifications) user.settings.notifications = {};
      user.settings.notifications.telegram = true;
      await user.save();

      // Update integration status
      integration.status = 'connected';
      integration.meta.chatId = chatId;
      integration.meta.linkedAt = new Date();
      integration.connectedAt = new Date();
      await integration.save();

      await sendTelegramMessage(chatId, 'âœ… Telegram linked! You\'ll receive daily task reminders here.\n\nUse /stop to pause notifications anytime.');
      return res.sendStatus(200);
    }

    // Handle /stop
    if (text === '/stop') {
      const user = await User.findOne({ telegramChatId: chatId });
      if (user) {
        user.telegramLinked = false;
        if (user.settings?.notifications) user.settings.notifications.telegram = false;
        await user.save();
        await Integration.findOneAndUpdate(
          { userId: user._id, provider: 'telegram' },
          { status: 'disconnected' }
        );
        await sendTelegramMessage(chatId, 'â¸ Daily reminders paused. Re-link anytime from GoalDistuber Settings.');
      } else {
        await sendTelegramMessage(chatId, 'No linked account found.');
      }
      return res.sendStatus(200);
    }

    // Handle /status
    if (text === '/status') {
      const user = await User.findOne({ telegramChatId: chatId });
      if (!user || !user.telegramLinked) {
        await sendTelegramMessage(chatId, 'Not linked. Connect from GoalDistuber Settings.');
      } else {
        await sendTelegramMessage(chatId,
          `âœ… Linked to GoalDistuber\n` +
          `Notifications: ${user.settings?.notifications?.telegram ? 'ON' : 'OFF'}\n` +
          `Frequency: ${user.settings?.notifications?.telegramFrequency || 'daily'}`
        );
      }
      return res.sendStatus(200);
    }

    // Default: ignore unknown messages
    res.sendStatus(200);
  } catch (e) {
    console.error('Telegram webhook error:', e);
    res.sendStatus(200); // Always 200 to Telegram to prevent retries
  }
};

async function sendTelegramMessage(chatId, text) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    // Webhook replies must never fail the webhook (Telegram retries), but a
    // missing token in production must be loud in logs, not fake-success.
    if (process.env.NODE_ENV === 'production') console.error('[TELEGRAM:not-configured] TELEGRAM_BOT_TOKEN missing; reply to chat', chatId, 'not sent:', text);
    else console.log('[TELEGRAM:dev]', chatId, text);
    return;
  }
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' }),
    });
  } catch (err) {
    console.error('Failed to send Telegram message:', err.message);
  }
}
export const inboundWebhook = async (req, res, next) => {
  try {
    const eventId = req.headers['x-event-id'] || req.body?.id || `${req.params.provider}-${Date.now()}`;
    const exists = await WebhookEvent.findOne({ eventId });
    if (exists) return res.json({ success: true, duplicate: true });
    await WebhookEvent.create({ provider: req.params.provider, eventId, payload: req.body, status: 'received' });
    res.json({ success: true });
  } catch (e) { console.error('Error in inboundWebhook:', e); next(e); }
};


