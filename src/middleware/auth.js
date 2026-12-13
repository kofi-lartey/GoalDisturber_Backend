import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { config } from '../config/index.js';

export const protect = async (req, res, next) => {
  let token;
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  } else if (req.query?.token) {
    token = String(req.query.token);
  }
  if (!token) return next(new ApiError(401, 'Not authorized', 'UNAUTHORIZED'));
  try {
    const decoded = jwt.verify(token, config.jwtSecret);
    const user = await User.findById(decoded.id);
    if (!user || user.status !== 'active') return next(new ApiError(401, 'Not authorized', 'UNAUTHORIZED'));
    req.user = user;
    next();
  } catch (e) {
    return next(new ApiError(401, 'Not authorized', 'UNAUTHORIZED'));
  }
};

