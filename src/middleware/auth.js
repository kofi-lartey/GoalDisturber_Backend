import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { config } from '../config/index.js';

function bearerToken(req) {
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    return req.headers.authorization.split(' ')[1];
  }
  // Deliberately no ?token= fallback: JWTs in URLs leak into logs, browser
  // history and Referer headers. Authenticated downloads must use headers.
  return null;
}

export const protect = async (req, res, next) => {
  const token = bearerToken(req);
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

// For public routes that personalise output when a valid token is present
// (e.g. likedByMe, owner access to a private goal) but never reject.
export const optionalProtect = async (req, res, next) => {
  const token = bearerToken(req);
  if (!token) return next();
  try {
    const decoded = jwt.verify(token, config.jwtSecret);
    const user = await User.findById(decoded.id);
    if (user && user.status === 'active') req.user = user;
  } catch { /* anonymous */ }
  next();
};
