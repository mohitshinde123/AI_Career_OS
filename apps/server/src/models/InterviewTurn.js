import mongoose from 'mongoose';

const { Schema } = mongoose;

export const INTERVIEW_TURN_KINDS = Object.freeze([
  'core_question',
  'project_probe',
  'tradeoff_followup',
  'debugging_scenario',
]);

export const INTERVIEW_COMPETENCY_KEYS = Object.freeze([
  'technical_correctness',
  'architecture_tradeoffs',
  'problem_solving_clarity',
  'grounded_project_depth',
]);

export const INTERVIEW_TURN_STATUSES = Object.freeze([
  'pending',
  'answered',
]);

const turnCriterionScoreSchema = new Schema({
  key: { type: String, enum: INTERVIEW_COMPETENCY_KEYS, required: true },
  score: { type: Number, min: 0, max: 100, required: true },
}, { _id: false, strict: 'throw' });

const turnFeedbackSchema = new Schema({
  score: { type: Number, min: 0, max: 100, required: true },
  criterionScores: { type: [turnCriterionScoreSchema], default: [] },
  verbatimQuote: { type: String, trim: true, maxlength: 500, default: '' },
  quoteVerified: { type: Boolean, required: true, default: false },
  matchedSignals: { type: [String], default: [] },
  missedSignals: { type: [String], default: [] },
  conciseFeedback: { type: String, trim: true, maxlength: 1000, default: '' },
  followUpNote: { type: String, trim: true, maxlength: 600, default: '' },
}, { _id: false, strict: 'throw' });

const interviewTurnSchema = new Schema({
  ownerUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  clerkUserId: { type: String, required: true, immutable: true },
  sessionId: { type: Schema.Types.ObjectId, ref: 'InterviewSession', required: true, immutable: true },
  turnIndex: { type: Number, min: 0, max: 10, required: true, immutable: true },
  turnKind: {
    type: String,
    enum: INTERVIEW_TURN_KINDS,
    required: true,
    default: 'core_question',
  },
  competencyArea: {
    type: String,
    enum: INTERVIEW_COMPETENCY_KEYS,
    required: true,
    default: 'technical_correctness',
  },
  targetConcept: { type: String, trim: true, maxlength: 160, default: '' },
  promptText: { type: String, trim: true, maxlength: 1600, required: true },
  contextCue: { type: String, trim: true, maxlength: 400, default: '' },
  // Server-only rubric hints; strictly stripped before turn is answered in API & DPDP exports.
  expectedSignals: { type: [String], default: [] },
  rubricFocusKeywords: { type: [String], default: [] },
  status: {
    type: String,
    enum: INTERVIEW_TURN_STATUSES,
    required: true,
    default: 'pending',
  },
  candidateAnswer: { type: String, trim: true, maxlength: 8000, default: '' },
  elapsedSeconds: { type: Number, min: 0, max: 7200, default: 0 },
  turnFeedback: { type: turnFeedbackSchema, default: null },
  promptedAt: { type: Date, required: true, default: Date.now },
  answeredAt: { type: Date, default: null },
}, { timestamps: true, strict: 'throw', versionKey: 'recordVersion' });

interviewTurnSchema.index({ sessionId: 1, turnIndex: 1 }, { unique: true });
interviewTurnSchema.index({ ownerUserId: 1, clerkUserId: 1, sessionId: 1, turnIndex: 1 });

export const InterviewTurn = mongoose.model(
  'InterviewTurn',
  interviewTurnSchema,
  'interview_turns',
);
