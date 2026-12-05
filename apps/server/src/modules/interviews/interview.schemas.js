import { z } from 'zod';
import {
  INTERVIEW_DIFFICULTY_LEVELS,
  INTERVIEW_SESSION_STATUSES,
  INTERVIEW_SESSION_TYPES,
} from '../../models/InterviewSession.js';

const OBJECT_ID_REGEX = /^[a-f0-9]{24}$/i;
const NODE_ID_REGEX = /^[A-Z0-9_-]{2,40}$/i;

export const sessionIdParamSchema = z.object({
  sessionId: z.string().trim().regex(OBJECT_ID_REGEX, 'Invalid interview session identifier.'),
}).strict();

export const createInterviewSessionSchema = z.object({
  sessionType: z.enum(INTERVIEW_SESSION_TYPES).default('technical'),
  difficulty: z.enum(INTERVIEW_DIFFICULTY_LEVELS).default('intermediate'),
  interviewStyle: z.enum(['coaching', 'strict_bar_raiser']).optional().default('coaching'),
  totalTurns: z.coerce.number().int().min(3).max(6).default(4),
  targetEvidenceItemId: z.string().trim().regex(OBJECT_ID_REGEX, 'Invalid evidence item ID.').optional(),
  focusNodeId: z.string().trim().regex(NODE_ID_REGEX, 'Invalid roadmap node ID.').optional(),
  focusTopic: z.string().trim().max(240, 'Focus topic must be 240 characters or fewer.').optional(),
  idempotencyKey: z.string().trim().min(4).max(80).optional(),
}).strict();

export const submitTurnAnswerSchema = z.object({
  turnIndex: z.coerce.number().int().min(0).max(10),
  answerText: z.string().trim().min(1, 'Please enter an answer before submitting.').max(8000, 'Answer must be 8,000 characters or fewer.'),
  elapsedSeconds: z.coerce.number().int().min(0).max(7200).optional().default(0),
}).strict();

export const listInterviewSessionsQuerySchema = z.object({
  status: z.enum([...INTERVIEW_SESSION_STATUSES, 'all']).optional().default('all'),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
}).strict();

export const completeInterviewSessionSchema = z.object({
  confirmEarlyCompletion: z.boolean().optional().default(false),
}).strict();
