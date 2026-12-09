import { ApiError } from '../utils/ApiError.js';
export const requireSuperAdmin = (req, res, next) => {
  if (req.user?.role !== 'superadmin') return next(new ApiError(403, 'Forbidden', 'FORBIDDEN'));
  next();
};
