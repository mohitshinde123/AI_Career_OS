import mongoose from 'mongoose';
import { EXPERIENCE_BAND_VALUES } from '../modules/companies/experience-band.js';

export const COMPANY_SIZE_BUCKETS = Object.freeze([
  'Startup (1-200)',
  'Mid-size (201-1,000)',
  'Growth (1,001-10,000)',
  'Enterprise (10,000+)',
]);

const openRoleSchema = new mongoose.Schema({
  id: { type: String, required: true, trim: true },
  title: { type: String, required: true, trim: true, maxlength: 140 },
  department: { type: String, required: true, trim: true, maxlength: 100 },
  location: { type: String, required: true, trim: true, maxlength: 120 },
  workMode: { type: String, required: true, enum: ['Remote', 'Hybrid', 'On-site'] },
  experience: { type: String, required: true, trim: true, maxlength: 60 },
  experienceBand: { type: String, enum: EXPERIENCE_BAND_VALUES, default: '1-3' },
  fresherEligible: { type: Boolean, default: false },
  salaryRange: { type: String, required: true, trim: true, maxlength: 80 },
  postedAt: { type: String, required: true, trim: true, maxlength: 40 },
  applyUrl: { type: String, required: true, trim: true, maxlength: 500 },
}, { _id: false, strict: 'throw' });

const reviewSchema = new mongoose.Schema({
  id: { type: String, required: true, trim: true },
  authorUserId: { type: String, default: '', trim: true },
  authorName: { type: String, required: true, trim: true, maxlength: 80 },
  authorRole: { type: String, required: true, trim: true, maxlength: 80 },
  location: { type: String, default: '', trim: true, maxlength: 80 },
  rating: { type: Number, required: true, min: 1, max: 5 },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  pros: { type: String, required: true, trim: true, maxlength: 600 },
  cons: { type: String, required: true, trim: true, maxlength: 600 },
  createdAt: { type: Date, required: true, default: Date.now },
}, { _id: false, strict: 'throw' });

const salaryInsightSchema = new mongoose.Schema({
  id: { type: String, required: true, trim: true },
  role: { type: String, required: true, trim: true, maxlength: 120 },
  level: { type: String, required: true, trim: true, maxlength: 80 },
  minSalary: { type: Number, required: true, min: 0 },
  medianSalary: { type: Number, required: true, min: 0 },
  maxSalary: { type: Number, required: true, min: 0 },
  currency: { type: String, required: true, enum: ['USD', 'INR'], default: 'USD' },
}, { _id: false, strict: 'throw' });

const cultureRatingsSchema = new mongoose.Schema({
  workLifeBalance: { type: Number, required: true, min: 0, max: 5, default: 4.0 },
  compensation: { type: Number, required: true, min: 0, max: 5, default: 4.0 },
  careerGrowth: { type: Number, required: true, min: 0, max: 5, default: 4.0 },
  diversityInclusion: { type: Number, required: true, min: 0, max: 5, default: 4.0 },
  management: { type: Number, required: true, min: 0, max: 5, default: 4.0 },
}, { _id: false, strict: 'throw' });

const companySchema = new mongoose.Schema({
  slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  verified: { type: Boolean, required: true, default: true },
  industry: { type: String, required: true, trim: true, maxlength: 80 },
  tagline: { type: String, required: true, trim: true, maxlength: 240 },
  about: { type: String, required: true, trim: true, maxlength: 3000 },
  headquarters: { type: String, required: true, trim: true, maxlength: 140 },
  sizeLabel: { type: String, required: true, trim: true, maxlength: 60 },
  sizeBucket: { type: String, required: true, enum: COMPANY_SIZE_BUCKETS },
  foundedYear: { type: Number, required: true, min: 1800, max: 2030 },
  websiteUrl: { type: String, required: true, trim: true, maxlength: 300 },
  logoText: { type: String, required: true, trim: true, maxlength: 8 },
  logoAccent: { type: String, required: true, trim: true, default: '#547C35' },
  rating: { type: Number, required: true, min: 0, max: 5, default: 4.0 },
  reviewCount: { type: Number, required: true, min: 0, default: 0 },
  techStack: { type: [{ type: String, trim: true, maxlength: 50 }], default: [] },
  hiringExperienceBands: {
    type: [{ type: String, enum: EXPERIENCE_BAND_VALUES }],
    default: ['0-1', '1-3', '3-5'],
  },
  interviewStyle: { type: String, trim: true, maxlength: 260, default: '' },
  benefits: { type: [{ type: String, trim: true, maxlength: 140 }], default: [] },
  cultureRatings: { type: cultureRatingsSchema, required: true },
  openRoles: { type: [openRoleSchema], default: [] },
  reviews: { type: [reviewSchema], default: [] },
  salaryInsights: { type: [salaryInsightSchema], default: [] },
  followers: { type: [{ type: String, trim: true }], default: [] },
}, {
  timestamps: true,
  strict: 'throw',
  versionKey: 'recordVersion',
});

companySchema.index({ industry: 1, sizeBucket: 1 });
companySchema.index({ rating: -1, reviewCount: -1 });

export const Company = mongoose.model('Company', companySchema);
