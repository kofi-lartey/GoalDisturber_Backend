import mongoose from 'mongoose';
import Goal from '../models/Goal.js';
import ProgressItem from '../models/ProgressItem.js';
import Checkin from '../models/Checkin.js';
import { ApiError } from '../utils/ApiError.js';
import { hash } from '../utils/crypto.js';

const oid = (id) => new mongoose.Types.ObjectId(id);

export const createGoal = async (req, res, next) => {
  try {
    const { title, category, level, durationMonths, startDate, visibility, source, curriculumId, plan, clientMutationId } = req.body;
    if (!title) throw new ApiError(400, 'title required', 'VALIDATION_ERROR');
    const goal = await Goal.create({
      ownerId: req.user._id, title, category, level, durationMonths,
      startDate: startDate ? new Date(startDate) : undefined,
      visibility: visibility || 'private', source: source || 'template',
      curriculumId, plan, clientMutationId, version: 1,
    });
    res.status(201).json({ success: true, goal, planVersion: goal.planVersion });
  } catch (error) { console.error('Error in createGoal:', error); next(error); }
};

export const listGoals = async (req, res, next) => {
  try {
    const { status, visibility, q, cursor, limit = 20, updatedSince } = req.query;
    const filter = { ownerId: req.user._id };
    if (status) filter.status = status;
    if (visibility) filter.visibility = visibility;
    if (q) filter.title = { $regex: q, $options: 'i' };
    if (updatedSince) filter.updatedAt = { $gt: new Date(updatedSince) };
    const lim = Math.min(parseInt(limit) || 20, 100);
    if (cursor) filter._id = { $lt: new mongoose.Types.ObjectId(cursor) };
    const items = await Goal.find(filter).sort({ _id: -1 }).limit(lim + 1);
    const hasMore = items.length > lim;
    const page = hasMore ? items.slice(0, lim) : items;
    const nextCursor = hasMore ? page[page.length - 1]._id.toString() : null;
    res.json({ items: page, nextCursor });
  } catch (error) { console.error('Error in listGoals:', error); next(error); }
};

export const getGoal = async (req, res, next) => {
  try {
    const goal = await Goal.findById(req.params.goalId);
    if (!goal) throw new ApiError(404, 'Goal not found', 'NOT_FOUND');
    if (goal.visibility === 'private' && goal.ownerId.toString() !== req.user._id.toString()) throw new ApiError(403, 'Forbidden', 'FORBIDDEN');
    res.json({ success: true, goal });
  } catch (error) { console.error('Error in getGoal:', error); next(error); }
};

export const updateGoal = async (req, res, next) => {
  try {
    const goal = await Goal.findById(req.params.goalId);
    if (!goal) throw new ApiError(404, 'Goal not found', 'NOT_FOUND');
    if (goal.ownerId.toString() !== req.user._id.toString()) throw new ApiError(403, 'Forbidden', 'FORBIDDEN');
    const { title, category, level, durationMonths, startDate, visibility, status } = req.body;
    if (visibility && visibility !== goal.visibility) throw new ApiError(409, 'Visibility locked after creation', 'CONFLICT');
    if (title !== undefined) goal.title = title;
    if (category !== undefined) goal.category = category;
    if (level !== undefined) goal.level = level;
    if (durationMonths !== undefined) goal.durationMonths = durationMonths;
    if (startDate !== undefined) goal.startDate = new Date(startDate);
    if (status !== undefined) goal.status = status;
    goal.version += 1;
    if (req.body.clientMutationId) goal.clientMutationId = req.body.clientMutationId;
    await goal.save();
    res.json({ success: true, goal });
  } catch (error) { console.error('Error in updateGoal:', error); next(error); }
};

export const deleteGoal = async (req, res, next) => {
  try {
    const goal = await Goal.findById(req.params.goalId);
    if (!goal) throw new ApiError(404, 'Goal not found', 'NOT_FOUND');
    if (goal.ownerId.toString() !== req.user._id.toString()) throw new ApiError(403, 'Forbidden', 'FORBIDDEN');
    goal.status = 'deleted';
    goal.version += 1;
    await goal.save();
    res.json({ success: true });
  } catch (error) { console.error('Error in deleteGoal:', error); next(error); }
};

export const getPlan = async (req, res, next) => {
  try {
    const goal = await Goal.findById(req.params.goalId).select('plan planVersion ownerId visibility');
    if (!goal) throw new ApiError(404, 'Goal not found', 'NOT_FOUND');
    if (goal.visibility === 'private' && goal.ownerId.toString() !== req.user._id.toString()) throw new ApiError(403, 'Forbidden', 'FORBIDDEN');
    res.json({ success: true, plan: goal.plan, planVersion: goal.planVersion });
  } catch (error) { console.error('Error in getPlan:', error); next(error); }
};

export const putPlan = async (req, res, next) => {
  try {
    const goal = await Goal.findById(req.params.goalId);
    if (!goal) throw new ApiError(404, 'Goal not found', 'NOT_FOUND');
    if (goal.ownerId.toString() !== req.user._id.toString()) throw new ApiError(403, 'Forbidden', 'FORBIDDEN');
    const { plan, clientMutationId, baseVersion } = req.body;
    if (baseVersion !== undefined && baseVersion !== goal.planVersion) throw new ApiError(412, 'Stale plan version', 'PRECONDITION_FAILED');
    goal.plan = plan;
    goal.planVersion += 1;
    goal.version += 1;
    if (clientMutationId) goal.clientMutationId = clientMutationId;
    await goal.save();
    res.json({ success: true, planVersion: goal.planVersion });
  } catch (error) { console.error('Error in putPlan:', error); next(error); }
};

export const getProgress = async (req, res, next) => {
  try {
    const goal = await Goal.findById(req.params.goalId).select('ownerId visibility');
    if (!goal) throw new ApiError(404, 'Goal not found', 'NOT_FOUND');
    if (goal.visibility === 'private' && goal.ownerId.toString() !== req.user._id.toString()) throw new ApiError(403, 'Forbidden', 'FORBIDDEN');
    const items = await ProgressItem.find({ goalId: goal._id });
    const total = items.length;
    const done = items.filter(i => i.done).length;
    const lastActivity = items.filter(i => i.completedAt).sort((a,b)=>b.completedAt-a.completedAt)[0]?.completedAt;
    res.json({ success: true, summary: { total, done, percent: total ? Math.round(done/total*100) : 0, lastActivity } });
  } catch (error) { console.error('Error in getProgress:', error); next(error); }
};

export const getProgressItems = async (req, res, next) => {
  try {
    const goal = await Goal.findById(req.params.goalId).select('ownerId visibility');
    if (!goal) throw new ApiError(404, 'Goal not found', 'NOT_FOUND');
    if (goal.visibility === 'private' && goal.ownerId.toString() !== req.user._id.toString()) throw new ApiError(403, 'Forbidden', 'FORBIDDEN');
    const { updatedSince } = req.query;
    const filter = { goalId: goal._id };
    if (updatedSince) filter.updatedAt = { $gt: new Date(updatedSince) };
    const items = await ProgressItem.find(filter);
    const map = {};
    for (const it of items) map[it.itemId] = { done: it.done, completedAt: it.completedAt, updatedAt: it.updatedAt, version: it.version };
    res.json({ items: map, serverCursor: new Date().toISOString() });
  } catch (error) { console.error('Error in getProgressItems:', error); next(error); }
};

export const patchProgressItem = async (req, res, next) => {
  try {
    const goal = await Goal.findById(req.params.goalId).select('ownerId visibility');
    if (!goal) throw new ApiError(404, 'Goal not found', 'NOT_FOUND');
    if (goal.visibility === 'private' && goal.ownerId.toString() !== req.user._id.toString()) throw new ApiError(403, 'Forbidden', 'FORBIDDEN');
    const { done, completedAt, clientMutationId, version } = req.body;
    let item = await ProgressItem.findOne({ goalId: goal._id, itemId: req.params.itemId });
    if (item && version !== undefined && version !== item.version) throw new ApiError(412, 'Stale version', 'PRECONDITION_FAILED');
    if (!item) item = new ProgressItem({ goalId: goal._id, itemId: req.params.itemId });
    if (done !== undefined) item.done = done;
    if (completedAt !== undefined) item.completedAt = completedAt ? new Date(completedAt) : null;
    if (clientMutationId) item.clientMutationId = clientMutationId;
    item.version += 1;
    item.updatedAt = new Date();
    await item.save();
    res.json({ success: true, item: { itemId: item.itemId, done: item.done, completedAt: item.completedAt, updatedAt: item.updatedAt, version: item.version } });
  } catch (error) { console.error('Error in patchProgressItem:', error); next(error); }
};

export const batchProgress = async (req, res, next) => {
  try {
    const goal = await Goal.findById(req.params.goalId).select('ownerId visibility');
    if (!goal) throw new ApiError(404, 'Goal not found', 'NOT_FOUND');
    if (goal.visibility === 'private' && goal.ownerId.toString() !== req.user._id.toString()) throw new ApiError(403, 'Forbidden', 'FORBIDDEN');
    const { mutations = [] } = req.body;
    const results = [];
    for (const m of mutations) {
      try {
        let item = await ProgressItem.findOne({ goalId: goal._id, itemId: m.itemId });
        if (item && m.version !== undefined && m.version !== item.version) {
          results.push({ itemId: m.itemId, status: 'conflict', error: 'stale version' }); continue;
        }
        if (!item) item = new ProgressItem({ goalId: goal._id, itemId: m.itemId });
        if (m.done !== undefined) item.done = m.done;
        if (m.completedAt !== undefined) item.completedAt = m.completedAt ? new Date(m.completedAt) : null;
        if (m.clientMutationId) item.clientMutationId = m.clientMutationId;
        item.version += 1;
        item.updatedAt = new Date();
        await item.save();
        results.push({ itemId: m.itemId, status: 'ok', version: item.version, updatedAt: item.updatedAt });
      } catch (e) {
        results.push({ itemId: m.itemId, status: 'error', error: e.message });
      }
    }
    res.json({ results, serverCursor: new Date().toISOString() });
  } catch (error) { console.error('Error in batchProgress:', error); next(error); }
};

export const getMonthProgress = async (req, res, next) => {
  try {
    const goal = await Goal.findById(req.params.goalId).select('ownerId visibility plan');
    if (!goal) throw new ApiError(404, 'Goal not found', 'NOT_FOUND');
    if (goal.visibility === 'private' && goal.ownerId.toString() !== req.user._id.toString()) throw new ApiError(403, 'Forbidden', 'FORBIDDEN');
    const month = goal.plan?.months?.find(m => String(m.number) === String(req.params.monthId));
    const itemIds = [];
    const collect = (arr) => (arr || []).forEach(x => itemIds.push(x.id));
    if (month) { collect(month.weeks?.flatMap(w => w.items)); collect(month.quizzes); collect(month.climax); collect(month.rewards); }
    const items = await ProgressItem.find({ goalId: goal._id, itemId: { $in: itemIds } });
    const done = items.filter(i => i.done).length;
    res.json({ success: true, monthId: req.params.monthId, total: itemIds.length, done, percent: itemIds.length ? Math.round(done / itemIds.length * 100) : 0 });
  } catch (error) { console.error('Error in getMonthProgress:', error); next(error); }
};

export const createCheckin = async (req, res, next) => {
  try {
    const goal = await Goal.findById(req.params.goalId).select('ownerId visibility');
    if (!goal) throw new ApiError(404, 'Goal not found', 'NOT_FOUND');
    if (goal.visibility === 'private' && goal.ownerId.toString() !== req.user._id.toString()) throw new ApiError(403, 'Forbidden', 'FORBIDDEN');
    const { type, mood, note, nextAction } = req.body;
    const c = await Checkin.create({ goalId: goal._id, userId: req.user._id, type, mood, note, nextAction });
    res.status(201).json({ success: true, checkin: c });
  } catch (error) { console.error('Error in createCheckin:', error); next(error); }
};

export const listCheckins = async (req, res, next) => {
  try {
    const goal = await Goal.findById(req.params.goalId).select('ownerId visibility');
    if (!goal) throw new ApiError(404, 'Goal not found', 'NOT_FOUND');
    if (goal.visibility === 'private' && goal.ownerId.toString() !== req.user._id.toString()) throw new ApiError(403, 'Forbidden', 'FORBIDDEN');
    const { cursor, limit = 20 } = req.query;
    const lim = Math.min(parseInt(limit) || 20, 100);
    const filter = { goalId: goal._id };
    if (cursor) filter._id = { $lt: new mongoose.Types.ObjectId(cursor) };
    const items = await Checkin.find(filter).sort({ _id: -1 }).limit(lim + 1);
    const hasMore = items.length > lim;
    const page = hasMore ? items.slice(0, lim) : items;
    const nextCursor = hasMore ? page[page.length - 1]._id.toString() : null;
    res.json({ items: page, nextCursor });
  } catch (error) { console.error('Error in listCheckins:', error); next(error); }
};

export const getActivity = async (req, res, next) => {
  try {
    const goal = await Goal.findById(req.params.goalId).select('ownerId visibility');
    if (!goal) throw new ApiError(404, 'Goal not found', 'NOT_FOUND');
    if (goal.visibility === 'private' && goal.ownerId.toString() !== req.user._id.toString()) throw new ApiError(403, 'Forbidden', 'FORBIDDEN');
    res.json({ items: [], nextCursor: null });
  } catch (error) { console.error('Error in getActivity:', error); next(error); }
};
export { hash };
