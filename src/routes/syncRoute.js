import express from 'express';
import { protect } from '../middleware/auth.js';
import * as s from '../controllers/syncController.js';

const syncRouter = express.Router();
syncRouter.use(protect);
syncRouter.get('/cursor', s.getCursor);
syncRouter.post('/pull', s.pull);
syncRouter.post('/push', s.push);
syncRouter.post('/conflicts/resolve', s.resolveConflict);

export default syncRouter;
