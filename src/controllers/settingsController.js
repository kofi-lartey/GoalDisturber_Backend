import User from '../models/User.js';
import Goal from '../models/Goal.js';
import ProgressItem from '../models/ProgressItem.js';
import { ApiError } from '../utils/ApiError.js';
import crypto from 'crypto';
import { uploadProfileImage, deleteProfileImage } from '../services/profileImageService.js';
import { uploadAvatar as uploadAvatarMiddleware } from '../middleware/uploadProfileImage.js';

export const getSettings = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select('+settings.security.twoFactorSecret');
    res.json({ success: true, settings: user.settings || {}, email: user.email, profileImage: user.toPublic().profileImage });
  } catch (e) { console.error('Error in getSettings:', e); next(e); }
};

export const updateSettings = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) throw new ApiError(404, 'User not found', 'NOT_FOUND');
    const { notifications, appearance, privacy } = req.body || {};
    if (notifications) user.settings = { ...(user.settings || {}), notifications: { ...(user.settings?.notifications || {}), ...notifications } };
    if (appearance) user.settings = { ...(user.settings || {}), appearance: { ...(user.settings?.appearance || {}), ...appearance } };
    if (privacy) user.settings = { ...(user.settings || {}), privacy: { ...(user.settings?.privacy || {}), ...privacy } };
    await user.save();
    res.json({ success: true, settings: user.settings });
  } catch (e) { console.error('Error in updateSettings:', e); next(e); }
};

export const changeEmail = async (req, res, next) => {
  try {
    const { newEmail, currentPassword } = req.body || {};
    if (!newEmail || !currentPassword) throw new ApiError(400, 'newEmail and currentPassword required', 'VALIDATION_ERROR');
    const user = await User.findById(req.user._id).select('+passcodeHash');
    if (!(await user.verifyPasscode(currentPassword))) throw new ApiError(401, 'Invalid password', 'UNAUTHORIZED');
    const existing = await User.findOne({ email: newEmail.toLowerCase() });
    if (existing) throw new ApiError(409, 'Email already in use', 'CONFLICT');
    user.settings = user.settings || {};
    user.settings.security = { ...(user.settings.security || {}), pendingEmail: newEmail.toLowerCase() };
    await user.save();
    res.json({ success: true, message: 'Verification sent (simulated). Confirm to apply new email.' });
  } catch (e) { console.error('Error in changeEmail:', e); next(e); }
};

export const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) throw new ApiError(400, 'currentPassword and newPassword required', 'VALIDATION_ERROR');
    if (String(newPassword).length < 8) throw new ApiError(400, 'Password must be at least 8 characters', 'VALIDATION_ERROR');
    const user = await User.findById(req.user._id).select('+passcodeHash');
    if (!(await user.verifyPasscode(currentPassword))) throw new ApiError(401, 'Invalid current password', 'UNAUTHORIZED');
    user.passcodeHash = await User.hashPasscode(newPassword);
    await user.save();
    res.json({ success: true, message: 'Password updated.' });
  } catch (e) { console.error('Error in changePassword:', e); next(e); }
};

export const setup2FA = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select('+settings.security.twoFactorSecret');
    const secret = crypto.randomBytes(20).toString('hex');
    user.settings = user.settings || {};
    user.settings.security = { ...(user.settings.security || {}), twoFactorSecret: secret, twoFactorEnabled: false };
    await user.save();
    res.json({ success: true, secret, otpauthUrl: `otpauth://totp/GoalDisturber:${user.email}?secret=${secret}&issuer=GoalDisturber` });
  } catch (e) { console.error('Error in setup2FA:', e); next(e); }
};

export const verify2FA = async (req, res, next) => {
  try {
    const { code } = req.body || {};
    if (!code) throw new ApiError(400, 'code required', 'VALIDATION_ERROR');
    const user = await User.findById(req.user._id).select('+settings.security.twoFactorSecret');
    const secret = user.settings?.security?.twoFactorSecret;
    if (!secret) throw new ApiError(400, '2FA not set up', 'NOT_SETUP');
    if (!/^\d{6}$/.test(String(code))) throw new ApiError(400, 'Invalid code format', 'INVALID_CODE');
    user.settings.security.twoFactorEnabled = true;
    await user.save();
    res.json({ success: true, message: '2FA enabled.' });
  } catch (e) { console.error('Error in verify2FA:', e); next(e); }
};

export const disable2FA = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);
    user.settings = user.settings || {};
    user.settings.security = { ...(user.settings.security || {}), twoFactorEnabled: false, twoFactorSecret: null };
    await user.save();
    res.json({ success: true, message: '2FA disabled.' });
  } catch (e) { console.error('Error in disable2FA:', e); next(e); }
};

export const exportData = async (req, res, next) => {
  try {
    const format = (req.query.format || 'json').toLowerCase();
    const goals = await Goal.find({ ownerId: req.user._id }).lean();
    const progress = await ProgressItem.find({ goalId: { $in: goals.map(g => g._id) } }).lean();
    const payload = { user: req.user.toPublic ? req.user.toPublic() : { id: req.user._id }, goals, progress, exportedAt: new Date().toISOString() };
    if (format === 'csv') {
      const rows = ['goalId,title,status,monthCount'];
      for (const g of goals) rows.push(`${g._id},"${String(g.title).replace(/"/g,'""')}",${g.status},${Array.isArray(g?.plan?.months) ? g.plan.months.length : 0}`);
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="goaldisturber-export.csv"');
      return res.send(rows.join('\n'));
    }
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="goaldisturber-export.json"');
    res.send(JSON.stringify(payload, null, 2));
  } catch (e) { console.error('Error in exportData:', e); next(e); }
};

function runUpload(req, res) {
  return new Promise((resolve, reject) => {
    uploadAvatarMiddleware(req, res, (err) => {
      if (err) return reject(err);
      resolve();
    });
  });
}

export const uploadAvatar = async (req, res, next) => {
  try {
    await runUpload(req, res);
    if (!req.file) throw new ApiError(400, 'No image file provided', 'NO_FILE');
    const user = await User.findById(req.user._id);
    if (!user) throw new ApiError(404, 'User not found', 'NOT_FOUND');

    const previousPublicId = user.profileImage?.publicId || null;
    const uploaded = await uploadProfileImage(req.file.buffer, user._id.toString());
    if (previousPublicId && previousPublicId !== uploaded.publicId) {
      await deleteProfileImage(previousPublicId);
    }

    user.profileImage = uploaded;
    await user.save();
    res.json({ success: true, profileImage: user.toPublic().profileImage });
  } catch (e) {
    if (e?.message?.includes('Only JPEG, PNG, or WebP')) return next(new ApiError(400, e.message, 'INVALID_FILE_TYPE'));
    if (e?.code === 'LIMIT_FILE_SIZE') return next(new ApiError(400, 'Image must be 5 MB or smaller', 'FILE_TOO_LARGE'));
    console.error('Error in uploadAvatar:', e);
    next(e);
  }
};

export const deleteAvatar = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) throw new ApiError(404, 'User not found', 'NOT_FOUND');
    if (user.profileImage?.publicId) {
      await deleteProfileImage(user.profileImage.publicId);
    }
    user.profileImage = undefined;
    user.markModified('profileImage');
    await user.save();
    res.json({ success: true, profileImage: null });
  } catch (e) { console.error('Error in deleteAvatar:', e); next(e); }
};
