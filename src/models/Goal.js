import mongoose from 'mongoose';

const ItemSchema = new mongoose.Schema({
  id: { type: String, required: true },
  type: { type: String, enum: ['learn','read','task','quiz','project','reward'], default: 'task' },
  title: String,
  description: String,
  questions: [mongoose.Schema.Types.Mixed],
  answers: [mongoose.Schema.Types.Mixed],
  practicalExample: String,
}, { _id: false, strict: false });

const WeekSchema = new mongoose.Schema({
  number: Number,
  title: String,
  learn: String,
  read: String,
  task: String,
  practicalExample: String,
  learnLinks: [String],
  readLinks: [String],
  taskLinks: [String],
  items: [ItemSchema],
}, { _id: false, strict: false });
const MonthSchema = new mongoose.Schema({ number: Number, goal: String, weeks: [WeekSchema], quizzes: [ItemSchema], climax: [ItemSchema], rewards: [ItemSchema] }, { _id: false });

const GoalSchema = new mongoose.Schema({
  ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  title: { type: String, required: true },
  category: String,
  level: String,
  durationMonths: Number,
  startDate: Date,
  visibility: { type: String, enum: ['public','private'], default: 'private' },
  source: { type: String, enum: ['template','ai_plan'], default: 'template' },
  curriculumId: String,
  plan: { months: [MonthSchema] },
  planVersion: { type: Number, default: 1 },
  status: { type: String, enum: ['active','archived','deleted'], default: 'active' },
  version: { type: Number, default: 1 },
  clientMutationId: String,
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
}, { timestamps: true });

GoalSchema.index({ ownerId: 1, status: 1, updatedAt: -1 });

export default mongoose.model('Goal', GoalSchema);
