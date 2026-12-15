import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from '../config/index.js';

const RefreshTokenSchema = new mongoose.Schema({
  tokenHash: { type: String, required: true },
  createdAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true },
  userAgent: String,
  ip: String,
}, { _id: true });

const SettingsSchema = new mongoose.Schema({
  notifications: {
    whatsapp: { type: Boolean, default: false },
    sms: { type: Boolean, default: false },
    webPush: { type: Boolean, default: false },
    dailyEmail: { type: Boolean, default: false },
    telegram: { type: Boolean, default: false },
    emailFrequency: { type: String, enum: ['daily','weekly','monthly','off'], default: 'monthly' },
    smsFrequency: { type: String, enum: ['daily','weekly','monthly','off'], default: 'weekly' },
    telegramFrequency: { type: String, enum: ['daily','weekly','monthly','off'], default: 'daily' },
    whatsappFrequency: { type: String, enum: ['daily','weekly','monthly','off'], default: 'daily' },
  },
  appearance: {
    theme: { type: String, enum: ['light','dark','system'], default: 'system' },
    compact: { type: Boolean, default: false },
    reduceMotion: { type: Boolean, default: false },
  },
  privacy: {
    profileVisibility: { type: String, enum: ['public','private','friends'], default: 'private' },
    goalWallSharing: { type: Boolean, default: false },
  },
  security: {
    twoFactorEnabled: { type: Boolean, default: false },
    twoFactorSecret: { type: String, select: false },
    pendingEmail: { type: String, lowercase: true, trim: true },
  },
}, { _id: false });

const UserSchema = new mongoose.Schema({
  fullName: { type: String, required: true, trim: true, maxlength: 100 },
  nickname: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 30 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  age: { type: Number },
  sex: { type: String, enum: ['male','female','other','prefer_not'] },
  passcodeHash: { type: String, required: true, select: false },
  status: { type: String, enum: ['pending','active','suspended','deleted'], default: 'active' },
  role: { type: String, enum: ['user','admin','superadmin'], default: 'user' },
  otp: {
    codeHash: String,
    purpose: { type: String, enum: ['signup','reset'] },
    expiresAt: Date,
    attempts: { type: Number, default: 0 },
  },
  refreshTokens: [RefreshTokenSchema],
  settings: { type: SettingsSchema, default: () => ({}) },
  telegramChatId: { type: String, default: null, index: true },
  telegramLinked: { type: Boolean, default: false },
  telegramLinkedAt: { type: Date, default: null },
  profileImage: {
    publicId: { type: String, default: null },
    secureUrl: { type: String, default: null },
    format: { type: String, default: null },
    width: { type: Number, default: null },
    height: { type: Number, default: null },
    bytes: { type: Number, default: null },
    version: { type: Number, default: null },
    uploadedAt: { type: Date, default: null },
  },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
}, { timestamps: true });

UserSchema.pre('save', function () {
  this.updatedAt = new Date();
});

UserSchema.methods.verifyPasscode = async function (entered) {
  return bcrypt.compare(entered, this.passcodeHash);
};

UserSchema.statics.hashPasscode = async function (p) {
  return bcrypt.hash(p, 12);
};

UserSchema.methods.issueAccessToken = function () {
  return jwt.sign({ id: this._id.toString(), v: this.updatedAt.getTime() }, config.jwtSecret, {
    expiresIn: config.jwtAccessExpire,
  });
};

UserSchema.methods.toPublic = function () {
  return {
    id: this._id.toString(),
    fullName: this.fullName,
    nickname: this.nickname,
    email: this.email,
    age: this.age,
    sex: this.sex,
    status: this.status,
    settings: this.settings || {},
    profileImage: this.profileImage?.secureUrl
      ? {
          publicId: this.profileImage.publicId,
          secureUrl: this.profileImage.secureUrl,
          version: this.profileImage.version ?? null,
          width: this.profileImage.width ?? null,
          height: this.profileImage.height ?? null,
          format: this.profileImage.format ?? null,
          uploadedAt: this.profileImage.uploadedAt ?? null,
        }
      : null,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export default mongoose.model('User', UserSchema);
