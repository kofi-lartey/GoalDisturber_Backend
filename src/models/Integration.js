import mongoose from 'mongoose';
const schema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  provider: { type: String, required: true },
  status: { type: String, default: 'disconnected' },
  accessToken: String,
  refreshToken: String,
  meta: Object,
  connectedAt: Date,
}, { timestamps: true });
schema.index({ userId: 1, provider: 1 }, { unique: true });
export const Integration = mongoose.model('Integration', schema);
