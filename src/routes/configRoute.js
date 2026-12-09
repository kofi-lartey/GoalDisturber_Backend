import express from 'express';
const configRouter = express.Router();
configRouter.get('/public', (req, res) => {
  res.json({ success: true, config: {
    pushEnabled: !!process.env.VAPID_PUBLIC_KEY,
    vapidPublicKey: process.env.VAPID_PUBLIC_KEY || null,
    channels: ['inApp','push','email'],
    appVersion: process.env.APP_VERSION || '1.0.0',
  }});
});
export default configRouter;
