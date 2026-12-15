import mongoose from 'mongoose';

export const NotificationPreference = mongoose.model('NotificationPreference', new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', unique: true, required: true },
  timezone: { type: String, default: 'UTC' },
  quietHours: { start: String, end: String },
  channels: { inApp: {type:Boolean,default:true}, push: {type:Boolean,default:false}, email: {type:Boolean,default:false}, sms: {type:Boolean,default:false}, whatsapp: {type:Boolean,default:false}, telegram: {type:Boolean,default:false} },
  escalationRules: [String],
  dailySummary: { type: Boolean, default: false },
  updatedAt: { type: Date, default: Date.now },
}, { timestamps: true }));

export const Notification = mongoose.model('Notification', new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  goalId: { type: mongoose.Schema.Types.ObjectId, ref: 'Goal' },
  type: { type: String, required: true },
  channel: { type: String, required: true },
  title: String,
  message: String,
  href: String,
  status: { type: String, enum: ['queued','processing','unread','read','done','dismissed','failed'], default: 'queued' },
  attempts: { type: Number, default: 0 },
  lastError: String,
  scheduledFor: { type: Date, default: Date.now },
  sentAt: Date,
  deliveredAt: Date,
  readAt: Date,
  clientMutationId: String,
}, { timestamps: true }));

export const PushSubscription = mongoose.model('PushSubscription', new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  endpoint: { type: String, unique: true, required: true },
  keys: { p256dh: String, auth: String },
  userAgent: String,
  platform: { type: String, default: 'web' },
}, { timestamps: true }));

export const Device = mongoose.model('Device', new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  platform: String,
  appVersion: String,
  pushToken: String,
  capabilities: [String],
  lastSeenAt: Date,
}, { timestamps: true }));

export const WebhookEvent = mongoose.model('WebhookEvent', new mongoose.Schema({
  provider: String,
  eventId: { type: String, unique: true },
  payload: Object,
  status: { type: String, default: 'received' },
  processedAt: Date,
}, { timestamps: true }));
