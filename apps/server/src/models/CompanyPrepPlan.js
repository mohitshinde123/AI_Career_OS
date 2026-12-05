import mongoose from 'mongoose';
import {
  CAREER_TRACK_VALUES,
  EXPERIENCE_BAND_VALUES,
} from '../modules/companies/experience-band.js';

const { Schema } = mongoose;

const interviewRoundSchema = new Schema({
  roundNumber: { type: Number, required: true, min: 1, max: 10 },
  name: { type: String, required: true, trim: true, maxlength: 140 },
  focus: { type: String, required: true, trim: true, maxlength: 360 },
  tips: { type: String, required: true, trim: true, maxlength: 360 },
}, { _id: false, strict: 'throw' });

const skillGapFocusSchema = new Schema({
  skill: { type: String, required: true, trim: true, maxlength: 80 },
  priority: { type: String, enum: ['Must-Have', 'Good-to-Have'], required: true },
  status: { type: String, enum: ['Matched', 'Missing', 'Strengthen'], required: true },
  actionTip: { type: String, required: true, trim: true, maxlength: 360 },
}, { _id: false, strict: 'throw' });

const prepTaskSchema = new Schema({
  id: { type: String, required: true, trim: true, maxlength: 60 },
  title: { type: String, required: true, trim: true, maxlength: 220 },
  category: { type: String, required: true, trim: true, maxlength: 60 },
  resourceHint: { type: String, required: true, trim: true, maxlength: 220 },
  completed: { type: Boolean, required: true, default: false },
}, { _id: false, strict: 'throw' });

const weeklyPlanSchema = new Schema({
  weekNumber: { type: Number, required: true, min: 1, max: 12 },
  theme: { type: String, required: true, trim: true, maxlength: 140 },
  milestone: { type: String, required: true, trim: true, maxlength: 240 },
  tasks: { type: [prepTaskSchema], default: [] },
}, { _id: false, strict: 'throw' });

const companyPrepPlanSchema = new Schema({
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
  companySlug: {
    type: String,
    required: true,
    lowercase: true,
    trim: true,
    maxlength: 80,
  },
  companyName: {
    type: String,
    required: true,
    trim: true,
    maxlength: 140,
  },
  targetRole: {
    type: String,
    required: true,
    trim: true,
    maxlength: 160,
  },
  experienceBand: {
    type: String,
    enum: EXPERIENCE_BAND_VALUES,
    required: true,
  },
  careerTrack: {
    type: String,
    enum: CAREER_TRACK_VALUES,
    required: true,
  },
  durationWeeks: {
    type: Number,
    enum: [2, 4, 6],
    required: true,
    default: 4,
  },
  readinessScore: {
    type: Number,
    min: 0,
    max: 100,
    required: true,
    default: 50,
  },
  interviewRounds: {
    type: [interviewRoundSchema],
    default: [],
  },
  skillGapFocus: {
    type: [skillGapFocusSchema],
    default: [],
  },
  weeklyPlan: {
    type: [weeklyPlanSchema],
    default: [],
  },
  resumeTweaks: {
    type: [{ type: String, trim: true, maxlength: 360 }],
    default: [],
  },
  switcherOrFresherStrategy: {
    type: String,
    trim: true,
    maxlength: 800,
    default: '',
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

companyPrepPlanSchema.index({ ownerUserId: 1, companySlug: 1 }, { unique: true });
companyPrepPlanSchema.index({ ownerUserId: 1, clerkUserId: 1, companySlug: 1 });

export const CompanyPrepPlan = mongoose.model(
  'CompanyPrepPlan',
  companyPrepPlanSchema,
  'company_prep_plans',
);
