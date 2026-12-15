import express from 'express';
import { protect, optionalProtect } from '../middleware/auth.js';
import * as w from '../controllers/wallController.js';

const wallRouter = express.Router();

// optionalProtect personalises public responses (likedByMe, owner access)
// when a valid token is sent, without rejecting anonymous visitors.
wallRouter.get('/goals', optionalProtect, w.listWallGoals);
wallRouter.get('/goals/:goalId', optionalProtect, w.getWallGoal);
wallRouter.post('/goals/:goalId/likes', protect, w.likeGoal);
wallRouter.delete('/goals/:goalId/likes', protect, w.unlikeGoal);
wallRouter.get('/goals/:goalId/comments', optionalProtect, w.listComments);
wallRouter.post('/goals/:goalId/comments', protect, w.addComment);
wallRouter.delete('/goals/:goalId/comments/:commentId', protect, w.deleteComment);
wallRouter.get('/goals/:goalId/resources', optionalProtect, w.listResources);
wallRouter.post('/goals/:goalId/resources', protect, w.addResource);
wallRouter.delete('/goals/:goalId/resources/:resourceId', protect, w.deleteResource);
wallRouter.get('/leaderboard', w.getLeaderboard);
wallRouter.get('/live', w.getLiveFeed);
wallRouter.get('/stats', w.getWallStats);

export default wallRouter;
