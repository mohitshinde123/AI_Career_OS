import { z } from 'zod';
import {
  CreateResumeSchema,
  RenameResumeSchema,
  UpdateResumeDraftSchema,
  UpdateResumeTargetRoleSchema,
  ProfileRefreshSchema,
  RoadmapImportOptionsQuerySchema,
  RoadmapImportSchema,
  CreateResumeVersionSchema,
  RestoreResumeVersionSchema,
} from '@talentbridge/contracts/resume';

export const resumeIdSchema = z
  .string()
  .regex(/^[a-f\d]{24}$/i);

export const resumeVersionIdSchema = z
  .string()
  .regex(/^[a-f\d]{24}$/i);

export const resumeListQuerySchema = z.object({
  status: z.enum(['active', 'archived', 'all']).default('active'),
}).strict();

// Uses the shared contract:
// - title is optional
// - templateId accepts all RESUME_TEMPLATE_IDS and defaults to classic-ats
// - targetRole is optional
// - unknown fields are rejected
export const createResumeSchema = CreateResumeSchema;

export const renameResumeSchema = RenameResumeSchema;

// Draft updates use the shared contract's complete content, template and
// layout definitions. Keep both names available for existing imports.
export const updateResumeSchema = UpdateResumeDraftSchema;
export const updateResumeDraftSchema = updateResumeSchema;

export const updateResumeTargetRoleSchema =
  UpdateResumeTargetRoleSchema;

export const profileRefreshSchema =
  ProfileRefreshSchema;

export const roadmapImportOptionsQuerySchema =
  RoadmapImportOptionsQuerySchema;

export const roadmapImportSchema =
  RoadmapImportSchema;

export const createResumeVersionSchema =
  CreateResumeVersionSchema;

export const restoreResumeVersionSchema =
  RestoreResumeVersionSchema;