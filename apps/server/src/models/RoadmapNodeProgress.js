import mongoose from 'mongoose';

const roadmapNodeProgressSchema = new mongoose.Schema({
  ownerUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  clerkUserId: { type: String, required: true, immutable: true },
  roadmapId: { type: mongoose.Schema.Types.ObjectId, ref: 'Roadmap', required: true, immutable: true },
  roadmapVersionId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadmapVersion', required: true, immutable: true },
  definitionId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoleRoadmapDefinition', required: true, immutable: true },
  graphVersion: { type: Number, required: true, min: 1, immutable: true },
  nodeId: { type: String, required: true, trim: true, uppercase: true, immutable: true },
  state: { type: String, enum: ['locked', 'unlocked', 'in_progress', 'completed', 'verified'], required: true, default: 'locked' },
  blockedBy: { type: [String], default: [] },
  evidenceIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'RoadmapTaskEvidence' }],
  evidenceItemIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'EvidenceItem' }],
  verificationSource: {
    type: String,
    enum: ['none', 'node_evidence', 'fast_track_project', 'assessment', 'interview', 'reviewer'],
    required: true,
    default: 'none',
  },
  highestEvidenceTier: {
    type: String,
    enum: ['none', 'self_reported', 'artifact_submitted', 'system_verified', 'externally_validated'],
    required: true,
    default: 'none',
  },
  completionValidatorVersion: { type: Number, min: 1, default: null },
  verificationPolicyVersion: { type: Number, min: 1, default: null },
  startedAt: { type: Date, default: null },
  completedAt: { type: Date, default: null },
  verifiedAt: { type: Date, default: null },
  lastEventAt: { type: Date, default: null },
  lastEventId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadmapProgressEvent', default: null },
}, { timestamps: true, strict: 'throw', versionKey: 'recordVersion' });

roadmapNodeProgressSchema.index({ roadmapVersionId: 1, nodeId: 1 }, { unique: true });
roadmapNodeProgressSchema.index({ ownerUserId: 1, roadmapId: 1, state: 1 });

export const RoadmapNodeProgress = mongoose.model('RoadmapNodeProgress', roadmapNodeProgressSchema, 'roadmap_node_progress');
