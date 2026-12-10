import express from 'express';
import { protect } from '../middleware/auth.js';
import * as c from '../controllers/calendarController.js';

const calendarRouter = express.Router();
calendarRouter.use(protect);

calendarRouter.get('/events', c.calendarEvents);
calendarRouter.post('/export.ics', c.exportIcs);

calendarRouter.get('/integrations', c.listIntegrations);
calendarRouter.delete('/integrations/:provider', c.disconnectIntegration);

calendarRouter.post('/integrations/email/verify', c.verifyEmail);
calendarRouter.post('/integrations/telegram/link', c.telegramLink);
calendarRouter.post('/integrations/whatsapp/opt-in', c.whatsappOptIn);
calendarRouter.post('/integrations/sms/opt-in', c.smsOptIn);

export default calendarRouter;
