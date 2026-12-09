import mongoose from 'mongoose';

const CheckinSchema = new mongoose.Schema({
  goalId: { type: mongoose.Schema.Types.ObjectId, ref: 'Goal', required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  type: { type: String, enum: ['daily','weekly'], default: 'daily' },
  mood: String,
  note: String,
  nextAction: String,
  createdAt: { type: Date, default: Date.now },
}, { timestamps: true });

CheckinSchema.index({ goalId: 1, createdAt: -1 });

export default mongoose.model('Checkin', CheckinSchema);
