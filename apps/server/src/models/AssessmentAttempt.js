import mongoose from 'mongoose';

const { Schema } = mongoose;

export const ATTEMPT_TYPE_VALUES = ['skill_self_check', 'project_explanation'];
export const ATTEMPT_STATUS_VALUES = ['in_progress', 'graded'];

const servedOptionSchema = new Schema({
  optionId: { type: String, trim: true, maxlength: 40, required: true },
  text: { type: String, trim: true, maxlength: 400, required: true },
}, { _id: false, strict: 'throw' });

const servedItemSchema = new Schema({
  itemId: { type: String, trim: true, maxlength: 80, required: true },
  itemKind: { type: String, enum: ['objective_mcq', 'structured_text'], required: true },
  prompt: { type: String, trim: true, maxlength: 1200, required: true },
  guidance: { type: String, trim: true, maxlength: 500, default: '' },
  codeSnippet: { type: String, maxlength: 2000, default: '' },
  options: { type: [servedOptionSchema], default: [] },
  conceptTag: { type: String, trim: true, lowercase: true, maxlength: 100, required: true },
  conceptLabel: { type: String, trim: true, maxlength: 120, required: true },
  minWords: { type: Number, min: 0, max: 500, default: 0 },
}, { _id: false, strict: 'throw' });

// Strictly server-side grading key; NEVER serialized to client while status === 'in_progress'.
const gradingKeyItemSchema = new Schema({
  itemId: { type: String, trim: true, maxlength: 80, required: true },
  correctOptionId: { type: String, trim: true, maxlength: 40, default: '' },
  explanation: { type: String, trim: true, maxlength: 800, default: '' },
  conceptTag: { type: String, trim: true, lowercase: true, maxlength: 100, required: true },
  conceptLabel: { type: String, trim: true, maxlength: 120, required: true },
  expectedConceptGroups: { type: [String], default: [] },
}, { _id: false, strict: 'throw' });

const submittedResponseSchema = new Schema({
  itemId: { type: String, trim: true, maxlength: 80, required: true },
  selectedOptionId: { type: String, trim: true, maxlength: 40, default: '' },
  answerText: { type: String, trim: true, maxlength: 2500, default: '' },
}, { _id: false, strict: 'throw' });

const rubricBreakdownItemSchema = new Schema({
  key: { type: String, trim: true, maxlength: 80, required: true },
  label: { type: String, trim: true, maxlength: 160, required: true },
  maxPoints: { type: Number, min: 0, max: 100, required: true },
  earnedPoints: { type: Number, min: 0, max: 100, required: true },
  passed: { type: Boolean, required: true },
  feedback: { type: String, trim: true, maxlength: 800, required: true },
  selectedOptionId: { type: String, trim: true, maxlength: 40, default: '' },
  correctOptionId: { type: String, trim: true, maxlength: 40, default: '' },
  matchedConcepts: { type: [String], default: [] },
}, { _id: false, strict: 'throw' });

const missedConceptSchema = new Schema({
  conceptTag: { type: String, trim: true, lowercase: true, maxlength: 100, required: true },
  conceptLabel: { type: String, trim: true, maxlength: 140, required: true },
  explanation: { type: String, trim: true, maxlength: 800, required: true },
  recommendedNodeId: { type: String, trim: true, uppercase: true, maxlength: 80, default: '' },
  recommendedNodeTitle: { type: String, trim: true, maxlength: 160, default: '' },
}, { _id: false, strict: 'throw' });

const repoContextSnapshotSchema = new Schema({
  repoUrl: { type: String, trim: true, maxlength: 1000, default: '' },
  repoFullName: { type: String, trim: true, maxlength: 200, default: '' },
  description: { type: String, trim: true, maxlength: 1000, default: '' },
  roleContribution: { type: String, trim: true, maxlength: 800, default: '' },
  detectedLanguages: { type: [String], default: [] },
  detectedDependencies: { type: [String], default: [] },
  linkedSkillIds: { type: [String], default: [] },
  linkedNodeIds: { type: [String], default: [] },
  readmePresent: { type: Boolean, default: false },
  isFork: { type: Boolean, default: false },
  authorMatchedProfile: { type: Boolean, default: false },
}, { _id: false, strict: 'throw' });

const assessmentAttemptSchema = new Schema({
  ownerUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  clerkUserId: { type: String, required: true, immutable: true },
  attemptType: {
    type: String,
    enum: ATTEMPT_TYPE_VALUES,
    required: true,
    immutable: true,
  },
  templateId: { type: Schema.Types.ObjectId, ref: 'AssessmentTemplate', required: true, immutable: true },
  templateKey: { type: String, trim: true, lowercase: true, maxlength: 120, required: true, immutable: true },
  templateVersion: { type: Number, min: 1, required: true, default: 1, immutable: true },
  careerGoalId: { type: Schema.Types.ObjectId, ref: 'CareerGoal', default: null },
  roleId: { type: String, trim: true, lowercase: true, maxlength: 80, default: '' },
  rolePathVersionId: { type: Schema.Types.ObjectId, ref: 'RolePathVersion', default: null },
  roadmapId: { type: Schema.Types.ObjectId, ref: 'Roadmap', default: null },
  roadmapVersionId: { type: Schema.Types.ObjectId, ref: 'RoadmapVersion', default: null },
  targetNodeId: { type: String, trim: true, uppercase: true, maxlength: 80, default: '' },
  targetSkillId: { type: String, trim: true, lowercase: true, maxlength: 80, default: '' },
  targetSkillName: { type: String, trim: true, maxlength: 140, default: '' },
  targetEvidenceItemId: { type: Schema.Types.ObjectId, ref: 'EvidenceItem', default: null },
  targetTitle: { type: String, trim: true, maxlength: 180, required: true },
  passThreshold: { type: Number, min: 50, max: 100, required: true, default: 75 },
  cooldownMinutes: { type: Number, min: 1, max: 1440, required: true, default: 15 },
  status: {
    type: String,
    enum: ATTEMPT_STATUS_VALUES,
    required: true,
    default: 'in_progress',
  },
  servedItems: { type: [servedItemSchema], required: true, default: [] },
  gradingKey: { type: [gradingKeyItemSchema], required: true, default: [] },
  repoContextSnapshot: { type: repoContextSnapshotSchema, default: null },
  responses: { type: [submittedResponseSchema], default: [] },
  score: { type: Number, min: 0, max: 100, default: null },
  passed: { type: Boolean, default: null },
  rubricBreakdown: { type: [rubricBreakdownItemSchema], default: [] },
  missedConcepts: { type: [missedConceptSchema], default: [] },
  antiGamingFlags: { type: [String], default: [] },
  resultingEvidenceItemId: { type: Schema.Types.ObjectId, ref: 'EvidenceItem', default: null },
  verificationCheckId: { type: Schema.Types.ObjectId, ref: 'EvidenceVerificationCheck', default: null },
  promotedNodeIds: { type: [String], default: [] },
  cooldownUntil: { type: Date, default: null },
  idempotencyKey: { type: String, trim: true, maxlength: 100, required: true, immutable: true },
  startedAt: { type: Date, required: true, default: Date.now, immutable: true },
  submittedAt: { type: Date, default: null },
}, { timestamps: true, strict: 'throw', versionKey: 'recordVersion' });

assessmentAttemptSchema.index({ ownerUserId: 1, idempotencyKey: 1 }, { unique: true });
assessmentAttemptSchema.index({ ownerUserId: 1, clerkUserId: 1, createdAt: -1 });
assessmentAttemptSchema.index({ ownerUserId: 1, templateKey: 1, targetNodeId: 1, createdAt: -1 });
assessmentAttemptSchema.index({ ownerUserId: 1, targetEvidenceItemId: 1, createdAt: -1 });

export const AssessmentAttempt = mongoose.model(
  'AssessmentAttempt',
  assessmentAttemptSchema,
  'assessment_attempts',
);
