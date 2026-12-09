import mongoose from 'mongoose';

const ProgressItemSchema = new mongoose.Schema({
  goalId: { type: mongoose.Schema.Types.ObjectId, ref: 'Goal', required: true, index: true },
  itemId: { type: String, required: true },
  done: { type: Boolean, default: false },
  completedAt: Date,
  version: { type: Number, default: 1 },
  clientMutationId: String,
  updatedAt: { type: Date, default: Date.now },
}, { timestamps: true });

ProgressItemSchema.index({ goalId: 1, itemId: 1 }, { unique: true });

export default mongoose.model('ProgressItem', ProgressItemSchema);
