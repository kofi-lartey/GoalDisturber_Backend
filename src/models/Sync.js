import mongoose from 'mongoose';

export const MutationLog = mongoose.model('MutationLog', new mongoose.Schema({
  clientMutationId: { type: String, unique: true, required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  collection: String,
  docId: String,
  status: { type: String, default: 'ok' },
  result: Object,
  createdAt: { type: Date, default: Date.now },
}));

export const SyncCursor = mongoose.model('SyncCursor', new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', unique: true },
  cursor: { type: Date, default: () => new Date(0) },
}, { timestamps: true }));
