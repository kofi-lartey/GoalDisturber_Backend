import mongoose from 'mongoose';
import { Notification } from '../models/Notification.js';
import User from '../models/User.js';
import { sendEmail } from '../services/emailService.js';
import { sendSms } from '../services/smsService.js';
import { sendWhatsApp, sendTelegram } from '../services/messagingService.js';
import { sendPushToUser } from '../services/pushService.js';
import { config } from '../config/index.js';

const connect = async () => { await mongoose.connect(process.env.MONGODB_URI); };

const FREQ_MS = { daily: 24*60*60*1000, weekly: 7*24*60*60*1000, monthly: 30*24*60*60*1000, off: Infinity };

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

const dispatchOne = async (n) => {
  try {
    const user = await User.findById(n.userId).select('settings').lean();
    const settings = user?.settings || {};

    if (!channelEnabled(settings, n.channel)) {
      n.status = 'dismissed';
      n.sentAt = new Date();
      await n.save();
      return;
    }

    const freq = frequencyFor(settings, n.channel);
    const minInterval = FREQ_MS[freq] ?? FREQ_MS.daily;
    if (minInterval === Infinity) {
      n.status = 'dismissed';
      n.sentAt = new Date();
      await n.save();
      return;
    }

    const last = await Notification.findOne({
      userId: n.userId,
      channel: n.channel,
      status: { $in: ['unread', 'read', 'done', 'sent'] },
      sentAt: { $ne: null },
      _id: { $ne: n._id },
    }).sort({ sentAt: -1 }).lean();

    if (last?.sentAt && (Date.now() - new Date(last.sentAt).getTime()) < minInterval) {
      n.status = 'dismissed';
      n.sentAt = new Date();
      await n.save();
      return;
    }

    if (n.channel === 'email') await sendEmail({ to: n.href, subject: n.title, text: n.message });
    else if (n.channel === 'sms') await sendSms({ to: n.href, message: n.message });
    else if (n.channel === 'whatsapp') await sendWhatsApp({ to: n.href, message: n.message });
    else if (n.channel === 'telegram') {
      const tgUser = await User.findById(n.userId).select('telegramChatId telegramLinked').lean();
      if (!tgUser?.telegramLinked || !tgUser?.telegramChatId) {
        n.status = 'dismissed';
        n.sentAt = new Date();
        await n.save();
        return;
      }
      await sendTelegram({ chatId: tgUser.telegramChatId, message: n.message });
    }
    else if (n.channel === 'push') await sendPushToUser(n.userId, { title: n.title, body: n.message, data: { href: n.href, notificationId: String(n._id) } });

    n.status = 'unread';
    n.sentAt = new Date();
    await n.save();
  } catch (e) {
    console.error('dispatch failed', e.message);
    n.status = 'failed';
    await n.save();
  }
};

const tick = async () => {
  const queued = await Notification.find({ status: 'queued', scheduledFor: { $lte: new Date() } }).limit(50);
  for (const n of queued) await dispatchOne(n);
};

const run = async () => {
  await connect();
  console.log('worker started');
  setInterval(tick, 5000);
  tick();
};

run();
