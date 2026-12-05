import mongoose from 'mongoose';

export const INSTITUTION_MEMBER_ROLES = Object.freeze(['tpo_admin', 'faculty_viewer']);
export const MEMBERSHIP_STATUSES = Object.freeze(['active', 'revoked']);

const institutionMembershipSchema = new mongoose.Schema({
  institutionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'InstitutionOrganization',
    required: true,
    immutable: true,
  },
  ownerUserId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    immutable: true,
  },
  clerkUserId: {
    type: String,
    required: true,
    trim: true,
    immutable: true,
  },
  role: {
    type: String,
    enum: INSTITUTION_MEMBER_ROLES,
    required: true,
    default: 'tpo_admin',
  },
  status: {
    type: String,
    enum: MEMBERSHIP_STATUSES,
    required: true,
    default: 'active',
  },
}, {
  collection: 'institution_memberships',
  timestamps: true,
  strict: 'throw',
  versionKey: 'recordVersion',
});

institutionMembershipSchema.index({ institutionId: 1, ownerUserId: 1 }, { unique: true });
institutionMembershipSchema.index({ ownerUserId: 1, clerkUserId: 1, status: 1 });

export const InstitutionMembership = mongoose.model('InstitutionMembership', institutionMembershipSchema);
