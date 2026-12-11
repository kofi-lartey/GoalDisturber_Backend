import express from 'express';
import * as n from '../controllers/notificationController.js';
const webhookRouter = express.Router();
webhookRouter.post('/inbound/:provider', n.inboundWebhook);
webhookRouter.post('/telegram', n.telegramWebhook);
export default webhookRouter;
