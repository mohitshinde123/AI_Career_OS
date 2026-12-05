import mongoose from 'mongoose';

export const DOSSIER_STATUSES = Object.freeze(['draft', 'published']);
export const DOSSIER_WORK_MODES = Object.freeze(['remote', 'hybrid', 'onsite']);
export const FOUNDER_INQUIRY_ACTION_TYPES = Object.freeze(['fast_track', 'clarify', 'interview']);

const repoReceiptSchema = new mongoose.Schema({
  repoUrl: { type: String, trim: true, required: true, maxlength: 500 },
  owner: { type: String, trim: true, required: true, maxlength: 80 },
  repoName: { type: String, trim: true, required: true, maxlength: 120 },
  title: { type: String, trim: true, maxlength: 140, default: '' },
  summary: { type: String, trim: true, maxlength: 600, default: '' },
  architectureHighlight: { type: String, trim: true, maxlength: 600, default: '' },
  liveDemoUrl: { type: String, trim: true, maxlength: 500, default: '' },
  liveDemoStatus: { type: Number, min: 0, max: 599, default: null },
  primaryLanguage: { type: String, trim: true, maxlength: 60, default: '' },
  languages: { type: [{ type: String, trim: true, maxlength: 40 }], default: [] },
  stars: { type: Number, min: 0, default: 0 },
  forks: { type: Number, min: 0, default: 0 },
  defaultBranch: { type: String, trim: true, maxlength: 80, default: 'main' },
  lastPushedAt: { type: Date, default: null },
  hasReadme: { type: Boolean, default: false },
  hasTests: { type: Boolean, default: false },
  recentCommitCount: { type: Number, min: 0, default: 0 },
  verifiedAt: { type: Date, default: null },
  verificationMode: {
    type: String,
    enum: ['github_live', 'url_verified', 'unverified'],
    default: 'unverified',
  },
}, { _id: false });

const commercialProfileSchema = new mongoose.Schema({
  expectedCtcLpa: { type: Number, min: 0, max: 500, default: null },
  minCtcLpa: { type: Number, min: 0, max: 500, default: null },
  currency: { type: String, trim: true, uppercase: true, maxlength: 8, default: 'INR' },
  noticePeriodDays: { type: Number, min: 0, max: 365, default: 30 },
  location: { type: String, trim: true, maxlength: 120, default: '' },
  preferredWorkModes: {
    type: [{ type: String, enum: DOSSIER_WORK_MODES }],
    default: ['remote', 'hybrid'],
  },
  openToRelocation: { type: Boolean, default: false },
}, { _id: false });

const defenseQaSchema = new mongoose.Schema({
  questionId: { type: String, trim: true, required: true, maxlength: 60 },
  category: { type: String, trim: true, maxlength: 60, default: 'architecture' },
  question: { type: String, trim: true, required: true, minlength: 10, maxlength: 300 },
  answer: { type: String, trim: true, required: true, minlength: 20, maxlength: 2000 },
}, { _id: false });

const founderInquirySchema = new mongoose.Schema({
  actionType: {
    type: String,
    enum: FOUNDER_INQUIRY_ACTION_TYPES,
    default: 'interview',
  },
  founderName: { type: String, trim: true, required: true, maxlength: 100 },
  companyName: { type: String, trim: true, required: true, maxlength: 120 },
  founderEmail: { type: String, trim: true, lowercase: true, required: true, maxlength: 254 },
  roleTitle: { type: String, trim: true, maxlength: 140, default: '' },
  message: { type: String, trim: true, required: true, maxlength: 1200 },
  createdAt: { type: Date, default: Date.now },
}, { _id: true });

const proofDossierSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    immutable: true,
    index: true,
  },
  ownerUserId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    immutable: true,
    unique: true,
  },
  clerkUserId: {
    type: String,
    required: true,
    trim: true,
    immutable: true,
    index: true,
  },
  handle: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    unique: true,
    minlength: 3,
    maxlength: 40,
    match: /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/,
  },
  displayName: { type: String, trim: true, required: true, minlength: 2, maxlength: 100 },
  headline: { type: String, trim: true, required: true, minlength: 6, maxlength: 180 },
  targetRole: { type: String, trim: true, required: true, minlength: 2, maxlength: 120 },
  summary: { type: String, trim: true, maxlength: 1200, default: '' },
  // Security Invariant: Private email is NEVER selected by default and NEVER exposed in toPublicDossier.
  email: {
    type: String,
    trim: true,
    lowercase: true,
    maxlength: 254,
    default: '',
    select: false,
  },
  githubUrl: { type: String, trim: true, maxlength: 500, default: '' },
  linkedinUrl: { type: String, trim: true, maxlength: 500, default: '' },
  portfolioUrl: { type: String, trim: true, maxlength: 500, default: '' },
  verifiedSkills: {
    type: [{ type: String, trim: true, maxlength: 60 }],
    default: [],
  },
  repoReceipts: {
    type: [repoReceiptSchema],
    default: [],
  },
  commercialProfile: {
    type: commercialProfileSchema,
    default: () => ({}),
  },
  defenseQAs: {
    type: [defenseQaSchema],
    default: [],
  },
  // Private founder outreach log — excluded by default so public visitors cannot enumerate inquiries.
  founderInquiries: {
    type: [founderInquirySchema],
    default: [],
    select: false,
  },
  status: {
    type: String,
    enum: DOSSIER_STATUSES,
    required: true,
    default: 'published',
  },
  publishedAt: { type: Date, default: null },
}, {
  collection: 'proof_dossiers',
  timestamps: true,
  strict: 'throw',
  versionKey: 'recordVersion',
});

proofDossierSchema.index({ handle: 1, status: 1 });
proofDossierSchema.index({ ownerUserId: 1, clerkUserId: 1 }, { unique: true });

export const ProofDossier = mongoose.model('ProofDossier', proofDossierSchema);
