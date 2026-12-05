import mongoose from 'mongoose';

const roadmapProgressEventSchema = new mongoose.Schema({
  ownerUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  clerkUserId: { type: String, required: true, immutable: true },
  roadmapId: { type: mongoose.Schema.Types.ObjectId, ref: 'Roadmap', required: true, immutable: true },
  roadmapVersionId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadmapVersion', required: true, immutable: true },
  nodeId: { type: String, required: true, trim: true, uppercase: true, immutable: true },
  eventType: {
    type: String,
    enum: ['node_started', 'evidence_submitted', 'node_completed', 'node_verified', 'node_reopened', 'fast_track_credited', 'evidence_verified'],
    required: true,
    immutable: true,
  },
  fromState: { type: String, enum: ['locked', 'unlocked', 'in_progress', 'completed', 'verified'], default: null },
  toState: { type: String, enum: ['locked', 'unlocked', 'in_progress', 'completed', 'verified'], default: null },
  evidenceId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadmapTaskEvidence', default: null },
  evidenceItemId: { type: mongoose.Schema.Types.ObjectId, ref: 'EvidenceItem', default: null },
  idempotencyKey: { type: String, required: true, trim: true, maxlength: 80, immutable: true },
  actorType: { type: String, enum: ['candidate', 'system', 'reviewer'], required: true, default: 'candidate' },
  occurredAt: { type: Date, required: true, default: Date.now, immutable: true },
}, { timestamps: true, strict: 'throw', versionKey: 'recordVersion' });

roadmapProgressEventSchema.index({ ownerUserId: 1, idempotencyKey: 1 }, { unique: true });
roadmapProgressEventSchema.index({ roadmapVersionId: 1, nodeId: 1, occurredAt: 1 });

export const RoadmapProgressEvent = mongoose.model('RoadmapProgressEvent', roadmapProgressEventSchema, 'roadmap_progress_events');
