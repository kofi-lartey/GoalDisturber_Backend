import Goal from '../models/Goal.js';
import ProgressItem from '../models/ProgressItem.js';
import { ApiError } from '../utils/ApiError.js';

export const getDashboard = async (req, res, next) => {
  try {
    const goals = await Goal.find({ ownerId: req.user._id, status: 'active' }).limit(50);
    const summaries = await Promise.all(goals.map(async (g) => {
      const items = await ProgressItem.find({ goalId: g._id });
      const total = items.length;
      const done = items.filter(i => i.done).length;
      return { id: g._id, title: g.title, percent: total ? Math.round(done/total*100) : 0, done, total };
    }));
    res.json({ success: true, goals: summaries, todaySchedule: [], topAlerts: [], nudgesSummary: {} });
  } catch (error) { console.error('Error in getDashboard:', error); next(error); }
};

export const getToday = async (req, res, next) => {
  try {
    const { goalId } = req.query;
    const filter = { ownerId: req.user._id, status: 'active' };
    if (goalId) filter._id = goalId;
    const goals = await Goal.find(filter);
    res.json({ success: true, items: [], goals: goals.map(g => ({ id: g._id, title: g.title })) });
  } catch (error) { console.error('Error in getToday:', error); next(error); }
};

export const getInsights = async (req, res, next) => {
  try {
    const { from, to } = req.query;
    res.json({ success: true, heatmap: [], perGoalPace: [] });
  } catch (error) { console.error('Error in getInsights:', error); next(error); }
};
