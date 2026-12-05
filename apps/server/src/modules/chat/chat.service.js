import { env } from '../../config/env.js';
import { ChatMessage } from '../../models/ChatMessage.js';
import { CareerProfile } from '../../models/CareerProfile.js';
import { CareerGoal } from '../../models/CareerGoal.js';
import { SkillGapSnapshot } from '../../models/SkillGapSnapshot.js';
import { Roadmap } from '../../models/Roadmap.js';
import { RoadmapNodeProgress } from '../../models/RoadmapNodeProgress.js';
import { RoleRoadmapNode } from '../../models/RoleRoadmapNode.js';
import { EvidenceItem } from '../../models/EvidenceItem.js';
import { InterviewEvaluation } from '../../models/InterviewEvaluation.js';
import { ApplicationOutcome } from '../../models/ApplicationOutcome.js';
import { CoachMemoryEntry } from '../../models/CoachMemoryEntry.js';
import {
  GEMINI_MODEL_CANDIDATES,
  buildGeminiModelRequest,
  isGroqAuthCooldownActive,
  markGroqAuthFailed,
  normalizeEnvSecret,
} from '../resumes/resume-gemini.service.js';
import { buildCareerGuideSystemPrompt } from '../../utils/careerGuidePrompt.js';
import {
  STARTER_PROMPTS,
  buildContextualChips,
} from '../../utils/careerGuideChips.js';

const MAX_MESSAGE_LENGTH = 2000;
const HISTORY_TURN_LIMIT = 12;
const FETCH_HISTORY_LIMIT = 100;
const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';
const DEFAULT_GROQ_MODEL = 'llama-3.3-70b-versatile';
const GROQ_TIMEOUT_MS = 25_000;
const GEMINI_TIMEOUT_MS = 45_000;

export const AI_BUSY_ERROR_MESSAGE =
  'AI Career Guide is temporarily busy. Please try again.';

let cachedGeminiClient = null;

function createChatError(statusCode, code, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

function serializeChatMessage(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id || doc.id || ''),
    role: doc.role === 'ASSISTANT' ? 'ASSISTANT' : 'USER',
    content: String(doc.content || ''),
    createdAt: doc.createdAt instanceof Date
      ? doc.createdAt.toISOString()
      : (doc.createdAt || new Date().toISOString()),
  };
}

function humanizeSlug(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  return raw
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

/**
 * Pure SDK role mappers:
 * DB strictly stores 'USER' | 'ASSISTANT'.
 * - @google/genai expects 'user' | 'model'
 * - Groq / OpenAI-compatible expects 'user' | 'assistant'
 */
export function mapHistoryForGemini(history = []) {
  return (Array.isArray(history) ? history : [])
    .filter((item) => item && typeof item.content === 'string' && item.content.trim())
    .map((item) => ({
      role: item.role === 'ASSISTANT' ? 'model' : 'user',
      parts: [{ text: item.content.trim() }],
    }));
}

export function mapHistoryForOpenAICompatible(systemPrompt, history = []) {
  const mapped = (Array.isArray(history) ? history : [])
    .filter((item) => item && typeof item.content === 'string' && item.content.trim())
    .map((item) => ({
      role: item.role === 'ASSISTANT' ? 'assistant' : 'user',
      content: item.content.trim(),
    }));
  return [
    { role: 'system', content: String(systemPrompt || '') },
    ...mapped,
  ];
}

export function validateChatInput(body = {}) {
  const raw = body?.content !== undefined ? body.content : body?.message;
  if (typeof raw !== 'string') {
    throw createChatError(400, 'EMPTY_MESSAGE', 'Please enter a message.');
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    throw createChatError(400, 'EMPTY_MESSAGE', 'Please enter a message.');
  }
  if (trimmed.length > MAX_MESSAGE_LENGTH) {
    throw createChatError(
      400,
      'MESSAGE_TOO_LONG',
      `Message cannot exceed ${MAX_MESSAGE_LENGTH} characters.`,
    );
  }
  return trimmed;
}

async function safeQuery(promiseFactory, fallback) {
  try {
    const query = promiseFactory();
    const result = typeof query?.lean === 'function' ? await query.lean() : await query;
    return result ?? fallback;
  } catch {
    return fallback;
  }
}

export async function loadLiveCareerGuideContext(user, options = {}) {
  const models = {
    CareerProfile,
    CareerGoal,
    SkillGapSnapshot,
    Roadmap,
    RoadmapNodeProgress,
    RoleRoadmapNode,
    EvidenceItem,
    InterviewEvaluation,
    ApplicationOutcome,
    CoachMemoryEntry,
    ...(options.models || {}),
  };

  const scope = {
    ownerUserId: user._id,
    clerkUserId: user.clerkUserId,
  };

  const [
    profile,
    activeGoal,
    gapSnapshot,
    activeRoadmap,
    evidenceItems,
    recentInterviewDocs,
    outcomeDocs,
    memoryDocs,
  ] = await Promise.all([
    safeQuery(() => models.CareerProfile.findOne(scope), null),
    safeQuery(
      () => models.CareerGoal.findOne({ ...scope, status: 'active' }).sort({ updatedAt: -1 }),
      null,
    ),
    safeQuery(
      () => models.SkillGapSnapshot.findOne(scope).sort({ computedAt: -1 }),
      null,
    ),
    safeQuery(
      () => models.Roadmap.findOne({ ...scope, status: 'active' }).sort({ updatedAt: -1 }),
      null,
    ),
    safeQuery(
      () => models.EvidenceItem.find({ ...scope, status: 'active' }).sort({ submittedAt: -1 }).limit(12),
      [],
    ),
    safeQuery(
      () => models.InterviewEvaluation.find(scope).sort({ evaluatedAt: -1 }).limit(3),
      [],
    ),
    safeQuery(
      () => models.ApplicationOutcome.find(scope).select('status'),
      [],
    ),
    safeQuery(
      () => models.CoachMemoryEntry.find({ ...scope, isExcluded: false }).sort({ updatedAt: -1 }).limit(6),
      [],
    ),
  ]);

  let completedNodes = 0;
  let totalNodes = 0;
  const activeTasks = [];
  const nextUnlockedTasks = [];

  if (activeRoadmap?.activeRoadmapVersionId) {
    const [progressDocs, nodeDefs] = await Promise.all([
      safeQuery(
        () => models.RoadmapNodeProgress.find({
          ...scope,
          roadmapVersionId: activeRoadmap.activeRoadmapVersionId,
        }),
        [],
      ),
      activeRoadmap.definitionId
        ? safeQuery(
            () => models.RoleRoadmapNode.find({
              definitionId: activeRoadmap.definitionId,
              graphVersion: activeRoadmap.graphVersion,
            }).select('nodeId title'),
            [],
          )
        : Promise.resolve([]),
    ]);

    const titleByNodeId = new Map(
      (Array.isArray(nodeDefs) ? nodeDefs : []).map((n) => [String(n.nodeId || ''), String(n.title || n.nodeId || '')]),
    );

    const safeProgress = Array.isArray(progressDocs) ? progressDocs : [];
    totalNodes = safeProgress.length;
    for (const node of safeProgress) {
      const label = titleByNodeId.get(String(node.nodeId || '')) || String(node.nodeId || '');
      if (node.state === 'completed' || node.state === 'verified') {
        completedNodes += 1;
      } else if (node.state === 'in_progress' && label) {
        activeTasks.push(label);
      } else if (node.state === 'unlocked' && label) {
        nextUnlockedTasks.push(label);
      }
    }
  }

  const targetRole =
    gapSnapshot?.roleTitle
    || profile?.targetRole
    || humanizeSlug(activeGoal?.roleId)
    || humanizeSlug(profile?.selectedRoleId)
    || '';

  const readinessScore = Number.isFinite(Number(gapSnapshot?.summary?.readinessScore))
    ? Math.round(Number(gapSnapshot.summary.readinessScore))
    : null;
  const verifiedReadinessScore = Number.isFinite(Number(gapSnapshot?.summary?.verifiedReadinessScore))
    ? Math.round(Number(gapSnapshot.summary.verifiedReadinessScore))
    : null;

  const verifiedSkills = Array.isArray(gapSnapshot?.evidencedSkills)
    ? gapSnapshot.evidencedSkills
        .map((item) => item?.skillName)
        .filter(Boolean)
        .slice(0, 12)
    : [];

  const claimedSkills = [
    ...(Array.isArray(gapSnapshot?.claimedSkills?.matched)
      ? gapSnapshot.claimedSkills.matched.map((item) => item?.skillName)
      : []),
    ...(Array.isArray(profile?.strengths) ? profile.strengths : []),
  ]
    .filter(Boolean)
    .filter((skill, idx, arr) => arr.indexOf(skill) === idx)
    .slice(0, 12);

  const topGaps = Array.isArray(gapSnapshot?.gaps)
    ? gapSnapshot.gaps.slice(0, 8).map((gap) => ({
        skillName: gap.skillName,
        priority: gap.priority || 'medium',
        status: gap.status || 'missing',
        impactPoints: Number.isFinite(Number(gap?.readinessImpact?.percentagePoints))
          ? Number(gap.readinessImpact.percentagePoints)
          : null,
      }))
    : [];

  const totalGapCount = Number.isFinite(Number(gapSnapshot?.summary?.totalGapCount))
    ? Number(gapSnapshot.summary.totalGapCount)
    : topGaps.length;

  const safeEvidence = Array.isArray(evidenceItems) ? evidenceItems : [];
  const verifiedProofsCount = safeEvidence.filter((item) => {
    const tier = item?.verification?.tier;
    const status = item?.verification?.status;
    return tier === 'system_verified' || tier === 'externally_validated' || status === 'passed';
  }).length;

  const proofs = safeEvidence.slice(0, 6).map((item) => ({
    title: item.title,
    evidenceType: item.evidenceType,
    tier: item?.verification?.tier || 'self_reported',
  }));

  const recentInterviews = (Array.isArray(recentInterviewDocs) ? recentInterviewDocs : []).map((ev) => ({
    overallScore: ev.overallScore,
    readinessBand: ev.readinessBand,
    improvementAreas: Array.isArray(ev.improvementAreas) ? ev.improvementAreas.slice(0, 3) : [],
  }));

  const safeOutcomes = Array.isArray(outcomeDocs) ? outcomeDocs : [];
  const inactiveStatuses = new Set(['rejected', 'withdrawn']);
  const activeApplicationsCount = safeOutcomes.filter(
    (item) => !inactiveStatuses.has(String(item?.status || '')),
  ).length;

  const memories = (Array.isArray(memoryDocs) ? memoryDocs : []).map((mem) => ({
    title: mem.title,
    content: mem.content,
    category: mem.category,
  }));

  const userName =
    profile?.preferredName
    || [user.firstName, user.lastName].filter(Boolean).join(' ').trim()
    || 'Learner';

  const userContext = {
    userName,
    currentStatus: profile?.currentStatus || '',
    experienceLevel: profile?.experienceLevel || '',
    targetRole,
    targetTimeline: activeGoal?.targetTimeline || profile?.targetTimeline || '',
    weeklyAvailabilityHours: Number.isFinite(Number(profile?.weeklyAvailabilityHours))
      ? Number(profile.weeklyAvailabilityHours)
      : null,
    readinessScore,
    verifiedReadinessScore,
    verifiedSkills,
    claimedSkills,
    topGaps,
    totalGapCount,
    roadmap: {
      completedNodes,
      totalNodes,
      activeTasks: activeTasks.slice(0, 4),
      nextUnlockedTasks: nextUnlockedTasks.slice(0, 4),
    },
    verifiedProofsCount,
    totalProofsCount: safeEvidence.length,
    proofs,
    recentInterviews,
    activeApplicationsCount,
    totalApplicationsCount: safeOutcomes.length,
    memories,
  };

  const contextSummary = {
    targetRole: targetRole || 'No target role yet',
    readinessScore,
    skillGapCount: totalGapCount,
    verifiedProofsCount,
    roadmapCompletedNodes: completedNodes,
    roadmapTotalNodes: totalNodes,
    latestInterviewScore: recentInterviews[0]?.overallScore ?? null,
    activeMemoryCount: memories.length,
  };

  return { userContext, contextSummary };
}

async function getGeminiChatClient(apiKey) {
  if (cachedGeminiClient?.apiKey === apiKey) {
    return cachedGeminiClient.promise;
  }

  const promise = import('@google/genai').then(({ GoogleGenAI }) => {
    if (typeof GoogleGenAI !== 'function') {
      throw new Error('GoogleGenAI constructor is unavailable.');
    }
    return new GoogleGenAI({
      apiKey,
      httpOptions: {
        timeout: GEMINI_TIMEOUT_MS,
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  });

  cachedGeminiClient = { apiKey, promise };
  try {
    return await promise;
  } catch (error) {
    if (cachedGeminiClient?.promise === promise) cachedGeminiClient = null;
    throw error;
  }
}

async function callGroqChat({ apiKey, systemPrompt, history }) {
  const model =
    String(env.GROQ_MODEL || process.env.GROQ_MODEL || DEFAULT_GROQ_MODEL).trim()
    || DEFAULT_GROQ_MODEL;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), GROQ_TIMEOUT_MS);

  try {
    const response = await fetch(GROQ_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages: mapHistoryForOpenAICompatible(systemPrompt, history),
        temperature: 0.4,
        max_tokens: 1200,
      }),
      signal: controller.signal,
    });

    const text = await response.text();
    let body = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        markGroqAuthFailed(apiKey);
      }
      const err = new Error(body?.error?.message || `Groq HTTP ${response.status}`);
      err.status = response.status;
      throw err;
    }

    const reply = String(body?.choices?.[0]?.message?.content || '').trim();
    if (!reply) {
      throw new Error('Groq returned an empty reply.');
    }
    return reply;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function callGeminiChat({ apiKey, systemPrompt, history }) {
  const client = await getGeminiChatClient(apiKey);
  const contents = mapHistoryForGemini(history);
  let lastError = null;

  for (const model of GEMINI_MODEL_CANDIDATES) {
    try {
      const request = buildGeminiModelRequest(
        {
          contents,
          config: {
            systemInstruction: systemPrompt,
          },
        },
        model,
      );
      const response = await client.models.generateContent(request);
      const reply = String(response?.text || '').trim();
      if (reply) {
        return reply;
      }
      lastError = new Error(`Gemini model ${model} returned an empty response.`);
    } catch (error) {
      lastError = error;
      const status = Number(error?.status ?? error?.statusCode ?? 0);
      if (status === 401 || status === 403) {
        break;
      }
    }
  }

  throw lastError || new Error('All Gemini models failed to respond.');
}

export async function generateCareerGuideReply({ systemPrompt, history }) {
  const groqApiKey = normalizeEnvSecret(process.env.GROQ_API_KEY || env.GROQ_API_KEY || '');
  const geminiApiKey = normalizeEnvSecret(process.env.GEMINI_API_KEY || env.GEMINI_API_KEY || '');

  const errors = [];

  if (groqApiKey && !(geminiApiKey && isGroqAuthCooldownActive(groqApiKey))) {
    try {
      return await callGroqChat({ apiKey: groqApiKey, systemPrompt, history });
    } catch (error) {
      errors.push(`Groq: ${error?.message || 'failed'}`);
    }
  }

  if (geminiApiKey) {
    try {
      return await callGeminiChat({ apiKey: geminiApiKey, systemPrompt, history });
    } catch (error) {
      errors.push(`Gemini: ${error?.message || 'failed'}`);
    }
  }

  if (errors.length > 0) {
    console.error('[CareerGuideChat] AI provider call failed:', errors.join(' | '));
  } else {
    console.error('[CareerGuideChat] No AI provider API key is configured.');
  }

  throw createChatError(502, 'AI_PROVIDER_BUSY', AI_BUSY_ERROR_MESSAGE);
}

export async function getChatState(user, options = {}) {
  if (!user?._id || !user?.clerkUserId) {
    throw createChatError(401, 'UNAUTHENTICATED', 'Authentication required.');
  }

  const ChatModel = options.models?.ChatMessage || ChatMessage;
  const scope = {
    ownerUserId: user._id,
    clerkUserId: user.clerkUserId,
  };

  const [rawMessages, liveContext] = await Promise.all([
    safeQuery(
      () => ChatModel.find(scope).sort({ createdAt: 1, _id: 1 }).limit(FETCH_HISTORY_LIMIT),
      [],
    ),
    loadLiveCareerGuideContext(user, options),
  ]);

  const messages = (Array.isArray(rawMessages) ? rawMessages : []).map(serializeChatMessage);
  const lastAssistant = [...messages].reverse().find((item) => item.role === 'ASSISTANT');

  const chips = lastAssistant
    ? buildContextualChips(liveContext.userContext, lastAssistant.content)
    : {
        quickReplies: [...STARTER_PROMPTS],
        actionLinks: buildContextualChips(liveContext.userContext, '').actionLinks,
      };

  return {
    messages,
    contextSummary: liveContext.contextSummary,
    quickReplies: chips.quickReplies,
    actionLinks: chips.actionLinks,
  };
}

export async function sendChatMessage(user, body, options = {}) {
  if (!user?._id || !user?.clerkUserId) {
    throw createChatError(401, 'UNAUTHENTICATED', 'Authentication required.');
  }

  const content = validateChatInput(body);
  const ChatModel = options.models?.ChatMessage || ChatMessage;
  const aiResponder = options.aiResponder || generateCareerGuideReply;
  const scope = {
    ownerUserId: user._id,
    clerkUserId: user.clerkUserId,
  };

  const createdUserDoc = await ChatModel.create({
    ownerUserId: user._id,
    clerkUserId: user.clerkUserId,
    role: 'USER',
    content,
  });

  const [liveContext, recentDocsDesc] = await Promise.all([
    loadLiveCareerGuideContext(user, options),
    safeQuery(
      () => ChatModel.find(scope).sort({ createdAt: -1, _id: -1 }).limit(HISTORY_TURN_LIMIT),
      [],
    ),
  ]);

  const recentChronological = (Array.isArray(recentDocsDesc) ? [...recentDocsDesc].reverse() : [])
    .map(serializeChatMessage);

  const hasCurrentTurn = recentChronological.some(
    (item) => item.id && item.id === String(createdUserDoc._id || createdUserDoc.id || ''),
  );
  if (!hasCurrentTurn) {
    recentChronological.push(serializeChatMessage(createdUserDoc));
  }

  const historyForModel = recentChronological.slice(-HISTORY_TURN_LIMIT);
  const systemPrompt = buildCareerGuideSystemPrompt(liveContext.userContext);

  let replyText = '';
  try {
    replyText = String(
      await aiResponder({
        systemPrompt,
        history: historyForModel,
        userContext: liveContext.userContext,
      }),
    ).trim();
    if (!replyText) {
      throw createChatError(502, 'AI_PROVIDER_BUSY', AI_BUSY_ERROR_MESSAGE);
    }
  } catch (error) {
    // Roll back the orphaned user turn so clicking Retry never creates duplicate USER rows.
    if (createdUserDoc?._id && typeof ChatModel.deleteOne === 'function') {
      await ChatModel.deleteOne({ _id: createdUserDoc._id, ...scope }).catch(() => undefined);
    }
    if (error?.statusCode) {
      throw error;
    }
    console.error('[CareerGuideChat] Unexpected AI error:', error?.message || error);
    throw createChatError(502, 'AI_PROVIDER_BUSY', AI_BUSY_ERROR_MESSAGE);
  }

  const createdAssistantDoc = await ChatModel.create({
    ownerUserId: user._id,
    clerkUserId: user.clerkUserId,
    role: 'ASSISTANT',
    content: replyText.slice(0, 8000),
  });

  const chips = buildContextualChips(liveContext.userContext, replyText);

  return {
    userMessage: serializeChatMessage(createdUserDoc),
    assistantMessage: serializeChatMessage(createdAssistantDoc),
    quickReplies: chips.quickReplies,
    actionLinks: chips.actionLinks,
    contextSummary: liveContext.contextSummary,
  };
}

export async function clearChatHistory(user, options = {}) {
  if (!user?._id || !user?.clerkUserId) {
    throw createChatError(401, 'UNAUTHENTICATED', 'Authentication required.');
  }

  const ChatModel = options.models?.ChatMessage || ChatMessage;
  const scope = {
    ownerUserId: user._id,
    clerkUserId: user.clerkUserId,
  };

  const result = await ChatModel.deleteMany(scope);
  return {
    cleared: true,
    deletedCount: Number(result?.deletedCount || 0),
  };
}
