import mongoose from 'mongoose';

export const SHORTLIST_STAGES = Object.freeze([
  'shortlisted',
  'screening',
  'interview_requested',
  'offered',
  'archived',
]);

const employerShortlistSchema = new mongoose.Schema({
  employerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'EmployerOrganization',
    required: true,
    immutable: true,
  },
  recruiterUserId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    immutable: true,
  },
  candidateUserId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    immutable: true,
  },
  candidateClerkUserId: {
    type: String,
    required: true,
    trim: true,
    immutable: true,
  },
  candidateHandle: {
    type: String,
    trim: true,
    lowercase: true,
    maxlength: 30,
    default: '',
  },
  jobPostingId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'EmployerJobPosting',
    default: null,
  },
  dossierId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ProofDossier',
    default: null,
  },
  stage: {
    type: String,
    enum: SHORTLIST_STAGES,
    required: true,
    default: 'shortlisted',
  },
  notes: {
    type: String,
    trim: true,
    maxlength: 1200,
    default: '',
  },
}, {
  collection: 'employer_shortlists',
  timestamps: true,
  strict: 'throw',
  versionKey: 'recordVersion',
});

employerShortlistSchema.index({ employerId: 1, candidateUserId: 1, jobPostingId: 1 }, { unique: true });
employerShortlistSchema.index({ employerId: 1, updatedAt: -1 });
employerShortlistSchema.index({ candidateUserId: 1, candidateClerkUserId: 1 });

export const EmployerShortlist = mongoose.model('EmployerShortlist', employerShortlistSchema);
