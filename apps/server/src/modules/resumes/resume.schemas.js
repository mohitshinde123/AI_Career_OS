import { z } from 'zod';
import {
  CreateResumeSchema,
  ResumeContentSchema,
  ResumeLayoutSchema,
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

// Uses the shared contract plus optional Zod-validated initial content/layout payloads.
// Unknown fields are rejected via .strict().
export const createResumeSchema = CreateResumeSchema.extend({
  content: ResumeContentSchema.optional(),
  layout: ResumeLayoutSchema.optional(),
}).strict();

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

export const archiveResumeSchema = z.object({
  expectedRecordVersion: z.number().int().min(0),
}).strict();

export const duplicateResumeSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
}).strict();