import mongoose from 'mongoose';
import { Notification } from '../models/Notification.js';
import { sendEmail } from './emailService.js';
import { sendSms } from './smsService.js';
import { sendWhatsApp, sendTelegram } from './messagingService.js';
import { sendPush } from './pushService.js';
import { config } from '../config/index.js';

const connect = async () => { await mongoose.connect(process.env.MONGODB_URI); };

const dispatchOne = async (n) => {
  try {
    if (n.channel === 'email') await sendEmail({ to: n.href, subject: n.title, text: n.message });
    else if (n.channel === 'sms') await sendSms({ to: n.href, message: n.message });
    else if (n.channel === 'whatsapp') await sendWhatsApp({ to: n.href, message: n.message });
    else if (n.channel === 'telegram') await sendTelegram({ chatId: n.href, message: n.message });
    else if (n.channel === 'push') await sendPush({ subscription: null, title: n.title, body: n.message });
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
