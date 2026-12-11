import mongoose from 'mongoose';
import Goal from '../models/Goal.js';
import { Notification } from '../models/Notification.js';
import Checkin from '../models/Checkin.js';
import { PromptTemplate } from '../models/PromptTemplate.js';

export const runScheduler = async (req, res, next) => {
  try { res.json({ success: true, tick: new Date().toISOString() }); } catch (e) { next(e); }
};

export const dispatchNotifications = async (req, res, next) => {
  try { res.json({ success: true, dispatched: 0 }); } catch (e) { next(e); }
};

export const getMetrics = async (req, res, next) => {
  try {
    const [goals, checkins, notifications] = await Promise.all([
      Goal.countDocuments({}),
      Checkin.countDocuments({}),
      Notification.countDocuments({}),
    ]);
    res.json({ success: true, metrics: { goals, checkins, notifications } });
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

