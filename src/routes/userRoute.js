import express from 'express';
import { register, login, getMe } from '../controllers/userController.js';
import { protect } from '../middleware/auth.js';
import { registerValidation, loginValidation } from '../middleware/validate.js';

const userRouter = express.Router();

userRouter.post('/register', registerValidation, register);
userRouter.post('/login', loginValidation, login);
userRouter.get('/me', protect, getMe);

export default userRouter;
