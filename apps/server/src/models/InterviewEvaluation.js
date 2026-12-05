import mongoose from 'mongoose';
import { INTERVIEW_COMPETENCY_KEYS } from './InterviewTurn.js';

const { Schema } = mongoose;

export const INTERVIEW_READINESS_BANDS = Object.freeze([
  'needs_foundation',
  'developing',
  'interview_ready',
  'strong_signal',
]);

export const INTERVIEW_EVALUATOR_MODES = Object.freeze([
  'deterministic',
  'groq_verified',
  'gemini_verified',
]);

const criterionEvaluationSchema = new Schema({
  key: { type: String, enum: INTERVIEW_COMPETENCY_KEYS, required: true },
  label: { type: String, trim: true, maxlength: 120, required: true },
  weight: { type: Number, min: 1, max: 100, required: true },
  score: { type: Number, min: 0, max: 100, required: true },
  earnedPoints: { type: Number, min: 0, max: 100, required: true },
  verbatimQuote: { type: String, trim: true, maxlength: 500, default: '' },
  quoteVerified: { type: Boolean, required: true, default: false },
  feedback: { type: String, trim: true, maxlength: 800, required: true },
}, { _id: false, strict: 'throw' });

const interviewMissedConceptSchema = new Schema({
  concept: { type: String, trim: true, maxlength: 180, required: true },
  whyItMatters: { type: String, trim: true, maxlength: 500, required: true },
  recommendedNodeId: { type: String, trim: true, uppercase: true, default: '' },
  recommendedNodeTitle: { type: String, trim: true, maxlength: 160, default: '' },
}, { _id: false, strict: 'throw' });

const interviewEvaluationSchema = new Schema({
  ownerUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  clerkUserId: { type: String, required: true, immutable: true },
  sessionId: { type: Schema.Types.ObjectId, ref: 'InterviewSession', required: true, immutable: true },
  roleId: { type: String, trim: true, lowercase: true, default: '' },
  overallScore: { type: Number, min: 0, max: 100, required: true },
  passThreshold: { type: Number, min: 50, max: 100, required: true, default: 70 },
  passed: { type: Boolean, required: true },
  readinessBand: {
    type: String,
    enum: INTERVIEW_READINESS_BANDS,
    required: true,
  },
  criteria: { type: [criterionEvaluationSchema], required: true, default: [] },
  strengths: { type: [String], default: [] },
  improvementAreas: { type: [String], default: [] },
  missedConcepts: { type: [interviewMissedConceptSchema], default: [] },
  summary: { type: String, trim: true, maxlength: 1600, required: true },
  disclaimer: {
    type: String,
    trim: true,
    maxlength: 400,
    required: true,
    default: 'Formative mock-interview rubric assessment only. Does not guarantee job placement or predict employer hiring outcomes.',
  },
  evaluatorMode: {
    type: String,
    enum: INTERVIEW_EVALUATOR_MODES,
    required: true,
    default: 'deterministic',
  },
  evaluatorVersion: { type: Number, min: 1, required: true, default: 1 },
  resultingEvidenceItemId: { type: Schema.Types.ObjectId, ref: 'EvidenceItem', default: null },
  verificationCheckId: { type: Schema.Types.ObjectId, ref: 'EvidenceVerificationCheck', default: null },
  advancedNodeIds: { type: [String], default: [] },
  evaluatedAt: { type: Date, required: true, default: Date.now, immutable: true },
}, { timestamps: true, strict: 'throw', versionKey: 'recordVersion' });

interviewEvaluationSchema.index({ sessionId: 1 }, { unique: true });
interviewEvaluationSchema.index({ ownerUserId: 1, clerkUserId: 1, evaluatedAt: -1 });

export const InterviewEvaluation = mongoose.model(
  'InterviewEvaluation',
  interviewEvaluationSchema,
  'interview_evaluations',
);
