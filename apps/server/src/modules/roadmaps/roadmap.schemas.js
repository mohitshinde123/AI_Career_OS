import { z } from 'zod';

export const roadmapIdSchema = z.string().trim().regex(/^[a-f\d]{24}$/i);
export const roadmapNodeIdSchema = z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9_-]{2,79}$/);

const idempotencyKeySchema = z.string().trim().min(12).max(80).regex(/^[A-Za-z0-9._:-]+$/);

export const roadmapStartSchema = z.object({
  idempotencyKey: idempotencyKeySchema,
}).strict();

export const roadmapEvidenceSchema = z.object({
  idempotencyKey: idempotencyKeySchema,
  evidenceType: z.enum([
    'self_report',
    'artifact_reference',
    'learning_note',
    'artifact_link',
    'github_repo',
    'project_proof',
    'deployment_link',
  ]),
  title: z.string().trim().min(3).max(140).optional(),
  description: z.string().trim().min(12).max(1600),
  roleContribution: z.string().trim().max(800).optional(),
  referenceUrl: z.string().trim().url().max(1000).refine((value) => value.startsWith('https://'), 'Only HTTPS references are accepted.').optional(),
  githubRepoUrl: z.string().trim().url().max(1000).refine((value) => value.startsWith('https://github.com/'), 'Only public HTTPS GitHub repository URLs are accepted.').optional(),
  liveUrl: z.string().trim().url().max(1000).refine((value) => value.startsWith('https://'), 'Only HTTPS live URLs are accepted.').optional(),
}).strict().superRefine((value, ctx) => {
  if (value.evidenceType === 'artifact_reference' && !value.referenceUrl && !value.githubRepoUrl && !value.liveUrl) {
    ctx.addIssue({ code: 'custom', path: ['referenceUrl'], message: 'Artifact references require an HTTPS URL.' });
  }
  if ((value.evidenceType === 'github_repo' || value.evidenceType === 'project_proof') && !value.githubRepoUrl && !value.referenceUrl) {
    ctx.addIssue({ code: 'custom', path: ['githubRepoUrl'], message: 'Project proofs require a public GitHub repository URL.' });
  }
});

export const roadmapCompleteSchema = z.object({
  idempotencyKey: idempotencyKeySchema,
}).strict();
