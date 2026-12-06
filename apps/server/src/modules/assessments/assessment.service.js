import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { AssessmentAttempt } from '../../models/AssessmentAttempt.js';
import { AssessmentTemplate } from '../../models/AssessmentTemplate.js';
import { CareerGoal } from '../../models/CareerGoal.js';
import { CareerProfile } from '../../models/CareerProfile.js';
import { EvidenceItem } from '../../models/EvidenceItem.js';
import { EvidenceVerificationCheck } from '../../models/EvidenceVerificationCheck.js';
import { Roadmap } from '../../models/Roadmap.js';
import { RoadmapNodeProgress } from '../../models/RoadmapNodeProgress.js';
import { RoadmapProgressEvent } from '../../models/RoadmapProgressEvent.js';
import { Role } from '../../models/Role.js';
import { RoleRoadmapDefinition } from '../../models/RoleRoadmapDefinition.js';
import { RoleRoadmapEdge } from '../../models/RoleRoadmapEdge.js';
import { RoleRoadmapNode } from '../../models/RoleRoadmapNode.js';
import { RoleSkillRequirement } from '../../models/RoleSkillRequirement.js';
import { Skill } from '../../models/Skill.js';
import { upsertWithDuplicateKeyRetry } from '../../lib/mongo-upsert.js';
import { incrementRateLimitBucket } from '../../lib/distributed-store.js';
import { retryAfterSecondsForReset } from '../../middleware/rate-limit-response.js';
import { deriveNodeEligibility } from '../roadmaps/roadmap-graph-validator.js';
import { getHigherTier, getTierLabel, TIER_RANK } from '../evidence/evidence-verifier.engine.js';
import { SEEDED_ASSESSMENT_TEMPLATES } from './assessment-banks.seed.js';
import {
  ASSESSMENT_ENGINE_VERSION,
  DEFAULT_COOLDOWN_MINUTES,
  DEFAULT_PASS_THRESHOLD,
  MAX_ATTEMPTS_PER_HOUR,
  buildProjectExplanationPrompts,
  detectFastTrackGamingSignals,
  gradeProjectExplanation,
  gradeSkillSelfCheck,
  sanitizeAttemptForClient,
  selectAndShuffleQuestions,
} from './assessment-rubric.engine.js';

export class AssessmentError extends Error {
  constructor(message, statusCode = 400, code = 'ASSESSMENT_INVALID', details = undefined) {
    super(message);
    this.name = 'AssessmentError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

const PROTECTED_SELF_CHECK_NODE_TYPES = new Set(['project', 'interview_readiness', 'job_readiness']);
const ELIGIBLE_SELF_CHECK_NODE_TYPES = new Set(['skill', 'technology', 'assessment']);

let templatesSyncedInProcess = false;

function ownerFilter(user) {
  return { ownerUserId: user._id, clerkUserId: user.clerkUserId };
}

export async function reserveAssessmentAttemptQuota(
  userId,
  { nowMs = Date.now(), storeOptions = {} } = {},
) {
  const rateCheck = await incrementRateLimitBucket(
    'assessment-attempt-service',
    String(userId),
    60 * 60 * 1000,
    {
      ...storeOptions,
      nowMs,
      failureMode: 'fail-closed',
    },
  );
  const retryAfterSeconds = retryAfterSecondsForReset(
    rateCheck.resetTime,
    60 * 60 * 1000,
    nowMs,
  );

  if (rateCheck.totalHits > MAX_ATTEMPTS_PER_HOUR) {
    throw new AssessmentError(
      `You have reached the hourly limit of ${MAX_ATTEMPTS_PER_HOUR} assessment attempts. Please take a short break and try again soon.`,
      429,
      'ASSESSMENT_RATE_LIMITED',
      {
        maxAttemptsPerHour: MAX_ATTEMPTS_PER_HOUR,
        resetAt: rateCheck.resetTime.toISOString(),
        retryAfterSeconds,
      },
    );
  }

  return rateCheck;
}

function normalizeLookupToken(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9+#.-]+/g, '-');
}

/**
 * Idempotently ensures all canonical Phase 9 assessment templates exist in MongoDB.
 */
export async function ensureAssessmentTemplatesSeeded() {
  if (templatesSyncedInProcess) return;
  for (const tpl of SEEDED_ASSESSMENT_TEMPLATES) {
    await upsertWithDuplicateKeyRetry(
      AssessmentTemplate,
      { templateKey: tpl.templateKey },
      {
        $set: {
          roleId: tpl.roleId,
          skillId: tpl.skillId,
          skillAliases: tpl.skillAliases || [],
          title: tpl.title,
          description: tpl.description,
          version: tpl.version,
          passThreshold: tpl.passThreshold,
          questionCount: tpl.questionCount,
          cooldownMinutes: tpl.cooldownMinutes,
          status: tpl.status,
          items: tpl.items || [],
          rubricCriteria: tpl.rubricCriteria || [],
        },
        $setOnInsert: {
          templateKey: tpl.templateKey,
          kind: tpl.kind,
        },
      },
    );
  }
  templatesSyncedInProcess = true;
}

/**
 * Matches a roadmap node/skill to the best published skill_self_check template.
 */
export function resolveTemplateForSkill(templates, { skillId = '', skillName = '', nodeTitle = '' } = {}) {
  const skillTemplates = templates.filter((t) => t.kind === 'skill_self_check' && t.status === 'published');
  if (!skillTemplates.length) return null;

  const candidates = [
    normalizeLookupToken(skillId),
    normalizeLookupToken(skillName),
    normalizeLookupToken(nodeTitle),
  ].filter(Boolean);

  // 1. Exact skillId match
  for (const token of candidates) {
    const exact = skillTemplates.find((t) => normalizeLookupToken(t.skillId) === token);
    if (exact) return exact;
  }

  // 2. Alias match (exact or token containment)
  for (const token of candidates) {
    const aliasExact = skillTemplates.find((t) =>
      (t.skillAliases || []).some((alias) => normalizeLookupToken(alias) === token),
    );
    if (aliasExact) return aliasExact;
  }

  const GENERIC_FUZZY_WORDS = new Set([
    'architecture', 'custom', 'unknown', 'general', 'fundamentals', 'system',
    'systems', 'engineering', 'management', 'design', 'analysis', 'basics',
  ]);

  const words = new Set(
    `${skillId} ${skillName} ${nodeTitle}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .split(' ')
      .filter((w) => w.length >= 2 && !GENERIC_FUZZY_WORDS.has(w)),
  );

  for (const tpl of skillTemplates) {
    if (tpl.templateKey === 'skill_fullstack_general_v1') continue;
    const aliases = [tpl.skillId, ...(tpl.skillAliases || [])].map((a) => normalizeLookupToken(a));
    if (aliases.some((alias) => words.has(alias) || [...words].some((w) => alias.includes(w) && w.length >= 3))) {
      return tpl;
    }
  }

  // 3. Deterministic fallback to general Full-Stack Engineering template
  return skillTemplates.find((t) => t.templateKey === 'skill_fullstack_general_v1') || skillTemplates[0];
}

async function loadAssessmentContext(user) {
  await ensureAssessmentTemplatesSeeded();

  const [goal, profile, skillsCatalog, templates] = await Promise.all([
    CareerGoal.findOne({ ...ownerFilter(user), status: 'active' }).lean(),
    CareerProfile.findOne(ownerFilter(user)).select('targetRole githubUsername').lean(),
    Skill.find({ lifecycle: { $ne: 'archived' } }).select('skillId name aliases category').lean(),
    AssessmentTemplate.find({ status: 'published' }).lean(),
  ]);

  if (!goal) {
    return {
      goal: null,
      profile,
      role: null,
      requirements: [],
      roadmap: null,
      definition: null,
      roadmapNodes: [],
      roadmapEdges: [],
      nodeProgress: [],
      skillsCatalog,
      templates,
    };
  }

  const [roleDoc, requirements, roadmap] = await Promise.all([
    Role.findOne({ roleId: goal.roleId }).select('roleId title lifecycle').lean(),
    RoleSkillRequirement.find({ rolePathVersionId: goal.rolePathVersionId })
      .sort({ priority: 1, skillId: 1 })
      .lean(),
    Roadmap.findOne({
      ...ownerFilter(user),
      careerGoalId: goal._id,
      status: 'active',
    }).lean(),
  ]);

  const role = roleDoc || { roleId: goal.roleId, title: profile?.targetRole || goal.roleId };

  const definitionQuery = roadmap?.definitionId
    ? RoleRoadmapDefinition.findById(roadmap.definitionId).lean()
    : RoleRoadmapDefinition.findOne({
      rolePathVersionId: goal.rolePathVersionId,
      status: 'published',
      reviewStatus: 'approved',
      validationStatus: 'passed',
    }).sort({ graphVersion: -1 }).lean();

  const definition = await definitionQuery;
  let roadmapNodes = [];
  let roadmapEdges = [];
  let nodeProgress = [];

  if (definition?._id) {
    const queries = [
      RoleRoadmapNode.find({ definitionId: definition._id }).lean(),
      RoleRoadmapEdge.find({ definitionId: definition._id }).lean(),
    ];
    if (roadmap?.activeRoadmapVersionId) {
      queries.push(
        RoadmapNodeProgress.find({
          ...ownerFilter(user),
          roadmapVersionId: roadmap.activeRoadmapVersionId,
        }).lean(),
      );
    }
    const [nodesRes, edgesRes, progRes = []] = await Promise.all(queries);
    roadmapNodes = nodesRes;
    roadmapEdges = edgesRes;
    nodeProgress = progRes;
  }

  return {
    goal,
    profile,
    role,
    requirements,
    roadmap,
    definition,
    roadmapNodes,
    roadmapEdges,
    nodeProgress,
    skillsCatalog,
    templates,
  };
}

async function refreshRoadmapEligibility(user, context) {
  if (!context.roadmap?.activeRoadmapVersionId || !context.roadmapNodes.length) return;
  const scope = {
    ...ownerFilter(user),
    roadmapId: context.roadmap._id,
    roadmapVersionId: context.roadmap.activeRoadmapVersionId,
  };

  const rows = await RoadmapNodeProgress.find(scope).lean();
  const derived = deriveNodeEligibility(context.roadmapNodes, context.roadmapEdges, rows);
  const operations = [];

  for (const row of rows) {
    if (['in_progress', 'completed', 'verified'].includes(row.state)) continue;
    const next = derived.get(row.nodeId);
    if (!next) continue;
    if (
      row.state !== next.state
      || JSON.stringify(row.blockedBy || []) !== JSON.stringify(next.blockedBy || [])
    ) {
      operations.push({
        updateOne: {
          filter: { ...scope, _id: row._id },
          update: {
            $set: {
              state: next.state,
              blockedBy: next.blockedBy || [],
            },
            $inc: { recordVersion: 1 },
          },
        },
      });
    }
  }

  if (operations.length > 0) {
    await RoadmapNodeProgress.bulkWrite(operations, { ordered: false });
  }
}

function summarizeLatestAttempt(attempt, nowMs) {
  if (!attempt) {
    return {
      latestAttempt: null,
      inProgressAttemptId: null,
      cooldownUntil: null,
      inCooldown: false,
      cooldownRemainingSeconds: 0,
    };
  }

  const inProgressAttemptId = attempt.status === 'in_progress' ? String(attempt._id) : null;
  const cooldownMs = attempt.cooldownUntil ? new Date(attempt.cooldownUntil).getTime() : 0;
  const inCooldown = Boolean(!attempt.passed && attempt.status === 'graded' && cooldownMs > nowMs);
  const cooldownRemainingSeconds = inCooldown ? Math.ceil((cooldownMs - nowMs) / 1000) : 0;

  return {
    latestAttempt: {
      id: String(attempt._id),
      status: attempt.status,
      score: attempt.score,
      passed: attempt.passed,
      startedAt: attempt.startedAt instanceof Date ? attempt.startedAt.toISOString() : attempt.startedAt,
      submittedAt: attempt.submittedAt instanceof Date ? attempt.submittedAt.toISOString() : (attempt.submittedAt || null),
    },
    inProgressAttemptId,
    cooldownUntil: inCooldown ? new Date(cooldownMs).toISOString() : null,
    inCooldown,
    cooldownRemainingSeconds,
  };
}

/**
 * GET /api/v1/assessments/available
 * Returns eligible Project-Explanation Checks (active GitHub EvidenceItems) and
 * Skill Self-Checks (active role/roadmap skill & tech nodes), plus recent attempts and hourly quota.
 */
export async function listAvailableAssessments(user) {
  const context = await loadAssessmentContext(user);
  const now = new Date();
  const nowMs = now.getTime();
  const oneHourAgo = new Date(nowMs - 60 * 60 * 1000);

  const [evidenceItems, attempts, attemptsLastHour] = await Promise.all([
    EvidenceItem.find({
      ...ownerFilter(user),
      status: 'active',
    }).sort({ submittedAt: -1 }).limit(100).lean(),
    AssessmentAttempt.find(ownerFilter(user))
      .sort({ createdAt: -1 })
      .limit(60)
      .lean(),
    AssessmentAttempt.countDocuments({
      ...ownerFilter(user),
      createdAt: { $gte: oneHourAgo },
    }),
  ]);

  const skillNameById = new Map(
    (context.skillsCatalog || []).map((s) => [String(s.skillId).toLowerCase(), s.name]),
  );
  const nodeTitleById = new Map(
    (context.roadmapNodes || []).map((n) => [String(n.nodeId).toUpperCase(), n.title]),
  );
  const progressByNodeId = new Map(
    (context.nodeProgress || []).map((p) => [String(p.nodeId).toUpperCase(), p]),
  );

  // Latest attempt lookup by evidenceItemId or nodeId/skillId
  const latestByEvidenceId = new Map();
  const latestByNodeId = new Map();
  const latestBySkillId = new Map();
  for (const att of attempts) {
    if (att.targetEvidenceItemId && !latestByEvidenceId.has(String(att.targetEvidenceItemId))) {
      latestByEvidenceId.set(String(att.targetEvidenceItemId), att);
    }
    if (att.targetNodeId && !latestByNodeId.has(String(att.targetNodeId).toUpperCase())) {
      latestByNodeId.set(String(att.targetNodeId).toUpperCase(), att);
    }
    if (att.targetSkillId && !latestBySkillId.has(String(att.targetSkillId).toLowerCase())) {
      latestBySkillId.set(String(att.targetSkillId).toLowerCase(), att);
    }
  }

  // 1. Project-Explanation Checks for active GitHub EvidenceItems
  const projectTemplate = context.templates.find((t) => t.kind === 'project_explanation') || null;
  const projectChecks = [];
  for (const item of evidenceItems) {
    const github = item.artifacts?.github;
    if (!github?.repoUrl) continue;

    const tier = item.verification?.tier || 'self_reported';
    const gamingSignals = detectFastTrackGamingSignals(item);
    const attemptSummary = summarizeLatestAttempt(latestByEvidenceId.get(String(item._id)), nowMs);
    const isSystemOrHigher = (TIER_RANK[tier] || 0) >= TIER_RANK.system_verified;

    projectChecks.push({
      targetEvidenceItemId: String(item._id),
      title: item.title,
      repoFullName: github.owner && github.repo ? `${github.owner}/${github.repo}` : item.title,
      repoUrl: github.repoUrl,
      detectedLanguages: github.detectedLanguages || [],
      detectedDependencies: (github.detectedDependencies || []).slice(0, 8),
      linkedNodes: (item.linkedNodeIds || []).map((nid) => ({
        nodeId: nid,
        title: nodeTitleById.get(String(nid).toUpperCase()) || nid,
      })),
      fastTrackedCount: item.fastTrack?.creditedNodeIds?.length || 0,
      currentTier: tier,
      currentTierLabel: getTierLabel(tier),
      isAssessmentVerified: tier === 'externally_validated',
      eligibleToStart: isSystemOrHigher,
      ineligibleReason: isSystemOrHigher
        ? ''
        : 'Pass System Verification (Tier 3) in your Evidence Ledger before defending project ownership.',
      gamingSignals,
      passThreshold: projectTemplate?.passThreshold ?? DEFAULT_PASS_THRESHOLD,
      promptCount: projectTemplate?.questionCount ?? 3,
      cooldownMinutes: projectTemplate?.cooldownMinutes ?? DEFAULT_COOLDOWN_MINUTES,
      ...attemptSummary,
    });
  }

  // Sort high-priority ownership checks first, then unverified Tier 3 projects, then already Tier 4
  projectChecks.sort((a, b) =>
    Number(b.gamingSignals.highPriorityForNba) - Number(a.gamingSignals.highPriorityForNba)
    || Number(a.isAssessmentVerified) - Number(b.isAssessmentVerified)
    || Number(b.eligibleToStart) - Number(a.eligibleToStart),
  );

  // 2. Skill Self-Checks for active roadmap skill/technology nodes
  const highestTierBySkill = new Map();
  for (const item of evidenceItems) {
    const tier = item.verification?.tier || 'self_reported';
    for (const sid of item.linkedSkillIds || []) {
      const k = String(sid).toLowerCase();
      highestTierBySkill.set(k, getHigherTier(highestTierBySkill.get(k) || 'none', tier));
    }
  }

  const skillChecks = [];
  const seenKeys = new Set();

  for (const node of context.roadmapNodes || []) {
    if (node.availability !== 'available') continue;
    if (!ELIGIBLE_SELF_CHECK_NODE_TYPES.has(node.nodeType)) continue;

    const nodeId = String(node.nodeId).toUpperCase();
    const skillId = String(node.skillId || '').toLowerCase();
    const skillName = skillNameById.get(skillId) || node.title;
    const progress = progressByNodeId.get(nodeId) || null;
    const matchedTemplate = resolveTemplateForSkill(context.templates, {
      skillId,
      skillName,
      nodeTitle: node.title,
    });
    if (!matchedTemplate) continue;

    let currentTier = progress?.highestEvidenceTier || 'none';
    if (skillId && highestTierBySkill.has(skillId)) {
      currentTier = getHigherTier(currentTier, highestTierBySkill.get(skillId));
    }
    if (currentTier === 'none' && progress?.state === 'completed') currentTier = 'self_reported';
    if (currentTier === 'none' && progress?.state === 'verified') currentTier = 'system_verified';

    const latestAttemptDoc = latestByNodeId.get(nodeId) || (skillId ? latestBySkillId.get(skillId) : null);
    const attemptSummary = summarizeLatestAttempt(latestAttemptDoc, nowMs);

    seenKeys.add(nodeId);
    skillChecks.push({
      targetNodeId: nodeId,
      targetSkillId: skillId,
      targetSkillName: skillName,
      title: node.title,
      nodeType: node.nodeType,
      nodeState: progress?.state || 'unlocked',
      templateKey: matchedTemplate.templateKey,
      templateTitle: matchedTemplate.title,
      questionCount: matchedTemplate.questionCount || 5,
      passThreshold: matchedTemplate.passThreshold ?? DEFAULT_PASS_THRESHOLD,
      cooldownMinutes: matchedTemplate.cooldownMinutes ?? DEFAULT_COOLDOWN_MINUTES,
      currentTier,
      currentTierLabel: getTierLabel(currentTier),
      isAssessmentVerified: currentTier === 'externally_validated',
      ...attemptSummary,
    });
  }

  // If roadmap not initialized yet, still offer checks for active role requirements
  if (skillChecks.length === 0 && context.requirements.length > 0) {
    for (const req of context.requirements) {
      const skillId = String(req.skillId || '').toLowerCase();
      if (!skillId || seenKeys.has(skillId)) continue;
      seenKeys.add(skillId);
      const skillName = skillNameById.get(skillId) || skillId;
      const matchedTemplate = resolveTemplateForSkill(context.templates, { skillId, skillName });
      if (!matchedTemplate) continue;
      const currentTier = highestTierBySkill.get(skillId) || 'none';
      const attemptSummary = summarizeLatestAttempt(latestBySkillId.get(skillId), nowMs);

      skillChecks.push({
        targetNodeId: '',
        targetSkillId: skillId,
        targetSkillName: skillName,
        title: skillName,
        nodeType: 'skill',
        nodeState: 'unlocked',
        templateKey: matchedTemplate.templateKey,
        templateTitle: matchedTemplate.title,
        questionCount: matchedTemplate.questionCount || 5,
        passThreshold: matchedTemplate.passThreshold ?? DEFAULT_PASS_THRESHOLD,
        cooldownMinutes: matchedTemplate.cooldownMinutes ?? DEFAULT_COOLDOWN_MINUTES,
        currentTier,
        currentTierLabel: getTierLabel(currentTier),
        isAssessmentVerified: currentTier === 'externally_validated',
        ...attemptSummary,
      });
    }
  }

  // Sort: in-progress / completed / system_verified awaiting Tier 4 first, then unlocked, then already Tier 4
  const stateOrder = { in_progress: 0, completed: 1, verified: 2, unlocked: 3, locked: 4 };
  skillChecks.sort((a, b) =>
    Number(a.isAssessmentVerified) - Number(b.isAssessmentVerified)
    || (stateOrder[a.nodeState] ?? 5) - (stateOrder[b.nodeState] ?? 5)
    || a.title.localeCompare(b.title),
  );

  const passedAttemptsCount = attempts.filter((a) => a.status === 'graded' && a.passed).length;
  const gradedAttemptsCount = attempts.filter((a) => a.status === 'graded').length;
  const assessmentVerifiedProjects = projectChecks.filter((p) => p.isAssessmentVerified).length;
  const assessmentVerifiedSkills = skillChecks.filter((s) => s.isAssessmentVerified).length;

  return {
    status: context.goal ? 'ready' : 'no_active_goal',
    role: context.role ? { roleId: context.role.roleId, title: context.role.title } : null,
    roadmapInitialized: Boolean(context.roadmap?.activeRoadmapVersionId),
    rateLimit: {
      attemptsUsedLastHour: attemptsLastHour,
      maxAttemptsPerHour: MAX_ATTEMPTS_PER_HOUR,
      remainingThisHour: Math.max(0, MAX_ATTEMPTS_PER_HOUR - attemptsLastHour),
    },
    summary: {
      assessmentVerifiedSkills,
      totalSkillChecks: skillChecks.length,
      assessmentVerifiedProjects,
      totalProjectChecks: projectChecks.length,
      flaggedProjectsNeedingDefense: projectChecks.filter((p) => p.gamingSignals.highPriorityForNba).length,
      passedAttemptsCount,
      gradedAttemptsCount,
    },
    projectChecks,
    skillChecks,
    recentAttempts: attempts.slice(0, 10).map((att) => ({
      id: String(att._id),
      attemptType: att.attemptType,
      targetTitle: att.targetTitle,
      targetNodeId: att.targetNodeId || '',
      targetEvidenceItemId: att.targetEvidenceItemId ? String(att.targetEvidenceItemId) : null,
      status: att.status,
      score: att.score,
      passed: att.passed,
      passThreshold: att.passThreshold,
      startedAt: att.startedAt instanceof Date ? att.startedAt.toISOString() : att.startedAt,
      submittedAt: att.submittedAt instanceof Date ? att.submittedAt.toISOString() : (att.submittedAt || null),
    })),
  };
}

/**
 * POST /api/v1/assessments/attempts
 * Starts a new owner-scoped attempt (or resumes an active in_progress attempt for the same target).
 * Enforces hourly attempt rate limit (5/hr) and 15-min post-failure cooldown.
 * NEVER leaks answer keys or grading rubrics in the returned payload.
 */
export async function startAssessmentAttempt(user, input) {
  const idempotencyKey = input.idempotencyKey || `att:${crypto.randomUUID()}`;
  const existingByKey = await AssessmentAttempt.findOne({
    ...ownerFilter(user),
    idempotencyKey,
  }).lean();
  if (existingByKey) {
    return {
      alreadyProcessed: true,
      attempt: sanitizeAttemptForClient(existingByKey),
    };
  }

  const context = await loadAssessmentContext(user);
  const now = new Date();
  const nowMs = now.getTime();

  let targetNode = null;
  let targetSkillId = String(input.targetSkillId || '').trim().toLowerCase();
  let targetSkillName = '';
  let targetEvidenceItem = null;
  let targetTitle = '';
  let template = null;

  const skillNameById = new Map(
    (context.skillsCatalog || []).map((s) => [String(s.skillId).toLowerCase(), s.name]),
  );

  if (input.attemptType === 'project_explanation') {
    targetEvidenceItem = await EvidenceItem.findOne({
      _id: input.targetEvidenceItemId,
      ...ownerFilter(user),
      status: 'active',
    }).lean();

    if (!targetEvidenceItem) {
      throw new AssessmentError('Project evidence item not found.', 404, 'EVIDENCE_NOT_FOUND');
    }
    if (!targetEvidenceItem.artifacts?.github?.repoUrl) {
      throw new AssessmentError(
        'Project-Explanation Checks require a submitted GitHub repository evidence item.',
        400,
        'GITHUB_EVIDENCE_REQUIRED',
      );
    }
    const tier = targetEvidenceItem.verification?.tier || 'self_reported';
    if ((TIER_RANK[tier] || 0) < TIER_RANK.system_verified) {
      throw new AssessmentError(
        'Verify this GitHub repository to System Verified (Tier 3) before starting a Project-Explanation Check.',
        409,
        'SYSTEM_VERIFICATION_REQUIRED',
      );
    }

    template = context.templates.find((t) => t.kind === 'project_explanation');
    if (!template) {
      throw new AssessmentError('Project-Explanation template is unavailable.', 503, 'ASSESSMENT_TEMPLATE_UNAVAILABLE');
    }
    targetTitle = targetEvidenceItem.title;
  } else {
    const normalizedNodeId = String(input.targetNodeId || '').trim().toUpperCase();
    if (normalizedNodeId) {
      targetNode = (context.roadmapNodes || []).find(
        (n) => String(n.nodeId).toUpperCase() === normalizedNodeId,
      );
      if (!targetNode) {
        throw new AssessmentError('Roadmap activity not found for your active role.', 404, 'ROADMAP_NODE_NOT_FOUND');
      }
      if (PROTECTED_SELF_CHECK_NODE_TYPES.has(targetNode.nodeType)) {
        throw new AssessmentError(
          'Capstone projects, interview readiness, and job readiness milestones cannot be bypassed with a quick skill self-check.',
          400,
          'PROTECTED_MILESTONE_NODE',
        );
      }
      if (targetNode.availability !== 'available') {
        throw new AssessmentError('This roadmap activity is not currently available.', 400, 'NODE_UNAVAILABLE');
      }
      targetSkillId = String(targetNode.skillId || targetSkillId).toLowerCase();
      targetSkillName = skillNameById.get(targetSkillId) || targetNode.title;
      targetTitle = targetNode.title;
    } else {
      targetSkillName = skillNameById.get(targetSkillId) || targetSkillId;
      targetTitle = targetSkillName;
    }

    template = resolveTemplateForSkill(context.templates, {
      skillId: targetSkillId,
      skillName: targetSkillName,
      nodeTitle: targetTitle,
    });
    if (!template) {
      throw new AssessmentError('No skill self-check template is available for this skill.', 404, 'ASSESSMENT_TEMPLATE_NOT_FOUND');
    }
  }

  // Check for an existing recent in_progress attempt on the same target to resume seamlessly
  const targetMatchFilter = input.attemptType === 'project_explanation'
    ? { targetEvidenceItemId: targetEvidenceItem._id }
    : (targetNode ? { targetNodeId: String(targetNode.nodeId).toUpperCase() } : { targetSkillId });

  const twoHoursAgo = new Date(nowMs - 2 * 60 * 60 * 1000);
  const activeInProgress = await AssessmentAttempt.findOne({
    ...ownerFilter(user),
    attemptType: input.attemptType,
    ...targetMatchFilter,
    status: 'in_progress',
    startedAt: { $gte: twoHoursAgo },
  }).sort({ createdAt: -1 }).lean();

  if (activeInProgress) {
    return {
      alreadyProcessed: false,
      resumed: true,
      attempt: sanitizeAttemptForClient(activeInProgress),
    };
  }

  // Enforce 15-minute cooldown after a failed attempt on the same target
  const latestGradedOnTarget = await AssessmentAttempt.findOne({
    ...ownerFilter(user),
    attemptType: input.attemptType,
    ...targetMatchFilter,
    status: 'graded',
  }).sort({ submittedAt: -1, createdAt: -1 }).lean();

  if (
    latestGradedOnTarget
    && !latestGradedOnTarget.passed
    && latestGradedOnTarget.cooldownUntil
    && new Date(latestGradedOnTarget.cooldownUntil).getTime() > nowMs
  ) {
    const remainingSec = Math.ceil((new Date(latestGradedOnTarget.cooldownUntil).getTime() - nowMs) / 1000);
    const remainingMin = Math.max(1, Math.ceil(remainingSec / 60));
    throw new AssessmentError(
      `Review the missed concepts first — you can retry this check in ${remainingMin} minute${remainingMin === 1 ? '' : 's'}.`,
      429,
      'ASSESSMENT_COOLDOWN_ACTIVE',
      {
        cooldownUntil: new Date(latestGradedOnTarget.cooldownUntil).toISOString(),
        cooldownRemainingSeconds: remainingSec,
      },
    );
  }

  // Reserve atomically so concurrent starts cannot exceed the hourly cap.
  await reserveAssessmentAttemptQuota(user._id, { nowMs });

  // Build rotated servedItems + strictly server-side gradingKey
  let servedItems = [];
  let gradingKey = [];
  let repoContextSnapshot = null;

  if (input.attemptType === 'project_explanation') {
    const built = buildProjectExplanationPrompts(targetEvidenceItem);
    servedItems = built.servedItems;
    gradingKey = built.gradingKey;
    repoContextSnapshot = built.repoContextSnapshot;
  } else {
    const requestedCount = Number(input.questionCount) || template.questionCount || 5;
    const retryIds = Array.isArray(input.retryItemIds) ? input.retryItemIds.filter(Boolean) : [];
    let itemPool = [...(template.items || [])];

    // If user requested a fuller multi-domain diagnostic (e.g. Full 12 Qs) or retry items live in peer templates,
    // gather non-duplicate questions from peer published skill_self_check templates.
    if (itemPool.length < requestedCount || retryIds.length > 0) {
      const seenItemIds = new Set(itemPool.map((it) => String(it.itemId)));
      const peerTemplates = (context.templates || []).filter(
        (t) => t.kind === 'skill_self_check' && t.status === 'published' && t.templateKey !== template.templateKey,
      );
      for (const peer of peerTemplates) {
        for (const it of peer.items || []) {
          const idStr = String(it.itemId);
          if (!seenItemIds.has(idStr)) {
            seenItemIds.add(idStr);
            itemPool.push(it);
          }
        }
      }
    }

    if (retryIds.length > 0) {
      const retrySet = new Set(retryIds.map(String));
      const matchedRetry = itemPool.filter((it) => retrySet.has(String(it.itemId)));
      if (matchedRetry.length > 0) {
        itemPool = matchedRetry;
      }
    }

    const priorItemIds = retryIds.length > 0
      ? []
      : (latestGradedOnTarget?.servedItems || []).map((it) => it.itemId);
    const built = selectAndShuffleQuestions({
      templateItems: itemPool,
      count: retryIds.length > 0 ? Math.min(itemPool.length, requestedCount) : requestedCount,
      seed: `${user._id}:${template.templateKey}:${nowMs}:${crypto.randomBytes(6).toString('hex')}`,
      excludeItemIds: priorItemIds,
    });
    servedItems = built.servedItems;
    gradingKey = built.gradingKey;
  }

  const created = await AssessmentAttempt.create({
    ...ownerFilter(user),
    attemptType: input.attemptType,
    templateId: template._id,
    templateKey: template.templateKey,
    templateVersion: template.version || 1,
    careerGoalId: context.goal?._id || null,
    roleId: context.role?.roleId || '',
    rolePathVersionId: context.goal?.rolePathVersionId || null,
    roadmapId: context.roadmap?._id || null,
    roadmapVersionId: context.roadmap?.activeRoadmapVersionId || null,
    targetNodeId: targetNode ? String(targetNode.nodeId).toUpperCase() : '',
    targetSkillId,
    targetSkillName,
    targetEvidenceItemId: targetEvidenceItem?._id || null,
    targetTitle,
    passThreshold: template.passThreshold ?? DEFAULT_PASS_THRESHOLD,
    cooldownMinutes: template.cooldownMinutes ?? DEFAULT_COOLDOWN_MINUTES,
    status: 'in_progress',
    servedItems,
    gradingKey,
    repoContextSnapshot,
    responses: [],
    score: null,
    passed: null,
    rubricBreakdown: [],
    missedConcepts: [],
    antiGamingFlags: [],
    resultingEvidenceItemId: null,
    verificationCheckId: null,
    promotedNodeIds: [],
    cooldownUntil: null,
    idempotencyKey,
    startedAt: now,
    submittedAt: null,
  });

  return {
    alreadyProcessed: false,
    resumed: false,
    attempt: sanitizeAttemptForClient(created.toObject()),
  };
}

/**
 * POST /api/v1/assessments/attempts/:attemptId/submit
 * Deterministically grades the attempt (zero external LLM calls).
 * Atomically promotes EvidenceItem, EvidenceVerificationCheck, RoadmapNodeProgress,
 * and RoadmapProgressEvent inside a MongoDB transaction when passed.
 */
export async function submitAssessmentAttempt(user, attemptId, { responses }) {
  const attempt = await AssessmentAttempt.findOne({
    _id: attemptId,
    ...ownerFilter(user),
  }).lean();

  if (!attempt) {
    throw new AssessmentError('Assessment attempt not found.', 404, 'ASSESSMENT_ATTEMPT_NOT_FOUND');
  }

  if (attempt.status === 'graded') {
    return {
      alreadyGraded: true,
      attempt: sanitizeAttemptForClient(attempt),
    };
  }

  const context = await loadAssessmentContext(user);
  const nodeById = new Map(
    (context.roadmapNodes || []).map((n) => [String(n.nodeId).toUpperCase(), n]),
  );

  // Determine roadmap node link for missed-concept guidance
  let recommendedNodeId = attempt.targetNodeId || '';
  let recommendedNodeTitle = recommendedNodeId ? (nodeById.get(recommendedNodeId)?.title || attempt.targetTitle) : '';
  if (!recommendedNodeId && attempt.targetSkillId) {
    const matchedNode = (context.roadmapNodes || []).find(
      (n) => String(n.skillId || '').toLowerCase() === String(attempt.targetSkillId).toLowerCase(),
    );
    if (matchedNode) {
      recommendedNodeId = String(matchedNode.nodeId).toUpperCase();
      recommendedNodeTitle = matchedNode.title;
    }
  } else if (!recommendedNodeId && attempt.repoContextSnapshot?.linkedNodeIds?.length > 0) {
    const firstLinked = String(attempt.repoContextSnapshot.linkedNodeIds[0]).toUpperCase();
    recommendedNodeId = firstLinked;
    recommendedNodeTitle = nodeById.get(firstLinked)?.title || firstLinked;
  }

  // Pure deterministic grading (strictly zero external LLM/network calls)
  const graded = attempt.attemptType === 'project_explanation'
    ? gradeProjectExplanation({
      servedItems: attempt.servedItems,
      repoContext: attempt.repoContextSnapshot || {},
      responses,
      passThreshold: attempt.passThreshold ?? DEFAULT_PASS_THRESHOLD,
      recommendedNodeId,
      recommendedNodeTitle,
    })
    : gradeSkillSelfCheck({
      servedItems: attempt.servedItems,
      gradingKey: attempt.gradingKey,
      responses,
      passThreshold: attempt.passThreshold ?? DEFAULT_PASS_THRESHOLD,
      recommendedNodeId,
      recommendedNodeTitle,
    });

  const now = new Date();
  const cooldownUntil = graded.passed
    ? null
    : new Date(now.getTime() + (attempt.cooldownMinutes ?? DEFAULT_COOLDOWN_MINUTES) * 60 * 1000);

  // Identify nodes & skills to promote on pass
  const candidateNodeIds = new Set();
  const candidateSkillIds = new Set();
  if (attempt.targetNodeId) candidateNodeIds.add(String(attempt.targetNodeId).toUpperCase());
  if (attempt.targetSkillId) candidateSkillIds.add(String(attempt.targetSkillId).toLowerCase());
  if (attempt.repoContextSnapshot) {
    for (const nid of attempt.repoContextSnapshot.linkedNodeIds || []) {
      candidateNodeIds.add(String(nid).toUpperCase());
    }
    for (const sid of attempt.repoContextSnapshot.linkedSkillIds || []) {
      candidateSkillIds.add(String(sid).toLowerCase());
    }
  }

  // Never allow skill/project assessments to promote protected interview/job readiness milestones
  const promotableNodeIds = [...candidateNodeIds].filter((nid) => {
    const node = nodeById.get(nid);
    if (!node) return true;
    return !['interview_readiness', 'job_readiness'].includes(node.nodeType);
  });

  const session = await mongoose.startSession();
  let updatedAttemptObj = null;

  try {
    await session.withTransaction(async () => {
      const liveAttempt = await AssessmentAttempt.findOne({
        _id: attempt._id,
        ...ownerFilter(user),
      }).session(session);

      if (!liveAttempt) {
        throw new AssessmentError('Assessment attempt not found.', 404, 'ASSESSMENT_ATTEMPT_NOT_FOUND');
      }
      if (liveAttempt.status === 'graded') {
        updatedAttemptObj = liveAttempt.toObject();
        return;
      }

      liveAttempt.responses = responses.map((r) => ({
        itemId: r.itemId,
        selectedOptionId: r.selectedOptionId || '',
        answerText: r.answerText || '',
      }));
      liveAttempt.status = 'graded';
      liveAttempt.score = graded.score;
      liveAttempt.passed = graded.passed;
      liveAttempt.rubricBreakdown = graded.rubricBreakdown;
      liveAttempt.missedConcepts = graded.missedConcepts;
      liveAttempt.antiGamingFlags = graded.antiGamingFlags || [];
      liveAttempt.cooldownUntil = cooldownUntil;
      liveAttempt.submittedAt = now;

      if (graded.passed) {
        const evidenceSignals = graded.rubricBreakdown.map((row) => ({
          key: row.key.slice(0, 60),
          label: row.label.slice(0, 140),
          passed: Boolean(row.passed),
          weight: row.maxPoints,
          earnedPoints: row.earnedPoints,
          detail: row.feedback.slice(0, 300),
        }));
        const passedSignalLabels = graded.rubricBreakdown
          .filter((r) => r.passed)
          .map((r) => r.label)
          .slice(0, 8);

        const assessmentSummaryDesc = attempt.attemptType === 'project_explanation'
          ? `Passed deterministic 3-prompt Project-Explanation Check (${graded.score}/100) for "${attempt.targetTitle}", confirming architecture, stack tradeoffs, and debugging ownership.`
          : `Passed deterministic Skill Self-Check (${graded.score}/100) for "${attempt.targetTitle}" (${graded.correctCount}/${graded.totalCount} objective checks).`;

        const [assessmentEvidence] = await EvidenceItem.create(
          [{
            ...ownerFilter(user),
            careerGoalId: attempt.careerGoalId || context.goal?._id || null,
            roleId: attempt.roleId || context.role?.roleId || '',
            rolePathVersionId: attempt.rolePathVersionId || context.goal?.rolePathVersionId || null,
            roadmapId: attempt.roadmapId || context.roadmap?._id || null,
            roadmapVersionId: attempt.roadmapVersionId || context.roadmap?.activeRoadmapVersionId || null,
            evidenceType: 'assessment_result',
            sourceFlow: 'phase9_assessment',
            title: attempt.attemptType === 'project_explanation'
              ? `Ownership Verified: ${attempt.targetTitle}`.slice(0, 140)
              : `Skill Self-Check Passed: ${attempt.targetTitle}`.slice(0, 140),
            description: assessmentSummaryDesc,
            roleContribution: attempt.attemptType === 'project_explanation'
              ? 'Verified via structured 3-prompt architecture, stack tradeoff, and debugging defense.'
              : 'Verified via deterministic objective technical check.',
            linkedNodeIds: promotableNodeIds,
            linkedSkillIds: [...candidateSkillIds].sort(),
            artifacts: {
              referenceUrl: attempt.repoContextSnapshot?.repoUrl || '',
              liveUrl: '',
              liveUrlStatusCode: null,
              github: null,
              screenshots: [],
            },
            verification: {
              tier: 'externally_validated',
              status: 'passed',
              score: graded.score,
              checkedAt: now,
              nextRecheckAllowedAt: null,
              failureReasons: [],
              passedSignals: passedSignalLabels,
              latestCheckId: null,
              verifierVersion: ASSESSMENT_ENGINE_VERSION,
            },
            fastTrack: {
              applied: false,
              creditedNodeIds: [],
              creditedSkillIds: [],
              skippedReasons: [],
              appliedAt: null,
            },
            status: 'active',
            idempotencyKey: `phase9:${String(liveAttempt._id)}`.slice(0, 80),
            submittedAt: now,
          }],
          { session },
        );

        const [verificationCheck] = await EvidenceVerificationCheck.create(
          [{
            ...ownerFilter(user),
            evidenceItemId: assessmentEvidence._id,
            checkType: 'assessment_link',
            outcome: 'passed',
            resultingTier: 'externally_validated',
            score: graded.score,
            signals: evidenceSignals,
            failureReasons: [],
            httpStatus: null,
            durationMs: 0,
            verifierVersion: ASSESSMENT_ENGINE_VERSION,
            checkedAt: now,
          }],
          { session },
        );

        assessmentEvidence.verification.latestCheckId = verificationCheck._id;
        await assessmentEvidence.save({ session });

        // If project_explanation, promote the target GitHub EvidenceItem itself to Tier 4
        if (attempt.attemptType === 'project_explanation' && attempt.targetEvidenceItemId) {
          const targetProject = await EvidenceItem.findOne({
            _id: attempt.targetEvidenceItemId,
            ...ownerFilter(user),
            status: 'active',
          }).session(session);

          if (targetProject) {
            const [projectCheck] = await EvidenceVerificationCheck.create(
              [{
                ...ownerFilter(user),
                evidenceItemId: targetProject._id,
                checkType: 'assessment_link',
                outcome: 'passed',
                resultingTier: 'externally_validated',
                score: graded.score,
                signals: evidenceSignals,
                failureReasons: [],
                httpStatus: null,
                durationMs: 0,
                verifierVersion: ASSESSMENT_ENGINE_VERSION,
                checkedAt: now,
              }],
              { session },
            );

            targetProject.verification.tier = 'externally_validated';
            targetProject.verification.status = 'passed';
            targetProject.verification.score = Math.max(targetProject.verification.score || 0, graded.score);
            targetProject.verification.checkedAt = now;
            targetProject.verification.latestCheckId = projectCheck._id;
            const existingSignals = new Set(targetProject.verification.passedSignals || []);
            existingSignals.add('Project ownership verified via Phase 9 rubric');
            targetProject.verification.passedSignals = [...existingSignals];
            targetProject.verification.failureReasons = [];
            await targetProject.save({ session });
          }
        }

        // Promote linked RoadmapNodeProgress rows atomically
        const promotedNodes = [];
        const activeRoadmapVersionId = attempt.roadmapVersionId || context.roadmap?.activeRoadmapVersionId;
        const activeRoadmapId = attempt.roadmapId || context.roadmap?._id;

        if (activeRoadmapVersionId && activeRoadmapId && promotableNodeIds.length > 0) {
          for (const nid of promotableNodeIds) {
            const progress = await RoadmapNodeProgress.findOne({
              ...ownerFilter(user),
              roadmapVersionId: activeRoadmapVersionId,
              nodeId: nid,
            }).session(session);

            if (!progress) continue;

            const prevState = progress.state;
            if (!progress.evidenceItemIds.some((id) => String(id) === String(assessmentEvidence._id))) {
              progress.evidenceItemIds.push(assessmentEvidence._id);
            }
            progress.state = 'verified';
            progress.verificationSource = 'assessment';
            progress.highestEvidenceTier = 'externally_validated';
            progress.startedAt = progress.startedAt || now;
            progress.completedAt = progress.completedAt || now;
            progress.verifiedAt = now;
            progress.lastEventAt = now;

            const [evt] = await RoadmapProgressEvent.create(
              [{
                ...ownerFilter(user),
                roadmapId: activeRoadmapId,
                roadmapVersionId: activeRoadmapVersionId,
                nodeId: nid,
                eventType: 'node_verified',
                fromState: prevState,
                toState: 'verified',
                evidenceItemId: assessmentEvidence._id,
                idempotencyKey: `p9:${String(liveAttempt._id)}:${nid}`.slice(0, 80),
                actorType: 'system',
                occurredAt: now,
              }],
              { session },
            );

            progress.lastEventId = evt._id;
            await progress.save({ session });
            promotedNodes.push(nid);
          }
        }

        liveAttempt.resultingEvidenceItemId = assessmentEvidence._id;
        liveAttempt.verificationCheckId = verificationCheck._id;
        liveAttempt.promotedNodeIds = promotedNodes;
      }

      await liveAttempt.save({ session });
      updatedAttemptObj = liveAttempt.toObject();
    });
  } finally {
    await session.endSession();
  }

  // Refresh downstream roadmap node eligibility outside the transaction
  if (graded.passed && promotableNodeIds.length > 0 && context.roadmap?.activeRoadmapVersionId) {
    await refreshRoadmapEligibility(user, context);
  }

  return {
    alreadyGraded: false,
    attempt: sanitizeAttemptForClient(updatedAttemptObj),
  };
}

/**
 * GET /api/v1/assessments/attempts
 * Lists owner-scoped attempt summaries (never leaks gradingKey).
 */
export async function listAssessmentAttempts(user, { attemptType = 'all', status = 'all', limit = 20 } = {}) {
  const filter = { ...ownerFilter(user) };
  if (attemptType && attemptType !== 'all') filter.attemptType = attemptType;
  if (status && status !== 'all') filter.status = status;

  const docs = await AssessmentAttempt.find(filter)
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();

  return {
    items: docs.map((doc) => ({
      id: String(doc._id),
      attemptType: doc.attemptType,
      templateKey: doc.templateKey,
      targetNodeId: doc.targetNodeId || '',
      targetSkillId: doc.targetSkillId || '',
      targetEvidenceItemId: doc.targetEvidenceItemId ? String(doc.targetEvidenceItemId) : null,
      targetTitle: doc.targetTitle,
      status: doc.status,
      score: doc.status === 'graded' ? doc.score : null,
      passed: doc.status === 'graded' ? doc.passed : null,
      passThreshold: doc.passThreshold,
      missedConceptsCount: doc.status === 'graded' ? (doc.missedConcepts?.length || 0) : 0,
      promotedNodeIds: doc.status === 'graded' ? (doc.promotedNodeIds || []) : [],
      startedAt: doc.startedAt instanceof Date ? doc.startedAt.toISOString() : doc.startedAt,
      submittedAt: doc.submittedAt instanceof Date ? doc.submittedAt.toISOString() : (doc.submittedAt || null),
      cooldownUntil: doc.cooldownUntil instanceof Date ? doc.cooldownUntil.toISOString() : (doc.cooldownUntil || null),
    })),
  };
}

/**
 * GET /api/v1/assessments/attempts/:attemptId
 * Returns owner-scoped attempt detail (strictly sanitized — zero answer leakage while in_progress).
 */
export async function getAssessmentAttemptDetail(user, attemptId) {
  const doc = await AssessmentAttempt.findOne({
    _id: attemptId,
    ...ownerFilter(user),
  }).lean();

  if (!doc) {
    throw new AssessmentError('Assessment attempt not found.', 404, 'ASSESSMENT_ATTEMPT_NOT_FOUND');
  }

  return {
    attempt: sanitizeAttemptForClient(doc),
  };
}
