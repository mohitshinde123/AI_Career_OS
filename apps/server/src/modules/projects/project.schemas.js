import { z } from 'zod';

const OBJECT_ID_SCHEMA = z
  .string()
  .trim()
  .regex(/^[a-f\d]{24}$/i, 'Invalid object identifier.');

const RECORD_VERSION_SCHEMA = z
  .number()
  .int()
  .min(0, 'Expected recordVersion must be a non-negative integer.');

const HTTPS_URL_SCHEMA = z
  .string()
  .trim()
  .max(1000)
  .url('Enter a valid URL.')
  .refine((val) => {
    try {
      const parsed = new URL(val);
      return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
    } catch {
      return false;
    }
  }, 'Only HTTPS URLs without embedded credentials are accepted.');

const OPTIONAL_HTTPS_URL_SCHEMA = z
  .union([HTTPS_URL_SCHEMA, z.literal(''), z.null()])
  .transform((val) => (val === '' || val === undefined ? null : val))
  .optional();

const DATE_YM_SCHEMA = z
  .string()
  .trim()
  .max(7)
  .regex(/^(?:|(?:19|20)\d{2}(?:-(?:0[1-9]|1[0-2]))?)$/, 'Use YYYY or YYYY-MM format.');

const SLUG_SCHEMA = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(180)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must use lowercase letters, numbers, and hyphens.');

const SKILL_ID_SCHEMA = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(100)
  .regex(/^[a-z0-9][a-z0-9_-]*$/);

const ROLE_ID_SCHEMA = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9][a-z0-9-]{0,99}$/);

const ROADMAP_NODE_ID_SCHEMA = z
  .string()
  .trim()
  .toUpperCase()
  .min(3)
  .max(80)
  .regex(/^[A-Z0-9][A-Z0-9_-]{2,79}$/);

export const linkedRoadmapNodeSchema = z.object({
  roadmapId: OBJECT_ID_SCHEMA,
  roadmapVersionId: OBJECT_ID_SCHEMA,
  nodeId: ROADMAP_NODE_ID_SCHEMA,
}).strict();

const LINKED_ROADMAP_NODES_SCHEMA = z
  .array(linkedRoadmapNodeSchema)
  .max(25)
  .superRefine((items, ctx) => {
    const seen = new Set();
    items.forEach((item, index) => {
      const key = `${item.roadmapId.toLowerCase()}:${item.roadmapVersionId.toLowerCase()}:${item.nodeId}`;
      if (seen.has(key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [index],
          message: 'Duplicate roadmap node association is not allowed.',
        });
      }
      seen.add(key);
    });
  });

export const projectIdSchema = OBJECT_ID_SCHEMA;

export const projectStatusSchema = z.enum(['draft', 'published', 'archived']);

export const projectVisibilitySchema = z.enum(['private', 'workspace', 'portfolio']);

export const projectListQuerySchema = z.object({
  status: z.enum(['draft', 'published', 'archived', 'all']).default('all'),
  visibility: projectVisibilitySchema.optional(),
  roadmapId: OBJECT_ID_SCHEMA.optional(),
  roadmapVersionId: OBJECT_ID_SCHEMA.optional(),
  roadmapNodeId: ROADMAP_NODE_ID_SCHEMA.optional(),
  skillId: SKILL_ID_SCHEMA.optional(),
  roleId: ROLE_ID_SCHEMA.optional(),
  q: z.string().trim().max(120).optional().default(''),
}).strict();

export const createProjectSchema = z.object({
  title: z.string().trim().min(2).max(160),
  slug: SLUG_SCHEMA.optional(),
  tagline: z.string().trim().max(240).optional().default(''),
  description: z.string().trim().min(10).max(3000),
  problemStatement: z.string().trim().max(1500).optional().default(''),
  architectureNotes: z.string().trim().max(2000).optional().default(''),
  roleInProject: z.string().trim().max(120).optional().default(''),
  contributions: z.array(z.string().trim().min(1).max(500)).max(20).optional().default([]),
  techStack: z.array(z.string().trim().min(1).max(60)).max(30).optional().default([]),
  canonicalSkillIds: z.array(SKILL_ID_SCHEMA).max(30).optional().default([]),
  targetRoleIds: z.array(ROLE_ID_SCHEMA).max(15).optional().default([]),
  repoUrl: OPTIONAL_HTTPS_URL_SCHEMA,
  liveUrl: OPTIONAL_HTTPS_URL_SCHEMA,
  demoVideoUrl: OPTIONAL_HTTPS_URL_SCHEMA,
  docUrl: OPTIONAL_HTTPS_URL_SCHEMA,
  linkedRoadmapNodes: LINKED_ROADMAP_NODES_SCHEMA.optional().default([]),
  startDate: DATE_YM_SCHEMA.optional().default(''),
  endDate: DATE_YM_SCHEMA.optional().default(''),
  isOngoing: z.boolean().optional().default(false),
  visibility: projectVisibilitySchema.optional().default('private'),
}).strict();

export const updateProjectSchema = z.object({
  expectedRecordVersion: RECORD_VERSION_SCHEMA,
  title: z.string().trim().min(2).max(160).optional(),
  slug: SLUG_SCHEMA.optional(),
  tagline: z.string().trim().max(240).optional(),
  description: z.string().trim().min(10).max(3000).optional(),
  problemStatement: z.string().trim().max(1500).optional(),
  architectureNotes: z.string().trim().max(2000).optional(),
  roleInProject: z.string().trim().max(120).optional(),
  contributions: z.array(z.string().trim().min(1).max(500)).max(20).optional(),
  techStack: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  canonicalSkillIds: z.array(SKILL_ID_SCHEMA).max(30).optional(),
  targetRoleIds: z.array(ROLE_ID_SCHEMA).max(15).optional(),
  repoUrl: OPTIONAL_HTTPS_URL_SCHEMA,
  liveUrl: OPTIONAL_HTTPS_URL_SCHEMA,
  demoVideoUrl: OPTIONAL_HTTPS_URL_SCHEMA,
  docUrl: OPTIONAL_HTTPS_URL_SCHEMA,
  linkedRoadmapNodes: LINKED_ROADMAP_NODES_SCHEMA.optional(),
  startDate: DATE_YM_SCHEMA.optional(),
  endDate: DATE_YM_SCHEMA.optional(),
  isOngoing: z.boolean().optional(),
  visibility: projectVisibilitySchema.optional(),
}).strict().refine(
  (payload) => Object.keys(payload).some((key) => key !== 'expectedRecordVersion'),
  { message: 'At least one field must be provided for update.' },
);

export const transitionProjectStatusSchema = z.object({
  expectedRecordVersion: RECORD_VERSION_SCHEMA,
  status: projectStatusSchema,
}).strict();