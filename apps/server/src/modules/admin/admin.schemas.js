import { z } from 'zod';
import { USER_ROLES } from '../../models/User.js';
import { EMPLOYER_VERIFICATION_STATUSES } from '../../models/EmployerOrganization.js';
import { JOB_APPROVAL_STATUSES } from '../../models/EmployerJobPosting.js';
import { AUDIT_EVENT_ACTIONS, AUDIT_TARGET_TYPES } from '../../models/AuditEvent.js';
import { COHORT_INVITE_CODE_REGEX } from '../profiles/profile.schemas.js';

const OBJECT_ID_REGEX = /^[a-f\d]{24}$/i;
const SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9])?$/;

const optionalHttpsUrl = z.preprocess(
  (value) => (value === undefined ? undefined : String(value || '').trim()),
  z
    .string()
    .max(260)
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
      { message: 'Enter a valid http:// or https:// website URL.' },
    )
    .optional(),
);

const optionalObjectId = z.preprocess(
  (value) => (value === '' || value === null || value === undefined ? undefined : String(value).trim()),
  z.string().regex(OBJECT_ID_REGEX, 'Invalid user ID.').optional(),
);

export const employerIdParamSchema = z.object({
  employerId: z.string().trim().regex(OBJECT_ID_REGEX, 'Invalid employer organization ID.'),
}).strict();

export const adminJobIdParamSchema = z.object({
  jobId: z.string().trim().regex(OBJECT_ID_REGEX, 'Invalid job posting ID.'),
}).strict();

export const adminUserIdParamSchema = z.object({
  userId: z.string().trim().regex(OBJECT_ID_REGEX, 'Invalid user ID.'),
}).strict();

export const createInstitutionOrgSchema = z.object({
  name: z.string().trim().min(2).max(140),
  slug: z.string().trim().toLowerCase().regex(SLUG_REGEX, 'Slug must be 3–60 lowercase letters, numbers, or hyphens.'),
  cohortCode: z.string().trim().toUpperCase().regex(COHORT_INVITE_CODE_REGEX, 'Cohort code must be 4–24 uppercase letters, numbers, or hyphens.'),
  domain: z.string().trim().toLowerCase().max(120).optional().default(''),
  city: z.string().trim().max(100).optional().default(''),
  adminUserId: optionalObjectId,
}).strict();

export const createEmployerOrgSchema = z.object({
  name: z.string().trim().min(2).max(140),
  slug: z.string().trim().toLowerCase().regex(SLUG_REGEX, 'Slug must be 3–60 lowercase letters, numbers, or hyphens.'),
  websiteUrl: optionalHttpsUrl.default(''),
  industry: z.string().trim().max(100).optional().default(''),
  companySize: z.string().trim().max(60).optional().default(''),
  adminUserId: optionalObjectId,
}).strict();

export const verifyEmployerSchema = z.object({
  verificationStatus: z.enum(EMPLOYER_VERIFICATION_STATUSES),
  verificationNotes: z.string().trim().max(600).optional().default(''),
}).strict();

export const moderateJobSchema = z.object({
  approvalStatus: z.enum(JOB_APPROVAL_STATUSES),
  moderationNotes: z.string().trim().max(600).optional().default(''),
}).strict();

export const updateUserRolesSchema = z.object({
  roles: z
    .array(z.enum(USER_ROLES))
    .min(1, 'Assign at least one role.')
    .max(5)
    .refine((items) => new Set(items).size === items.length, {
      message: 'Roles must not contain duplicates.',
    }),
}).strict();

export const auditLogQuerySchema = z.object({
  action: z.preprocess(
    (value) => (value === '' || value === 'all' ? undefined : value),
    z.enum(AUDIT_EVENT_ACTIONS).optional(),
  ),
  targetType: z.preprocess(
    (value) => (value === '' || value === 'all' ? undefined : value),
    z.enum(AUDIT_TARGET_TYPES).optional(),
  ),
  limit: z.preprocess(
    (value) => (value === undefined || value === '' ? 50 : Number(value)),
    z.number().int().min(1).max(100),
  ),
}).strict();
