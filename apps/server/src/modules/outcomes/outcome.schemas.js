import { z } from 'zod';
import { APPLICATION_OUTCOME_STATUSES } from '../../models/ApplicationOutcome.js';

const OBJECT_ID_REGEX = /^[a-f\d]{24}$/i;

const optionalJobUrl = z.preprocess(
  (value) => (value === undefined ? undefined : String(value || '').trim()),
  z
    .string()
    .max(500)
    .refine(
      (value) => {
        if (!value) return true;
        try {
          const parsed = new URL(value);
          return parsed.protocol === 'https:' || parsed.protocol === 'http:';
        } catch {
          return false;
        }
      },
      { message: 'Enter a valid http:// or https:// job posting URL.' },
    )
    .optional(),
);

const optionalObjectIdOrNull = z.preprocess(
  (value) => {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;
    return String(value).trim();
  },
  z
    .union([
      z.null(),
      z.string().regex(OBJECT_ID_REGEX, 'Invalid resume version ID.'),
    ])
    .optional(),
);

const optionalAppliedAt = z.preprocess(
  (value) => {
    if (value === undefined || value === null || value === '') return undefined;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? value : parsed;
  },
  z.date().optional(),
);

export const outcomeIdParamSchema = z.object({
  outcomeId: z.string().trim().regex(OBJECT_ID_REGEX, 'Invalid application outcome ID.'),
}).strict();

export const listOutcomesQuerySchema = z.object({
  status: z.preprocess(
    (value) => (value === '' || value === 'all' ? undefined : value),
    z.enum(APPLICATION_OUTCOME_STATUSES).optional(),
  ),
}).strict();

export const createOutcomeSchema = z.object({
  companyName: z.string().trim().min(1, 'Company name is required.').max(120),
  roleTitle: z.string().trim().min(1, 'Role title is required.').max(120),
  jobUrl: optionalJobUrl.default(''),
  location: z.string().trim().max(120).optional().default(''),
  source: z.string().trim().max(80).optional().default(''),
  salaryRange: z.string().trim().max(80).optional().default(''),
  readinessAtApply: z.number().min(0).max(100).nullable().optional(),
  status: z.enum(APPLICATION_OUTCOME_STATUSES).optional().default('applied'),
  statusNote: z.string().trim().max(400).optional().default(''),
  resumeVersionId: optionalObjectIdOrNull,
  notes: z.string().trim().max(2000).optional().default(''),
  appliedAt: optionalAppliedAt,
}).strict();

export const updateOutcomeSchema = z.object({
  companyName: z.string().trim().min(1).max(120).optional(),
  roleTitle: z.string().trim().min(1).max(120).optional(),
  jobUrl: optionalJobUrl,
  location: z.string().trim().max(120).optional(),
  source: z.string().trim().max(80).optional(),
  salaryRange: z.string().trim().max(80).optional(),
  readinessAtApply: z.number().min(0).max(100).nullable().optional(),
  status: z.enum(APPLICATION_OUTCOME_STATUSES).optional(),
  statusNote: z.string().trim().max(400).optional(),
  resumeVersionId: optionalObjectIdOrNull,
  notes: z.string().trim().max(2000).optional(),
  appliedAt: optionalAppliedAt,
}).strict().refine((data) => Object.keys(data).length > 0, {
  message: 'Provide at least one field to update.',
});
