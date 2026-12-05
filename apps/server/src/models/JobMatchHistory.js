import mongoose from 'mongoose';

const { Schema } = mongoose;

const jobMatchHistorySchema = new Schema({
  ownerUserId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    immutable: true,
  },
  clerkUserId: {
    type: String,
    required: true,
    immutable: true,
  },
  mode: {
    type: String,
    enum: ['jd_paste', 'verified_opportunity'],
    required: true,
    default: 'jd_paste',
  },
  resumeId: {
    type: Schema.Types.ObjectId,
    ref: 'Resume',
    default: null,
  },
  resumeTitle: {
    type: String,
    trim: true,
    maxlength: 140,
    default: 'Career Profile',
  },
  targetRoleTitle: {
    type: String,
    trim: true,
    maxlength: 160,
    default: '',
  },
  jobTitle: {
    type: String,
    trim: true,
    maxlength: 160,
    default: 'Target Role',
  },
  companyName: {
    type: String,
    trim: true,
    maxlength: 160,
    default: '',
  },
  jobDescriptionSnippet: {
    type: String,
    trim: true,
    maxlength: 1200,
    default: '',
  },
  overallMatchScore: {
    type: Number,
    required: true,
    min: 0,
    max: 100,
  },
  readinessLevel: {
    type: String,
    enum: ['Ready to Apply', 'Strong with Minor Tweaks', 'Upskill First'],
    required: true,
  },
  breakdown: {
    skillsMatch: { type: Number, required: true, min: 0, max: 100 },
    experienceMatch: { type: Number, required: true, min: 0, max: 100 },
    projectDomainMatch: { type: Number, required: true, min: 0, max: 100 },
  },
  matchedSkills: {
    type: [String],
    default: [],
  },
  missingSkills: {
    mustHave: { type: [String], default: [] },
    niceToHave: { type: [String], default: [] },
  },
  whyYouFit: {
    type: [String],
    default: [],
  },
  tailoringTips: {
    type: [String],
    default: [],
  },
  experienceBand: {
    type: String,
    enum: ['0-1', '1-3', '3-5', '5+'],
    default: '0-1',
  },
  careerTrack: {
    type: String,
    enum: ['fresher', 'switcher'],
    default: 'fresher',
  },
  experienceFit: {
    label: { type: String, trim: true, maxlength: 80, default: 'Perfect Experience Fit' },
    status: { type: String, enum: ['perfect', 'stretch', 'overqualified'], default: 'perfect' },
    score: { type: Number, min: 0, max: 100, default: 100 },
    candidateBand: { type: String, enum: ['0-1', '1-3', '3-5', '5+'], default: '0-1' },
    roleBand: { type: String, enum: ['0-1', '1-3', '3-5', '5+'], default: '1-3' },
  },
  resumeStyleFeedback: {
    track: { type: String, enum: ['fresher', 'switcher'], default: 'fresher' },
    trackLabel: { type: String, trim: true, maxlength: 80, default: 'Fresher / First Job' },
    band: { type: String, enum: ['0-1', '1-3', '3-5', '5+'], default: '0-1' },
    summary: { type: String, trim: true, maxlength: 360, default: '' },
    strengths: { type: [String], default: [] },
    adjustments: { type: [String], default: [] },
  },
  analysisProvider: {
    type: String,
    enum: ['gemini', 'deterministic_fallback'],
    default: 'deterministic_fallback',
  },
}, {
  timestamps: true,
  strict: 'throw',
});

jobMatchHistorySchema.index({ ownerUserId: 1, clerkUserId: 1, createdAt: -1 });

export const JobMatchHistory = mongoose.model(
  'JobMatchHistory',
  jobMatchHistorySchema,
  'job_match_histories',
);
