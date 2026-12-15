import express from 'express';
import { protect } from '../middleware/auth.js';
import * as c from '../controllers/settingsController.js';

const router = express.Router();
router.use(protect);

router.get('/', c.getSettings);
router.patch('/', c.updateSettings);
router.post('/change-email', c.changeEmail);
router.post('/change-password', c.changePassword);
router.post('/2fa/setup', c.setup2FA);
router.post('/2fa/verify', c.verify2FA);
router.post('/2fa/disable', c.disable2FA);
router.get('/export', c.exportData);
router.post('/avatar', c.uploadAvatar);
router.delete('/avatar', c.deleteAvatar);

export default router;
