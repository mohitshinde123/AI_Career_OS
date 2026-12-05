import mongoose from 'mongoose';
import {
  CURRENT_STATUS_VALUES, EDUCATION_VALUES, EXPERIENCE_VALUES,
  CAREER_GOAL_VALUES, WORK_PREFERENCE_VALUES,
} from '@talentbridge/contracts';
import {
  CAREER_TRACK_VALUES,
  EXPERIENCE_BAND_VALUES,
} from '../modules/companies/experience-band.js';

const CONSENT_TYPE_VALUES = [
  'profile_personalization',
  'ai_processing',
  'college_share',
  'employer_share',
];

const CONSENT_SOURCE_VALUES = [
  'onboarding',
  'profile_update',
  'system_migration',
];

const consentAuditEntrySchema = new mongoose.Schema({
  consentType: { type: String, enum: CONSENT_TYPE_VALUES, required: true },
  previousValue: { type: Boolean, default: null },
  newValue: { type: Boolean, required: true },
  source: { type: String, enum: CONSENT_SOURCE_VALUES, required: true, default: 'profile_update' },
  recordedAt: { type: Date, required: true, default: Date.now },
}, { _id: false, strict: 'throw' });

const granularConsentsSchema = new mongoose.Schema({
  aiProcessing: { type: Boolean, required: true, default: false },
  collegeShare: { type: Boolean, required: true, default: false },
  employerShare: { type: Boolean, required: true, default: false },
}, { _id: false, strict: 'throw' });

const careerProfileSchema = new mongoose.Schema({
  ownerUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  clerkUserId: { type: String, required: true },
  preferredName: { type: String, trim: true, maxlength: 80, default: '' },
  avatarUrl: { type: String, trim: true, maxlength: 310000, default: '' },
  currentStatus: { type: String, enum: CURRENT_STATUS_VALUES },
  highestEducation: { type: String, enum: EDUCATION_VALUES },
  experienceLevel: { type: String, enum: EXPERIENCE_VALUES },
  experienceBand: { type: String, enum: EXPERIENCE_BAND_VALUES, default: undefined },
  careerTrack: { type: String, enum: CAREER_TRACK_VALUES, default: undefined },
  yearsOfExperience: { type: Number, min: 0, max: 50, default: 0 },
  location: { type: String, trim: true, maxlength: 120, default: '' },
  targetInterest: { type: String, trim: true, maxlength: 300, default: '' },
  constraints: { type: String, trim: true, maxlength: 1000, default: '' },
  weeklyAvailabilityHours: { type: Number, min: 0, max: 168 },
  careerPreferences: { type: String, trim: true, maxlength: 500, default: '' },
  mainGoal: { type: String, enum: CAREER_GOAL_VALUES, default: undefined },
  targetRole: { type: String, trim: true, maxlength: 120, default: '' },
  selectedIndustryId: { type: String, trim: true, lowercase: true, default: '' },
  selectedRoleId: { type: String, trim: true, lowercase: true, default: '' },
  selectedRolePathVersionId: { type: mongoose.Schema.Types.ObjectId, ref: 'RolePathVersion', default: null },
  targetTimeline: { type: String, trim: true, maxlength: 80, default: '' },
  workPreferences: { type: [{ type: String, enum: WORK_PREFERENCE_VALUES }], default: [] },
  strengths: { type: [{ type: String, trim: true, maxlength: 60 }], default: [] },
  strengthsNotes: { type: String, trim: true, maxlength: 800, default: '' },
  githubUsername: { type: String, trim: true, maxlength: 39, default: '' },
  handle: {
    type: String,
    trim: true,
    lowercase: true,
    minlength: 3,
    maxlength: 30,
    default: undefined,
  },
  isPublicProfileEnabled: { type: Boolean, required: true, default: false },
  publicProfileHeadline: { type: String, trim: true, maxlength: 160, default: '' },
  cohortInviteCode: { type: String, trim: true, uppercase: true, maxlength: 24, default: '' },
  onboardingStep: { type: Number, min: 1, max: 4, default: 1 },
  profilePersonalizationConsent: { type: Boolean, required: true, default: false },
  granularConsents: {
    type: granularConsentsSchema,
    default: () => ({
      aiProcessing: false,
      collegeShare: false,
      employerShare: false,
    }),
  },
  consentAuditLog: {
    type: [consentAuditEntrySchema],
    default: [],
  },
  onboardingCompletedAt: { type: Date, default: null },
}, {
  timestamps: true,
  strict: 'throw',
  versionKey: 'recordVersion',
});

careerProfileSchema.index({ ownerUserId: 1 }, { unique: true });
careerProfileSchema.index({ clerkUserId: 1 }, { unique: true });
careerProfileSchema.index({ handle: 1 }, { unique: true, sparse: true });
careerProfileSchema.index({ cohortInviteCode: 1, 'granularConsents.collegeShare': 1 });
careerProfileSchema.index({ isPublicProfileEnabled: 1, 'granularConsents.employerShare': 1 });

export const CareerProfile = mongoose.model('CareerProfile', careerProfileSchema);