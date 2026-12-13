import express from 'express';
import { protect } from '../middleware/auth.js';
import * as g from '../controllers/goalController.js';
import { uploadAnswerFiles } from '../middleware/upload.js';

const goalRouter = express.Router();
goalRouter.use(protect);

goalRouter.post('/', g.createGoal);
goalRouter.get('/', g.listGoals);
goalRouter.get('/:goalId', g.getGoal);
goalRouter.patch('/:goalId', g.updateGoal);
goalRouter.delete('/:goalId', g.deleteGoal);

goalRouter.get('/:goalId/plan', g.getPlan);
goalRouter.put('/:goalId/plan', g.putPlan);

goalRouter.get('/:goalId/progress', g.getProgress);
goalRouter.get('/:goalId/progress/items', g.getProgressItems);
goalRouter.patch('/:goalId/progress/items/:itemId', g.patchProgressItem);
goalRouter.post('/:goalId/progress/items/batch', g.batchProgress);
goalRouter.patch('/:goalId/progress/items/:itemId/answer', g.upsertProgressAnswer);
goalRouter.post('/:goalId/progress/items/:itemId/answer/files', uploadAnswerFiles.array('files', 5), g.uploadProgressAnswerFiles);
goalRouter.get('/:goalId/progress/items/:itemId/answer/files/:fileId', g.downloadProgressAnswerFile);
goalRouter.delete('/:goalId/progress/items/:itemId/answer/files/:fileId', g.deleteProgressAnswerFile);
goalRouter.delete('/:goalId/progress/items/:itemId/answer/links/:linkId', g.deleteProgressAnswerLink);
goalRouter.get('/:goalId/months/:monthId/progress', g.getMonthProgress);

goalRouter.post('/:goalId/checkins', g.createCheckin);
goalRouter.get('/:goalId/checkins', g.listCheckins);
goalRouter.get('/:goalId/activity', g.getActivity);

export default goalRouter;


