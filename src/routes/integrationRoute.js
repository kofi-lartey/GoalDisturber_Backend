import express from 'express';
import { protect } from '../middleware/auth.js';
import * as c from '../controllers/calendarController.js';

const integrationRouter = express.Router();

integrationRouter.post('/google-calendar/connect', protect, c.googleConnect);
integrationRouter.get('/google-calendar/callback', c.googleCallback);
integrationRouter.post('/google-calendar/sync', protect, c.googleSync);
integrationRouter.post('/microsoft-calendar/connect', protect, c.microsoftConnect);
integrationRouter.get('/microsoft-calendar/callback', c.microsoftCallback);
integrationRouter.post('/microsoft-calendar/sync', protect, c.microsoftSync);

export default integrationRouter;
