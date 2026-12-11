import mongoose from 'mongoose';
import { MutationLog, SyncCursor } from '../models/Sync.js';
import Goal from '../models/Goal.js';
import ProgressItem from '../models/ProgressItem.js';
import { ApiError } from '../utils/ApiError.js';

const models = { goals: Goal, progress: ProgressItem };

export const getCursor = async (req, res, next) => {
  try {
    let sc = await SyncCursor.findOne({ userId: req.user._id });
    if (!sc) sc = await SyncCursor.create({ userId: req.user._id });
    res.json({ cursor: sc.cursor.toISOString() });
  } catch (e) { console.error('Error in getCursor:', e); next(e); }
};

export const pull = async (req, res, next) => {
  try {
    const { cursor, collections = [] } = req.body || {};
    const since = cursor ? new Date(cursor) : new Date(0);
    const changes = {};
    let maxUpdated = since;
    for (const col of collections) {
      const Model = models[col];
      if (!Model) { changes[col] = []; continue; }
      const filter = col === 'goals' ? { ownerId: req.user._id, updatedAt: { $gt: since } } : { updatedAt: { $gt: since } };
      const items = await Model.find(filter).limit(500);
      changes[col] = items;
      for (const it of items) if (it.updatedAt > maxUpdated) maxUpdated = it.updatedAt;
    }
    const newCursor = maxUpdated.toISOString();
    await SyncCursor.findOneAndUpdate({ userId: req.user._id }, { cursor: maxUpdated }, { upsert: true });
    res.json({ cursor: newCursor, changes });
  } catch (e) { console.error('Error in pull:', e); next(e); }
};

export const push = async (req, res, next) => {
  try {
    const { mutations = [] } = req.body || {};
    const results = [];
    for (const m of mutations) {
      if (m.clientMutationId) {
        const existing = await MutationLog.findOne({ clientMutationId: m.clientMutationId });
        if (existing) { results.push({ id: m.id, status: 'duplicate', result: existing.result }); continue; }
      }
      try {
        let result = null;
        if (m.collection === 'goals' && m.op === 'update') {
          const g = await Goal.findById(m.id);
          if (!g || g.ownerId.toString() !== req.user._id.toString()) throw new ApiError(403, 'Forbidden', 'FORBIDDEN');
          if (m.baseVersion !== undefined && m.baseVersion !== g.version) {
            // last-write-wins by updatedAt if client newer
            if (m.payload?.updatedAt && new Date(m.payload.updatedAt) > g.updatedAt) {
              Object.assign(g, m.payload);
              g.version += 1;
              g.updatedAt = new Date();
              await g.save();
              result = { version: g.version };
            } else {
              results.push({ id: m.id, status: 'conflict', serverVersion: g.version }); continue;
            }
          } else {
            Object.assign(g, m.payload || {});
            g.version += 1;
            g.updatedAt = new Date();
            await g.save();
            result = { version: g.version };
          }
        } else if (m.collection === 'progress' && m.op === 'upsert') {
          const p = await ProgressItem.findOneAndUpdate(
            { goalId: m.payload.goalId, itemId: m.payload.itemId },
            { $set: { done: m.payload.done, completedAt: m.payload.completedAt ? new Date(m.payload.completedAt) : null, clientMutationId: m.clientMutationId, updatedAt: new Date() }, $inc: { version: 1 } },
            { upsert: true, returnDocument: 'after' }
          );
          result = { version: p.version, updatedAt: p.updatedAt };
        }
        if (m.clientMutationId) await MutationLog.create({ clientMutationId: m.clientMutationId, userId: req.user._id, collection: m.collection, docId: m.id, status: 'ok', result });
        results.push({ id: m.id, status: 'ok', result });
      } catch (e) {
        if (m.clientMutationId) await MutationLog.create({ clientMutationId: m.clientMutationId, userId: req.user._id, collection: m.collection, docId: m.id, status: 'error', result: { error: e.message } }).catch(()=>{});
        results.push({ id: m.id, status: 'error', error: e.message });
      }
    }
    res.json({ results, serverCursor: new Date().toISOString() });
  } catch (e) { console.error('Error in push:', e); next(e); }
};

export const resolveConflict = async (req, res, next) => {
  try {
    const { collection, id, resolution } = req.body || {};
    res.json({ success: true, resolution });
  } catch (e) { console.error('Error in resolveConflict:', e); next(e); }
};

