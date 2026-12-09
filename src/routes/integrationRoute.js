import express from 'express';
import * as c from '../controllers/calendarController.js';

const integrationRouter = express.Router();
integrationRouter.post('/google-calendar/connect', c.googleConnect);
integrationRouter.get('/google-calendar/callback', c.googleCallback);
integrationRouter.post('/google-calendar/sync', c.googleSync);
integrationRouter.post('/microsoft-calendar/connect', c.microsoftConnect);
integrationRouter.get('/microsoft-calendar/callback', c.microsoftCallback);

export default integrationRouter;
