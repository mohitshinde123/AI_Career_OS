import { z } from 'zod';
import {
  JOB_EMPLOYMENT_TYPES,
  JOB_WORK_MODES,
} from '../../models/EmployerJobPosting.js';
import { SHORTLIST_STAGES } from '../../models/EmployerShortlist.js';
import { INTERVIEW_SCHEDULE_STATUSES } from '../../models/InterviewSchedule.js';
import { isSafeExternalUrl } from '../../lib/ssrf.js';

const OBJECT_ID_REGEX = /^[a-f\d]{24}$/i;

const optionalHttpsUrl = z.preprocess(
  (value) => (value === undefined ? undefined : String(value || '').trim()),
  z
    .string()
    .max(500)
    .refine(
      (value) => {
        if (!value) return true;
        return isSafeExternalUrl(value);
      },
      { message: 'Enter a valid public http:// or https:// URL (private or localhost hosts are blocked).' },
    )
    .optional(),
);

const optionalObjectIdOrNull = z.preprocess(
  (value) => {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;
    return String(value).trim();
  },
  z.union([z.null(), z.string().regex(OBJECT_ID_REGEX, 'Invalid ID format.')]).optional(),
);

export const employerCandidateQuerySchema = z.object({
  role: z.string().trim().max(80).optional().default(''),
  skill: z.string().trim().max(60).optional().default(''),
  minScore: z.preprocess(
    (value) => (value === undefined || value === '' ? 0 : Number(value)),
    z.number().int().min(0).max(100),
  ),
  limit: z.preprocess(
    (value) => (value === undefined || value === '' ? 30 : Number(value)),
    z.number().int().min(1).max(60),
  ),
}).strict();

const optionalNumberOrNull = (min, max) =>
  z.preprocess(
    (value) => {
      if (value === undefined || value === null || value === '') return null;
      const num = Number(value);
      return Number.isNaN(num) ? value : num;
    },
    z.union([z.null(), z.number().min(min).max(max)]).optional().default(null),
  );

export const createJobPostingSchema = z.object({
  title: z.string().trim().min(3, 'Job title must be at least 3 characters.').max(140),
  roleId: z.string().trim().toLowerCase().max(80).optional().default(''),
  location: z.string().trim().max(120).optional().default(''),
  workMode: z.enum(JOB_WORK_MODES).optional().default('hybrid'),
  employmentType: z.enum(JOB_EMPLOYMENT_TYPES).optional().default('full_time'),
  description: z.string().trim().min(10, 'Provide a clear role description (at least 10 characters).').max(3000),
  requiredSkills: z.array(z.string().trim().min(1).max(60)).max(20).optional().default([]),
  minReadinessScore: z.preprocess(
    (value) => (value === undefined || value === '' ? 60 : Number(value)),
    z.number().int().min(0).max(100),
  ),
  compensationRange: z.string().trim().max(100).optional().default(''),
  minCtcLpa: optionalNumberOrNull(0, 500),
  maxCtcLpa: optionalNumberOrNull(0, 500),
  maxNoticePeriodDays: optionalNumberOrNull(0, 365),
  proofRequired: z.boolean().optional().default(false),
  applicationUrl: optionalHttpsUrl.default(''),
}).strict();

export const shortlistIdParamSchema = z.object({
  shortlistId: z.string().trim().regex(OBJECT_ID_REGEX, 'Invalid shortlist ID.'),
}).strict();

export const createShortlistSchema = z.object({
  candidateHandle: z.string().trim().toLowerCase().min(3).max(30),
  jobPostingId: optionalObjectIdOrNull,
  dossierId: optionalObjectIdOrNull,
  notes: z.string().trim().max(1200).optional().default(''),
}).strict();

export const updateShortlistSchema = z.object({
  stage: z.enum(SHORTLIST_STAGES).optional(),
  notes: z.string().trim().max(1200).optional(),
}).strict().refine((data) => Object.keys(data).length > 0, {
  message: 'Provide stage or notes to update.',
});

export const scheduleIdParamSchema = z.object({
  scheduleId: z.string().trim().regex(OBJECT_ID_REGEX, 'Invalid interview schedule ID.'),
}).strict();

export const createInterviewScheduleSchema = z.object({
  shortlistId: optionalObjectIdOrNull,
  candidateHandle: z.string().trim().toLowerCase().min(3).max(30).optional(),
  jobPostingId: optionalObjectIdOrNull,
  title: z.string().trim().min(3, 'Interview title is required.').max(140),
  scheduledFor: z.preprocess(
    (value) => (value instanceof Date ? value : new Date(value)),
    z.date(),
  ),
  durationMinutes: z.preprocess(
    (value) => (value === undefined || value === '' ? 45 : Number(value)),
    z.number().int().min(15).max(180),
  ),
  meetingLink: optionalHttpsUrl.default(''),
  notes: z.string().trim().max(1200).optional().default(''),
}).strict().refine((data) => Boolean(data.shortlistId || data.candidateHandle), {
  message: 'Provide either shortlistId or candidateHandle to schedule an interview.',
});

export const updateInterviewScheduleSchema = z.object({
  status: z.enum(INTERVIEW_SCHEDULE_STATUSES).optional(),
  scheduledFor: z.preprocess(
    (value) => (value === undefined ? undefined : (value instanceof Date ? value : new Date(value))),
    z.date().optional(),
  ),
  durationMinutes: z.preprocess(
    (value) => (value === undefined || value === '' ? undefined : Number(value)),
    z.number().int().min(15).max(180).optional(),
  ),
  meetingLink: optionalHttpsUrl,
  notes: z.string().trim().max(1200).optional(),
}).strict().refine((data) => Object.keys(data).length > 0, {
  message: 'Provide at least one schedule field to update.',
});

export const verifiedJobsQuerySchema = z.object({
  roleId: z.string().trim().toLowerCase().max(80).optional().default(''),
  workMode: z.preprocess(
    (value) => (value === '' || value === 'all' ? undefined : value),
    z.enum(JOB_WORK_MODES).optional(),
  ),
  employmentType: z.preprocess(
    (value) => (value === '' || value === 'all' ? undefined : value),
    z.enum(JOB_EMPLOYMENT_TYPES).optional(),
  ),
  search: z.string().trim().max(80).optional().default(''),
}).strict();

export const employerApplicationsQuerySchema = z.object({
  jobId: z.preprocess(
    (value) => (value === undefined || value === null ? '' : String(value).trim()),
    z.union([z.literal(''), z.string().regex(OBJECT_ID_REGEX, 'Invalid job ID format.')]),
  ).optional().default(''),
}).strict();
