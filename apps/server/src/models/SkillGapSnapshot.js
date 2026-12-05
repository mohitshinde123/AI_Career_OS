import mongoose from 'mongoose';

const { Schema } = mongoose;

const claimedSourceSchema = new Schema({
  sourceType: {
    type: String,
    enum: ['profile', 'resume'],
    required: true,
  },
  label: {
    type: String,
    trim: true,
    maxlength: 140,
    required: true,
  },
  resumeId: {
    type: String,
    trim: true,
    default: null,
  },
  rawValue: {
    type: String,
    trim: true,
    maxlength: 120,
    required: true,
  },
}, { _id: false, strict: 'throw' });

const effortEstimateSchema = new Schema({
  status: {
    type: String,
    enum: ['available', 'unavailable'],
    required: true,
    default: 'unavailable',
  },
  min: { type: Number, min: 0, default: null },
  max: { type: Number, min: 0, default: null },
  unit: { type: String, enum: ['hours', 'days', 'weeks', null], default: null },
}, { _id: false, strict: 'throw' });

const dependencySummarySchema = new Schema({
  status: {
    type: String,
    enum: ['ready', 'blocked', 'roadmap_pending'],
    required: true,
  },
  blockingNodeIds: { type: [String], default: [] },
  blockingNodeTitles: { type: [String], default: [] },
  blockingSkills: { type: [String], default: [] },
  linkedNodeIds: { type: [String], default: [] },
  summary: { type: String, trim: true, maxlength: 300, required: true },
}, { _id: false, strict: 'throw' });

const readinessImpactSchema = new Schema({
  weightPoints: { type: Number, min: 0, required: true },
  percentagePoints: { type: Number, min: 0, max: 100, required: true },
  label: { type: String, trim: true, maxlength: 80, required: true },
}, { _id: false, strict: 'throw' });

const phase7SignalSchema = new Schema({
  actionEligibility: {
    type: String,
    enum: ['continue_active', 'ready_now', 'blocked_by_dependency', 'needs_roadmap_init'],
    required: true,
  },
  targetNodeIds: { type: [String], default: [] },
  blockingNodeIds: { type: [String], default: [] },
  prerequisiteCount: { type: Number, min: 0, required: true },
  effortEstimate: { type: effortEstimateSchema, required: true },
  impactScore: { type: Number, min: 0, max: 100, required: true },
  urgencyScore: { type: Number, min: 0, max: 100, required: true },
  recommendedEvidenceType: {
    type: String,
    enum: ['artifact_reference', 'self_report', 'none'],
    required: true,
  },
}, { _id: false, strict: 'throw' });

const skillGapItemSchema = new Schema({
  skillId: { type: String, trim: true, lowercase: true, required: true },
  skillName: { type: String, trim: true, maxlength: 140, required: true },
  category: { type: String, trim: true, maxlength: 80, required: true },
  requirementType: { type: String, enum: ['core', 'important', 'optional'], required: true },
  requirementPriority: { type: Number, min: 1, max: 5, required: true },
  priority: { type: String, enum: ['critical', 'high', 'medium', 'low'], required: true },
  priorityRank: { type: Number, min: 1, required: true },
  status: { type: String, enum: ['missing', 'claimed_unverified', 'in_progress'], required: true },
  isClaimed: { type: Boolean, required: true },
  claimedSources: { type: [claimedSourceSchema], default: [] },
  isEvidenced: { type: Boolean, required: true, default: false },
  evidenceStatus: { type: String, enum: ['none', 'in_progress', 'completed', 'verified'], required: true },
  evidenceExpectation: { type: String, trim: true, maxlength: 500, default: '' },
  reason: { type: String, trim: true, maxlength: 500, required: true },
  dependency: { type: dependencySummarySchema, required: true },
  readinessImpact: { type: readinessImpactSchema, required: true },
  phase7Signal: { type: phase7SignalSchema, required: true },
}, { _id: false, strict: 'throw' });

const evidencedSkillSchema = new Schema({
  skillId: { type: String, trim: true, lowercase: true, required: true },
  skillName: { type: String, trim: true, maxlength: 140, required: true },
  category: { type: String, trim: true, maxlength: 80, required: true },
  requirementType: { type: String, enum: ['core', 'important', 'optional'], required: true },
  evidenceStatus: { type: String, enum: ['completed', 'verified'], required: true },
  verificationTier: {
    type: String,
    enum: ['self_reported', 'artifact_submitted', 'system_verified', 'externally_validated'],
    required: true,
    default: 'self_reported',
  },
  acceptedEvidenceCount: { type: Number, min: 0, required: true },
  linkedEvidenceItemIds: { type: [String], default: [] },
  completedNodeIds: { type: [String], default: [] },
  isAlsoClaimed: { type: Boolean, required: true },
  readinessContribution: { type: Number, min: 0, max: 100, required: true },
}, { _id: false, strict: 'throw' });

const claimedSkillEntrySchema = new Schema({
  skillId: { type: String, trim: true, lowercase: true, default: null },
  skillName: { type: String, trim: true, maxlength: 140, required: true },
  category: { type: String, trim: true, maxlength: 80, default: 'General' },
  matchedRoleRequirement: { type: Boolean, required: true },
  isEvidenced: { type: Boolean, required: true },
  sources: { type: [claimedSourceSchema], default: [] },
}, { _id: false, strict: 'throw' });

const phase7CandidateSchema = new Schema({
  skillId: { type: String, trim: true, lowercase: true, required: true },
  skillName: { type: String, trim: true, maxlength: 140, required: true },
  priority: { type: String, enum: ['critical', 'high', 'medium', 'low'], required: true },
  priorityRank: { type: Number, min: 1, required: true },
  gapStatus: { type: String, enum: ['missing', 'claimed_unverified', 'in_progress'], required: true },
  actionEligibility: {
    type: String,
    enum: ['continue_active', 'ready_now', 'blocked_by_dependency', 'needs_roadmap_init'],
    required: true,
  },
  targetNodeIds: { type: [String], default: [] },
  blockingNodeIds: { type: [String], default: [] },
  readinessImpactPoints: { type: Number, min: 0, max: 100, required: true },
  impactScore: { type: Number, min: 0, max: 100, required: true },
  urgencyScore: { type: Number, min: 0, max: 100, required: true },
  effortEstimate: { type: effortEstimateSchema, required: true },
}, { _id: false, strict: 'throw' });

const phase7InputSchema = new Schema({
  contractVersion: { type: Number, min: 1, required: true, default: 1 },
  roleId: { type: String, trim: true, lowercase: true, required: true },
  rolePathVersionId: { type: String, trim: true, required: true },
  roadmapInitialized: { type: Boolean, required: true },
  readinessScore: { type: Number, min: 0, max: 100, required: true },
  unblockedGapCount: { type: Number, min: 0, required: true },
  activeGapCount: { type: Number, min: 0, required: true },
  claimedUnverifiedCount: { type: Number, min: 0, required: true },
  candidateTargets: { type: [phase7CandidateSchema], default: [] },
}, { _id: false, strict: 'throw' });

const skillGapSnapshotSchema = new Schema({
  ownerUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  clerkUserId: { type: String, required: true, immutable: true },
  careerGoalId: { type: Schema.Types.ObjectId, ref: 'CareerGoal', required: true },
  roleId: { type: String, required: true, trim: true, lowercase: true },
  roleTitle: { type: String, required: true, trim: true, maxlength: 140 },
  rolePathVersionId: { type: Schema.Types.ObjectId, ref: 'RolePathVersion', required: true },
  roadmapId: { type: Schema.Types.ObjectId, ref: 'Roadmap', default: null },
  definitionId: { type: Schema.Types.ObjectId, ref: 'RoleRoadmapDefinition', default: null },
  engineVersion: { type: Number, min: 1, required: true, default: 1 },
  triggerSource: { type: String, trim: true, maxlength: 60, default: 'read' },
  computedAt: { type: Date, required: true, default: Date.now },
  summary: {
    totalRequiredSkills: { type: Number, min: 0, required: true },
    evidencedCount: { type: Number, min: 0, required: true },
    verifiedSkillCount: { type: Number, min: 0, required: true, default: 0 },
    selfReportedSkillCount: { type: Number, min: 0, required: true, default: 0 },
    inProgressCount: { type: Number, min: 0, required: true },
    claimedUnverifiedCount: { type: Number, min: 0, required: true },
    missingCount: { type: Number, min: 0, required: true },
    totalGapCount: { type: Number, min: 0, required: true },
    unblockedGapCount: { type: Number, min: 0, required: true },
    readinessScore: { type: Number, min: 0, max: 100, required: true },
    verifiedReadinessScore: { type: Number, min: 0, max: 100, required: true, default: 0 },
    claimedCoverageScore: { type: Number, min: 0, max: 100, required: true },
    totalWeightPoints: { type: Number, min: 0, required: true },
  },
  evidencedSkills: { type: [evidencedSkillSchema], default: [] },
  claimedSkills: {
    matched: { type: [claimedSkillEntrySchema], default: [] },
    unmatched: { type: [claimedSkillEntrySchema], default: [] },
  },
  gaps: { type: [skillGapItemSchema], default: [] },
  phase7Input: { type: phase7InputSchema, required: true },
}, { timestamps: true, strict: 'throw', versionKey: 'recordVersion' });

skillGapSnapshotSchema.index({ ownerUserId: 1, rolePathVersionId: 1 }, { unique: true });
skillGapSnapshotSchema.index({ ownerUserId: 1, clerkUserId: 1, computedAt: -1 });

export const SkillGapSnapshot = mongoose.model(
  'SkillGapSnapshot',
  skillGapSnapshotSchema,
  'skill_gap_snapshots',
);
