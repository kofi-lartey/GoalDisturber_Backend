import express from 'express';
import { protect } from '../middleware/auth.js';
import { requireSuperAdmin } from '../middleware/superAdmin.js';
import * as a from '../controllers/superAdminController.js';

const superAdminRouter = express.Router();
superAdminRouter.use(protect, requireSuperAdmin);

superAdminRouter.get('/users', a.listUsers);
superAdminRouter.get('/users/:id', a.getUser);
superAdminRouter.patch('/users/:id', a.updateUser);
superAdminRouter.delete('/users/:id', a.deleteUser);

superAdminRouter.get('/metrics', a.getMetrics);
superAdminRouter.get('/audit-logs', a.listAuditLogs);

superAdminRouter.get('/roles', a.listRoles);
superAdminRouter.post('/roles', a.upsertRole);
superAdminRouter.put('/roles/:name', a.upsertRole);
superAdminRouter.delete('/roles/:name', a.deleteRole);

superAdminRouter.post('/maintenance', a.toggleMaintenance);

export default superAdminRouter;
