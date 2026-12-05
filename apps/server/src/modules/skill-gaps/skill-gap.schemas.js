import { z } from 'zod';

export const SKILL_GAP_PRIORITY_VALUES = ['critical', 'high', 'medium', 'low'];
export const SKILL_GAP_STATUS_VALUES = ['missing', 'claimed_unverified', 'in_progress'];

export const skillGapQuerySchema = z.object({
  priority: z.enum(SKILL_GAP_PRIORITY_VALUES).optional(),
  status: z.enum(SKILL_GAP_STATUS_VALUES).optional(),
}).strict();

export const skillGapRefreshBodySchema = z.object({
  triggerSource: z.enum(['manual_refresh', 'dashboard', 'career_state']).optional(),
}).strict();
