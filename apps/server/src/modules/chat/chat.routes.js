import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { requireAuth } from '../../middleware/require-auth.js';
import { createDistributedRateLimitStore } from '../../lib/distributed-store.js';
import {
  AI_BUSY_ERROR_MESSAGE,
  clearChatHistory,
  getChatState,
  sendChatMessage,
} from './chat.service.js';

export const chatSendRateLimiter = rateLimit({
  windowMs: 60_000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  store: createDistributedRateLimitStore({ prefix: 'career-guide-chat', windowMs: 60_000 }),
  keyGenerator: (req) => {
    const userId = req.talentBridgeUser?._id;
    return userId ? `user:${String(userId)}` : 'anonymous-chat';
  },
  handler: (_req, res) =>
    res.status(429).json({
      error: 'Too many messages sent in a short time. Please wait a moment and try again.',
    }),
});

function handleFlatChatError(res, error) {
  const statusCode = Number(error?.statusCode);
  if (Number.isInteger(statusCode) && statusCode >= 400 && statusCode < 600) {
    return res.status(statusCode).json({
      error: error.message || AI_BUSY_ERROR_MESSAGE,
    });
  }
  return res.status(500).json({
    error: AI_BUSY_ERROR_MESSAGE,
  });
}

/**
 * Dedicated `/api/chat` Express router returning the flat JSON contract:
 * - GET    /api/chat -> { messages, contextSummary, quickReplies, actionLinks }
 * - POST   /api/chat -> { userMessage, assistantMessage, quickReplies, actionLinks, contextSummary }
 * - DELETE /api/chat -> { cleared: true, deletedCount }
 */
export const chatRouter = express.Router();

chatRouter.get('/', requireAuth, async (req, res) => {
  try {
    const result = await getChatState(req.talentBridgeUser);
    return res.json(result);
  } catch (error) {
    return handleFlatChatError(res, error);
  }
});

chatRouter.post('/', requireAuth, chatSendRateLimiter, async (req, res) => {
  try {
    const result = await sendChatMessage(req.talentBridgeUser, req.body);
    return res.status(201).json(result);
  } catch (error) {
    return handleFlatChatError(res, error);
  }
});

chatRouter.delete('/', requireAuth, async (req, res) => {
  try {
    const result = await clearChatHistory(req.talentBridgeUser);
    return res.json(result);
  } catch (error) {
    return handleFlatChatError(res, error);
  }
});
