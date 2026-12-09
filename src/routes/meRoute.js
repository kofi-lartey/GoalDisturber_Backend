import express from 'express';
import * as c from '../controllers/authController.js';
import { protect } from '../middleware/auth.js';

const meRouter = express.Router();
meRouter.get('/profile', protect, c.getProfile);
meRouter.patch('/profile', protect, c.updateProfile);
meRouter.patch('/password', protect, c.changePassword);
meRouter.delete('/', protect, c.deleteAccount);
export default meRouter;
