import mongoose from 'mongoose';

const roadmapTaskEvidenceSchema = new mongoose.Schema({
  ownerUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  clerkUserId: { type: String, required: true, immutable: true },
  roadmapId: { type: mongoose.Schema.Types.ObjectId, ref: 'Roadmap', required: true, immutable: true },
  roadmapVersionId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadmapVersion', required: true, immutable: true },
  definitionId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoleRoadmapDefinition', required: true, immutable: true },
  nodeId: { type: String, required: true, trim: true, uppercase: true, immutable: true },
  idempotencyKey: { type: String, required: true, trim: true, maxlength: 80, immutable: true },
  evidenceType: { type: String, enum: ['self_report', 'artifact_reference'], required: true },
  description: { type: String, required: true, trim: true, maxlength: 1600 },
  referenceUrl: { type: String, trim: true, maxlength: 1000, default: null },
  status: { type: String, enum: ['submitted', 'accepted', 'rejected'], required: true, default: 'submitted' },
  submittedAt: { type: Date, required: true, default: Date.now },
  reviewedAt: { type: Date, default: null },
  reviewedByClerkUserId: { type: String, trim: true, default: null },
  reviewReason: { type: String, trim: true, maxlength: 800, default: '' },
  evidenceItemId: { type: mongoose.Schema.Types.ObjectId, ref: 'EvidenceItem', default: null },
  verificationTier: {
    type: String,
    enum: ['self_reported', 'artifact_submitted', 'system_verified', 'externally_validated'],
    required: true,
    default: 'self_reported',
  },
}, { timestamps: true, strict: 'throw', versionKey: 'recordVersion' });

roadmapTaskEvidenceSchema.index({ ownerUserId: 1, idempotencyKey: 1 }, { unique: true });
roadmapTaskEvidenceSchema.index({ roadmapVersionId: 1, nodeId: 1, submittedAt: -1 });

export const RoadmapTaskEvidence = mongoose.model('RoadmapTaskEvidence', roadmapTaskEvidenceSchema, 'roadmap_task_evidence');
