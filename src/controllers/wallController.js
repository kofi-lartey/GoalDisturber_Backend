import mongoose from 'mongoose';
import Goal from '../models/Goal.js';
import User from '../models/User.js';
import { Like, Comment, Resource } from '../models/Social.js';
import Checkin from '../models/Checkin.js';
import { ApiError } from '../utils/ApiError.js';

const OWNER_FIELDS = 'fullName nickname profileImage.secureUrl';

async function goalVisible(goalId, user) {
  const goal = await Goal.findById(goalId).select('visibility ownerId');
  if (!goal) throw new ApiError(404, 'Goal not found', 'NOT_FOUND');
  if (goal.visibility === 'private' && (!user || goal.ownerId.toString() !== user._id.toString())) {
    throw new ApiError(403, 'Forbidden', 'FORBIDDEN');
  }
  return goal;
}

async function attachLikes(docs, user) {
  const plains = docs.map((d) => (typeof d.toObject === 'function' ? d.toObject() : d));
  if (plains.length === 0) return plains;
  const ids = plains.map((p) => p._id);
  const counts = await Like.aggregate([
    { $match: { goalId: { $in: ids } } },
    { $group: { _id: '$goalId', n: { $sum: 1 } } },
  ]);
  const countMap = new Map(counts.map((c) => [c._id.toString(), c.n]));
  let likedSet = new Set();
  if (user) {
    const mine = await Like.find({ userId: user._id, goalId: { $in: ids } }).select('goalId').lean();
    likedSet = new Set(mine.map((l) => l.goalId.toString()));
  }
  return plains.map((p) => ({
    ...p,
    likesCount: countMap.get(p._id.toString()) || 0,
    likedByMe: likedSet.has(p._id.toString()),
  }));
}

export const listWallGoals = async (req, res, next) => {
  try {
    const { q, username, planTitle, category, sort, cursor, limit = 20 } = req.query;
    const filter = { visibility: 'public', status: 'active' };
    const conditions = [];
    if (q) conditions.push({ title: { $regex: q, $options: 'i' } });
    if (planTitle) conditions.push({ $or: [{ title: { $regex: planTitle, $options: 'i' } }, { 'plan.months.goal': { $regex: planTitle, $options: 'i' } }] });
    if (conditions.length === 1) Object.assign(filter, conditions[0]);
    if (conditions.length > 1) filter.$and = conditions;
    if (category) filter.category = category;
    const lim = Math.min(parseInt(limit) || 20, 100);
    if (cursor) filter._id = { $lt: new mongoose.Types.ObjectId(cursor) };
    let query = Goal.find(filter).populate('ownerId', OWNER_FIELDS);
    if (username) {
      const users = await User.find({ nickname: new RegExp(username, 'i') }).select('_id');
      query = query.where('ownerId').in(users.map(u => u._id));
    }
    const items = await query.sort({ _id: -1 }).limit(lim + 1);
    const hasMore = items.length > lim;
    const page = hasMore ? items.slice(0, lim) : items;
    const nextCursor = hasMore ? page[page.length - 1]._id.toString() : null;
    let enriched = await attachLikes(page, req.user);
    if (sort === 'trending') enriched = [...enriched].sort((a, b) => b.likesCount - a.likesCount);
    if (sort === 'most-active') enriched = [...enriched].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    res.json({ items: enriched, nextCursor });
  } catch (error) { console.error('Error in listWallGoals:', error); next(error); }
};

export const getWallGoal = async (req, res, next) => {
  try {
    const goalDoc = await Goal.findById(req.params.goalId).populate('ownerId', OWNER_FIELDS);
    if (!goalDoc) throw new ApiError(404, 'Goal not found', 'NOT_FOUND');
    if (goalDoc.visibility === 'private' && (!req.user || goalDoc.ownerId._id.toString() !== req.user._id.toString())) throw new ApiError(403, 'Forbidden', 'FORBIDDEN');
    const [goal] = await attachLikes([goalDoc], req.user);
    res.json({ success: true, goal });
  } catch (error) { console.error('Error in getWallGoal:', error); next(error); }
};

export const likeGoal = async (req, res, next) => {
  try {
    await goalVisible(req.params.goalId, req.user);
    await Like.updateOne({ goalId: req.params.goalId, userId: req.user._id }, { $setOnInsert: { goalId: req.params.goalId, userId: req.user._id } }, { upsert: true });
    res.status(204).send();
  } catch (error) { console.error('Error in likeGoal:', error); next(error); }
};

export const unlikeGoal = async (req, res, next) => {
  try {
    await goalVisible(req.params.goalId, req.user);
    await Like.deleteOne({ goalId: req.params.goalId, userId: req.user._id });
    res.status(204).send();
  } catch (error) { console.error('Error in unlikeGoal:', error); next(error); }
};

export const listComments = async (req, res, next) => {
  try {
    await goalVisible(req.params.goalId, req.user);
    const { cursor, limit = 20 } = req.query;
    const lim = Math.min(parseInt(limit) || 20, 100);
    const filter = { goalId: req.params.goalId };
    if (cursor) filter._id = { $lt: new mongoose.Types.ObjectId(cursor) };
    const items = await Comment.find(filter).populate('userId', OWNER_FIELDS).sort({ _id: -1 }).limit(lim + 1);
    const hasMore = items.length > lim;
    const page = hasMore ? items.slice(0, lim) : items;
    const nextCursor = hasMore ? page[page.length - 1]._id.toString() : null;
    res.json({ items: page, nextCursor });
  } catch (error) { console.error('Error in listComments:', error); next(error); }
};

export const addComment = async (req, res, next) => {
  try {
    await goalVisible(req.params.goalId, req.user);
    const { body, parentId, clientMutationId } = req.body;
    if (!body) throw new ApiError(400, 'body required', 'VALIDATION_ERROR');
    const created = await Comment.create({ goalId: req.params.goalId, userId: req.user._id, body, parentId: parentId || null, clientMutationId });
    const comment = await created.populate('userId', OWNER_FIELDS);
    res.status(201).json({ success: true, comment });
  } catch (error) { console.error('Error in addComment:', error); next(error); }
};

export const deleteComment = async (req, res, next) => {
  try {
    const c = await Comment.findById(req.params.commentId);
    if (!c) throw new ApiError(404, 'Comment not found', 'NOT_FOUND');
    if (c.userId.toString() !== req.user._id.toString()) {
      const goal = await Goal.findById(c.goalId);
      if (!goal || goal.ownerId.toString() !== req.user._id.toString()) throw new ApiError(403, 'Forbidden', 'FORBIDDEN');
    }
    await c.deleteOne();
    res.status(204).send();
  } catch (error) { console.error('Error in deleteComment:', error); next(error); }
};

export const listResources = async (req, res, next) => {
  try {
    await goalVisible(req.params.goalId, req.user);
    const items = await Resource.find({ goalId: req.params.goalId }).populate('ownerId', OWNER_FIELDS);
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
    // Real streaks: consecutive UTC days with at least one check-in on a
    // public goal. Counts only public goals so private activity never ranks.
    const since = new Date(Date.now() - 120 * 24 * 60 * 60 * 1000);
    const checkins = await Checkin.find({ createdAt: { $gte: since } }).select('userId goalId createdAt').lean();
    const goalIds = [...new Set(checkins.map((c) => c.goalId.toString()))];
    const publicGoals = goalIds.length
      ? await Goal.find({ _id: { $in: goalIds }, visibility: 'public' }).select('_id').lean()
      : [];
    const publicSet = new Set(publicGoals.map((g) => g._id.toString()));

    const dayKey = (d) => `${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}`;
    const byUser = new Map();
    for (const c of checkins) {
      if (!publicSet.has(c.goalId.toString())) continue;
      const uid = c.userId.toString();
      if (!byUser.has(uid)) byUser.set(uid, { days: new Set(), count: 0, last: c.createdAt });
      const entry = byUser.get(uid);
      entry.days.add(dayKey(new Date(c.createdAt)));
      entry.count += 1;
      if (new Date(c.createdAt) > new Date(entry.last)) entry.last = c.createdAt;
    }

    const streakOf = (days) => {
      const cursor = new Date();
      cursor.setUTCHours(0, 0, 0, 0);
      if (!days.has(dayKey(cursor))) cursor.setUTCDate(cursor.getUTCDate() - 1);
      let streak = 0;
      while (days.has(dayKey(cursor))) {
        streak += 1;
        cursor.setUTCDate(cursor.getUTCDate() - 1);
      }
      return streak;
    };

    const ranked = [...byUser.entries()]
      .map(([userId, e]) => ({ userId, streakDays: streakOf(e.days), checkins: e.count, lastActiveAt: e.last }))
      .filter((r) => r.streakDays > 0)
      .sort((a, b) => b.streakDays - a.streakDays || new Date(b.lastActiveAt) - new Date(a.lastActiveAt))
      .slice(0, 10);

    const users = ranked.length
      ? await User.find({ _id: { $in: ranked.map((r) => r.userId) } }).select(OWNER_FIELDS).lean()
      : [];
    const userMap = new Map(users.map((u) => [u._id.toString(), u]));
    const items = ranked.map((r) => {
      const u = userMap.get(r.userId);
      return {
        ...r,
        name: u?.fullName || u?.nickname || 'Goal setter',
        nickname: u?.nickname || null,
        avatarUrl: u?.profileImage?.secureUrl || null,
      };
    });
    res.json({ items });
  } catch (error) { console.error('Error in getLeaderboard:', error); next(error); }
};

export const getLiveFeed = async (req, res, next) => {
  try {
    const items = await Checkin.find({})
      .sort({ createdAt: -1 })
      .limit(200)
      .populate('userId', OWNER_FIELDS)
      .populate('goalId', 'title visibility');
    const visible = items
      .filter((i) => i.goalId && i.goalId.visibility === 'public')
      .slice(0, 50);
    res.json({ items: visible });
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
