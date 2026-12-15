import express from 'express';
import { protect } from '../middleware/auth.js';
import * as a from '../controllers/adminController.js';

const adminRouter = express.Router();

// These routes were previously reachable by ANY authenticated user. The
// scheduler/dispatch endpoints now create and send real notifications, so
// they require an admin role.
const requireAdmin = (req, res, next) => {
  if (!['admin', 'superadmin'].includes(req.user?.role)) {
    return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Admin role required' } });
  }
  next();
};

adminRouter.post('/scheduler/run', protect, requireAdmin, a.runScheduler);
adminRouter.post('/notifications/dispatch', protect, requireAdmin, a.dispatchNotifications);
adminRouter.get('/notifications/diagnostics', protect, requireAdmin, a.notificationDiagnostics);
adminRouter.get('/metrics', protect, requireAdmin, a.getMetrics);
adminRouter.get('/prompts', protect, requireAdmin, a.listPrompts);
adminRouter.post('/prompts', protect, requireAdmin, a.upsertPrompt);
export default adminRouter;
