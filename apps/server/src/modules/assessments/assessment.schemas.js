import { z } from 'zod';

const objectIdRegex = /^[a-f\d]{24}$/i;

export const attemptIdParamSchema = z.object({
  attemptId: z.string().trim().regex(objectIdRegex, 'Invalid assessment attempt ID.'),
}).strict();

export const createAttemptSchema = z.object({
  attemptType: z.enum(['skill_self_check', 'project_explanation']),
  targetNodeId: z.string().trim().max(80).optional().default('').transform((v) => v.toUpperCase()),
  targetSkillId: z.string().trim().max(80).optional().default('').transform((v) => v.toLowerCase()),
  targetEvidenceItemId: z.string().trim().regex(objectIdRegex, 'Invalid evidence item ID.').optional(),
  questionCount: z.coerce.number().int().min(3).max(12).optional(),
  retryItemIds: z.array(z.string().trim().min(1).max(80)).max(12).optional(),
  idempotencyKey: z.string().trim().min(4).max(100).optional(),
}).strict().superRefine((data, ctx) => {
  if (data.attemptType === 'skill_self_check' && !data.targetNodeId && !data.targetSkillId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['targetNodeId'],
      message: 'Provide a roadmap node or skill to start a Skill Self-Check.',
    });
  }
  if (data.attemptType === 'project_explanation' && !data.targetEvidenceItemId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['targetEvidenceItemId'],
      message: 'Provide a verified GitHub evidence item ID to start a Project-Explanation Check.',
    });
  }
});

const responseEntrySchema = z.object({
  itemId: z.string().trim().min(1).max(80),
  selectedOptionId: z.string().trim().max(40).optional().default(''),
  answerText: z.string().trim().max(2500).optional().default(''),
}).strict();

export const submitAttemptSchema = z.object({
  responses: z.array(responseEntrySchema).min(1, 'Submit at least one response.').max(15),
}).strict();

export const listAttemptsQuerySchema = z.object({
  attemptType: z.enum(['all', 'skill_self_check', 'project_explanation']).optional().default('all'),
  status: z.enum(['all', 'in_progress', 'graded']).optional().default('all'),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
}).strict();
