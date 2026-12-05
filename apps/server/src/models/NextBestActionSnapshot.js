import mongoose from 'mongoose';

const { Schema } = mongoose;

const readinessImpactSchema = new Schema({
  percentagePoints: { type: Number, min: 0, max: 100, required: true },
  label: { type: String, trim: true, maxlength: 80, required: true },
  currentReadiness: { type: Number, min: 0, max: 100, required: true },
  projectedReadiness: { type: Number, min: 0, max: 100, required: true },
}, { _id: false, strict: 'throw' });

const estimatedEffortSchema = new Schema({
  status: { type: String, enum: ['known', 'unknown'], required: true, default: 'unknown' },
  min: { type: Number, min: 0, default: null },
  max: { type: Number, min: 0, default: null },
  unit: { type: String, enum: ['hours', 'days', 'weeks', 'minutes', null], default: null },
  label: { type: String, trim: true, maxlength: 80, required: true },
}, { _id: false, strict: 'throw' });

const dependencySchema = new Schema({
  status: {
    type: String,
    enum: ['unblocks_downstream', 'unblocks_stage', 'ready', 'setup_blocker', 'complete'],
    required: true,
  },
  prerequisitesCleared: { type: Boolean, required: true },
  unblocksNodeIds: { type: [String], default: [] },
  unblocksTitles: { type: [String], default: [] },
  unblocksStageTitle: { type: String, trim: true, maxlength: 140, default: null },
  summary: { type: String, trim: true, maxlength: 300, required: true },
}, { _id: false, strict: 'throw' });

const ctaSchema = new Schema({
  label: { type: String, trim: true, maxlength: 80, required: true },
  to: { type: String, trim: true, maxlength: 200, required: true },
}, { _id: false, strict: 'throw' });

const evidenceContextSchema = new Schema({
  evidenceActionKind: {
    type: String,
    enum: ['fast_track_project', 'upgrade_self_reported', 'add_capstone_proof', 'verify_project_ownership'],
    required: true,
  },
  claimedUnverifiedCount: { type: Number, min: 0, default: 0 },
  selfReportedSkillCount: { type: Number, min: 0, default: 0 },
  portfolioReadinessScore: { type: Number, min: 0, max: 100, default: 0 },
  missingRequirementCode: { type: String, trim: true, maxlength: 80, default: '' },
  targetEvidenceItemId: { type: String, trim: true, maxlength: 80, default: '' },
}, { _id: false, strict: 'throw' });

const nextBestActionRecommendationSchema = new Schema({
  actionId: { type: String, trim: true, maxlength: 180, required: true },
  actionType: {
    type: String,
    enum: ['roadmap_node', 'select_role', 'initialize_roadmap', 'role_complete', 'fast_track_proof', 'evidence_upgrade', 'assessment_check'],
    required: true,
  },
  workKind: {
    type: String,
    enum: ['skill', 'project', 'milestone', 'setup', 'complete', 'evidence', 'assessment'],
    required: true,
  },
  nodeId: { type: String, trim: true, uppercase: true, default: null },
  nodeType: {
    type: String,
    enum: ['skill', 'technology', 'project', 'assessment', 'interview_readiness', 'job_readiness', null],
    default: null,
  },
  nodeState: {
    type: String,
    enum: ['locked', 'unlocked', 'in_progress', 'completed', 'verified', null],
    default: null,
  },
  skillId: { type: String, trim: true, lowercase: true, default: null },
  skillName: { type: String, trim: true, maxlength: 140, default: null },
  priorityRule: {
    type: String,
    enum: [
      'blocked_progress',
      'critical_skill_gap',
      'readiness_improvement',
      'milestone_completion',
      'evidence_verification',
      'assessment_validation',
      'setup_required',
      'role_complete',
    ],
    required: true,
  },
  priorityRuleLabel: { type: String, trim: true, maxlength: 80, required: true },
  priorityTier: { type: Number, min: 0, max: 5, required: true },
  action: { type: String, trim: true, maxlength: 220, required: true },
  reason: { type: String, trim: true, maxlength: 400, required: true },
  whyThisMatters: { type: String, trim: true, maxlength: 600, required: true },
  readinessImpact: { type: readinessImpactSchema, required: true },
  estimatedEffort: { type: estimatedEffortSchema, required: true },
  dependency: { type: dependencySchema, required: true },
  cta: { type: ctaSchema, required: true },
  evidenceContext: { type: evidenceContextSchema, default: null },
}, { _id: false, strict: 'throw' });

const stabilitySchema = new Schema({
  dependencyFingerprint: { type: String, trim: true, maxlength: 128, required: true },
  dismissedActionIds: { type: [String], default: [] },
  lockedSince: { type: Date, required: true, default: Date.now },
  invalidationReason: {
    type: String,
    enum: ['initial', 'preserved', 'completed', 'dismissed', 'goal_changed', 'dependency_changed'],
    required: true,
    default: 'initial',
  },
  previousActionId: { type: String, trim: true, maxlength: 180, default: null },
  previousRecommendationStatus: {
    type: String,
    enum: ['active', 'completed', 'dismissed', 'expired', null],
    default: null,
  },
}, { _id: false, strict: 'throw' });

const nextBestActionSnapshotSchema = new Schema({
  ownerUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  clerkUserId: { type: String, required: true, immutable: true },
  careerGoalId: { type: Schema.Types.ObjectId, ref: 'CareerGoal', default: null },
  roleId: { type: String, trim: true, lowercase: true, default: '' },
  roleTitle: { type: String, trim: true, maxlength: 140, default: '' },
  rolePathVersionId: { type: Schema.Types.ObjectId, ref: 'RolePathVersion', default: null },
  roadmapId: { type: Schema.Types.ObjectId, ref: 'Roadmap', default: null },
  skillGapSnapshotId: { type: Schema.Types.ObjectId, ref: 'SkillGapSnapshot', default: null },
  status: {
    type: String,
    enum: ['ready', 'setup_required', 'role_complete', 'unavailable'],
    required: true,
  },
  recommendationStatus: {
    type: String,
    enum: ['active', 'completed', 'dismissed', 'expired'],
    required: true,
    default: 'active',
  },
  engineVersion: { type: Number, min: 1, required: true, default: 1 },
  triggerSource: { type: String, trim: true, maxlength: 60, default: 'api_read' },
  computedAt: { type: Date, required: true, default: Date.now },
  readiness: {
    currentScore: { type: Number, min: 0, max: 100, required: true, default: 0 },
    projectedScore: { type: Number, min: 0, max: 100, required: true, default: 0 },
    claimedCoverageScore: { type: Number, min: 0, max: 100, required: true, default: 0 },
  },
  recommendation: {
    type: nextBestActionRecommendationSchema,
    default: null,
  },
  stability: {
    type: stabilitySchema,
    required: true,
  },
}, { timestamps: true, strict: 'throw', versionKey: 'recordVersion' });

nextBestActionSnapshotSchema.index({ ownerUserId: 1 }, { unique: true });
nextBestActionSnapshotSchema.index({ ownerUserId: 1, clerkUserId: 1, computedAt: -1 });

export const NextBestActionSnapshot = mongoose.model(
  'NextBestActionSnapshot',
  nextBestActionSnapshotSchema,
  'next_best_action_snapshots',
);
