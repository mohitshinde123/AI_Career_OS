import { z } from 'zod';

export const publicHandleParamSchema = z.object({
  handle: z.string().trim().min(1).max(60),
}).strict();
