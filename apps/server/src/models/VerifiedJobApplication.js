import mongoose from 'mongoose';
import { FIT_STATUSES } from '../modules/proof-dossiers/proof-fit.engine.js';

export const JOB_APPLICATION_STATUSES = Object.freeze([
  'submitted',
  'reviewing',
  'shortlisted',
  'interview',
  'rejected',
  'hired',
]);

const ctcFitSchema = new mongoose.Schema({
  status: { type: String, enum: FIT_STATUSES, required: true, default: 'unspecified' },
  label: { type: String, trim: true, maxlength: 200, default: '' },
  candidateExpectedLpa: { type: Number, default: null },
  jobMinLpa: { type: Number, default: null },
  jobMaxLpa: { type: Number, default: null },
  deltaLpa: { type: Number, default: null },
}, { _id: false });

const noticeFitSchema = new mongoose.Schema({
  status: { type: String, enum: FIT_STATUSES, required: true, default: 'unspecified' },
  label: { type: String, trim: true, maxlength: 200, default: '' },
  candidateNoticeDays: { type: Number, default: null },
  jobMaxNoticeDays: { type: Number, default: null },
  deltaDays: { type: Number, default: null },
}, { _id: false });

const verifiedJobApplicationSchema = new mongoose.Schema({
  jobPostingId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'EmployerJobPosting',
    required: true,
    immutable: true,
  },
  employerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'EmployerOrganization',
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
  // Backward-compatible optional dossier reference (safe default null for legacy records)
  dossierId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ProofDossier',
    default: null,
  },
  candidateHandle: {
    type: String,
    trim: true,
    lowercase: true,
    maxlength: 40,
    default: '',
  },
  candidateDisplayName: {
    type: String,
    trim: true,
    maxlength: 100,
    default: '',
  },
  ctcFit: {
    type: ctcFitSchema,
    required: true,
    default: () => ({ status: 'unspecified', label: 'Compensation not specified' }),
  },
  noticeFit: {
    type: noticeFitSchema,
    required: true,
    default: () => ({ status: 'unspecified', label: 'Notice period not specified' }),
  },
  // Public allowlisted dossier snapshot (NEVER contains private email)
  dossierSnapshot: {
    type: mongoose.Schema.Types.Mixed,
    default: null,
  },
  coverNote: {
    type: String,
    trim: true,
    maxlength: 1200,
    default: '',
  },
  status: {
    type: String,
    enum: JOB_APPLICATION_STATUSES,
    required: true,
    default: 'submitted',
  },
  reviewerNotes: {
    type: String,
    trim: true,
    maxlength: 1200,
    default: '',
  },
  reviewedByUserId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
  reviewedAt: {
    type: Date,
    default: null,
  },
}, {
  collection: 'verified_job_applications',
  timestamps: true,
  strict: 'throw',
  versionKey: 'recordVersion',
});

verifiedJobApplicationSchema.index({ jobPostingId: 1, candidateUserId: 1 }, { unique: true });
verifiedJobApplicationSchema.index({ employerId: 1, createdAt: -1 });
verifiedJobApplicationSchema.index({ candidateUserId: 1, candidateClerkUserId: 1, createdAt: -1 });

export const VerifiedJobApplication = mongoose.model('VerifiedJobApplication', verifiedJobApplicationSchema);
