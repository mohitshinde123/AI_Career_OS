import mongoose from 'mongoose';

const { Schema } = mongoose;

const portfolioPillarSchema = new Schema({
  key: {
    type: String,
    enum: ['core_skill_proof', 'applied_project_depth', 'verification_strength', 'artifact_completeness'],
    required: true,
  },
  label: { type: String, trim: true, maxlength: 100, required: true },
  weight: { type: Number, min: 0, max: 100, required: true },
  score: { type: Number, min: 0, max: 100, required: true },
  weightedContribution: { type: Number, min: 0, max: 100, required: true },
  status: { type: String, enum: ['strong', 'in_progress', 'missing'], required: true },
  detail: { type: String, trim: true, maxlength: 300, required: true },
}, { _id: false, strict: 'throw' });

const missingRequirementSchema = new Schema({
  code: { type: String, trim: true, maxlength: 80, required: true },
  pillarKey: {
    type: String,
    enum: ['core_skill_proof', 'applied_project_depth', 'verification_strength', 'artifact_completeness'],
    required: true,
  },
  severity: { type: String, enum: ['high', 'medium', 'low'], required: true },
  title: { type: String, trim: true, maxlength: 140, required: true },
  detail: { type: String, trim: true, maxlength: 400, required: true },
  impactPoints: { type: Number, min: 0, max: 100, required: true },
  ctaLabel: { type: String, trim: true, maxlength: 80, required: true },
  ctaTo: { type: String, trim: true, maxlength: 220, required: true },
}, { _id: false, strict: 'throw' });

const portfolioReadinessSnapshotSchema = new Schema({
  ownerUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  clerkUserId: { type: String, required: true, immutable: true },
  careerGoalId: { type: Schema.Types.ObjectId, ref: 'CareerGoal', required: true },
  roleId: { type: String, trim: true, lowercase: true, required: true },
  roleTitle: { type: String, trim: true, maxlength: 140, required: true },
  rolePathVersionId: { type: Schema.Types.ObjectId, ref: 'RolePathVersion', required: true },
  roadmapId: { type: Schema.Types.ObjectId, ref: 'Roadmap', default: null },
  engineVersion: { type: Number, min: 1, required: true, default: 1 },
  triggerSource: { type: String, trim: true, maxlength: 60, default: 'api_read' },
  computedAt: { type: Date, required: true, default: Date.now },
  overallScore: { type: Number, min: 0, max: 100, required: true },
  band: {
    type: String,
    enum: ['not_started', 'building_proof', 'portfolio_emerging', 'interview_ready'],
    required: true,
  },
  bandLabel: { type: String, trim: true, maxlength: 80, required: true },
  summaryExplanation: { type: String, trim: true, maxlength: 500, required: true },
  metrics: {
    totalActiveEvidenceCount: { type: Number, min: 0, required: true, default: 0 },
    selfReportedCount: { type: Number, min: 0, required: true, default: 0 },
    artifactSubmittedCount: { type: Number, min: 0, required: true, default: 0 },
    systemVerifiedCount: { type: Number, min: 0, required: true, default: 0 },
    assessmentVerifiedCount: { type: Number, min: 0, required: true, default: 0 },
    verifiedProjectCount: { type: Number, min: 0, required: true, default: 0 },
    liveDeploymentCount: { type: Number, min: 0, required: true, default: 0 },
    coreSkillsTotal: { type: Number, min: 0, required: true, default: 0 },
    coreSkillsWithAnyProof: { type: Number, min: 0, required: true, default: 0 },
    coreSkillsSystemVerified: { type: Number, min: 0, required: true, default: 0 },
  },
  pillars: { type: [portfolioPillarSchema], default: [] },
  missingRequirements: { type: [missingRequirementSchema], default: [] },
}, { timestamps: true, strict: 'throw', versionKey: 'recordVersion' });

portfolioReadinessSnapshotSchema.index({ ownerUserId: 1, rolePathVersionId: 1 }, { unique: true });
portfolioReadinessSnapshotSchema.index({ ownerUserId: 1, clerkUserId: 1, computedAt: -1 });

export const PortfolioReadinessSnapshot = mongoose.model(
  'PortfolioReadinessSnapshot',
  portfolioReadinessSnapshotSchema,
  'portfolio_readiness_snapshots',
);
