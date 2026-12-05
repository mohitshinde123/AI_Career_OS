import mongoose from 'mongoose';

export const EMPLOYER_MEMBER_ROLES = Object.freeze(['employer_admin', 'employer_recruiter']);
export const EMPLOYER_MEMBERSHIP_STATUSES = Object.freeze(['active', 'revoked']);

const employerMembershipSchema = new mongoose.Schema({
  employerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'EmployerOrganization',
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
    enum: EMPLOYER_MEMBER_ROLES,
    required: true,
    default: 'employer_recruiter',
  },
  status: {
    type: String,
    enum: EMPLOYER_MEMBERSHIP_STATUSES,
    required: true,
    default: 'active',
  },
}, {
  collection: 'employer_memberships',
  timestamps: true,
  strict: 'throw',
  versionKey: 'recordVersion',
});

employerMembershipSchema.index({ employerId: 1, ownerUserId: 1 }, { unique: true });
employerMembershipSchema.index({ ownerUserId: 1, clerkUserId: 1, status: 1 });

export const EmployerMembership = mongoose.model('EmployerMembership', employerMembershipSchema);
