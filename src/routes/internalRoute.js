import express from 'express';
import * as a from '../controllers/adminController.js';
const internalRouter = express.Router();
internalRouter.post('/scheduler/run', a.runScheduler);
internalRouter.post('/notifications/dispatch', a.dispatchNotifications);
export default internalRouter;
