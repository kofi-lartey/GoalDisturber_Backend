import { Integration } from '../models/Integration.js';
import Goal from '../models/Goal.js';
import Checkin from '../models/Checkin.js';
import { ApiError } from '../utils/ApiError.js';
import crypto from 'crypto';

export const calendarEvents = async (req, res, next) => {
  try {
    const { from, to } = req.query;
    const goals = await Goal.find({ ownerId: req.user._id, status: 'active' });
    const events = goals.map(g => ({ type: 'goal', title: g.title, start: g.startDate, goalId: g._id }));
    const checkins = await Checkin.find({ userId: req.user._id, createdAt: { $gte: from ? new Date(from) : new Date(Date.now()-30*86400000), $lte: to ? new Date(to) : new Date() } });
    res.json({ items: [...events, ...checkins.map(c => ({ type: 'checkin', title: 'Check-in', start: c.createdAt }))] });
  } catch (e) { console.error('Error in calendarEvents:', e); next(e); }
};

export const exportIcs = async (req, res, next) => {
  try {
    const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//GoalDistuber//EN','END:VCALENDAR'];
    res.setHeader('Content-Type', 'text/calendar');
    res.setHeader('Content-Disposition', 'attachment; filename="goal-disturber.ics"');
    res.send(lines.join('\r\n'));
  } catch (e) { console.error('Error in exportIcs:', e); next(e); }
};

export const googleConnect = async (req, res, next) => {
  try {
    const url = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${process.env.GOOGLE_CLIENT_ID}&redirect_uri=${encodeURIComponent(process.env.GOOGLE_REDIRECT_URI)}&response_type=code&scope=${encodeURIComponent('https://www.googleapis.com/auth/calendar.events')}&access_type=offline`;
    res.json({ url });
  } catch (e) { console.error('Error in googleConnect:', e); next(e); }
};

export const googleCallback = async (req, res, next) => {
  try { res.json({ success: true, code: req.query.code }); } catch (e) { next(e); }
};

export const googleSync = async (req, res, next) => {
  try { res.json({ success: true, synced: 0 }); } catch (e) { next(e); }
};

export const microsoftConnect = async (req, res, next) => {
  try { res.json({ url: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize' }); } catch (e) { next(e); }
};

export const microsoftCallback = async (req, res, next) => {
  try { res.json({ success: true, code: req.query.code }); } catch (e) { next(e); }
};

export const listIntegrations = async (req, res, next) => {
  try {
    const items = await Integration.find({ userId: req.user._id });
    res.json({ items });
  } catch (e) { console.error('Error in listIntegrations:', e); next(e); }
};

export const disconnectIntegration = async (req, res, next) => {
  try {
    await Integration.deleteOne({ userId: req.user._id, provider: req.params.provider });
    res.status(204).send();
  } catch (e) { console.error('Error in disconnectIntegration:', e); next(e); }
};

export const verifyEmail = async (req, res, next) => {
  try {
    const { email, code } = req.body;
    res.json({ success: true });
  } catch (e) { console.error('Error in verifyEmail:', e); next(e); }
};

export const telegramLink = async (req, res, next) => {
  try {
    const token = crypto.randomBytes(16).toString('hex');
    res.json({ success: true, deepLink: `https://t.me/${process.env.TELEGRAM_BOT_USERNAME}?start=${token}`, token });
  } catch (e) { console.error('Error in telegramLink:', e); next(e); }
};

export const whatsappOptIn = async (req, res, next) => {
  try {
    const { phone } = req.body;
    await Integration.findOneAndUpdate({ userId: req.user._id, provider: 'whatsapp' }, { userId: req.user._id, provider: 'whatsapp', status: 'opted_in', meta: { phone } }, { upsert: true });
    res.json({ success: true });
  } catch (e) { console.error('Error in whatsappOptIn:', e); next(e); }
};
