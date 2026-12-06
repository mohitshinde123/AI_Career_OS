/**
 * Phase 11 Growth Layer — Career Coach & User-Controlled Memory Service.
 *
 * Security & privacy guarantees:
 * 1. Strict `{ ownerUserId, clerkUserId }` scoping on every memory and message operation.
 * 2. Live-cheating guardrail (`assertNoLiveCheating`) returns `400 LIVE_ASSESSMENT_BLOCKED`.
 * 3. `20/hour/user` distributed rate limit via MongoDB TTL store (`distributed-store.js`).
 * 4. Excluded memories (`isExcluded: true`) are NEVER loaded into coach prompts or responses.
 * 5. `CareerProfile.granularConsents.aiProcessing` is strictly enforced:
 *    - When `false` (default), zero external LLM calls are ever invoked.
 *    - When `true`, optional Groq -> Gemini structured coaching runs with automatic
 *      deterministic fallback when offline/unconfigured/errored.
 */

import { env } from '../../config/env.js';
import { incrementRateLimitBucket } from '../../lib/distributed-store.js';
import { retryAfterSecondsForReset } from '../../middleware/rate-limit-response.js';
import { CareerProfile } from '../../models/CareerProfile.js';
import { CareerGoal } from '../../models/CareerGoal.js';
import { SkillGapSnapshot } from '../../models/SkillGapSnapshot.js';
import { PortfolioReadinessSnapshot } from '../../models/PortfolioReadinessSnapshot.js';
import { NextBestActionSnapshot } from '../../models/NextBestActionSnapshot.js';
import { InterviewEvaluation } from '../../models/InterviewEvaluation.js';
import { ApplicationOutcome } from '../../models/ApplicationOutcome.js';
import { EvidenceItem } from '../../models/EvidenceItem.js';
import { CoachMemoryEntry } from '../../models/CoachMemoryEntry.js';
import { CoachMessage } from '../../models/CoachMessage.js';
import { assertNoLiveCheating } from '../interviews/interview-guardrails.js';
import {
  generateStructuredJson,
  normalizeEnvSecret,
} from '../resumes/resume-gemini.service.js';
import {
  buildCoachFollowUpPrompts,
  buildCoachStarterPrompts,
  buildDeterministicCoachResponse,
  mergeGroundedAiCoachResponse,
} from './coach-engine.js';

const MAX_MEMORY_ENTRIES_PER_USER = 50;
const COACH_ASK_HOURLY_LIMIT = 20;
const COACH_ASK_WINDOW_MS = 60 * 60 * 1000;

export class CoachError extends Error {
  constructor(message, statusCode = 400, code = 'COACH_INVALID', details = undefined) {
    super(message);
    this.name = 'CoachError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

function ownerScope(user) {
  if (!user?._id || !user?.clerkUserId) {
    throw new CoachError('Authenticated user context is required.', 401, 'UNAUTHENTICATED');
  }
  return {
    ownerUserId: user._id,
    clerkUserId: user.clerkUserId,
  };
}

function runQuery(query) {
  if (!query) return Promise.resolve(null);
  return typeof query.lean === 'function' ? query.lean() : Promise.resolve(query);
}

function isAiProviderConfigured() {
  if (process.env.NODE_ENV === 'test' || process.env.COACH_AI_DISABLED === 'true') {
    return false;
  }
  const groqKey = normalizeEnvSecret(process.env.GROQ_API_KEY || env.GROQ_API_KEY || '');
  const geminiKey = normalizeEnvSecret(process.env.GEMINI_API_KEY || env.GEMINI_API_KEY || '');
  return Boolean(groqKey || geminiKey);
}

function activeProviderLabel() {
  const groqKey = normalizeEnvSecret(process.env.GROQ_API_KEY || env.GROQ_API_KEY || '');
  return groqKey ? 'groq' : 'gemini';
}

const COACH_AI_RESPONSE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['reply', 'suggestedActions'],
  properties: {
    reply: { type: 'string' },
    suggestedActions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['label', 'to', 'reason'],
        properties: {
          label: { type: 'string' },
          to: { type: 'string' },
          reason: { type: 'string' },
        },
      },
    },
  },
};

export function toPublicMemoryEntry(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    category: doc.category || 'note',
    title: doc.title || '',
    content: doc.content || '',
    source: doc.source || 'user',
    isExcluded: Boolean(doc.isExcluded),
    createdAt: doc.createdAt || null,
    updatedAt: doc.updatedAt || null,
  };
}

export function toPublicCoachMessage(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    role: doc.role,
    content: doc.content || '',
    coachMode: doc.coachMode || 'deterministic',
    aiConsentUsed: Boolean(doc.aiConsentUsed),
    groundedSources: Array.isArray(doc.groundedSources) ? doc.groundedSources : [],
    usedMemoryIds: Array.isArray(doc.usedMemoryIds) ? doc.usedMemoryIds.map((id) => String(id)) : [],
    suggestedActions: Array.isArray(doc.suggestedActions) ? doc.suggestedActions : [],
    disclaimer: doc.disclaimer || '',
    createdAt: doc.createdAt || null,
  };
}

async function loadGroundedCareerContext(scope, overrides = {}) {
  const ProfileModel = overrides.CareerProfile || CareerProfile;
  const GoalModel = overrides.CareerGoal || CareerGoal;
  const SkillGapModel = overrides.SkillGapSnapshot || SkillGapSnapshot;
  const PortfolioModel = overrides.PortfolioReadinessSnapshot || PortfolioReadinessSnapshot;
  const NbaModel = overrides.NextBestActionSnapshot || NextBestActionSnapshot;
  const InterviewEvalModel = overrides.InterviewEvaluation || InterviewEvaluation;
  const OutcomeModel = overrides.ApplicationOutcome || ApplicationOutcome;
  const EvidenceModel = overrides.EvidenceItem || (Object.keys(overrides).length === 0 ? EvidenceItem : null);

  const [
    profile,
    goal,
    skillGap,
    portfolio,
    nba,
    latestInterviews,
    outcomes,
    verifiedEvidenceCount,
  ] = await Promise.all([
    runQuery(ProfileModel.findOne(scope)),
    runQuery(GoalModel.findOne({ ...scope, status: 'active' })),
    runQuery(SkillGapModel.findOne(scope)),
    runQuery(PortfolioModel.findOne(scope)),
    runQuery(NbaModel.findOne(scope)),
    runQuery(
      InterviewEvalModel.find(scope).sort?.({ evaluatedAt: -1 }).limit?.(1)
        || InterviewEvalModel.find(scope),
    ),
    runQuery(OutcomeModel.find(scope)),
    EvidenceModel && typeof EvidenceModel.countDocuments === 'function'
      ? EvidenceModel.countDocuments({
        ...scope,
        verificationTier: { $in: ['system_verified', 'externally_validated'] },
      }).catch(() => null)
      : Promise.resolve(null),
  ]);

  const latestInterviewDoc = Array.isArray(latestInterviews) ? latestInterviews[0] : latestInterviews;
  const outcomeList = Array.isArray(outcomes) ? outcomes : [];
  const totalApplications = outcomeList.length;
  const respondedCount = outcomeList.filter((o) => ['phone_screen', 'technical', 'assessment', 'interview', 'offer', 'rejected'].includes(o.status)).length;
  const interviewCount = outcomeList.filter((o) => ['phone_screen', 'technical', 'interview', 'offer'].includes(o.status)).length;
  const offerCount = outcomeList.filter((o) => o.status === 'offer').length;

  const allGaps = Array.isArray(skillGap?.gaps) ? skillGap.gaps : [];
  const verifiedProofsCount = Number.isFinite(Number(verifiedEvidenceCount))
    ? Number(verifiedEvidenceCount)
    : Number(portfolio?.summary?.verifiedCount ?? portfolio?.verifiedProjectCount ?? 0);

  const context = {
    aiProcessingConsent: Boolean(profile?.granularConsents?.aiProcessing),
    preferredName: profile?.preferredName || '',
    targetRole: profile?.targetRole || '',
    weeklyAvailabilityHours: profile?.weeklyAvailabilityHours ?? null,
    roleId: goal?.roleId || skillGap?.roleId || '',
    roleTitle: goal?.roleTitle || skillGap?.roleTitle || portfolio?.roleTitle || profile?.targetRole || '',
    skillReadinessScore: Number.isFinite(Number(skillGap?.summary?.readinessScore))
      ? Number(skillGap.summary.readinessScore)
      : null,
    verifiedReadinessScore: Number.isFinite(Number(skillGap?.summary?.verifiedReadinessScore))
      ? Number(skillGap.summary.verifiedReadinessScore)
      : null,
    missingSkillsCount: allGaps.length,
    verifiedProofsCount,
    topGaps: allGaps.slice(0, 6).map((gap) => ({
      skillId: gap.skillId,
      skillName: gap.skillName || gap.skillId,
      priority: gap.priority || '',
      weight: Number.isFinite(Number(gap.weight)) ? Number(gap.weight) : null,
      status: gap.status || '',
    })),
    portfolioReadinessScore: Number.isFinite(Number(portfolio?.overallScore))
      ? Number(portfolio.overallScore)
      : null,
    portfolioBand: portfolio?.band || '',
    portfolioBandLabel: portfolio?.bandLabel || '',
    nextBestAction: nba?.recommendation?.action
      ? {
        action: nba.recommendation.action,
        reason: nba.recommendation.reason || '',
        whyThisMatters: nba.recommendation.whyThisMatters || '',
        cta: nba.recommendation.cta || null,
      }
      : null,
    latestInterview: latestInterviewDoc
      ? {
        overallScore: Number(latestInterviewDoc.overallScore || 0),
        readinessBand: latestInterviewDoc.readinessBand || '',
        passed: Boolean(latestInterviewDoc.passed),
        improvementAreas: Array.isArray(latestInterviewDoc.improvementAreas)
          ? latestInterviewDoc.improvementAreas.slice(0, 3)
          : [],
      }
      : null,
    outcomeSummary: {
      totalApplications,
      respondedCount,
      interviewCount,
      offerCount,
      responseRate: totalApplications > 0 ? Math.round((respondedCount / totalApplications) * 100) : null,
    },
  };

  return { profile, context };
}

export async function listCoachMemory(user, { models: overrides = {} } = {}) {
  const scope = ownerScope(user);
  const MemoryModel = overrides.CoachMemoryEntry || CoachMemoryEntry;
  const docs = await runQuery(
    MemoryModel.find(scope).sort?.({ updatedAt: -1 }) || MemoryModel.find(scope),
  );
  const items = (Array.isArray(docs) ? docs : []).map(toPublicMemoryEntry);
  return {
    items,
    counts: {
      total: items.length,
      active: items.filter((item) => !item.isExcluded).length,
      excluded: items.filter((item) => item.isExcluded).length,
    },
  };
}

export async function createCoachMemory(user, input, { models: overrides = {} } = {}) {
  const scope = ownerScope(user);
  const MemoryModel = overrides.CoachMemoryEntry || CoachMemoryEntry;

  if (typeof MemoryModel.countDocuments === 'function') {
    const existingCount = await MemoryModel.countDocuments(scope);
    if (existingCount >= MAX_MEMORY_ENTRIES_PER_USER) {
      throw new CoachError(
        `You can store up to ${MAX_MEMORY_ENTRIES_PER_USER} coach memory items. Delete or edit an existing item to add another.`,
        400,
        'COACH_MEMORY_LIMIT_REACHED',
      );
    }
  }

  const created = await MemoryModel.create({
    ...scope,
    category: input.category || 'note',
    title: input.title,
    content: input.content,
    source: 'user',
    isExcluded: false,
  });

  return { item: toPublicMemoryEntry(created) };
}

export async function updateCoachMemory(user, memoryId, input, { models: overrides = {} } = {}) {
  const scope = ownerScope(user);
  const MemoryModel = overrides.CoachMemoryEntry || CoachMemoryEntry;

  const setFields = {};
  if (input.category !== undefined) setFields.category = input.category;
  if (input.title !== undefined) setFields.title = input.title;
  if (input.content !== undefined) setFields.content = input.content;
  if (input.isExcluded !== undefined) setFields.isExcluded = input.isExcluded;

  const updated = await MemoryModel.findOneAndUpdate(
    { _id: memoryId, ...scope },
    { $set: setFields },
    { returnDocument: 'after', runValidators: true },
  );

  if (!updated) {
    throw new CoachError('Coach memory entry was not found.', 404, 'COACH_MEMORY_NOT_FOUND');
  }

  return { item: toPublicMemoryEntry(updated) };
}

export async function deleteCoachMemory(user, memoryId, { models: overrides = {} } = {}) {
  const scope = ownerScope(user);
  const MemoryModel = overrides.CoachMemoryEntry || CoachMemoryEntry;

  const deleted = await MemoryModel.findOneAndDelete({ _id: memoryId, ...scope });
  if (!deleted) {
    throw new CoachError('Coach memory entry was not found.', 404, 'COACH_MEMORY_NOT_FOUND');
  }

  return {
    deleted: true,
    id: String(deleted._id),
  };
}

export async function listCoachMessages(user, { limit = 40 } = {}, { models: overrides = {} } = {}) {
  const scope = ownerScope(user);
  const MessageModel = overrides.CoachMessage || CoachMessage;

  const rawDocs = await runQuery(
    MessageModel.find(scope).sort?.({ createdAt: -1 }).limit?.(limit)
      || MessageModel.find(scope),
  );
  const chronological = [...(Array.isArray(rawDocs) ? rawDocs : [])].reverse();
  return {
    items: chronological.map(toPublicCoachMessage),
  };
}

export async function clearCoachMessages(user, { models: overrides = {} } = {}) {
  const scope = ownerScope(user);
  const MessageModel = overrides.CoachMessage || CoachMessage;
  if (typeof MessageModel.deleteMany === 'function') {
    const res = await MessageModel.deleteMany(scope);
    return { cleared: true, deletedCount: Number(res?.deletedCount ?? 0) };
  }
  return { cleared: true, deletedCount: 0 };
}

export async function getCoachOverview(user, { models: overrides = {} } = {}) {
  const scope = ownerScope(user);
  const [{ context }, memoryResult, messageResult] = await Promise.all([
    loadGroundedCareerContext(scope, overrides),
    listCoachMemory(user, { models: overrides }),
    listCoachMessages(user, { limit: 40 }, { models: overrides }),
  ]);

  const lastCoachMessage = [...messageResult.items].reverse().find((m) => m.role === 'coach');
  const followUpPrompts = lastCoachMessage
    ? buildCoachFollowUpPrompts({ context, coachContent: lastCoachMessage.content })
    : [];

  return {
    aiProcessingConsent: context.aiProcessingConsent,
    groundedContext: {
      roleTitle: context.roleTitle,
      skillReadinessScore: context.skillReadinessScore,
      verifiedReadinessScore: context.verifiedReadinessScore,
      portfolioReadinessScore: context.portfolioReadinessScore,
      portfolioBandLabel: context.portfolioBandLabel,
      missingSkillsCount: context.missingSkillsCount,
      verifiedProofsCount: context.verifiedProofsCount,
      topGaps: context.topGaps.slice(0, 5),
      nextBestAction: context.nextBestAction,
      latestInterview: context.latestInterview,
      outcomeSummary: context.outcomeSummary,
    },
    memorySummary: memoryResult.counts,
    starterPrompts: buildCoachStarterPrompts(context),
    followUpPrompts,
    messages: messageResult.items,
  };
}

export async function askCareerCoach(
  user,
  { message, chatHistory: clientChatHistory = [] },
  {
    models: overrides = {},
    aiResponder = null,
    checkRateLimit = null,
    incrementRateLimit = incrementRateLimitBucket,
  } = {},
) {
  const scope = ownerScope(user);

  // 1. Live cheating & prompt-injection guardrail (throws 400 LIVE_ASSESSMENT_BLOCKED).
  assertNoLiveCheating(message);

  // 2. Enforce distributed 20/hour/user rate limit.
  const rateResult = checkRateLimit
    ? await checkRateLimit(scope)
    : await incrementRateLimit(
      'coach-ask-service',
      String(scope.ownerUserId),
      COACH_ASK_WINDOW_MS,
      { failureMode: 'fail-closed' },
    );

  if (
    rateResult
    && (rateResult.allowed === false || Number(rateResult.totalHits) > COACH_ASK_HOURLY_LIMIT)
  ) {
    const resetAt = rateResult.resetTime instanceof Date
      ? rateResult.resetTime.toISOString()
      : (rateResult.resetAt || null);
    const retryAfterSeconds = Number(rateResult.retryAfterSeconds)
      || retryAfterSecondsForReset(rateResult.resetTime || rateResult.resetAt, COACH_ASK_WINDOW_MS);
    throw new CoachError(
      'You have reached the hourly Career Coach question limit (20/hour). Please review your current action plan or try again shortly.',
      429,
      'COACH_RATE_LIMITED',
      { resetAt, retryAfterSeconds },
    );
  }

  const MemoryModel = overrides.CoachMemoryEntry || CoachMemoryEntry;
  const MessageModel = overrides.CoachMessage || CoachMessage;

  // 3. Load Career OS snapshots + ONLY non-excluded coach memories (`isExcluded: false`) + last 10 persisted chat turns.
  const [{ context }, activeMemoryDocs, recentMessageDocs] = await Promise.all([
    loadGroundedCareerContext(scope, overrides),
    runQuery(
      MemoryModel.find({ ...scope, isExcluded: false }).sort?.({ updatedAt: -1 })
        || MemoryModel.find({ ...scope, isExcluded: false }),
    ),
    runQuery(
      MessageModel.find(scope).sort?.({ createdAt: -1 }).limit?.(10)
        || MessageModel.find(scope),
    ),
  ]);

  // Defensive filter in JS as well so excluded entries can NEVER enter prompts even with stubbed models.
  const activeMemories = (Array.isArray(activeMemoryDocs) ? activeMemoryDocs : [])
    .filter((entry) => entry && entry.isExcluded !== true);

  const persistedHistory = [...(Array.isArray(recentMessageDocs) ? recentMessageDocs : [])]
    .reverse()
    .slice(-10)
    .map((m) => ({ role: m.role, content: String(m.content || '').slice(0, 1200) }));

  const effectiveChatHistory = persistedHistory.length > 0
    ? persistedHistory
    : (Array.isArray(clientChatHistory) ? clientChatHistory.slice(-10) : []);

  // 4. Build deterministic grounded coaching baseline (chatHistory-aware).
  const baseResponse = buildDeterministicCoachResponse({
    question: message,
    context,
    activeMemories,
    chatHistory: effectiveChatHistory,
  });

  // 5. Enforce `CareerProfile.granularConsents.aiProcessing` before any outbound AI call.
  let finalResponse = baseResponse;
  if (context.aiProcessingConsent === true) {
    const canUseDefaultProvider = !aiResponder && isAiProviderConfigured();
    if (aiResponder || canUseDefaultProvider) {
      try {
        const provider = aiResponder ? 'groq' : activeProviderLabel();
        const groundingPayload = {
          question: message,
          chatHistory: effectiveChatHistory,
          careerState: {
            targetRole: context.roleTitle,
            readinessScore: context.skillReadinessScore,
            verifiedReadinessScore: context.verifiedReadinessScore,
            missingSkills: context.topGaps,
            verifiedProofsCount: context.verifiedProofsCount,
            portfolioReadinessScore: context.portfolioReadinessScore,
            portfolioBandLabel: context.portfolioBandLabel,
            nextMilestone: context.nextBestAction,
            lastInterviewScore: context.latestInterview?.overallScore ?? null,
            latestInterview: context.latestInterview,
            outcomeSummary: context.outcomeSummary,
            weeklyAvailabilityHours: context.weeklyAvailabilityHours,
          },
          activeMemories: activeMemories.slice(0, 12).map((entry) => ({
            category: entry.category,
            title: entry.title,
            content: entry.content,
          })),
          deterministicBaseline: baseResponse.content,
        };

        const aiResult = aiResponder
          ? await aiResponder(groundingPayload)
          : await generateStructuredJson({
            systemInstruction:
              'You are the TalentBridge Career Coach. Use the candidate\'s real careerState, activeMemories, and chatHistory to give concise, actionable Markdown advice (use **bold**, `inline code` for skills, and numbered/bulleted lists). If asked to break a plan into daily tasks, output a concrete Day 1–Day 7 schedule tied to their exact missingSkills and nextMilestone. Never dump generic fallbacks, never invent credentials, never guarantee hiring, and restrict suggestedActions strictly to valid TalentBridge routes (/roadmap, /skill-gaps, /evidence, /assessments, /interviews, /resumes, /outcomes, /roles, /profile).',
            prompt: JSON.stringify(groundingPayload),
            responseJsonSchema: COACH_AI_RESPONSE_SCHEMA,
            maxOutputTokens: 1100,
          });

        finalResponse = mergeGroundedAiCoachResponse(baseResponse, aiResult, provider);
      } catch {
        // Automatic deterministic fallback on provider outage/error.
        finalResponse = baseResponse;
      }
    }
  }

  // 6. Persist user + coach messages strictly scoped to the owner.
  const userMessageDoc = await MessageModel.create({
    ...scope,
    role: 'user',
    content: message,
    coachMode: finalResponse.coachMode,
    aiConsentUsed: finalResponse.aiConsentUsed,
    groundedSources: [],
    usedMemoryIds: [],
    suggestedActions: [],
    disclaimer: '',
  });

  const coachMessageDoc = await MessageModel.create({
    ...scope,
    role: 'coach',
    content: finalResponse.content,
    coachMode: finalResponse.coachMode,
    aiConsentUsed: finalResponse.aiConsentUsed,
    groundedSources: finalResponse.groundedSources,
    usedMemoryIds: finalResponse.usedMemoryIds,
    suggestedActions: finalResponse.suggestedActions,
    disclaimer: finalResponse.disclaimer,
  });

  const followUpPrompts = buildCoachFollowUpPrompts({
    question: message,
    context,
    coachContent: finalResponse.content,
  });

  return {
    userMessage: toPublicCoachMessage(userMessageDoc),
    coachMessage: toPublicCoachMessage(coachMessageDoc),
    followUpPrompts,
    aiProcessingConsent: context.aiProcessingConsent,
    activeMemoryCount: activeMemories.length,
  };
}
