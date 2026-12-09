import mongoose from 'mongoose';

const LikeSchema = new mongoose.Schema({
  goalId: { type: mongoose.Schema.Types.ObjectId, ref: 'Goal', required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  createdAt: { type: Date, default: Date.now },
}, { timestamps: true });
LikeSchema.index({ goalId: 1, userId: 1 }, { unique: true });

const CommentSchema = new mongoose.Schema({
  goalId: { type: mongoose.Schema.Types.ObjectId, ref: 'Goal', required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  parentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Comment', default: null },
  body: { type: String, required: true, maxlength: 2000 },
  clientMutationId: String,
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
}, { timestamps: true });
CommentSchema.index({ goalId: 1, createdAt: -1 });

const ResourceSchema = new mongoose.Schema({
  goalId: { type: mongoose.Schema.Types.ObjectId, ref: 'Goal', required: true, index: true },
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: true },
  url: { type: String, required: true },
  kind: { type: String, default: 'link' },
  createdAt: { type: Date, default: Date.now },
}, { timestamps: true });

export const Like = mongoose.model('Like', LikeSchema);
export const Comment = mongoose.model('Comment', CommentSchema);
export const Resource = mongoose.model('Resource', ResourceSchema);
