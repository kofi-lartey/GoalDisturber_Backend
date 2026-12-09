import { ApiError } from '../utils/ApiError.js';

export const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || 500;
  let code = err.code || 'INTERNAL_ERROR';
  let message = err.message || 'Server Error';
  let details = err.details;

  if (err.name === 'CastError') { statusCode = 404; code = 'NOT_FOUND'; message = 'Resource not found'; }
  if (err.code === 11000) { statusCode = 409; code = 'CONFLICT'; message = 'Duplicate field value'; }
  if (err.name === 'ValidationError') { statusCode = 400; code = 'VALIDATION_ERROR'; message = Object.values(err.errors).map(v=>v.message).join(', '); }
  if (err.name === 'JsonWebTokenError') { statusCode = 401; code = 'UNAUTHORIZED'; message = 'Invalid token'; }
  if (err.name === 'TokenExpiredError') { statusCode = 401; code = 'TOKEN_EXPIRED'; message = 'Token expired'; }

  res.status(statusCode).json({ error: { code, message, ...(details ? { details } : {}) } });
};
