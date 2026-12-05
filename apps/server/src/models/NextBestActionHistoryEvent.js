import mongoose from 'mongoose';

const { Schema } = mongoose;

const nextBestActionHistoryEventSchema = new Schema({
  ownerUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  clerkUserId: { type: String, required: true, immutable: true },
  careerGoalId: { type: Schema.Types.ObjectId, ref: 'CareerGoal', default: null, immutable: true },
  roleId: { type: String, trim: true, lowercase: true, default: '', immutable: true },
  roleTitle: { type: String, trim: true, maxlength: 140, default: '', immutable: true },
  rolePathVersionId: { type: Schema.Types.ObjectId, ref: 'RolePathVersion', default: null, immutable: true },
  roadmapId: { type: Schema.Types.ObjectId, ref: 'Roadmap', default: null, immutable: true },
  eventType: {
    type: String,
    enum: ['generated', 'completed', 'dismissed', 'expired'],
    required: true,
    immutable: true,
  },
  invalidationReason: {
    type: String,
    enum: ['initial', 'completed', 'dismissed', 'goal_changed', 'dependency_changed'],
    required: true,
    immutable: true,
  },
  triggerSource: { type: String, trim: true, maxlength: 60, default: 'api_read', immutable: true },
  actionId: { type: String, trim: true, maxlength: 180, required: true, immutable: true },
  actionType: {
    type: String,
    enum: ['roadmap_node', 'select_role', 'initialize_roadmap', 'role_complete', 'fast_track_proof', 'evidence_upgrade', 'assessment_check'],
    required: true,
    immutable: true,
  },
  workKind: {
    type: String,
    enum: ['skill', 'project', 'milestone', 'setup', 'complete', 'evidence', 'assessment'],
    required: true,
    immutable: true,
  },
  nodeId: { type: String, trim: true, uppercase: true, default: null, immutable: true },
  skillId: { type: String, trim: true, lowercase: true, default: null, immutable: true },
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
    immutable: true,
  },
  priorityTier: { type: Number, min: 0, max: 5, required: true, immutable: true },
  actionTitle: { type: String, trim: true, maxlength: 220, required: true, immutable: true },
  reason: { type: String, trim: true, maxlength: 400, required: true, immutable: true },
  readinessImpactPoints: { type: Number, min: 0, max: 100, default: 0, immutable: true },
  readinessBefore: { type: Number, min: 0, max: 100, default: 0, immutable: true },
  readinessAfter: { type: Number, min: 0, max: 100, default: 0, immutable: true },
  dependencyFingerprint: { type: String, trim: true, maxlength: 128, required: true, immutable: true },
  occurredAt: { type: Date, required: true, default: Date.now, immutable: true },
}, { timestamps: true, strict: 'throw', versionKey: 'recordVersion' });

nextBestActionHistoryEventSchema.index({ ownerUserId: 1, occurredAt: -1 });
nextBestActionHistoryEventSchema.index({ ownerUserId: 1, eventType: 1, occurredAt: -1 });
nextBestActionHistoryEventSchema.index({ ownerUserId: 1, actionId: 1, occurredAt: -1 });

export const NextBestActionHistoryEvent = mongoose.model(
  'NextBestActionHistoryEvent',
  nextBestActionHistoryEventSchema,
  'next_best_action_history_events',
);
