import express from 'express';
import rateLimit from 'express-rate-limit';
import * as c from '../controllers/authController.js';
import { protect } from '../middleware/auth.js';

const authRouter = express.Router();
const authLimiter = rateLimit({ windowMs: 15*60*1000, max: 20 });
const otpLimiter = rateLimit({ windowMs: 15*60*1000, max: 10 });

authRouter.get('/me', protect, c.getMe);
authRouter.post('/signup', authLimiter, c.signup);
authRouter.post('/otp/verify', otpLimiter, c.verifyOtp);
authRouter.post('/otp/resend', otpLimiter, c.resendOtp);
authRouter.post('/login', authLimiter, c.login);
authRouter.post('/refresh', c.refresh);
authRouter.post('/logout', protect, c.logout);
authRouter.post('/password/forgot', otpLimiter, c.forgotPassword);
authRouter.post('/password/reset', otpLimiter, c.resetPassword);

export default authRouter;
