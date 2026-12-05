import mongoose from 'mongoose';

export const EMPLOYER_VERIFICATION_STATUSES = Object.freeze([
  'pending',
  'verified',
  'rejected',
  'suspended',
]);

const employerOrganizationSchema = new mongoose.Schema({
  name: { type: String, trim: true, required: true, minlength: 2, maxlength: 140 },
  slug: { type: String, trim: true, lowercase: true, required: true, minlength: 3, maxlength: 60 },
  websiteUrl: { type: String, trim: true, maxlength: 260, default: '' },
  industry: { type: String, trim: true, maxlength: 100, default: '' },
  companySize: { type: String, trim: true, maxlength: 60, default: '' },
  verificationStatus: {
    type: String,
    enum: EMPLOYER_VERIFICATION_STATUSES,
    required: true,
    default: 'pending',
  },
  verificationNotes: { type: String, trim: true, maxlength: 600, default: '' },
  verifiedAt: { type: Date, default: null },
  verifiedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  createdByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, immutable: true },
}, {
  collection: 'employer_organizations',
  timestamps: true,
  strict: 'throw',
  versionKey: 'recordVersion',
});

employerOrganizationSchema.index({ slug: 1 }, { unique: true });
employerOrganizationSchema.index({ verificationStatus: 1, updatedAt: -1 });

export const EmployerOrganization = mongoose.model('EmployerOrganization', employerOrganizationSchema);
