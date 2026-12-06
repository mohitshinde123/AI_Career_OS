import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { CareerGoal } from '../../models/CareerGoal.js';
import { CareerProfile } from '../../models/CareerProfile.js';
import { EvidenceItem } from '../../models/EvidenceItem.js';
import { EvidenceVerificationCheck } from '../../models/EvidenceVerificationCheck.js';
import { InterviewEvaluation } from '../../models/InterviewEvaluation.js';
import { InterviewSession } from '../../models/InterviewSession.js';
import { InterviewTurn } from '../../models/InterviewTurn.js';
import { Roadmap } from '../../models/Roadmap.js';
import { RoadmapNodeProgress } from '../../models/RoadmapNodeProgress.js';
import { RoadmapProgressEvent } from '../../models/RoadmapProgressEvent.js';
import { Role } from '../../models/Role.js';
import { RoleRoadmapDefinition } from '../../models/RoleRoadmapDefinition.js';
import { RoleRoadmapEdge } from '../../models/RoleRoadmapEdge.js';
import { RoleRoadmapNode } from '../../models/RoleRoadmapNode.js';
import { SkillGapSnapshot } from '../../models/SkillGapSnapshot.js';
import { incrementRateLimitBucket } from '../../lib/distributed-store.js';
import { retryAfterSecondsForReset } from '../../middleware/rate-limit-response.js';
import { deriveNodeEligibility } from '../roadmaps/roadmap-graph-validator.js';
import { getHigherTier } from '../evidence/evidence-verifier.engine.js';
import {
  InterviewError,
  assertNoLiveCheating,
} from './interview-guardrails.js';
import {
  INTERVIEW_ENGINE_VERSION,
  INTERVIEW_PASS_THRESHOLD,
  MAX_INTERVIEW_SESSIONS_PER_HOUR,
  RUBRIC_CRITERIA,
  evaluateSessionDeterministically,
  evaluateTurnDeterministically,
  generateDeterministicInterviewPlan,
  sanitizeEvaluationForClient,
  sanitizeSessionForClient,
  sanitizeTurnForClient,
} from './interview-rubric.engine.js';
import {
  maybeEnrichInterviewEvaluation,
  maybeEnrichInterviewPlan,
} from './interview-ai.service.js';

const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;

function ownerFilter(user) {
  return { ownerUserId: user._id, clerkUserId: user.clerkUserId };
}

function isStandaloneTransactionError(error) {
  if (!error) return false;
  if (error.code === 20 || error.codeName === 'IllegalOperation') {
    return true;
  }
  const message = String(error.message || '');
  return /Transaction numbers are only allowed on a replica set|transactions are not supported|replica set member or mongos/i.test(message);
}

async function runWithOptionalTransaction(fn, startSession = () => mongoose.startSession()) {
  let session = null;
  let result;
  try {
    session = await startSession();
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } catch (error) {
    if (isStandaloneTransactionError(error)) {
      return await fn(null);
    }
    throw error;
  } finally {
    if (session && typeof session.endSession === 'function') {
      await session.endSession().catch(() => undefined);
    }
  }
}

async function maybeLean(queryOrPromise) {
  if (queryOrPromise && typeof queryOrPromise.lean === 'function') {
    return queryOrPromise.lean();
  }
  return queryOrPromise;
}

function resolveDeps(opts = {}) {
  const m = opts.models || {};
  return {
    CareerGoal: m.CareerGoal || CareerGoal,
    CareerProfile: m.CareerProfile || CareerProfile,
    EvidenceItem: m.EvidenceItem || EvidenceItem,
    EvidenceVerificationCheck: m.EvidenceVerificationCheck || EvidenceVerificationCheck,
    InterviewEvaluation: m.InterviewEvaluation || InterviewEvaluation,
    InterviewSession: m.InterviewSession || InterviewSession,
    InterviewTurn: m.InterviewTurn || InterviewTurn,
    Roadmap: m.Roadmap || Roadmap,
    RoadmapNodeProgress: m.RoadmapNodeProgress || RoadmapNodeProgress,
    RoadmapProgressEvent: m.RoadmapProgressEvent || RoadmapProgressEvent,
    Role: m.Role || Role,
    RoleRoadmapDefinition: m.RoleRoadmapDefinition || RoleRoadmapDefinition,
    RoleRoadmapEdge: m.RoleRoadmapEdge || RoleRoadmapEdge,
    RoleRoadmapNode: m.RoleRoadmapNode || RoleRoadmapNode,
    SkillGapSnapshot: m.SkillGapSnapshot || SkillGapSnapshot,
    incrementRateLimit: opts.incrementRateLimit || incrementRateLimitBucket,
    enrichPlan: opts.enrichPlan || maybeEnrichInterviewPlan,
    enrichEvaluation: opts.enrichEvaluation || maybeEnrichInterviewEvaluation,
    startSession: opts.startSession || (() => mongoose.startSession()),
  };
}

async function loadInterviewCareerContext(user, deps) {
  const scope = ownerFilter(user);
  const [goal, profile, latestSkillGap, activeEvidence] = await Promise.all([
    maybeLean(deps.CareerGoal.findOne({ ...scope, status: 'active' })),
    maybeLean(deps.CareerProfile.findOne(scope)),
    maybeLean(
      deps.SkillGapSnapshot.findOne(scope).sort
        ? deps.SkillGapSnapshot.findOne(scope).sort({ computedAt: -1 })
        : deps.SkillGapSnapshot.findOne(scope),
    ),
    maybeLean(
      deps.EvidenceItem.find({ ...scope, status: 'active' }).sort
        ? deps.EvidenceItem.find({ ...scope, status: 'active' }).sort({ submittedAt: -1 })
        : deps.EvidenceItem.find({ ...scope, status: 'active' }),
    ),
  ]);

  let role = null;
  let roadmap = null;
  let roadmapNodes = [];
  let roadmapEdges = [];
  let nodeProgress = [];

  if (goal) {
    const [roleDoc, roadmapDoc] = await Promise.all([
      maybeLean(deps.Role.findOne({ roleId: goal.roleId })),
      maybeLean(deps.Roadmap.findOne({ ...scope, careerGoalId: goal._id, status: 'active' })),
    ]);
    role = roleDoc || { roleId: goal.roleId, title: profile?.targetRole || goal.roleId };
    roadmap = roadmapDoc || null;

    let definitionId = roadmap?.definitionId || null;
    if (!definitionId && goal.rolePathVersionId && deps.RoleRoadmapDefinition?.findOne) {
      const defQuery = deps.RoleRoadmapDefinition.findOne({
        rolePathVersionId: goal.rolePathVersionId,
        status: 'published',
      });
      const defDoc = await maybeLean(defQuery?.sort ? defQuery.sort({ graphVersion: -1 }) : defQuery);
      definitionId = defDoc?._id || null;
    }

    if (definitionId) {
      const queries = [
        maybeLean(deps.RoleRoadmapNode.find({ definitionId })),
        maybeLean(deps.RoleRoadmapEdge.find({ definitionId })),
      ];
      if (roadmap?.activeRoadmapVersionId) {
        queries.push(
          maybeLean(
            deps.RoadmapNodeProgress.find({
              ...scope,
              roadmapVersionId: roadmap.activeRoadmapVersionId,
            }),
          ),
        );
      }
      const [nodesRes, edgesRes, progRes = []] = await Promise.all(queries);
      roadmapNodes = Array.isArray(nodesRes) ? nodesRes : [];
      roadmapEdges = Array.isArray(edgesRes) ? edgesRes : [];
      nodeProgress = Array.isArray(progRes) ? progRes : [];
    }
  } else {
    role = {
      roleId: '',
      title: profile?.targetRole || 'Full-Stack Developer',
    };
  }

  const missingSkills = Array.isArray(latestSkillGap?.items)
    ? latestSkillGap.items
      .filter((item) => item.status === 'missing' || item.status === 'claimed_only')
      .map((item) => item.skillName || item.skillId)
      .filter(Boolean)
      .slice(0, 6)
    : [];

  const verifiedProjects = (Array.isArray(activeEvidence) ? activeEvidence : [])
    .filter((item) => item.artifacts?.github?.repoUrl || item.evidenceType === 'github_repo' || item.evidenceType === 'project_proof')
    .slice(0, 10)
    .map((item) => ({
      id: String(item._id),
      title: item.title,
      repoUrl: item.artifacts?.github?.repoUrl || item.artifacts?.referenceUrl || '',
      tier: item.verification?.tier || 'self_reported',
      detectedLanguages: item.artifacts?.github?.detectedLanguages || [],
      detectedDependencies: item.artifacts?.github?.detectedDependencies || [],
      linkedSkillIds: item.linkedSkillIds || [],
      linkedNodeIds: item.linkedNodeIds || [],
    }));

  return {
    goal,
    profile,
    role,
    roadmap,
    roadmapNodes,
    roadmapEdges,
    nodeProgress,
    missingSkills,
    verifiedProjects,
  };
}

/**
 * GET /api/v1/interviews/overview
 */
export async function getInterviewStudioOverview(user, opts = {}) {
  const deps = resolveDeps(opts);
  const scope = ownerFilter(user);

  const [context, sessionsRaw] = await Promise.all([
    loadInterviewCareerContext(user, deps),
    maybeLean(
      deps.InterviewSession.find(scope).sort
        ? deps.InterviewSession.find(scope).sort({ lastActivityAt: -1 }).limit(15)
        : deps.InterviewSession.find(scope),
    ),
  ]);

  const sessions = Array.isArray(sessionsRaw) ? sessionsRaw : [];
  const activeSessionDoc = sessions.find((s) => s.status === 'in_progress') || null;
  const completedSessions = sessions.filter((s) => s.status === 'completed');
  const passedCount = completedSessions.filter((s) => s.passed).length;
  const averageScore = completedSessions.length > 0
    ? Math.round(completedSessions.reduce((sum, s) => sum + (Number(s.overallScore) || 0), 0) / completedSessions.length)
    : null;

  const progressByNodeId = new Map(
    context.nodeProgress.map((row) => [String(row.nodeId).toUpperCase(), row]),
  );

  const interviewNodes = context.roadmapNodes
    .filter((node) => node.nodeType === 'interview_readiness')
    .map((node) => {
      const nodeId = String(node.nodeId).toUpperCase();
      const prog = progressByNodeId.get(nodeId) || null;
      return {
        nodeId,
        title: node.title,
        state: prog?.state || 'locked',
        blockedBy: prog?.blockedBy || [],
        eligibleForAdvance: Boolean(
          prog
          && ['unlocked', 'in_progress', 'completed'].includes(prog.state)
          && (prog.blockedBy || []).length === 0,
        ),
      };
    });

  return {
    status: context.goal ? 'ready' : 'no_active_goal',
    role: context.role ? { roleId: context.role.roleId, title: context.role.title } : null,
    activeSession: sanitizeSessionForClient(activeSessionDoc),
    verifiedProjects: context.verifiedProjects,
    missingSkills: context.missingSkills,
    interviewNodes,
    rubricCriteria: RUBRIC_CRITERIA,
    passThreshold: INTERVIEW_PASS_THRESHOLD,
    maxSessionsPerHour: MAX_INTERVIEW_SESSIONS_PER_HOUR,
    summary: {
      totalSessions: sessions.length,
      completedSessions: completedSessions.length,
      passedSessions: passedCount,
      averageScore,
      hasActiveSession: Boolean(activeSessionDoc),
    },
    recentSessions: sessions.map(sanitizeSessionForClient),
  };
}

/**
 * GET /api/v1/interviews/sessions
 */
export async function listInterviewSessions(user, filters = {}, opts = {}) {
  const deps = resolveDeps(opts);
  const filter = { ...ownerFilter(user) };
  if (filters.status && filters.status !== 'all') {
    filter.status = filters.status;
  }

  const limit = Math.max(1, Math.min(50, Number(filters.limit) || 20));
  const query = deps.InterviewSession.find(filter);
  const docs = await maybeLean(
    query?.sort ? query.sort({ lastActivityAt: -1 }).limit(limit) : query,
  );

  return {
    items: (Array.isArray(docs) ? docs : []).map(sanitizeSessionForClient),
  };
}

/**
 * POST /api/v1/interviews/sessions
 * Starts a new mock-interview session grounded in the user's active role, skill gaps,
 * and optional verified GitHub project. Enforces anti-cheating guardrail and 10/hour/user rate limit.
 */
export async function createInterviewSession(user, input = {}, opts = {}) {
  const deps = resolveDeps(opts);
  const scope = ownerFilter(user);

  // 1. Live-assessment anti-cheating guardrail check BEFORE creating any records
  assertNoLiveCheating(input.focusTopic);

  // 2. Idempotency check
  const idempotencyKey = input.idempotencyKey || `int:${crypto.randomUUID()}`;
  const existing = await maybeLean(deps.InterviewSession.findOne({ ...scope, idempotencyKey }));
  if (existing) {
    const existingTurns = await maybeLean(
      deps.InterviewTurn.find({ ...scope, sessionId: existing._id }).sort
        ? deps.InterviewTurn.find({ ...scope, sessionId: existing._id }).sort({ turnIndex: 1 })
        : deps.InterviewTurn.find({ ...scope, sessionId: existing._id }),
    );
    const existingEval = existing.evaluationId
      ? await maybeLean(deps.InterviewEvaluation.findOne({ ...scope, sessionId: existing._id }))
      : null;

    return {
      alreadyProcessed: true,
      session: sanitizeSessionForClient(existing),
      turns: (Array.isArray(existingTurns) ? existingTurns : []).map(sanitizeTurnForClient),
      evaluation: sanitizeEvaluationForClient(existingEval),
    };
  }

  // 3. Distributed per-user session creation rate limit (10/hour/user)
  const rateCheck = await deps.incrementRateLimit(
    'interview-session-create',
    String(user._id),
    RATE_LIMIT_WINDOW_MS,
    { failureMode: 'fail-closed' },
  );
  if (rateCheck.totalHits > MAX_INTERVIEW_SESSIONS_PER_HOUR) {
    const retryAfterSeconds = retryAfterSecondsForReset(
      rateCheck.resetTime,
      RATE_LIMIT_WINDOW_MS,
    );
    throw new InterviewError(
      `You have reached the hourly limit of ${MAX_INTERVIEW_SESSIONS_PER_HOUR} interview sessions. Please resume an existing session or try again later.`,
      429,
      'INTERVIEW_RATE_LIMITED',
      {
        limit: MAX_INTERVIEW_SESSIONS_PER_HOUR,
        resetAt: rateCheck.resetTime instanceof Date ? rateCheck.resetTime.toISOString() : rateCheck.resetTime,
        retryAfterSeconds,
      },
    );
  }

  const context = await loadInterviewCareerContext(user, deps);
  const sessionType = input.sessionType || 'technical';
  const difficulty = input.difficulty || 'intermediate';
  const totalTurns = Math.max(3, Math.min(6, Number(input.totalTurns) || 4));

  // Optional target GitHub project evidence (strictly owner-scoped)
  let targetEvidence = null;
  if (input.targetEvidenceItemId) {
    targetEvidence = await maybeLean(
      deps.EvidenceItem.findOne({
        _id: input.targetEvidenceItemId,
        ...scope,
        status: 'active',
      }),
    );
    if (!targetEvidence) {
      throw new InterviewError('Selected project evidence item was not found.', 404, 'EVIDENCE_NOT_FOUND');
    }
  } else if (sessionType === 'project_defense' && context.verifiedProjects.length > 0) {
    const firstProject = context.verifiedProjects[0];
    targetEvidence = await maybeLean(
      deps.EvidenceItem.findOne({
        _id: firstProject.id,
        ...scope,
        status: 'active',
      }),
    );
  }

  // Optional focus roadmap node
  let focusNode = null;
  const normalizedFocusNodeId = String(input.focusNodeId || '').trim().toUpperCase();
  if (normalizedFocusNodeId) {
    focusNode = context.roadmapNodes.find(
      (n) => String(n.nodeId).toUpperCase() === normalizedFocusNodeId,
    ) || null;
  }

  const projectContext = targetEvidence
    ? {
      projectTitle: targetEvidence.title || '',
      repoUrl: targetEvidence.artifacts?.github?.repoUrl || targetEvidence.artifacts?.referenceUrl || '',
      detectedLanguages: targetEvidence.artifacts?.github?.detectedLanguages || [],
      detectedDependencies: targetEvidence.artifacts?.github?.detectedDependencies || [],
    }
    : null;

  const focusSkills = [
    ...(input.focusTopic ? [input.focusTopic] : []),
    ...(focusNode?.title ? [focusNode.title] : []),
    ...context.missingSkills,
    ...(targetEvidence?.linkedSkillIds || []),
  ].filter(Boolean).slice(0, 6);

  const deterministicPlan = generateDeterministicInterviewPlan({
    sessionType,
    difficulty,
    roleTitle: context.role?.title || 'Full-Stack Developer',
    roleId: context.role?.roleId || 'full-stack-developer',
    projectContext,
    focusSkills,
    missingSkills: context.missingSkills,
    focusNodeTitle: focusNode?.title || '',
    totalTurns,
  });

  // Optional AI enrichment strictly OUTSIDE MongoDB transactions
  const { turns: plannedTurns, aiEnrichmentMode } = await deps.enrichPlan({
    plan: deterministicPlan,
    roleTitle: context.role?.title || 'Full-Stack Developer',
    sessionType,
    difficulty,
    projectContext,
    focusSkills,
    missingSkills: context.missingSkills,
  });

  const typeLabels = {
    technical: 'Technical Mock Interview',
    project_defense: 'Project Defense Interview',
    behavioral_system: 'System & Behavioral Interview',
  };
  const sessionTitle = projectContext?.projectTitle && sessionType === 'project_defense'
    ? `${typeLabels[sessionType]}: ${projectContext.projectTitle}`.slice(0, 180)
    : `${context.role?.title || 'Career'} — ${typeLabels[sessionType]}`.slice(0, 180);

  const now = new Date();
  const groundedContext = {
    roleId: context.role?.roleId || '',
    roleTitle: context.role?.title || 'Full-Stack Developer',
    projectTitle: projectContext?.projectTitle || '',
    repoUrl: projectContext?.repoUrl || '',
    detectedLanguages: projectContext?.detectedLanguages || [],
    detectedDependencies: projectContext?.detectedDependencies || [],
    focusSkills,
    missingSkills: context.missingSkills,
    focusNodeTitle: focusNode?.title || '',
  };

  const { sessionDoc, turnDocs } = await runWithOptionalTransaction(async (dbSession) => {
    const createOpts = dbSession ? { session: dbSession } : undefined;
    const sessionPayload = {
      ownerUserId: user._id,
      clerkUserId: user.clerkUserId,
      careerGoalId: context.goal?._id || null,
      roleId: context.role?.roleId || '',
      roleTitle: context.role?.title || 'Full-Stack Developer',
      rolePathVersionId: context.goal?.rolePathVersionId || null,
      roadmapId: context.roadmap?._id || null,
      roadmapVersionId: context.roadmap?.activeRoadmapVersionId || null,
      sessionType,
      difficulty,
      title: sessionTitle,
      focusNodeId: focusNode ? String(focusNode.nodeId).toUpperCase() : '',
      focusSkillIds: (targetEvidence?.linkedSkillIds || []).slice(0, 8),
      targetEvidenceItemId: targetEvidence?._id || null,
      groundedContext,
      status: 'in_progress',
      totalTurns: plannedTurns.length,
      currentTurnIndex: 0,
      aiEnrichmentMode,
      idempotencyKey,
      startedAt: now,
      lastActivityAt: now,
    };

    const createdSessions = createOpts
      ? await deps.InterviewSession.create([sessionPayload], createOpts)
      : [await deps.InterviewSession.create(sessionPayload)];
    const createdSession = createdSessions[0];
    const plainSession = typeof createdSession.toObject === 'function' ? createdSession.toObject() : createdSession;

    const turnPayloads = plannedTurns.map((t) => ({
      ownerUserId: user._id,
      clerkUserId: user.clerkUserId,
      sessionId: plainSession._id,
      turnIndex: t.turnIndex,
      turnKind: t.turnKind,
      competencyArea: t.competencyArea,
      targetConcept: t.targetConcept,
      promptText: t.promptText,
      contextCue: t.contextCue,
      expectedSignals: t.expectedSignals,
      rubricFocusKeywords: t.rubricFocusKeywords,
      status: 'pending',
      candidateAnswer: '',
      elapsedSeconds: 0,
      turnFeedback: null,
      promptedAt: now,
      answeredAt: null,
    }));

    const createdTurns = createOpts
      ? await deps.InterviewTurn.insertMany(turnPayloads, createOpts)
      : await deps.InterviewTurn.insertMany(turnPayloads);
    const plainTurns = createdTurns.map((doc) => (typeof doc.toObject === 'function' ? doc.toObject() : doc));

    return { sessionDoc: plainSession, turnDocs: plainTurns };
  }, deps.startSession);

  return {
    alreadyProcessed: false,
    session: sanitizeSessionForClient(sessionDoc),
    turns: turnDocs.map(sanitizeTurnForClient),
    evaluation: null,
  };
}

/**
 * GET /api/v1/interviews/sessions/:sessionId
 */
export async function getInterviewSessionDetail(user, sessionId, opts = {}) {
  const deps = resolveDeps(opts);
  const scope = ownerFilter(user);

  const session = await maybeLean(deps.InterviewSession.findOne({ _id: sessionId, ...scope }));
  if (!session) {
    throw new InterviewError('Interview session not found.', 404, 'INTERVIEW_SESSION_NOT_FOUND');
  }

  const turnsQuery = deps.InterviewTurn.find({ sessionId: session._id, ...scope });
  const [turnsRaw, evaluation] = await Promise.all([
    maybeLean(turnsQuery?.sort ? turnsQuery.sort({ turnIndex: 1 }) : turnsQuery),
    session.evaluationId || session.status === 'completed'
      ? maybeLean(deps.InterviewEvaluation.findOne({ sessionId: session._id, ...scope }))
      : Promise.resolve(null),
  ]);

  const turns = (Array.isArray(turnsRaw) ? turnsRaw : [])
    .slice()
    .sort((a, b) => a.turnIndex - b.turnIndex);

  return {
    session: sanitizeSessionForClient(session),
    turns: turns.map(sanitizeTurnForClient),
    evaluation: sanitizeEvaluationForClient(evaluation),
    rubricCriteria: RUBRIC_CRITERIA,
  };
}

/**
 * POST /api/v1/interviews/sessions/:sessionId/turns
 * Atomically persists a candidate turn answer so interrupted sessions resume cleanly.
 * Automatically completes and evaluates the session when the final turn is submitted.
 */
export async function submitInterviewTurnAnswer(user, sessionId, input, opts = {}) {
  const deps = resolveDeps(opts);
  const scope = ownerFilter(user);

  // 1. Live-assessment anti-cheating guardrail check FIRST
  assertNoLiveCheating(input.answerText);

  // 2. Owner-scoped session lookup
  const session = await maybeLean(deps.InterviewSession.findOne({ _id: sessionId, ...scope }));
  if (!session) {
    throw new InterviewError('Interview session not found.', 404, 'INTERVIEW_SESSION_NOT_FOUND');
  }
  if (session.status !== 'in_progress') {
    throw new InterviewError(
      `Cannot submit answers to an interview session with status "${session.status}".`,
      409,
      'INTERVIEW_SESSION_NOT_ACTIVE',
    );
  }

  const turnIndex = Number(input.turnIndex);
  const turn = await maybeLean(
    deps.InterviewTurn.findOne({ sessionId: session._id, turnIndex, ...scope }),
  );
  if (!turn) {
    throw new InterviewError('Interview turn not found.', 404, 'INTERVIEW_TURN_NOT_FOUND');
  }

  if (turn.status === 'answered') {
    throw new InterviewError('This interview turn has already been answered.', 409, 'TURN_ALREADY_ANSWERED');
  }

  if (turnIndex !== session.currentTurnIndex) {
    throw new InterviewError(
      `Please answer turn ${session.currentTurnIndex + 1} before moving to turn ${turnIndex + 1}.`,
      409,
      'INVALID_TURN_ORDER',
      { expectedTurnIndex: session.currentTurnIndex },
    );
  }

  const turnFeedback = evaluateTurnDeterministically(
    turn,
    input.answerText,
    session.groundedContext || {},
  );
  const now = new Date();
  const nextTurnIndex = Math.min(session.totalTurns, turnIndex + 1);

  await runWithOptionalTransaction(async (dbSession) => {
    const updateOpts = dbSession ? { session: dbSession, returnDocument: 'after' } : { returnDocument: 'after' };
    await deps.InterviewTurn.findOneAndUpdate(
      { _id: turn._id, ...scope, status: 'pending' },
      {
        $set: {
          status: 'answered',
          candidateAnswer: String(input.answerText).trim(),
          elapsedSeconds: Number(input.elapsedSeconds) || 0,
          turnFeedback,
          answeredAt: now,
        },
        $inc: { recordVersion: 1 },
      },
      updateOpts,
    );

    await deps.InterviewSession.findOneAndUpdate(
      { _id: session._id, ...scope, status: 'in_progress' },
      {
        $set: {
          currentTurnIndex: nextTurnIndex,
          lastActivityAt: now,
        },
        $inc: { recordVersion: 1 },
      },
      updateOpts,
    );
  }, deps.startSession);

  if (nextTurnIndex >= session.totalTurns) {
    const completed = await completeInterviewSession(
      user,
      sessionId,
      { confirmEarlyCompletion: false },
      opts,
    );
    return {
      ...completed,
      autoCompleted: true,
    };
  }

  const detail = await getInterviewSessionDetail(user, sessionId, opts);
  return {
    ...detail,
    autoCompleted: false,
  };
}

/**
 * POST /api/v1/interviews/sessions/:sessionId/complete
 * Evaluates all answered turns, persists InterviewEvaluation, writes EvidenceItem +
 * EvidenceVerificationCheck, and advances eligible (non-locked) interview_readiness roadmap nodes.
 */
export async function completeInterviewSession(user, sessionId, _input = {}, opts = {}) {
  const deps = resolveDeps(opts);
  const scope = ownerFilter(user);

  const session = await maybeLean(deps.InterviewSession.findOne({ _id: sessionId, ...scope }));
  if (!session) {
    throw new InterviewError('Interview session not found.', 404, 'INTERVIEW_SESSION_NOT_FOUND');
  }

  if (session.status === 'completed') {
    const detail = await getInterviewSessionDetail(user, sessionId, opts);
    return { ...detail, alreadyCompleted: true };
  }

  if (session.status === 'abandoned') {
    throw new InterviewError('Abandoned interview sessions cannot be completed.', 409, 'INTERVIEW_SESSION_ABANDONED');
  }

  const turnsQuery = deps.InterviewTurn.find({ sessionId: session._id, ...scope });
  const turnsRaw = await maybeLean(turnsQuery?.sort ? turnsQuery.sort({ turnIndex: 1 }) : turnsQuery);
  const turns = (Array.isArray(turnsRaw) ? turnsRaw : [])
    .slice()
    .sort((a, b) => a.turnIndex - b.turnIndex);

  const answeredTurns = turns.filter((t) => t.status === 'answered' && String(t.candidateAnswer || '').trim());
  if (answeredTurns.length === 0) {
    throw new InterviewError(
      'Answer at least one interview prompt before completing the session.',
      400,
      'NO_ANSWERED_TURNS',
    );
  }

  const context = await loadInterviewCareerContext(user, deps);

  // 1. Deterministic evaluation + optional AI enrichment OUTSIDE MongoDB transaction
  const deterministicEval = evaluateSessionDeterministically({
    session,
    turns,
    roadmapNodes: context.roadmapNodes,
  });

  const finalEvaluationData = await deps.enrichEvaluation({
    baseEvaluation: deterministicEval,
    session,
    answeredTurns,
  });

  const now = new Date();
  const evidenceTier = finalEvaluationData.passed ? 'externally_validated' : 'artifact_submitted';
  const verificationStatus = finalEvaluationData.passed ? 'passed' : 'needs_attention';

  // Determine which interview_readiness roadmap nodes are eligible (respecting hard prerequisites!)
  const eligibleInterviewNodeIds = [];
  if (finalEvaluationData.passed && context.roadmap?.activeRoadmapVersionId) {
    const progressByNodeId = new Map(
      context.nodeProgress.map((row) => [String(row.nodeId).toUpperCase(), row]),
    );

    const candidateNodes = context.roadmapNodes.filter((n) => n.nodeType === 'interview_readiness');
    for (const node of candidateNodes) {
      const nodeId = String(node.nodeId).toUpperCase();
      const prog = progressByNodeId.get(nodeId);
      if (!prog) continue;
      // CRITICAL INVARIANT: Never bypass a locked node or a node with unresolved hard prerequisites.
      if (prog.state === 'locked') continue;
      if (Array.isArray(prog.blockedBy) && prog.blockedBy.length > 0) continue;
      if (['unlocked', 'in_progress', 'completed', 'verified'].includes(prog.state)) {
        eligibleInterviewNodeIds.push(nodeId);
      }
    }
  }

  const evidenceIdempotencyKey = `int-ev:${String(session._id)}`.slice(0, 80);

  // 2. Atomic DB persistence (with standalone MongoDB fallback)
  await runWithOptionalTransaction(async (dbSession) => {
    const createOpts = dbSession ? { session: dbSession } : undefined;
    const updateOpts = dbSession ? { session: dbSession, returnDocument: 'after' } : { returnDocument: 'after' };

    const evidencePayload = {
      ownerUserId: user._id,
      clerkUserId: user.clerkUserId,
      careerGoalId: session.careerGoalId || context.goal?._id || null,
      roleId: session.roleId || context.role?.roleId || '',
      rolePathVersionId: session.rolePathVersionId || context.goal?.rolePathVersionId || null,
      roadmapId: session.roadmapId || context.roadmap?._id || null,
      roadmapVersionId: session.roadmapVersionId || context.roadmap?.activeRoadmapVersionId || null,
      evidenceType: 'interview_feedback',
      sourceFlow: 'phase10_interview',
      title: `${session.title} (${finalEvaluationData.overallScore}/100)`.slice(0, 140),
      description: finalEvaluationData.summary.slice(0, 2000),
      roleContribution: `Completed ${answeredTurns.length}/${session.totalTurns} structured mock-interview turns (${session.difficulty}).`,
      linkedNodeIds: eligibleInterviewNodeIds,
      linkedSkillIds: (session.focusSkillIds || []).slice(0, 10),
      artifacts: {
        referenceUrl: session.groundedContext?.repoUrl || '',
        liveUrl: '',
        liveUrlStatusCode: null,
        github: null,
        screenshots: [],
      },
      verification: {
        tier: evidenceTier,
        status: verificationStatus,
        score: finalEvaluationData.overallScore,
        checkedAt: now,
        nextRecheckAllowedAt: null,
        failureReasons: finalEvaluationData.passed
          ? []
          : finalEvaluationData.improvementAreas.slice(0, 4),
        passedSignals: finalEvaluationData.criteria
          .filter((c) => c.score >= INTERVIEW_PASS_THRESHOLD)
          .map((c) => `${c.label}: ${c.score}/100`),
        latestCheckId: null,
        verifierVersion: INTERVIEW_ENGINE_VERSION,
      },
      status: 'active',
      idempotencyKey: evidenceIdempotencyKey,
      submittedAt: now,
    };

    const createdEvidenceList = createOpts
      ? await deps.EvidenceItem.create([evidencePayload], createOpts)
      : [await deps.EvidenceItem.create(evidencePayload)];
    const evidenceDoc = createdEvidenceList[0];
    const evidenceId = evidenceDoc._id;

    const checkPayload = {
      ownerUserId: user._id,
      clerkUserId: user.clerkUserId,
      evidenceItemId: evidenceId,
      checkType: 'interview_rubric',
      outcome: verificationStatus,
      resultingTier: evidenceTier,
      score: finalEvaluationData.overallScore,
      signals: finalEvaluationData.criteria.map((c) => ({
        key: c.key,
        label: c.label,
        passed: c.score >= INTERVIEW_PASS_THRESHOLD,
        weight: c.weight,
        earnedPoints: c.earnedPoints,
        detail: c.feedback.slice(0, 300),
      })),
      failureReasons: finalEvaluationData.passed ? [] : finalEvaluationData.improvementAreas.slice(0, 4),
      httpStatus: null,
      durationMs: 0,
      verifierVersion: INTERVIEW_ENGINE_VERSION,
      checkedAt: now,
    };

    const createdChecks = createOpts
      ? await deps.EvidenceVerificationCheck.create([checkPayload], createOpts)
      : [await deps.EvidenceVerificationCheck.create(checkPayload)];
    const checkId = createdChecks[0]._id;

    await deps.EvidenceItem.findOneAndUpdate(
      { _id: evidenceId, ...scope },
      { $set: { 'verification.latestCheckId': checkId }, $inc: { recordVersion: 1 } },
      updateOpts,
    );

    const advancedNodeIds = [];
    if (finalEvaluationData.passed && eligibleInterviewNodeIds.length > 0 && context.roadmap?.activeRoadmapVersionId) {
      const progressByNodeId = new Map(
        context.nodeProgress.map((row) => [String(row.nodeId).toUpperCase(), row]),
      );

      for (const nodeId of eligibleInterviewNodeIds) {
        const currentProg = progressByNodeId.get(nodeId);
        if (!currentProg || currentProg.state === 'locked' || (currentProg.blockedBy || []).length > 0) {
          continue;
        }

        const nextTier = getHigherTier(currentProg.highestEvidenceTier || 'none', 'externally_validated');
        const eventIdempotencyKey = `int-node:${String(session._id)}:${nodeId}`.slice(0, 80);

        const eventPayload = {
          ownerUserId: user._id,
          clerkUserId: user.clerkUserId,
          roadmapId: context.roadmap._id,
          roadmapVersionId: context.roadmap.activeRoadmapVersionId,
          nodeId,
          eventType: 'node_verified',
          fromState: currentProg.state,
          toState: 'verified',
          evidenceId: null,
          evidenceItemId: evidenceId,
          idempotencyKey: eventIdempotencyKey,
          actorType: 'system',
          occurredAt: now,
        };

        const createdEvents = createOpts
          ? await deps.RoadmapProgressEvent.create([eventPayload], createOpts)
          : [await deps.RoadmapProgressEvent.create(eventPayload)];
        const eventId = createdEvents[0]._id;

        await deps.RoadmapNodeProgress.findOneAndUpdate(
          {
            _id: currentProg._id,
            ...scope,
            state: { $in: ['unlocked', 'in_progress', 'completed', 'verified'] },
          },
          {
            $set: {
              state: 'verified',
              verificationSource: 'interview',
              highestEvidenceTier: nextTier,
              completedAt: currentProg.completedAt || now,
              verifiedAt: now,
              lastEventAt: now,
              lastEventId: eventId,
            },
            $addToSet: { evidenceItemIds: evidenceId },
            $inc: { recordVersion: 1 },
          },
          updateOpts,
        );

        advancedNodeIds.push(nodeId);
      }

      // Refresh downstream eligibility for nodes unlocked by verifying interview_readiness
      if (advancedNodeIds.length > 0 && context.roadmapNodes.length > 0) {
        const refreshedRows = await maybeLean(
          deps.RoadmapNodeProgress.find({
            ...scope,
            roadmapId: context.roadmap._id,
            roadmapVersionId: context.roadmap.activeRoadmapVersionId,
          }),
        );
        if (Array.isArray(refreshedRows) && refreshedRows.length > 0) {
          const derived = deriveNodeEligibility(context.roadmapNodes, context.roadmapEdges, refreshedRows);
          for (const row of refreshedRows) {
            if (['in_progress', 'completed', 'verified'].includes(row.state)) continue;
            const next = derived.get(row.nodeId);
            if (!next) continue;
            if (
              row.state !== next.state
              || JSON.stringify(row.blockedBy || []) !== JSON.stringify(next.blockedBy || [])
            ) {
              await deps.RoadmapNodeProgress.findOneAndUpdate(
                { _id: row._id, ...scope },
                {
                  $set: {
                    state: next.state,
                    blockedBy: next.blockedBy || [],
                  },
                  $inc: { recordVersion: 1 },
                },
                updateOpts,
              );
            }
          }
        }
      }
    }

    const evalPayload = {
      ownerUserId: user._id,
      clerkUserId: user.clerkUserId,
      sessionId: session._id,
      roleId: session.roleId || context.role?.roleId || '',
      overallScore: finalEvaluationData.overallScore,
      passThreshold: finalEvaluationData.passThreshold,
      passed: finalEvaluationData.passed,
      readinessBand: finalEvaluationData.readinessBand,
      criteria: finalEvaluationData.criteria,
      strengths: finalEvaluationData.strengths,
      improvementAreas: finalEvaluationData.improvementAreas,
      missedConcepts: finalEvaluationData.missedConcepts,
      summary: finalEvaluationData.summary,
      disclaimer: finalEvaluationData.disclaimer,
      evaluatorMode: finalEvaluationData.evaluatorMode,
      evaluatorVersion: finalEvaluationData.evaluatorVersion,
      resultingEvidenceItemId: evidenceId,
      verificationCheckId: checkId,
      advancedNodeIds,
      evaluatedAt: now,
    };

    const createdEvals = createOpts
      ? await deps.InterviewEvaluation.create([evalPayload], createOpts)
      : [await deps.InterviewEvaluation.create(evalPayload)];
    const evalId = createdEvals[0]._id;

    await deps.InterviewSession.findOneAndUpdate(
      { _id: session._id, ...scope },
      {
        $set: {
          status: 'completed',
          evaluationId: evalId,
          resultingEvidenceItemId: evidenceId,
          verificationCheckId: checkId,
          advancedNodeIds,
          overallScore: finalEvaluationData.overallScore,
          passed: finalEvaluationData.passed,
          lastActivityAt: now,
          completedAt: now,
        },
        $inc: { recordVersion: 1 },
      },
      updateOpts,
    );
  }, deps.startSession);

  const detail = await getInterviewSessionDetail(user, sessionId, opts);
  return {
    ...detail,
    alreadyCompleted: false,
  };
}

/**
 * POST /api/v1/interviews/sessions/:sessionId/abandon
 */
export async function abandonInterviewSession(user, sessionId, opts = {}) {
  const deps = resolveDeps(opts);
  const scope = ownerFilter(user);

  const session = await maybeLean(deps.InterviewSession.findOne({ _id: sessionId, ...scope }));
  if (!session) {
    throw new InterviewError('Interview session not found.', 404, 'INTERVIEW_SESSION_NOT_FOUND');
  }
  if (session.status === 'completed') {
    throw new InterviewError('Completed interview sessions cannot be abandoned.', 409, 'INTERVIEW_SESSION_ALREADY_COMPLETED');
  }
  if (session.status === 'abandoned') {
    return { session: sanitizeSessionForClient(session), alreadyAbandoned: true };
  }

  const now = new Date();
  const updated = await maybeLean(
    deps.InterviewSession.findOneAndUpdate(
      { _id: session._id, ...scope, status: 'in_progress' },
      {
        $set: {
          status: 'abandoned',
          abandonedAt: now,
          lastActivityAt: now,
        },
        $inc: { recordVersion: 1 },
      },
      { returnDocument: 'after' },
    ),
  );

  return {
    session: sanitizeSessionForClient(updated || { ...session, status: 'abandoned', abandonedAt: now }),
    alreadyAbandoned: false,
  };
}
