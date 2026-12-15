import crypto from 'crypto';
import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { config } from '../config/index.js';
import { hash, genOtp } from '../utils/crypto.js';
import { sendEmail } from '../services/emailService.js';

const normalizeSex = (value) => {
  const v = String(value || '').trim().toLowerCase();
  const map = {
    male: 'male',
    female: 'female',
    'non-binary': 'other',
    'prefer not to say': 'prefer_not',
    other: 'other',
    prefer_not: 'prefer_not',
  };
  return map[v];
};

const refreshCookieOptions = {
  httpOnly: true,
  secure: config.cookieSecure,
  // The frontend (Netlify) and API (Render) are different sites. A Strict
  // cookie is withheld on cross-site requests, which silently breaks token
  // refresh in production while appearing to work on localhost (same-site).
  // Secure cookies must use SameSite=None to be sent cross-site.
  sameSite: config.cookieSecure ? 'none' : 'strict',
  path: '/api/v1/auth/refresh',
};
const setRefreshCookie = (res, token) => {
  res.cookie('refreshToken', token, { ...refreshCookieOptions, maxAge: 30 * 24 * 60 * 60 * 1000 });
};

export const signup = async (req, res, next) => {
  try {
    const { fullName, nickname, email, age, sex, passcode } = req.body;
    if (!fullName || !nickname || !email || !passcode) throw new ApiError(400, 'Missing fields', 'VALIDATION_ERROR');
    const exists = await User.findOne({ $or: [{ nickname: nickname.toLowerCase() }, { email: email.toLowerCase() }] });
    if (exists) throw new ApiError(409, 'Account already exists', 'CONFLICT');
    const passcodeHash = await User.hashPasscode(passcode);
    const code = genOtp();
    const user = await User.create({
      fullName, nickname, email, age, sex: normalizeSex(sex), passcodeHash, status: 'pending',
      otp: { codeHash: hash(code), purpose: 'signup', expiresAt: new Date(Date.now() + 10 * 60 * 1000), attempts: 0 },
    });
    console.log(`[DEV OTP] signup ${nickname}: ${code}`);
    try {
      await sendEmail({
        to: user.email,
        subject: 'Your GoalDisturber verification code',
        html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto"><h2 style="color:#242145">Verify your GoalDisturber account</h2><p>Hi ${user.fullName || user.nickname},</p><p>Your verification code is:</p><p style="font-size:32px;font-weight:700;letter-spacing:8px;color:#5B4BFF;margin:16px 0">${code}</p><p style="color:#666;font-size:14px">This code expires in 10 minutes. If you didn't create an account, you can ignore this email.</p></div>`,
        text: `Your GoalDisturber verification code is: ${code}. It expires in 10 minutes.`,
      });
    } catch (mailErr) {
      console.error('OTP email failed (signup):', mailErr.message);
    }
    res.status(201).json({ success: true, message: 'OTP sent', nickname: user.nickname });
  } catch (error) {
    console.error('Error in auth controller:', error);
    next(error);
  }
};

export const verifyOtp = async (req, res, next) => {
  try {
    const { nickname, code } = req.body;
    if (!nickname || !code) throw new ApiError(400, 'Nickname and code are required', 'VALIDATION_ERROR');
    const user = await User.findOne({ nickname: (nickname || '').toLowerCase() }).select('+passcodeHash +otp');
    if (!user || !user.otp || user.otp.purpose !== 'signup') throw new ApiError(400, 'Invalid request', 'INVALID_OTP');
    if (user.otp.expiresAt < new Date()) throw new ApiError(400, 'OTP expired', 'OTP_EXPIRED');
    if (user.otp.attempts >= 5) throw new ApiError(429, 'Too many attempts', 'RATE_LIMITED');
    user.otp.attempts += 1;
    if (user.otp.codeHash !== hash(code)) { await user.save(); throw new ApiError(400, 'Invalid code', 'INVALID_OTP'); }
    user.status = 'active';
    user.otp = undefined;
    const refresh = crypto.randomUUID();
    user.refreshTokens.push({ tokenHash: hash(refresh), expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) });
    await user.save();
    setRefreshCookie(res, refresh);
    const access = user.issueAccessToken();
    res.json({ success: true, accessToken: access, user: user.toPublic() });
  } catch (error) {
    console.error('Error in auth controller:', error);
    next(error);
  }
};

export const resendOtp = async (req, res, next) => {
  try {
    const { nickname } = req.body;
    const user = await User.findOne({ nickname: (nickname || '').toLowerCase() });
    if (!user || user.status !== 'pending') return res.json({ success: true, message: 'If account exists, OTP sent' });
    const code = genOtp();
    user.otp = { codeHash: hash(code), purpose: 'signup', expiresAt: new Date(Date.now() + 10 * 60 * 1000), attempts: 0 };
    await user.save();
    console.log(`[DEV OTP] resend ${nickname}: ${code}`);
    try {
      await sendEmail({
        to: user.email,
        subject: 'Your GoalDisturber verification code',
        html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto"><h2 style="color:#242145">Verify your GoalDisturber account</h2><p>Hi ${user.fullName || user.nickname},</p><p>Your verification code is:</p><p style="font-size:32px;font-weight:700;letter-spacing:8px;color:#5B4BFF;margin:16px 0">${code}</p><p style="color:#666;font-size:14px">This code expires in 10 minutes.</p></div>`,
        text: `Your GoalDisturber verification code is: ${code}. It expires in 10 minutes.`,
      });
    } catch (mailErr) {
      console.error('OTP email failed (resend):', mailErr.message);
    }
    res.json({ success: true, message: 'OTP sent' });
  } catch (error) {
    console.error('Error in auth controller:', error);
    next(error);
  }
};

export const login = async (req, res, next) => {
  try {
    const { nickname, passcode } = req.body;
    const user = await User.findOne({ nickname: (nickname || '').toLowerCase() }).select('+passcodeHash +otp');
    if (!user) throw new ApiError(401, 'Invalid credentials', 'INVALID_CREDENTIALS');
    const ok = await user.verifyPasscode(passcode);
    if (!ok) throw new ApiError(401, 'Invalid credentials', 'INVALID_CREDENTIALS');
    if (user.status !== 'active') {
      if (user.status === 'pending') {
        const code = genOtp();
        user.otp = { codeHash: hash(code), purpose: 'signup', expiresAt: new Date(Date.now() + 10 * 60 * 1000), attempts: 0 };
        await user.save();
        console.log(`[DEV OTP] login-pending ${user.nickname}: ${code}`);
        try {
          await sendEmail({
            to: user.email,
            subject: 'Your GoalDisturber verification code',
            html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto"><h2 style="color:#242145">Verify your GoalDisturber account</h2><p>Hi ${user.fullName || user.nickname},</p><p>Your verification code is:</p><p style="font-size:32px;font-weight:700;letter-spacing:8px;color:#5B4BFF;margin:16px 0">${code}</p><p style="color:#666;font-size:14px">This code expires in 10 minutes.</p></div>`,
            text: `Your GoalDisturber verification code is: ${code}. It expires in 10 minutes.`,
          });
        } catch (mailErr) {
          console.error('OTP email failed (login-pending):', mailErr.message);
        }
        throw new ApiError(403, 'Account not active', 'ACCOUNT_PENDING', { nickname: user.nickname });
      }
      throw new ApiError(403, 'Account not active', 'FORBIDDEN');
    }
    const refresh = crypto.randomUUID();
    user.refreshTokens.push({ tokenHash: hash(refresh), expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) });
    await user.save();
    setRefreshCookie(res, refresh);
    res.json({ success: true, accessToken: user.issueAccessToken(), user: user.toPublic() });
  } catch (error) {
    console.error('Error in auth controller:', error);
    next(error);
  }
};

export const refresh = async (req, res, next) => {
  try {
    const token = req.cookies?.refreshToken || req.body?.refreshToken;
    if (!token) throw new ApiError(401, 'No refresh token', 'UNAUTHORIZED');
    const th = hash(token);
    const user = await User.findOne({ 'refreshTokens.tokenHash': th });
    if (!user) throw new ApiError(401, 'Invalid refresh token', 'UNAUTHORIZED');
    const rt = user.refreshTokens.find(r => r.tokenHash === th);
    if (!rt || rt.expiresAt < new Date()) throw new ApiError(401, 'Refresh token expired', 'UNAUTHORIZED');
    // rotate
    user.refreshTokens = user.refreshTokens.filter(r => r.tokenHash !== th);
    const newRefresh = crypto.randomUUID();
    user.refreshTokens.push({ tokenHash: hash(newRefresh), expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) });
    await user.save();
    setRefreshCookie(res, newRefresh);
    res.json({ success: true, accessToken: user.issueAccessToken() });
  } catch (error) {
    console.error('Error in auth controller:', error);
    next(error);
  }
};

export const logout = async (req, res, next) => {
  try {
    if (req.user) {
      const token = req.cookies?.refreshToken;
      if (token) {
        const th = hash(token);
        req.user.refreshTokens = req.user.refreshTokens.filter(r => r.tokenHash !== th);
        await req.user.save();
      }
    }
    res.clearCookie('refreshToken', refreshCookieOptions);
    res.json({ success: true });
  } catch (e) { console.error('Error in logout:', e); next(e); }
};

export const forgotPassword = async (req, res, next) => {
  try {
    const { nickname } = req.body;
    const user = await User.findOne({ nickname: (nickname || '').toLowerCase() });
    if (user && user.status === 'active') {
      const code = genOtp();
      user.otp = { codeHash: hash(code), purpose: 'reset', expiresAt: new Date(Date.now() + 10 * 60 * 1000), attempts: 0 };
      await user.save();
      console.log(`[DEV OTP] reset ${nickname}: ${code}`);
      await sendEmail({
        to: user.email,
        subject: 'Reset your GoalDisturber passcode',
        html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto"><h2 style="color:#242145">Reset your passcode</h2><p>Hi ${user.fullName || user.nickname},</p><p>Your reset code is:</p><p style="font-size:32px;font-weight:700;letter-spacing:8px;color:#5B4BFF;margin:16px 0">${code}</p><p style="color:#666;font-size:14px">This code expires in 10 minutes. If you didn't request this, you can ignore this email.</p></div>`,
        text: `Your GoalDisturber reset code is: ${code}. It expires in 10 minutes.`,
      });
    }
    res.json({ success: true, message: 'If account exists, OTP sent' });
  } catch (error) {
    console.error('Error in auth controller:', error);
    next(error);
  }
};

export const resetPassword = async (req, res, next) => {
  try {
    const { nickname, code, newPasscode } = req.body;
    const user = await User.findOne({ nickname: (nickname || '').toLowerCase() }).select('+passcodeHash +otp');
    if (!user || !user.otp || user.otp.purpose !== 'reset') throw new ApiError(400, 'Invalid request', 'INVALID_OTP');
    if (user.otp.expiresAt < new Date()) throw new ApiError(400, 'OTP expired', 'OTP_EXPIRED');
    if (user.otp.attempts >= 5) throw new ApiError(429, 'Too many attempts', 'RATE_LIMITED');
    user.otp.attempts += 1;
    if (user.otp.codeHash !== hash(code)) { await user.save(); throw new ApiError(400, 'Invalid code', 'INVALID_OTP'); }
    user.passcodeHash = await User.hashPasscode(newPasscode);
    user.otp = undefined;
    user.refreshTokens = [];
    await user.save();
    res.json({ success: true });
  } catch (error) {
    console.error('Error in auth controller:', error);
    next(error);
  }
};

export const getMe = async (req, res, next) => {
  try { res.json({ success: true, user: req.user.toPublic() }); } catch (error) {
    console.error('Error in auth controller:', error);
    next(error);
  }
};

export const getProfile = async (req, res, next) => {
  try { res.json({ success: true, user: req.user.toPublic() }); } catch (error) {
    console.error('Error in auth controller:', error);
    next(error);
  }
};

export const updateProfile = async (req, res, next) => {
  try {
    const { fullName, email, age, sex } = req.body;
    if (fullName) req.user.fullName = fullName;
    if (email) req.user.email = email.toLowerCase();
    if (age !== undefined) req.user.age = age;
    if (sex) req.user.sex = normalizeSex(sex) || req.user.sex;
    await req.user.save();
    res.json({ success: true, user: req.user.toPublic() });
  } catch (error) {
    console.error('Error in auth controller:', error);
    next(error);
  }
};

export const changePassword = async (req, res, next) => {
  try {
    const { currentPasscode, newPasscode } = req.body;
    const user = await User.findById(req.user._id).select('+passcodeHash');
    if (!(await user.verifyPasscode(currentPasscode))) throw new ApiError(401, 'Invalid current passcode', 'INVALID_CREDENTIALS');
    user.passcodeHash = await User.hashPasscode(newPasscode);
    user.refreshTokens = [];
    await user.save();
    res.json({ success: true });
  } catch (error) {
    console.error('Error in auth controller:', error);
    next(error);
  }
};

export const deleteAccount = async (req, res, next) => {
  try {
    req.user.status = 'deleted';
    req.user.refreshTokens = [];
    await req.user.save();
    res.clearCookie('refreshToken', refreshCookieOptions);
    res.json({ success: true });
  } catch (error) {
    console.error('Error in auth controller:', error);
    next(error);
  }
};
