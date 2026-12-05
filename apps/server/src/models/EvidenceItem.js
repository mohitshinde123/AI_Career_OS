import mongoose from 'mongoose';

const { Schema } = mongoose;

export const EVIDENCE_TYPE_VALUES = [
  'learning_note',
  'artifact_link',
  'github_repo',
  'project_proof',
  'deployment_link',
  'assessment_result',
  'interview_feedback',
];

export const EVIDENCE_SOURCE_FLOW_VALUES = [
  'node_activity',
  'fast_track_project',
  'evidence_ledger',
  'phase9_assessment',
  'phase10_interview',
];

export const VERIFICATION_TIER_VALUES = [
  'self_reported',
  'artifact_submitted',
  'system_verified',
  'externally_validated',
];

export const VERIFICATION_STATUS_VALUES = [
  'pending',
  'passed',
  'needs_attention',
  'inconclusive',
  'failed',
];

const githubArtifactSchema = new Schema({
  repoUrl: { type: String, trim: true, maxlength: 1000, default: '' },
  owner: { type: String, trim: true, maxlength: 100, default: '' },
  repo: { type: String, trim: true, maxlength: 140, default: '' },
  defaultBranch: { type: String, trim: true, maxlength: 80, default: '' },
  isFork: { type: Boolean, default: false },
  pushedAt: { type: Date, default: null },
  commitCountChecked: { type: Number, min: 0, default: 0 },
  detectedLanguages: { type: [String], default: [] },
  detectedDependencies: { type: [String], default: [] },
  readmePresent: { type: Boolean, default: false },
  readmeBytes: { type: Number, min: 0, default: 0 },
  authorMatchedProfile: { type: Boolean, default: false },
  description: { type: String, trim: true, maxlength: 500, default: '' },
}, { _id: false, strict: 'throw' });

const screenshotArtifactSchema = new Schema({
  url: { type: String, trim: true, maxlength: 1000, required: true },
  caption: { type: String, trim: true, maxlength: 160, default: '' },
}, { _id: false, strict: 'throw' });

const artifactsSchema = new Schema({
  referenceUrl: { type: String, trim: true, maxlength: 1000, default: '' },
  liveUrl: { type: String, trim: true, maxlength: 1000, default: '' },
  liveUrlStatusCode: { type: Number, min: 0, max: 999, default: null },
  github: { type: githubArtifactSchema, default: null },
  screenshots: { type: [screenshotArtifactSchema], default: [] },
}, { _id: false, strict: 'throw' });

const evidenceVerificationSchema = new Schema({
  tier: {
    type: String,
    enum: VERIFICATION_TIER_VALUES,
    required: true,
    default: 'self_reported',
  },
  status: {
    type: String,
    enum: VERIFICATION_STATUS_VALUES,
    required: true,
    default: 'pending',
  },
  score: { type: Number, min: 0, max: 100, required: true, default: 0 },
  checkedAt: { type: Date, default: null },
  nextRecheckAllowedAt: { type: Date, default: null },
  failureReasons: { type: [String], default: [] },
  passedSignals: { type: [String], default: [] },
  latestCheckId: { type: Schema.Types.ObjectId, ref: 'EvidenceVerificationCheck', default: null },
  verifierVersion: { type: Number, min: 1, required: true, default: 1 },
}, { _id: false, strict: 'throw' });

const fastTrackMetaSchema = new Schema({
  applied: { type: Boolean, required: true, default: false },
  creditedNodeIds: { type: [String], default: [] },
  creditedSkillIds: { type: [String], default: [] },
  skippedReasons: { type: [String], default: [] },
  appliedAt: { type: Date, default: null },
}, { _id: false, strict: 'throw' });

const evidenceItemSchema = new Schema({
  ownerUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  clerkUserId: { type: String, required: true, immutable: true },
  careerGoalId: { type: Schema.Types.ObjectId, ref: 'CareerGoal', default: null },
  roleId: { type: String, trim: true, lowercase: true, default: '' },
  rolePathVersionId: { type: Schema.Types.ObjectId, ref: 'RolePathVersion', default: null },
  roadmapId: { type: Schema.Types.ObjectId, ref: 'Roadmap', default: null },
  roadmapVersionId: { type: Schema.Types.ObjectId, ref: 'RoadmapVersion', default: null },
  evidenceType: {
    type: String,
    enum: EVIDENCE_TYPE_VALUES,
    required: true,
  },
  sourceFlow: {
    type: String,
    enum: EVIDENCE_SOURCE_FLOW_VALUES,
    required: true,
    default: 'node_activity',
  },
  title: { type: String, trim: true, maxlength: 140, required: true },
  description: { type: String, trim: true, maxlength: 2000, required: true },
  roleContribution: { type: String, trim: true, maxlength: 800, default: '' },
  linkedNodeIds: { type: [String], default: [] },
  linkedSkillIds: { type: [String], default: [] },
  artifacts: { type: artifactsSchema, default: () => ({}) },
  verification: { type: evidenceVerificationSchema, required: true },
  fastTrack: { type: fastTrackMetaSchema, default: () => ({ applied: false, creditedNodeIds: [], creditedSkillIds: [], skippedReasons: [], appliedAt: null }) },
  status: {
    type: String,
    enum: ['active', 'archived'],
    required: true,
    default: 'active',
  },
  idempotencyKey: { type: String, trim: true, maxlength: 80, required: true, immutable: true },
  legacyTaskEvidenceId: { type: Schema.Types.ObjectId, ref: 'RoadmapTaskEvidence', default: null },
  submittedAt: { type: Date, required: true, default: Date.now },
  archivedAt: { type: Date, default: null },
}, { timestamps: true, strict: 'throw', versionKey: 'recordVersion' });

evidenceItemSchema.index({ ownerUserId: 1, idempotencyKey: 1 }, { unique: true });
evidenceItemSchema.index({ ownerUserId: 1, clerkUserId: 1, status: 1, submittedAt: -1 });
evidenceItemSchema.index({ ownerUserId: 1, roleId: 1, status: 1, 'verification.tier': 1 });
evidenceItemSchema.index({ ownerUserId: 1, linkedNodeIds: 1, status: 1 });
evidenceItemSchema.index({ ownerUserId: 1, linkedSkillIds: 1, status: 1 });

export const EvidenceItem = mongoose.model('EvidenceItem', evidenceItemSchema, 'evidence_items');
