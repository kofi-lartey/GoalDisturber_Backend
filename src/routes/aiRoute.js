import express from 'express';
import * as a from '../controllers/aiController.js';
const aiRouter = express.Router();
aiRouter.post('/plan/generate', a.generatePlan);
aiRouter.post('/plan/parse', a.parsePlan);
aiRouter.post('/nudges/compose', a.composeNudge);
export default aiRouter;
