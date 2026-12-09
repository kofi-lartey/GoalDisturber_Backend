import { PromptTemplate } from '../models/PromptTemplate.js';
import { ApiError } from '../utils/ApiError.js';

export const generatePlan = async (req, res, next) => {
  try {
    const { goalTitle, category, durationMonths, level, startDate, context, outcome } = req.body;
    if (!goalTitle) throw new ApiError(400, 'goalTitle required', 'VALIDATION_ERROR');
    const template = category ? await PromptTemplate.findOne({ category, active: true }) : null;
    const months = Array.from({ length: durationMonths || 1 }, (_, i) => ({
      number: i + 1, goal: `${goalTitle} - month ${i + 1}`, weeks: [], quizzes: [], climax: [], rewards: [],
      resources: [],
    }));
    res.json({ success: true, plan: { months }, templateVersion: template?.version || null });
  } catch (e) { console.error('Error in generatePlan:', e); next(e); }
};

export const parsePlan = async (req, res, next) => {
  try {
    const { text } = req.body;
    if (!text) throw new ApiError(400, 'text required', 'VALIDATION_ERROR');
    res.json({ success: true, plan: { months: [] }, raw: text });
  } catch (e) { console.error('Error in parsePlan:', e); next(e); }
};

export const composeNudge = async (req, res, next) => {
  try {
    const { type, goalTitle, context } = req.body;
    res.json({ success: true, title: 'Keep going!', message: `Stay consistent on ${goalTitle || 'your goal'}.` });
  } catch (e) { console.error('Error in composeNudge:', e); next(e); }
};
