import { z } from 'zod';
import { COMPANY_SIZE_BUCKETS } from '../../models/Company.js';
import {
  CAREER_TRACK_VALUES,
  EXPERIENCE_BAND_VALUES,
} from './experience-band.js';

export const COMPANY_SORT_VALUES = Object.freeze([
  'top_rated',
  'best_match',
  'most_roles',
  'most_reviewed',
  'name_asc',
]);

export const companyRecommendationsQuerySchema = z.object({
  resumeId: z.string().trim().max(100).optional().default('active'),
  limit: z.coerce.number().int().min(1).max(30).optional().default(6),
}).strict();

export const companySlugParamSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9-]+$/, 'Company slug must contain only lowercase letters, numbers, and hyphens.'),
}).strict();

export const prepTaskParamSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9-]+$/, 'Company slug must contain only lowercase letters, numbers, and hyphens.'),
  taskId: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid prep task identifier.'),
}).strict();

export const listCompaniesQuerySchema = z.object({
  search: z.string().trim().max(120).optional().default(''),
  industry: z.string().trim().max(80).optional().default(''),
  size: z
    .string()
    .trim()
    .max(60)
    .refine(
      (value) => value === '' || COMPANY_SIZE_BUCKETS.includes(value),
      { message: 'Unsupported company size bucket filter.' },
    )
    .optional()
    .default(''),
  experienceBand: z
    .string()
    .trim()
    .transform((value) => (value === 'all' ? '' : value))
    .refine(
      (value) => value === '' || EXPERIENCE_BAND_VALUES.includes(value),
      { message: 'Unsupported experience band filter.' },
    )
    .optional()
    .default(''),
  fresherOnly: z
    .union([z.boolean(), z.enum(['true', 'false', ''])])
    .optional()
    .default(false)
    .transform((value) => value === true || value === 'true'),
  sort: z
    .string()
    .trim()
    .transform((value) => (value === '' ? 'top_rated' : value))
    .refine(
      (value) => COMPANY_SORT_VALUES.includes(value),
      { message: 'Unsupported sort option.' },
    )
    .optional()
    .default('top_rated'),
  resumeId: z.string().trim().max(100).optional().default('active'),
}).strict();

export const createCompanyReviewSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  title: z.string().trim().min(3, 'Headline must be at least 3 characters.').max(120),
  authorRole: z.string().trim().min(2, 'Role title is required.').max(80),
  location: z.string().trim().max(80).optional().default(''),
  pros: z.string().trim().min(5, 'Share at least a brief note on pros.').max(600),
  cons: z.string().trim().min(5, 'Share at least a brief note on cons.').max(600),
}).strict();

export const generateCompanyPrepPlanSchema = z.object({
  targetRole: z.string().trim().min(2, 'Select or enter a target role.').max(160).optional(),
  experienceBand: z.enum(EXPERIENCE_BAND_VALUES).optional(),
  careerTrack: z.enum(CAREER_TRACK_VALUES).optional(),
  durationWeeks: z.coerce.number().int().refine((v) => [2, 4, 6].includes(v), {
    message: 'Duration must be 2, 4, or 6 weeks.',
  }).optional().default(4),
  resumeId: z.string().trim().max(100).optional().default('active'),
}).strict();

export const togglePrepTaskSchema = z.object({
  completed: z.boolean(),
}).strict();
