import mongoose from 'mongoose';

const { Schema } = mongoose;

export const INTERVIEW_SESSION_TYPES = Object.freeze([
  'technical',
  'project_defense',
  'behavioral_system',
]);

export const INTERVIEW_DIFFICULTY_LEVELS = Object.freeze([
  'foundational',
  'intermediate',
  'senior',
]);

export const INTERVIEW_SESSION_STATUSES = Object.freeze([
  'in_progress',
  'completed',
  'abandoned',
]);

export const INTERVIEW_AI_MODES = Object.freeze([
  'deterministic',
  'groq',
  'gemini',
]);

const groundedContextSchema = new Schema({
  roleId: { type: String, trim: true, lowercase: true, default: '' },
  roleTitle: { type: String, trim: true, maxlength: 160, default: '' },
  projectTitle: { type: String, trim: true, maxlength: 160, default: '' },
  repoUrl: { type: String, trim: true, maxlength: 1000, default: '' },
  detectedLanguages: { type: [String], default: [] },
  detectedDependencies: { type: [String], default: [] },
  focusSkills: { type: [String], default: [] },
  missingSkills: { type: [String], default: [] },
  focusNodeTitle: { type: String, trim: true, maxlength: 160, default: '' },
}, { _id: false, strict: 'throw' });

const interviewSessionSchema = new Schema({
  ownerUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  clerkUserId: { type: String, required: true, immutable: true },
  careerGoalId: { type: Schema.Types.ObjectId, ref: 'CareerGoal', default: null },
  roleId: { type: String, trim: true, lowercase: true, default: '' },
  roleTitle: { type: String, trim: true, maxlength: 160, default: '' },
  rolePathVersionId: { type: Schema.Types.ObjectId, ref: 'RolePathVersion', default: null },
  roadmapId: { type: Schema.Types.ObjectId, ref: 'Roadmap', default: null },
  roadmapVersionId: { type: Schema.Types.ObjectId, ref: 'RoadmapVersion', default: null },
  sessionType: {
    type: String,
    enum: INTERVIEW_SESSION_TYPES,
    required: true,
    default: 'technical',
    immutable: true,
  },
  difficulty: {
    type: String,
    enum: INTERVIEW_DIFFICULTY_LEVELS,
    required: true,
    default: 'intermediate',
    immutable: true,
  },
  title: { type: String, trim: true, maxlength: 180, required: true },
  focusNodeId: { type: String, trim: true, uppercase: true, default: '' },
  focusSkillIds: { type: [String], default: [] },
  targetEvidenceItemId: { type: Schema.Types.ObjectId, ref: 'EvidenceItem', default: null },
  groundedContext: { type: groundedContextSchema, default: () => ({}) },
  status: {
    type: String,
    enum: INTERVIEW_SESSION_STATUSES,
    required: true,
    default: 'in_progress',
  },
  totalTurns: { type: Number, min: 3, max: 6, required: true, default: 4, immutable: true },
  currentTurnIndex: { type: Number, min: 0, max: 6, required: true, default: 0 },
  aiEnrichmentMode: {
    type: String,
    enum: INTERVIEW_AI_MODES,
    required: true,
    default: 'deterministic',
  },
  evaluationId: { type: Schema.Types.ObjectId, ref: 'InterviewEvaluation', default: null },
  resultingEvidenceItemId: { type: Schema.Types.ObjectId, ref: 'EvidenceItem', default: null },
  verificationCheckId: { type: Schema.Types.ObjectId, ref: 'EvidenceVerificationCheck', default: null },
  advancedNodeIds: { type: [String], default: [] },
  overallScore: { type: Number, min: 0, max: 100, default: null },
  passed: { type: Boolean, default: null },
  idempotencyKey: { type: String, trim: true, maxlength: 80, required: true, immutable: true },
  startedAt: { type: Date, required: true, default: Date.now, immutable: true },
  lastActivityAt: { type: Date, required: true, default: Date.now },
  completedAt: { type: Date, default: null },
  abandonedAt: { type: Date, default: null },
}, { timestamps: true, strict: 'throw', versionKey: 'recordVersion' });

interviewSessionSchema.index({ ownerUserId: 1, idempotencyKey: 1 }, { unique: true });
interviewSessionSchema.index({ ownerUserId: 1, clerkUserId: 1, status: 1, lastActivityAt: -1 });
interviewSessionSchema.index({ ownerUserId: 1, roleId: 1, createdAt: -1 });

export const InterviewSession = mongoose.model(
  'InterviewSession',
  interviewSessionSchema,
  'interview_sessions',
);
