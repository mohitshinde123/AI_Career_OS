import { CareerGoal } from '../../models/CareerGoal.js';
import { CareerProfile } from '../../models/CareerProfile.js';
import { EvidenceItem } from '../../models/EvidenceItem.js';
import { NextBestActionHistoryEvent } from '../../models/NextBestActionHistoryEvent.js';
import { NextBestActionSnapshot } from '../../models/NextBestActionSnapshot.js';
import { Roadmap } from '../../models/Roadmap.js';
import { RoadmapNodeProgress } from '../../models/RoadmapNodeProgress.js';
import { Role } from '../../models/Role.js';
import { RoleRoadmapDefinition } from '../../models/RoleRoadmapDefinition.js';
import { RoleRoadmapEdge } from '../../models/RoleRoadmapEdge.js';
import { RoleRoadmapNode } from '../../models/RoleRoadmapNode.js';
import { PortfolioReadinessSnapshot } from '../../models/PortfolioReadinessSnapshot.js';
import { SkillGapSnapshot } from '../../models/SkillGapSnapshot.js';
import { computeAndPersistPortfolioReadiness } from '../evidence/evidence.service.js';
import { computeAndPersistSkillGapAnalysis } from '../skill-gaps/skill-gap.service.js';
import { upsertWithDuplicateKeyRetry } from '../../lib/mongo-upsert.js';
import {
  computeNextBestAction,
  deriveRecommendationHistoryEvents,
} from './next-best-action-engine.js';

export class NextBestActionError extends Error {
  constructor(message, statusCode = 400, code = 'NEXT_BEST_ACTION_INVALID') {
    super(message);
    this.name = 'NextBestActionError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function formatResponse({
  computed,
  goal,
  role,
  computedAt,
}) {
  return {
    status: computed.status,
    recommendationStatus: computed.recommendationStatus,
    engineVersion: computed.engineVersion,
    computedAt: computedAt instanceof Date ? computedAt.toISOString() : computedAt,
    role: role ? {
      roleId: role.roleId,
      title: role.title,
    } : null,
    goal: goal ? {
      id: String(goal._id),
      roleId: goal.roleId,
      rolePathVersionId: String(goal.rolePathVersionId),
      targetTimeline: goal.targetTimeline || '',
    } : null,
    readiness: computed.readiness,
    recommendation: computed.recommendation,
    stability: {
      lockedSince: computed.stability.lockedSince instanceof Date
        ? computed.stability.lockedSince.toISOString()
        : computed.stability.lockedSince,
      invalidationReason: computed.stability.invalidationReason,
      dismissedCount: computed.stability.dismissedActionIds?.length || 0,
    },
  };
}

/**
 * Computes and persists the single authoritative Next Best Action for the signed-in user.
 * Honors the Recommendation Stability Rule:
 *   Preserves the active recommendation until Completed, Dismissed, Goal Changed, or Dependency Changed.
 * Persists append-only Recommendation History events (generated, completed, dismissed, expired)
 * on every real lifecycle transition.
 */
export async function computeAndPersistNextBestAction(
  user,
  {
    triggerSource = 'api_read',
    dismissActionId = null,
    reuseSkillGapAnalysis = null,
  } = {},
) {
  const [goal, previousSnapshot] = await Promise.all([
    CareerGoal.findOne({
      ownerUserId: user._id,
      clerkUserId: user.clerkUserId,
      status: 'active',
    }).lean(),
    NextBestActionSnapshot.findOne({
      ownerUserId: user._id,
      clerkUserId: user.clerkUserId,
    }).lean(),
  ]);

  let role = null;
  let roadmap = null;
  let definition = null;
  let roadmapNodes = [];
  let roadmapEdges = [];
  let nodeProgress = [];
  let skillGapAnalysis = reuseSkillGapAnalysis;
  let skillGapSnapshotId = null;
  let portfolioReadiness = null;
  let evidenceItems = [];

  if (goal) {
    const [roleDoc, profileDoc, activeRoadmap, latestGapSnapshot, latestPortfolioSnapshot, githubEvidenceDocs] = await Promise.all([
      Role.findOne({ roleId: goal.roleId }).select('roleId title lifecycle').lean(),
      CareerProfile.findOne({
        ownerUserId: user._id,
        clerkUserId: user.clerkUserId,
      }).select('targetRole').lean(),
      Roadmap.findOne({
        ownerUserId: user._id,
        clerkUserId: user.clerkUserId,
        careerGoalId: goal._id,
        status: 'active',
      }).lean(),
      SkillGapSnapshot.findOne({
        ownerUserId: user._id,
        rolePathVersionId: goal.rolePathVersionId,
      }).lean(),
      PortfolioReadinessSnapshot.findOne({
        ownerUserId: user._id,
        rolePathVersionId: goal.rolePathVersionId,
      }).lean(),
      EvidenceItem.find({
        ownerUserId: user._id,
        clerkUserId: user.clerkUserId,
        status: 'active',
        'artifacts.github.repoUrl': { $ne: '' },
      })
        .select('_id title status artifacts.github verification.tier fastTrack')
        .sort({ submittedAt: -1 })
        .limit(20)
        .lean(),
    ]);

    role = roleDoc || { roleId: goal.roleId, title: profileDoc?.targetRole || goal.roleId };
    roadmap = activeRoadmap;
    portfolioReadiness = latestPortfolioSnapshot || null;
    evidenceItems = githubEvidenceDocs || [];

    if (!skillGapAnalysis) {
      if (latestGapSnapshot) {
        skillGapAnalysis = latestGapSnapshot;
        skillGapSnapshotId = latestGapSnapshot._id;
      } else {
        const computedGap = await computeAndPersistSkillGapAnalysis(user, {
          triggerSource: `nba_${triggerSource}`,
        });
        if (computedGap?.status === 'ready') {
          skillGapAnalysis = computedGap;
          const persistedGap = await SkillGapSnapshot.findOne({
            ownerUserId: user._id,
            rolePathVersionId: goal.rolePathVersionId,
          }).select('_id').lean();
          skillGapSnapshotId = persistedGap?._id || null;
        }
      }
    } else if (latestGapSnapshot) {
      skillGapSnapshotId = latestGapSnapshot._id;
    }

    if (activeRoadmap?.definitionId) {
      const [defDoc, nodesDoc, edgesDoc, progressDoc] = await Promise.all([
        RoleRoadmapDefinition.findById(activeRoadmap.definitionId)
          .select('_id roleId rolePathVersionId graphVersion geographyScope geographyCode stageDefinitions')
          .lean(),
        RoleRoadmapNode.find({ definitionId: activeRoadmap.definitionId })
          .select('nodeId nodeType title description availability skillId roleSkillRequirementId effortEstimate requiredEvidence')
          .lean(),
        RoleRoadmapEdge.find({ definitionId: activeRoadmap.definitionId })
          .select('edgeId sourceNodeId targetNodeId edgeType prerequisiteState')
          .lean(),
        activeRoadmap.activeRoadmapVersionId
          ? RoadmapNodeProgress.find({
            ownerUserId: user._id,
            clerkUserId: user.clerkUserId,
            roadmapVersionId: activeRoadmap.activeRoadmapVersionId,
          }).select('nodeId state blockedBy evidenceIds').lean()
          : Promise.resolve([]),
      ]);

      definition = defDoc;
      roadmapNodes = nodesDoc;
      roadmapEdges = edgesDoc;
      nodeProgress = progressDoc;
    }
  }

  const now = new Date();
  const computed = computeNextBestAction({
    goal,
    role,
    roadmap,
    definition,
    roadmapNodes,
    roadmapEdges,
    nodeProgress,
    skillGapAnalysis,
    portfolioReadiness,
    evidenceItems,
    previousSnapshot,
    dismissActionId,
    now,
  });

  await upsertWithDuplicateKeyRetry(
    NextBestActionSnapshot,
    { ownerUserId: user._id },
    {
      $set: {
        careerGoalId: goal?._id || null,
        roleId: role?.roleId || '',
        roleTitle: role?.title || '',
        rolePathVersionId: goal?.rolePathVersionId || null,
        roadmapId: roadmap?._id || null,
        skillGapSnapshotId,
        status: computed.status,
        recommendationStatus: computed.recommendationStatus,
        engineVersion: computed.engineVersion,
        triggerSource,
        computedAt: now,
        readiness: computed.readiness,
        recommendation: computed.recommendation,
        stability: computed.stability,
      },
      $setOnInsert: {
        ownerUserId: user._id,
        clerkUserId: user.clerkUserId,
      },
    },
  );

  // Append immutable Recommendation History records for real lifecycle transitions
  const historyEvents = deriveRecommendationHistoryEvents({
    previousSnapshot,
    computed,
    goal,
    role,
    roadmap,
    triggerSource,
    now,
  });

  if (historyEvents.length > 0) {
    await NextBestActionHistoryEvent.insertMany(
      historyEvents.map((evt) => ({
        ...evt,
        ownerUserId: user._id,
        clerkUserId: user.clerkUserId,
      })),
      { ordered: true },
    );
  }

  return formatResponse({
    computed,
    goal,
    role,
    computedAt: now,
  });
}

/**
 * Dismisses the active recommendation by actionId and computes the next
 * eligible deterministic recommendation under the current Career State.
 */
export async function dismissCurrentNextBestAction(user, { actionId }) {
  const existing = await NextBestActionSnapshot.findOne({
    ownerUserId: user._id,
    clerkUserId: user.clerkUserId,
  }).lean();

  if (!existing || !existing.recommendation) {
    throw new NextBestActionError(
      'No active recommendation exists to dismiss.',
      404,
      'NEXT_BEST_ACTION_NOT_FOUND',
    );
  }

  if (!['roadmap_node', 'fast_track_proof', 'evidence_upgrade', 'assessment_check'].includes(existing.recommendation.actionType)) {
    throw new NextBestActionError(
      'Setup and completion steps cannot be dismissed.',
      400,
      'NEXT_BEST_ACTION_NOT_DISMISSIBLE',
    );
  }

  if (existing.recommendation.actionId !== actionId) {
    throw new NextBestActionError(
      'The specified recommendation is no longer active. Refresh to see your current recommendation.',
      409,
      'NEXT_BEST_ACTION_STALE',
    );
  }

  return computeAndPersistNextBestAction(user, {
    triggerSource: 'user_dismissed',
    dismissActionId: actionId,
  });
}

/**
 * Returns owner-scoped Recommendation History (generated, completed, dismissed, expired)
 * and aggregate lifecycle counts for future analytics and coaching layers.
 */
export async function listNextBestActionHistory(user, { eventType = null, limit = 20 } = {}) {
  const baseFilter = {
    ownerUserId: user._id,
    clerkUserId: user.clerkUserId,
  };
  const queryFilter = eventType ? { ...baseFilter, eventType } : baseFilter;

  const [items, groupedCounts] = await Promise.all([
    NextBestActionHistoryEvent.find(queryFilter)
      .sort({ occurredAt: -1, _id: -1 })
      .limit(limit)
      .lean(),
    NextBestActionHistoryEvent.aggregate([
      { $match: baseFilter },
      { $group: { _id: '$eventType', count: { $sum: 1 } } },
    ]),
  ]);

  const counts = {
    generated: 0,
    completed: 0,
    dismissed: 0,
    expired: 0,
    total: 0,
  };

  for (const row of groupedCounts) {
    if (row?._id && Object.prototype.hasOwnProperty.call(counts, row._id)) {
      counts[row._id] = row.count;
      counts.total += row.count;
    }
  }

  return {
    counts,
    items: items.map((doc) => ({
      id: String(doc._id),
      eventType: doc.eventType,
      invalidationReason: doc.invalidationReason,
      triggerSource: doc.triggerSource,
      roleId: doc.roleId,
      roleTitle: doc.roleTitle,
      actionId: doc.actionId,
      actionType: doc.actionType,
      workKind: doc.workKind,
      nodeId: doc.nodeId,
      skillId: doc.skillId,
      priorityRule: doc.priorityRule,
      priorityTier: doc.priorityTier,
      actionTitle: doc.actionTitle,
      reason: doc.reason,
      readinessImpactPoints: doc.readinessImpactPoints,
      readinessBefore: doc.readinessBefore,
      readinessAfter: doc.readinessAfter,
      occurredAt: doc.occurredAt instanceof Date ? doc.occurredAt.toISOString() : doc.occurredAt,
    })),
  };
}

/**
 * Automatic Career State synchronization helper invoked after profile, career-goal,
 * roadmap, or resume mutations. Recomputes Skill Gap snapshot first, then syncs
 * NextBestActionSnapshot while preserving recommendation stability when dependencies
 * did not change. Never throws to avoid blocking primary mutations.
 */
export async function syncCareerStateDecisionSnapshotsSafely(user, triggerSource = 'career_state_mutation') {
  if (!user?._id || !user?.clerkUserId) return null;
  try {
    await computeAndPersistPortfolioReadiness(user, { triggerSource });
    const gapResult = await computeAndPersistSkillGapAnalysis(user, { triggerSource });
    return await computeAndPersistNextBestAction(user, {
      triggerSource,
      reuseSkillGapAnalysis: gapResult?.status === 'ready' ? gapResult : null,
    });
  } catch (error) {
    console.warn('[next-best-action] Background career-state snapshot sync skipped:', error?.message || error);
    return null;
  }
}
