import mongoose from 'mongoose';

export const INSTITUTION_STATUSES = Object.freeze(['active', 'suspended']);

const institutionOrganizationSchema = new mongoose.Schema({
  name: { type: String, trim: true, required: true, minlength: 2, maxlength: 140 },
  slug: { type: String, trim: true, lowercase: true, required: true, minlength: 3, maxlength: 60 },
  cohortCode: { type: String, trim: true, uppercase: true, required: true, minlength: 4, maxlength: 24 },
  domain: { type: String, trim: true, lowercase: true, maxlength: 120, default: '' },
  city: { type: String, trim: true, maxlength: 100, default: '' },
  status: { type: String, enum: INSTITUTION_STATUSES, required: true, default: 'active' },
  createdByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, immutable: true },
}, {
  collection: 'institution_organizations',
  timestamps: true,
  strict: 'throw',
  versionKey: 'recordVersion',
});

institutionOrganizationSchema.index({ slug: 1 }, { unique: true });
institutionOrganizationSchema.index({ cohortCode: 1 }, { unique: true });

export const InstitutionOrganization = mongoose.model('InstitutionOrganization', institutionOrganizationSchema);
