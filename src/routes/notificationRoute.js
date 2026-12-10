import express from 'express';
import { protect } from '../middleware/auth.js';
import * as n from '../controllers/notificationController.js';

const notificationRouter = express.Router();

notificationRouter.get('/notification-preferences', protect, n.getPrefs);
notificationRouter.put('/notification-preferences', protect, n.updatePrefs);

notificationRouter.get('/notifications', protect, n.listNotifications);
notificationRouter.get('/notifications/unread-count', protect, n.unreadCount);
notificationRouter.patch('/notifications/:id', protect, n.patchNotification);
notificationRouter.post('/notifications/mark-all-read', protect, n.markAllRead);

notificationRouter.get('/alerts', protect, n.getAlerts);

notificationRouter.get('/push/vapid-public-key', n.getVapidPublicKey);
notificationRouter.post('/push-subscriptions', protect, n.registerPush);
notificationRouter.delete('/push-subscriptions/:id', protect, n.deletePush);

notificationRouter.post('/devices', protect, n.registerDevice);
notificationRouter.patch('/devices/:deviceId', protect, n.updateDevice);
notificationRouter.delete('/devices/:deviceId', protect, n.deleteDevice);

notificationRouter.post('/nudges/test', protect, n.testNudge);

export default notificationRouter;
