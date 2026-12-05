import mongoose from 'mongoose';

export const JOB_APPROVAL_STATUSES = Object.freeze([
  'pending_review',
  'published',
  'rejected',
  'closed',
]);

export const JOB_WORK_MODES = Object.freeze(['remote', 'hybrid', 'onsite']);
export const JOB_EMPLOYMENT_TYPES = Object.freeze(['full_time', 'internship', 'contract']);

const employerJobPostingSchema = new mongoose.Schema({
  employerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'EmployerOrganization',
    required: true,
    immutable: true,
  },
  createdByUserId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    immutable: true,
  },
  title: { type: String, trim: true, required: true, minlength: 3, maxlength: 140 },
  roleId: { type: String, trim: true, lowercase: true, maxlength: 80, default: '' },
  location: { type: String, trim: true, maxlength: 120, default: '' },
  workMode: { type: String, enum: JOB_WORK_MODES, required: true, default: 'hybrid' },
  employmentType: { type: String, enum: JOB_EMPLOYMENT_TYPES, required: true, default: 'full_time' },
  description: { type: String, trim: true, required: true, minlength: 10, maxlength: 3000 },
  requiredSkills: {
    type: [{ type: String, trim: true, maxlength: 60 }],
    default: [],
  },
  minReadinessScore: { type: Number, min: 0, max: 100, default: 60 },
  compensationRange: { type: String, trim: true, maxlength: 100, default: '' },
  minCtcLpa: { type: Number, min: 0, max: 500, default: null },
  maxCtcLpa: { type: Number, min: 0, max: 500, default: null },
  maxNoticePeriodDays: { type: Number, min: 0, max: 365, default: null },
  proofRequired: { type: Boolean, default: false },
  applicationUrl: { type: String, trim: true, maxlength: 500, default: '' },
  approvalStatus: {
    type: String,
    enum: JOB_APPROVAL_STATUSES,
    required: true,
    default: 'pending_review',
  },
  moderationNotes: { type: String, trim: true, maxlength: 600, default: '' },
  reviewedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  reviewedAt: { type: Date, default: null },
  publishedAt: { type: Date, default: null },
}, {
  collection: 'employer_job_postings',
  timestamps: true,
  strict: 'throw',
  versionKey: 'recordVersion',
});

employerJobPostingSchema.index({ employerId: 1, updatedAt: -1 });
employerJobPostingSchema.index({ approvalStatus: 1, publishedAt: -1 });
employerJobPostingSchema.index({ approvalStatus: 1, roleId: 1 });

export const EmployerJobPosting = mongoose.model('EmployerJobPosting', employerJobPostingSchema);
