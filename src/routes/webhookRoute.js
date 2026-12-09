import express from 'express';
import * as n from '../controllers/notificationController.js';
const webhookRouter = express.Router();
webhookRouter.post('/inbound/:provider', n.inboundWebhook);
export default webhookRouter;
