import mongoose from 'mongoose';

export const APPLICATION_OUTCOME_STATUSES = Object.freeze([
  'saved',
  'interested',
  'applied',
  'phone_screen',
  'assessment',
  'technical',
  'interview',
  'offer',
  'rejected',
  'withdrawn',
]);

const statusHistoryEntrySchema = new mongoose.Schema({
  status: {
    type: String,
    enum: APPLICATION_OUTCOME_STATUSES,
    required: true,
  },
  changedAt: {
    type: Date,
    required: true,
    default: Date.now,
  },
  note: {
    type: String,
    trim: true,
    maxlength: 400,
    default: '',
  },
}, { _id: false, strict: 'throw' });

const readinessSnapshotAtLogSchema = new mongoose.Schema({
  roleId: { type: String, trim: true, lowercase: true, default: '' },
  roleTitle: { type: String, trim: true, maxlength: 140, default: '' },
  skillReadinessScore: { type: Number, min: 0, max: 100, default: null },
  verifiedReadinessScore: { type: Number, min: 0, max: 100, default: null },
  portfolioReadinessScore: { type: Number, min: 0, max: 100, default: null },
  portfolioBand: { type: String, trim: true, maxlength: 60, default: '' },
  latestInterviewScore: { type: Number, min: 0, max: 100, default: null },
  capturedAt: { type: Date, required: true, default: Date.now },
}, { _id: false, strict: 'throw' });

const applicationOutcomeSchema = new mongoose.Schema({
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
  companyName: {
    type: String,
    trim: true,
    required: true,
    minlength: 1,
    maxlength: 120,
  },
  roleTitle: {
    type: String,
    trim: true,
    required: true,
    minlength: 1,
    maxlength: 120,
  },
  jobUrl: {
    type: String,
    trim: true,
    maxlength: 500,
    default: '',
  },
  location: {
    type: String,
    trim: true,
    maxlength: 120,
    default: '',
  },
  source: {
    type: String,
    trim: true,
    maxlength: 80,
    default: '',
  },
  salaryRange: {
    type: String,
    trim: true,
    maxlength: 80,
    default: '',
  },
  readinessAtApply: {
    type: Number,
    min: 0,
    max: 100,
    default: null,
  },
  status: {
    type: String,
    enum: APPLICATION_OUTCOME_STATUSES,
    required: true,
    default: 'applied',
  },
  statusHistory: {
    type: [statusHistoryEntrySchema],
    default: [],
  },
  resumeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Resume',
    default: null,
  },
  resumeVersionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ResumeVersion',
    default: null,
  },
  resumeVersionNumber: {
    type: Number,
    min: 1,
    default: null,
  },
  notes: {
    type: String,
    trim: true,
    maxlength: 2000,
    default: '',
  },
  appliedAt: {
    type: Date,
    required: true,
    default: Date.now,
  },
  readinessSnapshotAtLog: {
    type: readinessSnapshotAtLogSchema,
    required: true,
    default: () => ({ capturedAt: new Date() }),
  },
}, {
  collection: 'application_outcomes',
  timestamps: true,
  strict: 'throw',
  versionKey: 'recordVersion',
});

applicationOutcomeSchema.index({ ownerUserId: 1, clerkUserId: 1, updatedAt: -1 });
applicationOutcomeSchema.index({ ownerUserId: 1, clerkUserId: 1, status: 1, updatedAt: -1 });

export const ApplicationOutcome = mongoose.model('ApplicationOutcome', applicationOutcomeSchema);
