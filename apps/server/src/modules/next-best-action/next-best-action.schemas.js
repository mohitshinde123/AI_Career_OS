import { z } from 'zod';

export const NEXT_BEST_ACTION_RECOMMENDATION_STATUSES = [
  'active',
  'completed',
  'dismissed',
  'expired',
];

export const nextBestActionQuerySchema = z.object({}).strict();

export const nextBestActionRefreshBodySchema = z.object({
  triggerSource: z.enum(['manual_refresh', 'dashboard', 'career_state']).optional(),
}).strict();

export const NEXT_BEST_ACTION_HISTORY_EVENT_TYPES = [
  'generated',
  'completed',
  'dismissed',
  'expired',
];

export const nextBestActionDismissBodySchema = z.object({
  actionId: z.string().trim().min(1, 'An actionId is required to dismiss a recommendation.').max(180),
}).strict();

export const nextBestActionHistoryQuerySchema = z.object({
  eventType: z.enum(NEXT_BEST_ACTION_HISTORY_EVENT_TYPES).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
}).strict();

