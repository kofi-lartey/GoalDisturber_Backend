import mongoose from 'mongoose';

const AnswerLinkSchema = new mongoose.Schema({
  url: { type: String, required: true, trim: true, maxlength: 2048 },
  label: { type: String, trim: true, maxlength: 200, default: '' },
  addedAt: { type: Date, default: Date.now },
}, { _id: true });

const AnswerFileSchema = new mongoose.Schema({
  name: { type: String, required: true, maxlength: 255 },
  originalName: { type: String, maxlength: 255 },
  mimeType: { type: String, required: true, maxlength: 120 },
  size: { type: Number, required: true, min: 0 },
  key: { type: String, required: true },
  url: { type: String, required: true },
  provider: { type: String, enum: ['local'], default: 'local' },
  uploadedAt: { type: Date, default: Date.now },
}, { _id: true });

const ProgressItemSchema = new mongoose.Schema({
  goalId: { type: mongoose.Schema.Types.ObjectId, ref: 'Goal', required: true, index: true },
  itemId: { type: String, required: true },
  done: { type: Boolean, default: false },
  completedAt: Date,
  answer: {
    links: { type: [AnswerLinkSchema], default: [] },
    files: { type: [AnswerFileSchema], default: [] },
    note: { type: String, trim: true, maxlength: 5000, default: '' },
    updatedAt: Date,
  },
  version: { type: Number, default: 1 },
  clientMutationId: String,
  updatedAt: { type: Date, default: Date.now },
}, { timestamps: true });

ProgressItemSchema.index({ goalId: 1, itemId: 1 }, { unique: true });

export default mongoose.model('ProgressItem', ProgressItemSchema);
