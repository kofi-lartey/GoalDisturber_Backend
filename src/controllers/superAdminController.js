import User from '../models/User.js';
import Goal from '../models/Goal.js';
import { Notification } from '../models/Notification.js';
import Checkin from '../models/Checkin.js';
import { ApiError } from '../utils/ApiError.js';

export const listUsers = async (req, res, next) => {
  try {
    const { q, cursor, limit = 20 } = req.query;
    const filter = {};
    if (q) filter.$or = [{ nickname: new RegExp(q, 'i') }, { email: new RegExp(q, 'i') }, { fullName: new RegExp(q, 'i') }];
    const lim = Math.min(parseInt(limit) || 20, 100);
    if (cursor) filter._id = { $lt: new (require('mongoose')).Types.ObjectId(cursor) };
    const items = await User.find(filter).sort({ _id: -1 }).limit(lim + 1);
    const hasMore = items.length > lim;
    const page = hasMore ? items.slice(0, lim) : items;
    const nextCursor = hasMore ? page[page.length - 1]._id.toString() : null;
    res.json({ items: page, nextCursor });
  } catch (e) { console.error('Error in listUsers:', e); next(e); }
};

export const getUser = async (req, res, next) => {
  try {
    const u = await User.findById(req.params.id);
    if (!u) throw new ApiError(404, 'Not found', 'NOT_FOUND');
    res.json({ success: true, user: u });
  } catch (e) { console.error('Error in getUser:', e); next(e); }
};

export const updateUser = async (req, res, next) => {
  try {
    const u = await User.findById(req.params.id);
    if (!u) throw new ApiError(404, 'Not found', 'NOT_FOUND');
    const { status, role, fullName, email } = req.body;
    if (status) u.status = status;
    if (role) u.role = role;
    if (fullName) u.fullName = fullName;
    if (email) u.email = email.toLowerCase();
    await u.save();
    res.json({ success: true, user: u });
  } catch (e) { console.error('Error in updateUser:', e); next(e); }
};

export const deleteUser = async (req, res, next) => {
  try {
    const u = await User.findById(req.params.id);
    if (!u) throw new ApiError(404, 'Not found', 'NOT_FOUND');
    u.status = 'deleted';
    await u.save();
    res.json({ success: true });
  } catch (e) { console.error('Error in deleteUser:', e); next(e); }
};

export const getMetrics = async (req, res, next) => {
  try {
    const [users, goals, checkins, notifications] = await Promise.all([
      User.countDocuments({}), Goal.countDocuments({}), Checkin.countDocuments({}), Notification.countDocuments({}),
    ]);
    res.json({ success: true, metrics: { users, goals, checkins, notifications } });
  } catch (e) { console.error('Error in getMetrics:', e); next(e); }
};

export const listAuditLogs = async (req, res, next) => {
  try { res.json({ items: [], nextCursor: null }); } catch (e) { next(e); }
};

export const listRoles = async (req, res, next) => {
  try { res.json({ items: [{ name: 'user' }, { name: 'admin' }, { name: 'superadmin' }] }); } catch (e) { next(e); }
};

export const upsertRole = async (req, res, next) => {
  try { res.json({ success: true, role: req.body }); } catch (e) { next(e); }
};

export const deleteRole = async (req, res, next) => {
  try { res.status(204).send(); } catch (e) { next(e); }
};

export const toggleMaintenance = async (req, res, next) => {
  try { res.json({ success: true, maintenance: !!req.body.enabled }); } catch (e) { next(e); }
};
