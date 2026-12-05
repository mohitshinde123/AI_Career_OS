import mongoose from 'mongoose';

export const AUDIT_EVENT_ACTIONS = Object.freeze([
  'employer_verification_updated',
  'institution_created',
  'employer_created',
  'job_posting_moderated',
  'user_roles_updated',
  'dpdp_account_purged',
  'rbac_access_denied',
]);

export const AUDIT_TARGET_TYPES = Object.freeze([
  'user',
  'employer_org',
  'institution_org',
  'job_posting',
  'account',
  'shortlist',
  'interview_schedule',
]);

export const AUDIT_OUTCOMES = Object.freeze(['success', 'denied']);

/**
 * Append-only immutable AuditEvent collection (`updatedAt: false`).
 * Never exposes update or delete routes; stores PII-free opaque IDs & action metadata.
 */
const auditEventSchema = new mongoose.Schema({
  actorUserId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
    immutable: true,
  },
  actorRoles: {
    type: [{ type: String, trim: true, maxlength: 40 }],
    default: [],
    immutable: true,
  },
  action: {
    type: String,
    enum: AUDIT_EVENT_ACTIONS,
    required: true,
    immutable: true,
  },
  targetType: {
    type: String,
    enum: AUDIT_TARGET_TYPES,
    required: true,
    immutable: true,
  },
  targetId: {
    type: String,
    required: true,
    trim: true,
    maxlength: 120,
    immutable: true,
  },
  outcome: {
    type: String,
    enum: AUDIT_OUTCOMES,
    required: true,
    default: 'success',
    immutable: true,
  },
  metadata: {
    type: mongoose.Schema.Types.Mixed,
    default: () => ({}),
    immutable: true,
  },
}, {
  collection: 'audit_events',
  timestamps: { createdAt: true, updatedAt: false },
  strict: 'throw',
  versionKey: 'recordVersion',
});

auditEventSchema.index({ createdAt: -1 });
auditEventSchema.index({ action: 1, createdAt: -1 });
auditEventSchema.index({ targetType: 1, targetId: 1, createdAt: -1 });

export const AuditEvent = mongoose.model('AuditEvent', auditEventSchema);
