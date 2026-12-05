import mongoose from 'mongoose';

const { Schema } = mongoose;

const verificationSignalSchema = new Schema({
  key: { type: String, trim: true, maxlength: 60, required: true },
  label: { type: String, trim: true, maxlength: 140, required: true },
  passed: { type: Boolean, required: true },
  weight: { type: Number, min: 0, max: 100, required: true },
  earnedPoints: { type: Number, min: 0, max: 100, required: true },
  detail: { type: String, trim: true, maxlength: 300, default: '' },
}, { _id: false, strict: 'throw' });

const evidenceVerificationCheckSchema = new Schema({
  ownerUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  clerkUserId: { type: String, required: true, immutable: true },
  evidenceItemId: { type: Schema.Types.ObjectId, ref: 'EvidenceItem', required: true, immutable: true },
  checkType: {
    type: String,
    enum: ['github_repo_audit', 'live_url_probe', 'artifact_url_probe', 'self_report_recorded', 'assessment_link', 'interview_rubric'],
    required: true,
    immutable: true,
  },
  outcome: {
    type: String,
    enum: ['passed', 'needs_attention', 'inconclusive', 'failed'],
    required: true,
    immutable: true,
  },
  resultingTier: {
    type: String,
    enum: ['self_reported', 'artifact_submitted', 'system_verified', 'externally_validated'],
    required: true,
    immutable: true,
  },
  score: { type: Number, min: 0, max: 100, required: true, immutable: true },
  signals: { type: [verificationSignalSchema], default: [] },
  failureReasons: { type: [String], default: [] },
  httpStatus: { type: Number, min: 0, max: 999, default: null },
  durationMs: { type: Number, min: 0, default: 0 },
  verifierVersion: { type: Number, min: 1, required: true, default: 1 },
  checkedAt: { type: Date, required: true, default: Date.now, immutable: true },
}, { timestamps: true, strict: 'throw', versionKey: 'recordVersion' });

evidenceVerificationCheckSchema.index({ ownerUserId: 1, evidenceItemId: 1, checkedAt: -1 });
evidenceVerificationCheckSchema.index({ ownerUserId: 1, clerkUserId: 1, checkedAt: -1 });

export const EvidenceVerificationCheck = mongoose.model(
  'EvidenceVerificationCheck',
  evidenceVerificationCheckSchema,
  'evidence_verification_checks',
);
