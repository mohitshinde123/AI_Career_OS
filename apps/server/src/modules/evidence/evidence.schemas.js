import { z } from 'zod';
import { EVIDENCE_SOURCE_FLOW_VALUES, EVIDENCE_TYPE_VALUES, VERIFICATION_TIER_VALUES } from '../../models/EvidenceItem.js';
import { parseGitHubRepoUrl, validatePublicHttpsUrl } from './url-safety.js';

const optionalHttpsUrl = z
  .string()
  .trim()
  .max(1000)
  .optional()
  .default('')
  .refine(
    (value) => !value || validatePublicHttpsUrl(value).ok,
    { message: 'Provide a valid public HTTPS URL.' },
  );

const optionalGitHubRepoUrl = z
  .string()
  .trim()
  .max(1000)
  .optional()
  .default('')
  .refine(
    (value) => !value || parseGitHubRepoUrl(value).ok,
    { message: 'Provide a valid public GitHub repository URL (https://github.com/owner/repo).' },
  );

export const fastTrackPreviewSchema = z.object({
  githubRepoUrl: z
    .string()
    .trim()
    .min(1, 'GitHub repository URL is required.')
    .max(1000)
    .refine((value) => parseGitHubRepoUrl(value).ok, {
      message: 'Provide a valid public GitHub repository URL (https://github.com/owner/repo).',
    }),
  liveUrl: optionalHttpsUrl,
}).strict();

export const createEvidenceSchema = z.object({
  evidenceType: z.enum(EVIDENCE_TYPE_VALUES),
  sourceFlow: z.enum(EVIDENCE_SOURCE_FLOW_VALUES).optional().default('evidence_ledger'),
  title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(140),
  description: z.string().trim().min(10, 'Description must be at least 10 characters.').max(2000),
  roleContribution: z.string().trim().max(800).optional().default(''),
  linkedNodeIds: z.array(z.string().trim().min(1).max(80)).max(12).optional().default([]),
  linkedSkillIds: z.array(z.string().trim().min(1).max(80)).max(20).optional().default([]),
  githubRepoUrl: optionalGitHubRepoUrl,
  liveUrl: optionalHttpsUrl,
  referenceUrl: optionalHttpsUrl,
  applyFastTrack: z.boolean().optional().default(false),
  idempotencyKey: z.string().trim().min(8).max(80).optional(),
}).strict().superRefine((data, ctx) => {
  if ((data.evidenceType === 'github_repo' || data.evidenceType === 'project_proof' || data.applyFastTrack) && !data.githubRepoUrl) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['githubRepoUrl'],
      message: 'A public GitHub repository URL is required for project or GitHub evidence.',
    });
  }
  if ((data.evidenceType === 'artifact_link' || data.evidenceType === 'deployment_link') && !data.referenceUrl && !data.liveUrl) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['referenceUrl'],
      message: 'Provide a public HTTPS link for artifact or deployment evidence.',
    });
  }
});

export const updateEvidenceSchema = z.object({
  title: z.string().trim().min(3).max(140).optional(),
  description: z.string().trim().min(10).max(2000).optional(),
  roleContribution: z.string().trim().max(800).optional(),
  githubRepoUrl: optionalGitHubRepoUrl.optional(),
  liveUrl: optionalHttpsUrl.optional(),
  referenceUrl: optionalHttpsUrl.optional(),
  linkedSkillIds: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
}).strict().refine((data) => Object.keys(data).length > 0, {
  message: 'Provide at least one field to update.',
});

export const listEvidenceQuerySchema = z.object({
  tier: z.enum([...VERIFICATION_TIER_VALUES, 'all']).optional().default('all'),
  status: z.enum(['active', 'archived', 'all']).optional().default('active'),
  verificationStatus: z.enum(['passed', 'needs_attention', 'inconclusive', 'pending', 'failed', 'all']).optional().default('all'),
  type: z.enum([...EVIDENCE_TYPE_VALUES, 'all']).optional().default('all'),
  nodeId: z.string().trim().max(80).optional().default(''),
  skillId: z.string().trim().max(80).optional().default(''),
  view: z.enum(['ledger', 'timeline']).optional().default('ledger'),
});

export const evidenceIdParamSchema = z.object({
  evidenceId: z.string().trim().regex(/^[a-fA-F0-9]{24}$/, 'Invalid evidenceId.'),
});
