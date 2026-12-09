import mongoose from 'mongoose';

export const PromptTemplate = mongoose.model('PromptTemplate', new mongoose.Schema({
  category: { type: String, required: true, unique: true },
  systemPrompt: { type: String, required: true },
  outputSchema: Object,
  version: { type: Number, default: 1 },
  active: { type: Boolean, default: true },
}, { timestamps: true }));
