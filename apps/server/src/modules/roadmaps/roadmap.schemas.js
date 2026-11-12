import { z } from 'zod';

export const roadmapIdSchema = z.string().trim().regex(/^[a-f\d]{24}$/i);
export const roadmapNodeIdSchema = z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9_-]{2,79}$/);

const idempotencyKeySchema = z.string().trim().min(12).max(80).regex(/^[A-Za-z0-9._:-]+$/);

export const roadmapStartSchema = z.object({
  idempotencyKey: idempotencyKeySchema,
}).strict();

export const roadmapEvidenceSchema = z.object({
  idempotencyKey: idempotencyKeySchema,
  evidenceType: z.enum(['self_report', 'artifact_reference']),
  description: z.string().trim().min(12).max(1600),
  referenceUrl: z.string().trim().url().max(1000).refine((value) => value.startsWith('https://'), 'Only HTTPS references are accepted.').optional(),
}).strict().superRefine((value, ctx) => {
  if (value.evidenceType === 'artifact_reference' && !value.referenceUrl) {
    ctx.addIssue({ code: 'custom', path: ['referenceUrl'], message: 'Artifact references require an HTTPS URL.' });
  }
});

export const roadmapCompleteSchema = z.object({
  idempotencyKey: idempotencyKeySchema,
}).strict();
