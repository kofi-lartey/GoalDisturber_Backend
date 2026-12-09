import mongoose from 'mongoose';
import Goal from '../models/Goal.js';
import { Like, Comment, Resource } from '../models/Social.js';
import Checkin from '../models/Checkin.js';
import ProgressItem from '../models/ProgressItem.js';
import { ApiError } from '../utils/ApiError.js';

const oid = (id) => new mongoose.Types.ObjectId(id);

export const listWallGoals = async (req, res, next) => {
  try {
    const { q, username, planTitle, category, sort, cursor, limit = 20 } = req.query;
    const filter = { visibility: 'public', status: 'active' };
    if (q) filter.title = { $regex: q, $options: 'i' };
    if (category) filter.category = category;
    const lim = Math.min(parseInt(limit) || 20, 100);
    if (cursor) filter._id = { $lt: new mongoose.Types.ObjectId(cursor) };
    let query = Goal.find(filter);
    if (username) {
      const users = await (await import('../models/User.js')).default.find({ nickname: new RegExp(username, 'i') }).select('_id');
      query = query.where('ownerId').in(users.map(u => u._id));
    }
    const items = await query.sort({ _id: -1 }).limit(lim + 1);
    const hasMore = items.length > lim;
    const page = hasMore ? items.slice(0, lim) : items;
    const nextCursor = hasMore ? page[page.length - 1]._id.toString() : null;
    res.json({ items: page, nextCursor });
  } catch (error) { console.error('Error in listWallGoals:', error); next(error); }
};

export const getWallGoal = async (req, res, next) => {
  try {
    const goal = await Goal.findById(req.params.goalId);
    if (!goal) throw new ApiError(404, 'Goal not found', 'NOT_FOUND');
    if (goal.visibility === 'private' && (!req.user || goal.ownerId.toString() !== req.user._id.toString())) throw new ApiError(403, 'Forbidden', 'FORBIDDEN');
    res.json({ success: true, goal });
  } catch (error) { console.error('Error in getWallGoal:', error); next(error); }
};

export const likeGoal = async (req, res, next) => {
  try {
    await Like.updateOne({ goalId: req.params.goalId, userId: req.user._id }, { $setOnInsert: { goalId: req.params.goalId, userId: req.user._id } }, { upsert: true });
    res.status(204).send();
  } catch (error) { console.error('Error in likeGoal:', error); next(error); }
};

export const unlikeGoal = async (req, res, next) => {
  try {
    await Like.deleteOne({ goalId: req.params.goalId, userId: req.user._id });
    res.status(204).send();
  } catch (error) { console.error('Error in unlikeGoal:', error); next(error); }
};

export const listComments = async (req, res, next) => {
  try {
    const { cursor, limit = 20 } = req.query;
    const lim = Math.min(parseInt(limit) || 20, 100);
    const filter = { goalId: req.params.goalId };
    if (cursor) filter._id = { $lt: new mongoose.Types.ObjectId(cursor) };
    const items = await Comment.find(filter).sort({ _id: -1 }).limit(lim + 1);
    const hasMore = items.length > lim;
    const page = hasMore ? items.slice(0, lim) : items;
    const nextCursor = hasMore ? page[page.length - 1]._id.toString() : null;
    res.json({ items: page, nextCursor });
  } catch (error) { console.error('Error in listComments:', error); next(error); }
};

export const addComment = async (req, res, next) => {
  try {
    const { body, parentId, clientMutationId } = req.body;
    if (!body) throw new ApiError(400, 'body required', 'VALIDATION_ERROR');
    const c = await Comment.create({ goalId: req.params.goalId, userId: req.user._id, body, parentId: parentId || null, clientMutationId });
    res.status(201).json({ success: true, comment: c });
  } catch (error) { console.error('Error in addComment:', error); next(error); }
};

export const deleteComment = async (req, res, next) => {
  try {
    const c = await Comment.findById(req.params.commentId);
    if (!c) throw new ApiError(404, 'Comment not found', 'NOT_FOUND');
    if (c.userId.toString() !== req.user._id.toString() && c.goalId.toString() !== req.user._id.toString()) {
      // allow goal owner too
      const goal = await Goal.findById(c.goalId);
      if (!goal || goal.ownerId.toString() !== req.user._id.toString()) throw new ApiError(403, 'Forbidden', 'FORBIDDEN');
    }
    await c.deleteOne();
    res.status(204).send();
  } catch (error) { console.error('Error in deleteComment:', error); next(error); }
};

export const listResources = async (req, res, next) => {
  try {
    const items = await Resource.find({ goalId: req.params.goalId });
    res.json({ items });
  } catch (error) { console.error('Error in listResources:', error); next(error); }
};

export const addResource = async (req, res, next) => {
  try {
    const goal = await Goal.findById(req.params.goalId);
    if (!goal) throw new ApiError(404, 'Goal not found', 'NOT_FOUND');
    if (goal.ownerId.toString() !== req.user._id.toString()) throw new ApiError(403, 'Forbidden', 'FORBIDDEN');
    const { title, url, kind } = req.body;
    const r = await Resource.create({ goalId: goal._id, ownerId: req.user._id, title, url, kind });
    res.status(201).json({ success: true, resource: r });
  } catch (error) { console.error('Error in addResource:', error); next(error); }
};

export const deleteResource = async (req, res, next) => {
  try {
    const r = await Resource.findById(req.params.resourceId);
    if (!r) throw new ApiError(404, 'Resource not found', 'NOT_FOUND');
    if (r.ownerId.toString() !== req.user._id.toString()) throw new ApiError(403, 'Forbidden', 'FORBIDDEN');
    await r.deleteOne();
    res.status(204).send();
  } catch (error) { console.error('Error in deleteResource:', error); next(error); }
};

export const getLeaderboard = async (req, res, next) => {
  try {
    // top goals by progress item done count
    const agg = await ProgressItem.aggregate([
      { $match: { done: true } },
      { $group: { _id: '$goalId', done: { $sum: 1 } } },
      { $sort: { done: -1 } },
      { $limit: 20 },
    ]);
    res.json({ items: agg });
  } catch (error) { console.error('Error in getLeaderboard:', error); next(error); }
};

export const getLiveFeed = async (req, res, next) => {
  try {
    const items = await Checkin.find({}).sort({ createdAt: -1 }).limit(50);
    res.json({ items });
  } catch (error) { console.error('Error in getLiveFeed:', error); next(error); }
};

export const getWallStats = async (req, res, next) => {
  try {
    const activeGoals = await Goal.countDocuments({ visibility: 'public', status: 'active' });
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const weeklyCheckins = await Checkin.countDocuments({ createdAt: { $gte: weekAgo } });
    res.json({ success: true, activeGoals, weeklyCheckins });
  } catch (error) { console.error('Error in getWallStats:', error); next(error); }
};
