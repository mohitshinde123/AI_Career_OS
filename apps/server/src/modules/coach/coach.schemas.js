import { z } from 'zod';
import { COACH_MEMORY_CATEGORIES } from '../../models/CoachMemoryEntry.js';

const OBJECT_ID_REGEX = /^[a-f\d]{24}$/i;

export const memoryIdParamSchema = z.object({
  memoryId: z.string().trim().regex(OBJECT_ID_REGEX, 'Invalid coach memory ID.'),
}).strict();

export const createCoachMemorySchema = z.object({
  category: z.enum(COACH_MEMORY_CATEGORIES).optional().default('note'),
  title: z.string().trim().min(2, 'Enter a concise title (at least 2 characters).').max(120),
  content: z.string().trim().min(3, 'Enter memory details (at least 3 characters).').max(1000),
}).strict();

export const updateCoachMemorySchema = z.object({
  category: z.enum(COACH_MEMORY_CATEGORIES).optional(),
  title: z.string().trim().min(2).max(120).optional(),
  content: z.string().trim().min(3).max(1000).optional(),
  isExcluded: z.boolean().optional(),
}).strict().refine((data) => Object.keys(data).length > 0, {
  message: 'Provide at least one memory field to update.',
});

export const listCoachMessagesQuerySchema = z.object({
  limit: z.preprocess(
    (value) => (value === undefined || value === '' ? 40 : Number(value)),
    z.number().int().min(1).max(100),
  ),
}).strict();

export const askCoachSchema = z.object({
  message: z.string().trim().min(2, 'Ask a question of at least 2 characters.').max(2000),
  chatHistory: z.array(
    z.object({
      role: z.enum(['user', 'coach']),
      content: z.string().trim().min(1).max(2000),
    }).strict(),
  ).max(10).optional(),
}).strict();
