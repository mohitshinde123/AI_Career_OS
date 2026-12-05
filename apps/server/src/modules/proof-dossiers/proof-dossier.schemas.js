import { z } from 'zod';
import { isSafeExternalUrl, parseSafeGitHubRepoUrl } from '../../lib/ssrf.js';
import {
  DOSSIER_STATUSES,
  DOSSIER_WORK_MODES,
  FOUNDER_INQUIRY_ACTION_TYPES,
} from '../../models/ProofDossier.js';
import { JOB_APPLICATION_STATUSES } from '../../models/VerifiedJobApplication.js';

const OBJECT_ID_REGEX = /^[a-f\d]{24}$/i;
const HANDLE_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;

const safeOptionalUrl = z.preprocess(
  (value) => (value === undefined || value === null ? '' : String(value).trim()),
  z
    .string()
    .max(500)
    .refine((value) => !value || isSafeExternalUrl(value), {
      message: 'Provide a valid public http:// or https:// URL (private/internal URLs are blocked).',
    }),
);

const safeGitHubRepoUrl = z
  .string()
  .trim()
  .min(1, 'GitHub repository URL is required.')
  .max(500)
  .refine((value) => parseSafeGitHubRepoUrl(value).ok, {
    message: 'Provide a valid public GitHub repository URL (https://github.com/owner/repo).',
  });

const optionalNumberInRange = (min, max) =>
  z.preprocess(
    (value) => {
      if (value === undefined || value === null || value === '') return null;
      const num = Number(value);
      return Number.isNaN(num) ? value : num;
    },
    z.union([z.null(), z.number().min(min).max(max)]),
  );

export const dossierHandleParamSchema = z.object({
  handle: z
    .string()
    .trim()
    .toLowerCase()
    .regex(HANDLE_REGEX, 'Handle must be 3–40 lowercase letters, numbers, or hyphens.'),
}).strict();

export const verifyRepoSchema = z.object({
  repoUrl: safeGitHubRepoUrl,
  liveDemoUrl: safeOptionalUrl.optional().default(''),
}).strict();

export const repoReceiptInputSchema = z.object({
  repoUrl: safeGitHubRepoUrl,
  owner: z.string().trim().min(1).max(80).optional().default(''),
  repoName: z.string().trim().min(1).max(120).optional().default(''),
  title: z.string().trim().max(140).optional().default(''),
  summary: z.string().trim().max(600).optional().default(''),
  architectureHighlight: z.string().trim().max(600).optional().default(''),
  liveDemoUrl: safeOptionalUrl.optional().default(''),
  liveDemoStatus: optionalNumberInRange(0, 599).optional().default(null),
  primaryLanguage: z.string().trim().max(60).optional().default(''),
  languages: z.array(z.string().trim().min(1).max(40)).max(12).optional().default([]),
  stars: z.preprocess((v) => (v === undefined || v === '' ? 0 : Number(v)), z.number().int().min(0).max(10_000_000)).optional().default(0),
  forks: z.preprocess((v) => (v === undefined || v === '' ? 0 : Number(v)), z.number().int().min(0).max(10_000_000)).optional().default(0),
  defaultBranch: z.string().trim().max(80).optional().default('main'),
  lastPushedAt: z.union([z.null(), z.string().datetime(), z.date()]).optional().default(null),
  hasReadme: z.boolean().optional().default(false),
  hasTests: z.boolean().optional().default(false),
  recentCommitCount: z.preprocess((v) => (v === undefined || v === '' ? 0 : Number(v)), z.number().int().min(0).max(1000)).optional().default(0),
  verifiedAt: z.union([z.null(), z.string().datetime(), z.date()]).optional().default(null),
  verificationMode: z.enum(['github_live', 'url_verified', 'unverified']).optional().default('url_verified'),
}).strict();

export const defenseQaInputSchema = z.object({
  questionId: z.string().trim().min(1).max(60),
  category: z.string().trim().max(60).optional().default('architecture'),
  question: z.string().trim().min(10, 'Defense question must be at least 10 characters.').max(300),
  answer: z.string().trim().min(20, 'Defense answer must be at least 20 characters.').max(2000),
}).strict();

export const commercialProfileInputSchema = z.object({
  expectedCtcLpa: optionalNumberInRange(0, 500).optional().default(null),
  minCtcLpa: optionalNumberInRange(0, 500).optional().default(null),
  currency: z.string().trim().toUpperCase().max(8).optional().default('INR'),
  noticePeriodDays: z.preprocess(
    (v) => (v === undefined || v === null || v === '' ? 30 : Number(v)),
    z.number().int().min(0).max(365),
  ).optional().default(30),
  location: z.string().trim().max(120).optional().default(''),
  preferredWorkModes: z.array(z.enum(DOSSIER_WORK_MODES)).min(1).max(3).optional().default(['remote', 'hybrid']),
  openToRelocation: z.boolean().optional().default(false),
}).strict();

export const upsertProofDossierSchema = z.object({
  handle: z
    .string()
    .trim()
    .toLowerCase()
    .regex(HANDLE_REGEX, 'Handle must be 3–40 lowercase letters, numbers, or hyphens (e.g. aarav-builds).'),
  displayName: z.string().trim().min(2, 'Display name must be at least 2 characters.').max(100),
  headline: z.string().trim().min(6, 'Headline must be at least 6 characters.').max(180),
  targetRole: z.string().trim().min(2, 'Target role is required.').max(120),
  summary: z.string().trim().max(1200).optional().default(''),
  email: z.preprocess(
    (v) => (v === undefined || v === null ? '' : String(v).trim().toLowerCase()),
    z.string().max(254).refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
      message: 'Enter a valid email address or leave blank.',
    }),
  ).optional().default(''),
  githubUrl: safeOptionalUrl.optional().default(''),
  linkedinUrl: safeOptionalUrl.optional().default(''),
  portfolioUrl: safeOptionalUrl.optional().default(''),
  verifiedSkills: z.array(z.string().trim().min(1).max(60)).max(24).optional().default([]),
  repoReceipts: z.array(repoReceiptInputSchema).min(1, 'Attach at least 1 verified GitHub repository receipt.').max(5),
  commercialProfile: commercialProfileInputSchema.optional().default({}),
  defenseQAs: z.array(defenseQaInputSchema).length(3, 'Complete all 3 engineering defense Q&As before publishing.'),
  status: z.enum(DOSSIER_STATUSES).optional().default('published'),
}).strict();

export const founderInquirySchema = z.object({
  actionType: z.enum(FOUNDER_INQUIRY_ACTION_TYPES).optional().default('interview'),
  founderName: z.string().trim().min(2, 'Your name is required.').max(100),
  companyName: z.string().trim().min(2, 'Company or startup name is required.').max(120),
  founderEmail: z.string().trim().toLowerCase().email('Enter a valid work email address.').max(254),
  roleTitle: z.string().trim().max(140).optional().default(''),
  message: z.string().trim().min(12, 'Include a brief note about the role or conversation (at least 12 characters).').max(1200),
}).strict();

export const verifiedJobIdParamSchema = z.object({
  jobId: z.string().trim().regex(OBJECT_ID_REGEX, 'Invalid verified job ID.'),
}).strict();

export const applyWithProofBodySchema = z.object({
  coverNote: z.string().trim().max(1200).optional().default(''),
}).strict();

export const applicationIdParamSchema = z.object({
  applicationId: z.string().trim().regex(OBJECT_ID_REGEX, 'Invalid application ID.'),
}).strict();

export const updateApplicationStatusSchema = z.object({
  status: z.enum(JOB_APPLICATION_STATUSES).optional(),
  reviewerNotes: z.string().trim().max(1200).optional(),
}).strict().refine((data) => Object.keys(data).length > 0, {
  message: 'Provide status or reviewerNotes to update.',
});
