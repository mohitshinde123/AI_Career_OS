import crypto from 'node:crypto';
import { deriveNodeEligibility, topologicalOrder } from '../roadmaps/roadmap-graph-validator.js';
import { deriveStageProgression, resolveStagesForDefinition } from '../roadmaps/roadmap-stage-gating.js';
import { detectFastTrackGamingSignals } from '../assessments/assessment-rubric.engine.js';

/**
 * Phase 7 — Pure Deterministic Next Best Action Engine
 *
 * Zero database calls, zero LLM / AI reasoning.
 * Strict inputs:
 * - Career State (goal, role)
 * - Skill Gap Engine (gaps, readinessScore, claimedCoverageScore)
 * - Role Tree Engine (definition, nodes, edges, progress, stage progression)
 * - Role Readiness & Node Dependencies
 *
 * Produces ONE primary recommendation prioritized by:
 *   1. Blocked Progress
 *   2. Critical Skill Gap
 *   3. Readiness Improvement
 *   4. Milestone Completion
 *
 * Enforces the Recommendation Stability Rule:
 *   The active recommendation remains stable across refreshes until:
 *   Completed, Dismissed, Goal Changed, or Dependency Changed.
 */

export const NEXT_BEST_ACTION_ENGINE_VERSION = 2;

const PRIORITY_RULE_LABELS = {
  blocked_progress: 'Blocked Progress',
  critical_skill_gap: 'Critical Skill Gap',
  readiness_improvement: 'Readiness Improvement',
  milestone_completion: 'Milestone Completion',
  evidence_verification: 'Verify Claimed Skills',
  assessment_validation: 'Verify Project Ownership',
  setup_required: 'Setup Required',
  role_complete: 'Role Readiness Complete',
};

const MILESTONE_TYPE_RANK = {
  project: 0,
  assessment: 1,
  interview_readiness: 2,
  job_readiness: 3,
  skill: 4,
  technology: 5,
};

const EFFORT_UNIT_TO_HOURS = {
  minutes: 1 / 60,
  hours: 1,
  days: 8,
  weeks: 40,
};

function roundOneDecimal(value) {
  return Math.round(value * 10) / 10;
}

function formatPercentageGain(points) {
  const rounded = roundOneDecimal(Math.max(0, Number(points) || 0));
  if (rounded <= 0) return '+0%';
  return `+${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)}%`;
}

export function classifyWorkKind(nodeType) {
  if (nodeType === 'project') return 'project';
  if (['assessment', 'interview_readiness', 'job_readiness'].includes(nodeType)) {
    return 'milestone';
  }
  return 'skill';
}

export function formatEffortEstimate(effortEstimate) {
  if (!effortEstimate || (effortEstimate.status !== 'known' && effortEstimate.status !== 'available')) {
    return {
      status: 'unknown',
      min: null,
      max: null,
      unit: null,
      label: 'Estimate pending',
      hoursMidpoint: Number.POSITIVE_INFINITY,
    };
  }

  const min = Number(effortEstimate.min);
  const max = Number(effortEstimate.max ?? effortEstimate.min);
  const unit = effortEstimate.unit || 'hours';

  if (!Number.isFinite(min) || !Number.isFinite(max) || !EFFORT_UNIT_TO_HOURS[unit]) {
    return {
      status: 'unknown',
      min: null,
      max: null,
      unit: null,
      label: 'Estimate pending',
      hoursMidpoint: Number.POSITIVE_INFINITY,
    };
  }

  const singular = unit.endsWith('s') ? unit.slice(0, -1) : unit;
  const capitalize = (str) => str.charAt(0).toUpperCase() + str.slice(1);
  const unitLabel = max === 1 && min === 1 ? capitalize(singular) : capitalize(unit);
  const label = min === max ? `${min} ${unitLabel}` : `${min}–${max} ${unitLabel}`;
  const midpoint = ((min + max) / 2) * EFFORT_UNIT_TO_HOURS[unit];

  return {
    status: 'known',
    min,
    max,
    unit,
    label,
    hoursMidpoint: midpoint > 0 ? midpoint : Number.POSITIVE_INFINITY,
  };
}

function buildActionHeadline(node, state) {
  const title = node.title || node.nodeId;
  if (state === 'in_progress') {
    return `Continue ${title}`;
  }
  if (node.nodeType === 'project') {
    return `Build ${title}`;
  }
  return `Complete ${title}`;
}

/**
 * Deterministic structural fingerprint used by the Recommendation Stability Rule.
 * Changes ONLY when Goal, Roadmap graph/initialization, Node states/dependencies,
 * or Skill Gap statuses actually change — never on plain refreshes.
 */
export function computeDependencyFingerprint({
  goal = null,
  roadmap = null,
  definition = null,
  authoritativeNodes = [],
  skillGapSummary = null,
  skillGaps = [],
  portfolioReadiness = null,
  evidenceItems = [],
}) {
  const flaggedAssessmentRepoIds = [];
  const assessmentVerifiedRepoIds = [];
  for (const item of evidenceItems || []) {
    if (!item || item.status === 'archived') continue;
    const itemId = String(item._id || item.id || '');
    if (!itemId) continue;
    if (item.verification?.tier === 'externally_validated') {
      assessmentVerifiedRepoIds.push(itemId);
    } else if (detectFastTrackGamingSignals(item).highPriorityForNba) {
      flaggedAssessmentRepoIds.push(itemId);
    }
  }
  flaggedAssessmentRepoIds.sort();
  assessmentVerifiedRepoIds.sort();

  const payload = {
    goalId: goal?._id ? String(goal._id) : (goal?.id || null),
    roleId: goal?.roleId || '',
    rolePathVersionId: goal?.rolePathVersionId ? String(goal.rolePathVersionId) : null,
    roadmapId: roadmap?._id ? String(roadmap._id) : (roadmap?.id || null),
    definitionId: definition?._id ? String(definition._id) : null,
    graphVersion: definition?.graphVersion ?? roadmap?.graphVersion ?? null,
    readinessScore: skillGapSummary?.readinessScore ?? 0,
    verifiedSkillCount: skillGapSummary?.verifiedSkillCount ?? 0,
    verifiedProjectCount: portfolioReadiness?.metrics?.verifiedProjectCount ?? 0,
    portfolioBand: portfolioReadiness?.band ?? 'not_started',
    ...(flaggedAssessmentRepoIds.length > 0 || assessmentVerifiedRepoIds.length > 0
      ? { flaggedAssessmentRepoIds, assessmentVerifiedRepoIds }
      : {}),
    nodes: authoritativeNodes
      .map((n) => ({
        id: n.nodeId,
        st: n.state,
        blk: [...(n.blockedBy || [])].sort(),
        su: Boolean(n.stageUnlocked),
        sc: Boolean(n.stageCompleted),
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    gaps: skillGaps
      .map((g) => ({
        id: g.skillId,
        st: g.status,
        pr: g.priority,
        dep: g.dependency?.status || 'ready',
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  };

  return crypto
    .createHash('sha256')
    .update(JSON.stringify(payload))
    .digest('hex')
    .slice(0, 32);
}

/**
 * Computes authoritative node states combining DAG eligibility AND stage gating
 * identically to roadmap.service.js.
 */
export function resolveAuthoritativeNodes({
  roadmap = null,
  definition = null,
  nodes = [],
  edges = [],
  nodeProgress = [],
}) {
  if (!nodes.length) {
    return { authoritativeNodes: [], stages: [], stageDetails: [], topoIndexByNode: new Map() };
  }

  const normalizedNodes = nodes.map((n) => ({
    ...n,
    nodeId: String(n.nodeId).trim().toUpperCase(),
  }));
  const normalizedEdges = edges.map((e) => ({
    ...e,
    sourceNodeId: String(e.sourceNodeId).trim().toUpperCase(),
    targetNodeId: String(e.targetNodeId).trim().toUpperCase(),
  }));
  const normalizedProgress = nodeProgress.map((p) => ({
    ...p,
    nodeId: String(p.nodeId).trim().toUpperCase(),
  }));

  const dagEligibility = deriveNodeEligibility(normalizedNodes, normalizedEdges, normalizedProgress);
  const progressByNode = new Map(normalizedProgress.map((p) => [p.nodeId, p]));

  // Build synthetic complete progress rows so stage gating always succeeds deterministically
  const completeProgressRows = normalizedNodes.map((node) => {
    const existing = progressByNode.get(node.nodeId);
    const dag = dagEligibility.get(node.nodeId) || { state: 'locked', blockedBy: [] };
    return {
      nodeId: node.nodeId,
      state: existing?.state || dag.state,
      blockedBy: existing?.blockedBy?.length ? existing.blockedBy : dag.blockedBy,
    };
  });

  const stages = resolveStagesForDefinition(roadmap, definition, normalizedNodes, normalizedEdges);
  let stageProgression = null;
  if (stages.length) {
    try {
      stageProgression = deriveStageProgression(
        normalizedNodes,
        completeProgressRows,
        stages.map((s) => s.nodeIds),
        stages.map((s) => s.stageId),
      );
    } catch {
      stageProgression = null;
    }
  }

  const ordered = topologicalOrder(normalizedNodes, normalizedEdges)
    || normalizedNodes.map((n) => n.nodeId).sort();
  const topoIndexByNode = new Map(ordered.map((nodeId, idx) => [nodeId, idx]));

  const authoritativeNodes = normalizedNodes.map((node) => {
    const dag = dagEligibility.get(node.nodeId) || { state: 'locked', blockedBy: [] };
    const stageState = stageProgression?.stateByNode.get(node.nodeId) || null;
    const progress = progressByNode.get(node.nodeId);

    let effectiveState = progress?.state || dag.state;
    if (stageState && !stageState.stageUnlocked && !['in_progress', 'completed', 'verified'].includes(effectiveState)) {
      effectiveState = 'locked';
    }

    return {
      ...node,
      state: effectiveState,
      blockedBy: dag.blockedBy || [],
      stageId: stageState?.stageId || null,
      stageNumber: stageState?.stageNumber ?? null,
      stageIndex: stageState?.stageIndex ?? null,
      stageUnlocked: stageState ? stageState.stageUnlocked : true,
      stageCompleted: stageState ? stageState.stageCompleted : false,
      stageBlockedBy: stageState?.stageBlockedBy || [],
      topoIndex: topoIndexByNode.get(node.nodeId) ?? 9999,
    };
  });

  return {
    authoritativeNodes,
    stages,
    stageDetails: stageProgression?.stageDetails || [],
    topoIndexByNode,
  };
}

/**
 * Exact deterministic comparator for Skills vs. Projects across Tiers 1–4.
 * Lower result wins; index 0 is THE single primary Next Best Action.
 */
function compareWithinTier(a, b) {
  if (a.tierRank === 1) {
    // Tier 1 (Blocked Progress): unblock critical gaps → close active stage → unblock project → fan-out → skill unblocking project
    return (
      (Number(b.unblocksCriticalGap) - Number(a.unblocksCriticalGap))
      || (Number(b.closesActiveStage) - Number(a.closesActiveStage))
      || (Number(b.unblocksProject) - Number(a.unblocksProject))
      || (b.downstreamBlockedNodeIds.length - a.downstreamBlockedNodeIds.length)
      || (a.tier1WorkRank - b.tier1WorkRank)
    );
  }

  if (a.tierRank === 2) {
    // Tier 2 (Critical/High Skill Gap): critical before high → project proving claimed skill vs missing core skill
    const aProvesClaimedProject = Number(a.provesClaimedSkill && a.workKind === 'project');
    const bProvesClaimedProject = Number(b.provesClaimedSkill && b.workKind === 'project');
    return (
      (a.gapTierRank - b.gapTierRank)
      || (bProvesClaimedProject - aProvesClaimedProject)
      || (a.tier2WorkRank - b.tier2WorkRank)
    );
  }

  if (a.tierRank === 3) {
    // Tier 3 (Readiness Improvement): projects & important skills beat optional skills; higher readiness & impact/hour win
    return (
      (a.optionalPenaltyRank - b.optionalPenaltyRank)
      || (b.readinessImpactPoints - a.readinessImpactPoints)
      || (b.impactPerHour - a.impactPerHour)
      || (a.tier3WorkRank - b.tier3WorkRank)
    );
  }

  // Tier 4 (Milestone Completion): stage-closing node → project → assessment → readiness → remaining skill
  return (
    (Number(b.closesActiveStage) - Number(a.closesActiveStage))
    || (a.milestoneTypeRank - b.milestoneTypeRank)
  );
}

export function compareActionCandidates(a, b) {
  return (
    (a.tierRank - b.tierRank)
    || (a.inProgressRank - b.inProgressRank)
    || compareWithinTier(a, b)
    || (a.gapPriorityRank - b.gapPriorityRank)
    || (b.readinessImpactPoints - a.readinessImpactPoints)
    || (a.effortHours - b.effortHours)
    || (a.topoIndex - b.topoIndex)
    || a.nodeId.localeCompare(b.nodeId)
  );
}

function buildNodeRecommendation({ candidate, roleTitle, currentReadiness }) {
  const { node, linkedGap, effort, downstreamBlockedNodeIds, downstreamBlockedTitles, unblocksStageTitle, tierRank, priorityRule } = candidate;

  const impactPoints = candidate.readinessImpactPoints;
  const projectedReadiness = Math.min(100, Math.round(currentReadiness + impactPoints));
  const impactLabel = impactPoints > 0
    ? formatPercentageGain(impactPoints)
    : (unblocksStageTitle
      ? `Unlocks ${unblocksStageTitle}`
      : (node.nodeType === 'project' ? 'Portfolio proof' : 'Milestone progress'));

  const action = buildActionHeadline(node, node.state);

  // Reason (concise, specific, strictly grounded in winning tier)
  let reason = '';
  if (tierRank === 1) {
    if (downstreamBlockedTitles.length > 0) {
      const firstTarget = downstreamBlockedTitles[0];
      const extra = downstreamBlockedTitles.length > 1 ? ` and ${downstreamBlockedTitles.length - 1} more` : '';
      reason = `Required dependency for ${firstTarget}${extra}`;
    } else if (unblocksStageTitle) {
      reason = `Required to complete this stage and unlock ${unblocksStageTitle}`;
    } else {
      reason = `In progress — finish this activity to keep your ${roleTitle} momentum moving`;
    }
  } else if (tierRank === 2) {
    const gapLabel = linkedGap?.priority === 'critical' ? 'Critical' : 'High-priority';
    if (candidate.provesClaimedSkill) {
      reason = `${gapLabel} skill gap — converts your claimed ${linkedGap.skillName} skill into verified proof`;
    } else {
      reason = `${gapLabel} skill gap for ${roleTitle} (${linkedGap?.skillName || node.title})`;
    }
  } else if (tierRank === 3) {
    if (node.nodeType === 'project' && impactPoints <= 0) {
      reason = `Applies your completed core skills in a practical ${roleTitle} project`;
    } else {
      reason = `Highest-leverage readiness gain available (+${roundOneDecimal(impactPoints)}% role readiness)`;
    }
  } else if (candidate.closesActiveStage) {
    reason = `Final remaining activity to complete your current stage milestone`;
  } else if (node.nodeType === 'project') {
    reason = `Portfolio project milestone to validate applied ${roleTitle} readiness`;
  } else {
    reason = `Advances your ${roleTitle} milestone progression`;
  }

  // Dependency summary
  let dependency;
  if (downstreamBlockedNodeIds.length > 0) {
    const primaryTarget = downstreamBlockedTitles[0] || downstreamBlockedNodeIds[0];
    const overflow = downstreamBlockedTitles.length > 1 ? ` (+${downstreamBlockedTitles.length - 1} more)` : '';
    dependency = {
      status: 'unblocks_downstream',
      prerequisitesCleared: true,
      unblocksNodeIds: downstreamBlockedNodeIds,
      unblocksTitles: downstreamBlockedTitles,
      unblocksStageTitle: unblocksStageTitle || null,
      summary: `Unblocks ${primaryTarget}${overflow}`,
    };
  } else if (unblocksStageTitle) {
    dependency = {
      status: 'unblocks_stage',
      prerequisitesCleared: true,
      unblocksNodeIds: [],
      unblocksTitles: [],
      unblocksStageTitle,
      summary: `Unlocks ${unblocksStageTitle}`,
    };
  } else {
    dependency = {
      status: 'ready',
      prerequisitesCleared: true,
      unblocksNodeIds: [],
      unblocksTitles: [],
      unblocksStageTitle: null,
      summary: 'All prerequisites satisfied',
    };
  }

  // Why This Matters (deterministic plain-language synthesis)
  const impactSentence = impactPoints > 0
    ? `and raises your ${roleTitle} readiness from ${currentReadiness}% to ${projectedReadiness}%`
    : (unblocksStageTitle
      ? `and unlocks ${unblocksStageTitle} in your ${roleTitle} path`
      : `and strengthens verified evidence on your ${roleTitle} roadmap`);

  let whyThisMatters = '';
  if (downstreamBlockedTitles.length > 0) {
    const targetPhrase = downstreamBlockedTitles.length === 1
      ? downstreamBlockedTitles[0]
      : `${downstreamBlockedTitles[0]} and ${downstreamBlockedTitles.length - 1} downstream ${downstreamBlockedTitles.length - 1 === 1 ? 'activity' : 'activities'}`;
    whyThisMatters = `${action} removes the prerequisite blocker on ${targetPhrase} ${impactSentence}.`;
  } else if (candidate.provesClaimedSkill && linkedGap) {
    whyThisMatters = `You already list ${linkedGap.skillName} as a claimed skill — completing ${node.title} turns that claim into verified roadmap proof ${impactSentence}.`;
  } else if (linkedGap) {
    whyThisMatters = `Closing the ${linkedGap.skillName} gap addresses a ${linkedGap.requirementType} ${roleTitle} requirement ${impactSentence}.`;
  } else {
    whyThisMatters = `${action} moves your active stage forward ${impactSentence}.`;
  }

  return {
    actionId: `nba:${candidate.roleId}:${node.nodeId}`,
    actionType: 'roadmap_node',
    workKind: candidate.workKind,
    nodeId: node.nodeId,
    nodeType: node.nodeType,
    nodeState: node.state,
    skillId: linkedGap?.skillId || node.skillId || null,
    skillName: linkedGap?.skillName || null,
    priorityRule,
    priorityRuleLabel: PRIORITY_RULE_LABELS[priorityRule] || 'Next Best Action',
    priorityTier: tierRank,
    action,
    reason,
    whyThisMatters,
    readinessImpact: {
      percentagePoints: impactPoints,
      label: impactLabel,
      currentReadiness,
      projectedReadiness,
    },
    estimatedEffort: {
      status: effort.status,
      min: effort.min,
      max: effort.max,
      unit: effort.unit,
      label: effort.label,
    },
    dependency,
    cta: {
      label: node.state === 'in_progress' ? 'Continue in Roadmap' : 'Start in Roadmap',
      to: `/roadmap?node=${encodeURIComponent(node.nodeId)}`,
    },
  };
}

/**
 * Pure entry point: evaluates deterministic Rules 1–4 AND applies the
 * Recommendation Stability Rule against any previously persisted snapshot.
 */
export function computeNextBestAction({
  goal = null,
  role = null,
  roadmap = null,
  definition = null,
  roadmapNodes = [],
  roadmapEdges = [],
  nodeProgress = [],
  skillGapAnalysis = null,
  portfolioReadiness = null,
  evidenceItems = [],
  previousSnapshot = null,
  dismissActionId = null,
  now = new Date(),
}) {
  const currentReadiness = skillGapAnalysis?.summary?.readinessScore ?? 0;
  const claimedCoverageScore = skillGapAnalysis?.summary?.claimedCoverageScore ?? 0;
  const roleId = role?.roleId || goal?.roleId || '';
  const roleTitle = role?.title || goal?.roleId || 'your target role';
  const skillGaps = skillGapAnalysis?.gaps || [];

  // Guard 1: No active Career Goal
  if (!goal) {
    const fingerprint = computeDependencyFingerprint({ goal: null });
    const recommendation = {
      actionId: 'nba:setup:select_role',
      actionType: 'select_role',
      workKind: 'setup',
      nodeId: null,
      nodeType: null,
      nodeState: null,
      skillId: null,
      skillName: null,
      priorityRule: 'setup_required',
      priorityRuleLabel: 'Blocked Progress',
      priorityTier: 0,
      action: 'Select your target role',
      reason: 'Required to activate role requirements, skill gaps, and your roadmap tree',
      whyThisMatters: 'Every readiness score, skill gap, and roadmap dependency in TalentBridge anchors to your published target role.',
      readinessImpact: {
        percentagePoints: 0,
        label: 'Unlocks readiness',
        currentReadiness: 0,
        projectedReadiness: 0,
      },
      estimatedEffort: {
        status: 'known',
        min: 5,
        max: 5,
        unit: 'minutes',
        label: '5 Minutes',
      },
      dependency: {
        status: 'setup_blocker',
        prerequisitesCleared: true,
        unblocksNodeIds: [],
        unblocksTitles: [],
        unblocksStageTitle: null,
        summary: 'Blocks Skill Gap Engine & Role Tree',
      },
      cta: {
        label: 'Choose target role',
        to: '/career-selection',
      },
    };

    const prevGoalChanged = Boolean(previousSnapshot?.careerGoalId);
    return {
      status: 'setup_required',
      recommendationStatus: 'active',
      engineVersion: NEXT_BEST_ACTION_ENGINE_VERSION,
      readiness: { currentScore: 0, projectedScore: 0, claimedCoverageScore: 0 },
      recommendation,
      stability: {
        dependencyFingerprint: fingerprint,
        dismissedActionIds: [],
        lockedSince: previousSnapshot?.recommendation?.actionId === recommendation.actionId && !prevGoalChanged
          ? (previousSnapshot.stability?.lockedSince || now)
          : now,
        invalidationReason: !previousSnapshot ? 'initial' : (prevGoalChanged ? 'goal_changed' : 'preserved'),
        previousActionId: previousSnapshot?.recommendation?.actionId || null,
        previousRecommendationStatus: prevGoalChanged ? 'expired' : (previousSnapshot?.recommendationStatus || null),
      },
    };
  }

  // Guard 2: Active Goal exists, but Roadmap has not been initialized yet
  if (!roadmap || !roadmap.activeRoadmapVersionId) {
    const totalReqSkills = skillGapAnalysis?.summary?.totalRequiredSkills ?? 0;
    const fingerprint = computeDependencyFingerprint({
      goal,
      roadmap: null,
      definition,
      skillGapSummary: skillGapAnalysis?.summary || null,
      skillGaps,
    });
    const recommendation = {
      actionId: `nba:setup:initialize_roadmap:${roleId}`,
      actionType: 'initialize_roadmap',
      workKind: 'setup',
      nodeId: null,
      nodeType: null,
      nodeState: null,
      skillId: null,
      skillName: null,
      priorityRule: 'setup_required',
      priorityRuleLabel: 'Blocked Progress',
      priorityTier: 0,
      action: `Initialize your ${roleTitle} roadmap`,
      reason: 'Required to unlock tracked skill nodes, dependencies, and evidence proof',
      whyThisMatters: totalReqSkills > 0
        ? `Initializing your ${roleTitle} roadmap unlocks step-by-step execution across ${totalReqSkills} role requirements so you can build verified readiness.`
        : `Initializing your ${roleTitle} roadmap activates your structured skill tree and milestone tracking.`,
      readinessImpact: {
        percentagePoints: 0,
        label: totalReqSkills > 0 ? `Unlocks ${totalReqSkills} skills` : 'Activates tree',
        currentReadiness,
        projectedReadiness: currentReadiness,
      },
      estimatedEffort: {
        status: 'known',
        min: 1,
        max: 1,
        unit: 'minutes',
        label: '1 Minute',
      },
      dependency: {
        status: 'setup_blocker',
        prerequisitesCleared: true,
        unblocksNodeIds: [],
        unblocksTitles: [],
        unblocksStageTitle: 'Stage 1',
        summary: 'Unblocks Stage 1 roadmap nodes',
      },
      cta: {
        label: 'Create roadmap',
        to: '/roadmap',
      },
    };

    const prevGoalId = previousSnapshot?.careerGoalId ? String(previousSnapshot.careerGoalId) : null;
    const goalChanged = Boolean(prevGoalId && prevGoalId !== String(goal._id));
    const prevWasSelectRole = previousSnapshot?.recommendation?.actionType === 'select_role';

    return {
      status: 'setup_required',
      recommendationStatus: 'active',
      engineVersion: NEXT_BEST_ACTION_ENGINE_VERSION,
      readiness: {
        currentScore: currentReadiness,
        projectedScore: currentReadiness,
        claimedCoverageScore,
      },
      recommendation,
      stability: {
        dependencyFingerprint: fingerprint,
        dismissedActionIds: [],
        lockedSince: previousSnapshot?.recommendation?.actionId === recommendation.actionId && !goalChanged
          ? (previousSnapshot.stability?.lockedSince || now)
          : now,
        invalidationReason: !previousSnapshot
          ? 'initial'
          : (prevWasSelectRole ? 'completed' : (goalChanged ? 'goal_changed' : 'preserved')),
        previousActionId: previousSnapshot?.recommendation?.actionId || null,
        previousRecommendationStatus: prevWasSelectRole
          ? 'completed'
          : (goalChanged ? 'expired' : (previousSnapshot?.recommendationStatus || null)),
      },
    };
  }

  // Active Roadmap: build authoritative node & stage state
  const { authoritativeNodes, stages, stageDetails } = resolveAuthoritativeNodes({
    roadmap,
    definition,
    nodes: roadmapNodes,
    edges: roadmapEdges,
    nodeProgress,
  });

  const dependencyFingerprint = computeDependencyFingerprint({
    goal,
    roadmap,
    definition,
    authoritativeNodes,
    skillGapSummary: skillGapAnalysis?.summary || null,
    skillGaps,
    portfolioReadiness,
    evidenceItems,
  });

  const nodeById = new Map(authoritativeNodes.map((n) => [n.nodeId, n]));
  const gapBySkillId = new Map(skillGaps.map((g) => [String(g.skillId).toLowerCase(), g]));

  // Build outgoing required_prerequisite adjacency map
  const outgoingPrereqsBySource = new Map();
  for (const edge of roadmapEdges) {
    if (edge?.edgeType !== 'required_prerequisite') continue;
    const src = String(edge.sourceNodeId || '').trim().toUpperCase();
    const tgt = String(edge.targetNodeId || '').trim().toUpperCase();
    if (!src || !tgt) continue;
    if (!outgoingPrereqsBySource.has(src)) outgoingPrereqsBySource.set(src, []);
    outgoingPrereqsBySource.get(src).push(tgt);
  }

  // Compute stage-gating blockers & remaining counts per stage
  const stageMetaByIndex = new Map();
  stages.forEach((stage, index) => {
    const detail = stageDetails[index] || null;
    const incompleteInStage = (stage.nodeIds || []).filter((nid) => {
      const node = nodeById.get(String(nid).toUpperCase());
      return node && !['completed', 'verified'].includes(node.state);
    });
    const nextStage = stages[index + 1] || null;
    const nextStageDetail = stageDetails[index + 1] || null;
    stageMetaByIndex.set(index, {
      stage,
      detail,
      remainingInStage: incompleteInStage.length,
      nextStageTitle: nextStage && nextStageDetail && !nextStageDetail.stageUnlocked ? nextStage.title : null,
      blocksNextStage: Boolean(nextStage && nextStageDetail && !nextStageDetail.stageUnlocked),
    });
  });

  // Collect eligible actionable nodes (available AND unlocked/in_progress)
  const eligibleNodes = authoritativeNodes.filter(
    (node) => node.availability === 'available' && ['in_progress', 'unlocked'].includes(node.state),
  );

  // Build rich deterministic candidates
  const candidates = eligibleNodes.map((node) => {
    const linkedGap = node.skillId ? (gapBySkillId.get(String(node.skillId).toLowerCase()) || null) : null;
    const workKind = classifyWorkKind(node.nodeType);
    const effort = formatEffortEstimate(node.effortEstimate);
    const readinessImpactPoints = linkedGap?.readinessImpact?.percentagePoints ?? 0;

    // Collect currently-locked downstream nodes reachable via outgoing required_prerequisite edges
    const visitedLocked = new Set();
    const queue = [...(outgoingPrereqsBySource.get(node.nodeId) || [])];
    const directTargets = new Set(queue);
    while (queue.length > 0) {
      const nextId = queue.shift();
      if (visitedLocked.has(nextId)) continue;
      const targetNode = nodeById.get(nextId);
      if (!targetNode) continue;
      if (targetNode.state === 'locked') {
        visitedLocked.add(nextId);
        for (const grandChild of (outgoingPrereqsBySource.get(nextId) || [])) {
          if (!visitedLocked.has(grandChild)) queue.push(grandChild);
        }
      }
    }

    const downstreamBlockedNodeIds = [...visitedLocked];
    const downstreamBlockedTitles = downstreamBlockedNodeIds.map((nid) => nodeById.get(nid)?.title || nid);

    let unblocksCriticalGap = false;
    let unblocksProject = false;
    for (const blockedId of downstreamBlockedNodeIds) {
      const blockedNode = nodeById.get(blockedId);
      if (!blockedNode) continue;
      if (directTargets.has(blockedId) && blockedNode.nodeType === 'project') {
        unblocksProject = true;
      }
      const blockedGap = blockedNode.skillId ? gapBySkillId.get(String(blockedNode.skillId).toLowerCase()) : null;
      if (blockedGap && ['critical', 'high'].includes(blockedGap.priority)) {
        unblocksCriticalGap = true;
      }
    }

    const stageMeta = node.stageIndex !== null && node.stageIndex !== undefined
      ? stageMetaByIndex.get(node.stageIndex)
      : null;
    const closesActiveStage = Boolean(stageMeta && stageMeta.remainingInStage === 1);
    const blocksNextStage = Boolean(stageMeta && stageMeta.blocksNextStage);
    const unblocksStageTitle = closesActiveStage && blocksNextStage ? stageMeta.nextStageTitle : null;

    // Determine Rule 2 Tier (1..4)
    let tierRank = 4;
    let priorityRule = 'milestone_completion';

    if (
      downstreamBlockedNodeIds.length > 0
      || (closesActiveStage && blocksNextStage)
      || (node.state === 'in_progress' && (downstreamBlockedNodeIds.length > 0 || blocksNextStage))
    ) {
      tierRank = 1;
      priorityRule = 'blocked_progress';
    } else if (linkedGap && ['critical', 'high'].includes(linkedGap.priority)) {
      tierRank = 2;
      priorityRule = 'critical_skill_gap';
    } else if (readinessImpactPoints > 0 || workKind === 'project') {
      tierRank = 3;
      priorityRule = 'readiness_improvement';
    } else {
      tierRank = 4;
      priorityRule = 'milestone_completion';
    }

    const provesClaimedSkill = Boolean(linkedGap?.status === 'claimed_unverified');
    const isOptionalSkill = Boolean(workKind === 'skill' && linkedGap?.requirementType === 'optional');

    return {
      roleId,
      node,
      nodeId: node.nodeId,
      linkedGap,
      workKind,
      effort,
      effortHours: effort.hoursMidpoint,
      readinessImpactPoints,
      impactPerHour: effort.hoursMidpoint < Number.POSITIVE_INFINITY && effort.hoursMidpoint > 0
        ? readinessImpactPoints / effort.hoursMidpoint
        : 0,
      downstreamBlockedNodeIds,
      downstreamBlockedTitles,
      unblocksCriticalGap,
      unblocksProject,
      closesActiveStage,
      blocksNextStage,
      unblocksStageTitle,
      provesClaimedSkill,
      tierRank,
      priorityRule,
      inProgressRank: node.state === 'in_progress' ? 0 : 1,
      gapTierRank: linkedGap?.priority === 'critical' ? 0 : (linkedGap?.priority === 'high' ? 1 : 2),
      gapPriorityRank: linkedGap?.priorityRank ?? Number.POSITIVE_INFINITY,
      tier1WorkRank: workKind === 'skill' && unblocksProject ? 0 : (workKind === 'project' ? 1 : (workKind === 'skill' ? 2 : 3)),
      tier2WorkRank: workKind === 'skill' ? 0 : (workKind === 'project' ? 1 : 2),
      optionalPenaltyRank: isOptionalSkill ? 1 : 0,
      tier3WorkRank: workKind === 'project' ? 0 : (workKind === 'skill' ? 1 : 2),
      milestoneTypeRank: MILESTONE_TYPE_RANK[node.nodeType] ?? 9,
      topoIndex: node.topoIndex,
    };
  });

  candidates.sort(compareActionCandidates);

  // Check Recommendation Stability Rule against previousSnapshot
  const prevGoalId = previousSnapshot?.careerGoalId ? String(previousSnapshot.careerGoalId) : null;
  const prevRolePathVersionId = previousSnapshot?.rolePathVersionId ? String(previousSnapshot.rolePathVersionId) : null;
  const goalChanged = Boolean(
    previousSnapshot
    && (
      prevGoalId !== String(goal._id)
      || prevRolePathVersionId !== String(goal.rolePathVersionId)
    ),
  );

  const prevActionId = previousSnapshot?.recommendation?.actionId || null;
  const prevNodeId = previousSnapshot?.recommendation?.nodeId || null;
  const prevNode = prevNodeId ? nodeById.get(prevNodeId) : null;
  const prevAssessmentTargetId = previousSnapshot?.recommendation?.actionType === 'assessment_check'
    ? (previousSnapshot.recommendation?.evidenceContext?.targetEvidenceItemId || null)
    : null;
  const prevAssessmentTarget = prevAssessmentTargetId
    ? (evidenceItems || []).find((item) => String(item?._id || item?.id || '') === String(prevAssessmentTargetId))
    : null;
  const prevAssessmentCompleted = Boolean(
    prevAssessmentTarget && prevAssessmentTarget.verification?.tier === 'externally_validated',
  );
  const prevCompleted = Boolean(
    previousSnapshot
    && (
      (prevNode && ['completed', 'verified'].includes(prevNode.state))
      || prevAssessmentCompleted
      || previousSnapshot.recommendation?.actionType === 'initialize_roadmap'
      || previousSnapshot.recommendation?.actionType === 'select_role'
    ),
  );

  const prevFingerprint = previousSnapshot?.stability?.dependencyFingerprint || null;
  const dependencyChanged = Boolean(
    previousSnapshot
    && !goalChanged
    && prevFingerprint
    && prevFingerprint !== dependencyFingerprint,
  );

  // Maintain dismissedActionIds within the same goal & dependency state; reset on goal or dependency change
  const baseDismissed = (goalChanged || dependencyChanged)
    ? []
    : [...(previousSnapshot?.stability?.dismissedActionIds || [])];
  if (dismissActionId && !baseDismissed.includes(dismissActionId)) {
    baseDismissed.push(dismissActionId);
  }
  const dismissedSet = new Set(baseDismissed);

  const wasExplicitlyDismissed = Boolean(dismissActionId && dismissActionId === prevActionId);

  // Phase 8 Evidence Layer & Phase 9 Assessment Signals:
  // 1) Fast-Track Project Proof: if candidate already claims >= 3 unverified skills and has 0 verified projects,
  //    offer a high-leverage dismissible Fast-Track recommendation to verify up to 6 skills with one real GitHub project.
  const claimedUnverifiedCount = skillGapAnalysis?.summary?.claimedUnverifiedCount ?? 0;
  const selfReportedSkillCount = skillGapAnalysis?.summary?.selfReportedSkillCount ?? 0;
  const verifiedProjectCount = portfolioReadiness?.metrics?.verifiedProjectCount ?? 0;
  const portfolioScore = portfolioReadiness?.overallScore ?? 0;
  const fastTrackActionId = `nba:evidence:fast_track:${roleId}`;
  const upgradeActionId = `nba:evidence:upgrade:${roleId}`;

  // 2) Phase 9 Decision 3 Option A: Detect System-Verified GitHub repos with Fast-Track gaming signals
  //    (forked repo, author mismatch, or >= 3 fast-tracked nodes) and prioritize a short 3-prompt
  //    Project-Explanation Check to upgrade the project + linked nodes to Tier 4 (Assessment Verified).
  const flaggedProjects = (evidenceItems || [])
    .filter((item) => item && item.status !== 'archived')
    .map((item) => {
      const id = String(item._id || item.id || '');
      const signals = detectFastTrackGamingSignals(item);
      return { item, id, signals };
    })
    .filter((entry) => entry.id && entry.signals.highPriorityForNba && !dismissedSet.has(`nba:assessment:project:${entry.id}`))
    .sort((a, b) => {
      const aFork = Number(Boolean(a.item.artifacts?.github?.isFork));
      const bFork = Number(Boolean(b.item.artifacts?.github?.isFork));
      if (bFork !== aFork) return bFork - aFork;
      const aCount = a.item.fastTrack?.creditedNodeIds?.length || 0;
      const bCount = b.item.fastTrack?.creditedNodeIds?.length || 0;
      if (bCount !== aCount) return bCount - aCount;
      return a.id.localeCompare(b.id);
    });

  const topFlaggedProject = flaggedProjects[0] || null;
  const buildProjectAssessmentRecommendation = (entry) => {
    const { item, id, signals } = entry;
    const github = item.artifacts?.github || {};
    const repoLabel = github.owner && github.repo
      ? `${github.owner}/${github.repo}`
      : (item.title || 'your GitHub project');
    const creditedCount = item.fastTrack?.creditedNodeIds?.length || 0;
    const isFork = Boolean(github.isFork);
    const authorMismatch = !github.authorMatchedProfile;
    const reasonDetail = signals.reasons[0]
      || (isFork
        ? 'This verified repository is a fork — a 3-question Project-Explanation Check confirms your authorship'
        : (authorMismatch
          ? 'Repository owner differs from your saved GitHub profile — confirm authorship to reach Tier 4'
          : `This project fast-tracked ${creditedCount} roadmap skills — defend your architecture to earn Assessment Verified status`));
    const missingCode = isFork
      ? 'forked_repository'
      : (authorMismatch ? 'author_mismatch' : 'fast_track_ownership_check');

    return {
      actionId: `nba:assessment:project:${id}`,
      actionType: 'assessment_check',
      workKind: 'assessment',
      nodeId: null,
      nodeType: null,
      nodeState: null,
      skillId: null,
      skillName: null,
      priorityRule: 'assessment_validation',
      priorityRuleLabel: PRIORITY_RULE_LABELS.assessment_validation,
      priorityTier: 2,
      action: `Verify ownership of ${item.title || repoLabel}`,
      reason: reasonDetail,
      whyThisMatters: `Passing a quick 3-prompt Project-Explanation Check on ${repoLabel} upgrades this project and its linked ${roleTitle} skills from System Verified (Tier 3) to Assessment Verified (Tier 4).`,
      readinessImpact: {
        percentagePoints: 10,
        label: 'Tier 4 Assessment Verified',
        currentReadiness,
        projectedReadiness: Math.min(100, currentReadiness),
      },
      estimatedEffort: {
        status: 'known',
        min: 5,
        max: 8,
        unit: 'minutes',
        label: '5–8 Minutes',
      },
      dependency: {
        status: 'ready',
        prerequisitesCleared: true,
        unblocksNodeIds: [],
        unblocksTitles: [],
        unblocksStageTitle: null,
        summary: 'Upgrades project & linked skills to Assessment Verified (Tier 4)',
      },
      cta: {
        label: 'Verify Project Ownership',
        to: `/assessments?evidenceId=${encodeURIComponent(id)}`,
      },
      evidenceContext: {
        evidenceActionKind: 'verify_project_ownership',
        targetEvidenceItemId: id,
        claimedUnverifiedCount,
        selfReportedSkillCount,
        portfolioReadinessScore: portfolioScore,
        missingRequirementCode: missingCode,
      },
    };
  };

  const shouldOfferFastTrack = Boolean(
    claimedUnverifiedCount >= 3
    && verifiedProjectCount === 0
    && !dismissedSet.has(fastTrackActionId),
  );

  // Terminal state: all actionable roadmap nodes are complete!
  if (candidates.length === 0) {
    if (topFlaggedProject) {
      const assessmentRec = buildProjectAssessmentRecommendation(topFlaggedProject);
      const preservedAssessment = previousSnapshot?.recommendation?.actionId === assessmentRec.actionId
        && !goalChanged
        && !dependencyChanged;
      return {
        status: 'ready',
        recommendationStatus: 'active',
        engineVersion: NEXT_BEST_ACTION_ENGINE_VERSION,
        readiness: {
          currentScore: currentReadiness,
          projectedScore: currentReadiness,
          claimedCoverageScore,
        },
        recommendation: assessmentRec,
        stability: {
          dependencyFingerprint,
          dismissedActionIds: baseDismissed,
          lockedSince: preservedAssessment ? (previousSnapshot.stability?.lockedSince || now) : now,
          invalidationReason: !previousSnapshot ? 'initial' : (preservedAssessment ? 'preserved' : (prevCompleted ? 'completed' : 'dependency_changed')),
          previousActionId: prevActionId,
          previousRecommendationStatus: preservedAssessment ? 'active' : (prevCompleted ? 'completed' : (previousSnapshot?.recommendationStatus || null)),
        },
      };
    }

    // If roadmap nodes are all complete but Portfolio Readiness still lacks verified project proof (< 75%),
    // recommend upgrading self-reported proof before signaling full completion (dismissible).
    if (
      portfolioReadiness
      && portfolioScore < 75
      && (verifiedProjectCount === 0 || selfReportedSkillCount >= 2)
      && !dismissedSet.has(upgradeActionId)
    ) {
      const topMissing = portfolioReadiness.missingRequirements?.[0] || null;
      const upgradeRec = {
        actionId: upgradeActionId,
        actionType: 'evidence_upgrade',
        workKind: 'evidence',
        nodeId: null,
        nodeType: null,
        nodeState: null,
        skillId: null,
        skillName: null,
        priorityRule: 'evidence_verification',
        priorityRuleLabel: PRIORITY_RULE_LABELS.evidence_verification,
        priorityTier: 2,
        action: topMissing?.title || 'Verify your projects to strengthen Portfolio Readiness',
        reason: `Your roadmap activities are done, but Portfolio Readiness is ${portfolioScore}% (${portfolioReadiness.bandLabel})`,
        whyThisMatters: topMissing?.detail || 'Upgrading completed activities with System-Verified GitHub projects turns self-reported completions into trustworthy proof.',
        readinessImpact: {
          percentagePoints: topMissing?.impactPoints || 15,
          label: `+${topMissing?.impactPoints || 15}% portfolio proof`,
          currentReadiness,
          projectedReadiness: Math.min(100, currentReadiness),
        },
        estimatedEffort: {
          status: 'known',
          min: 10,
          max: 15,
          unit: 'minutes',
          label: '10–15 Minutes',
        },
        dependency: {
          status: 'ready',
          prerequisitesCleared: true,
          unblocksNodeIds: [],
          unblocksTitles: [],
          unblocksStageTitle: null,
          summary: 'Strengthens Portfolio Readiness & Verified Readiness',
        },
        cta: {
          label: topMissing?.ctaLabel || 'Verify in Evidence Ledger',
          to: topMissing?.ctaTo || '/evidence?fastTrack=1',
        },
        evidenceContext: {
          evidenceActionKind: verifiedProjectCount === 0 ? 'add_capstone_proof' : 'upgrade_self_reported',
          claimedUnverifiedCount,
          selfReportedSkillCount,
          portfolioReadinessScore: portfolioScore,
          missingRequirementCode: topMissing?.code || '',
        },
      };

      const preservedUpgrade = previousSnapshot?.recommendation?.actionId === upgradeActionId && !goalChanged && !dependencyChanged;
      return {
        status: 'ready',
        recommendationStatus: 'active',
        engineVersion: NEXT_BEST_ACTION_ENGINE_VERSION,
        readiness: {
          currentScore: currentReadiness,
          projectedScore: currentReadiness,
          claimedCoverageScore,
        },
        recommendation: upgradeRec,
        stability: {
          dependencyFingerprint,
          dismissedActionIds: baseDismissed,
          lockedSince: preservedUpgrade ? (previousSnapshot.stability?.lockedSince || now) : now,
          invalidationReason: !previousSnapshot ? 'initial' : (preservedUpgrade ? 'preserved' : (prevCompleted ? 'completed' : 'dependency_changed')),
          previousActionId: prevActionId,
          previousRecommendationStatus: preservedUpgrade ? 'active' : (prevCompleted ? 'completed' : (previousSnapshot?.recommendationStatus || null)),
        },
      };
    }

    const completeRec = {
      actionId: `nba:complete:${roleId}`,
      actionType: 'role_complete',
      workKind: 'complete',
      nodeId: null,
      nodeType: null,
      nodeState: null,
      skillId: null,
      skillName: null,
      priorityRule: 'role_complete',
      priorityRuleLabel: 'Role Readiness Complete',
      priorityTier: 5,
      action: `${roleTitle} roadmap complete`,
      reason: `All available roadmap activities for ${roleTitle} are completed`,
      whyThisMatters: `You have completed every available node in your ${roleTitle} roadmap (${currentReadiness}% evidenced readiness). Sync your verified work into Resume Studio.`,
      readinessImpact: {
        percentagePoints: 0,
        label: `${currentReadiness}% readiness`,
        currentReadiness,
        projectedReadiness: currentReadiness,
      },
      estimatedEffort: {
        status: 'known',
        min: 0,
        max: 0,
        unit: 'hours',
        label: 'Complete',
      },
      dependency: {
        status: 'complete',
        prerequisitesCleared: true,
        unblocksNodeIds: [],
        unblocksTitles: [],
        unblocksStageTitle: null,
        summary: 'No remaining dependencies',
      },
      cta: {
        label: 'Open Resume Studio',
        to: '/resumes',
      },
    };

    return {
      status: 'role_complete',
      recommendationStatus: 'completed',
      engineVersion: NEXT_BEST_ACTION_ENGINE_VERSION,
      readiness: {
        currentScore: currentReadiness,
        projectedScore: currentReadiness,
        claimedCoverageScore,
      },
      recommendation: completeRec,
      stability: {
        dependencyFingerprint,
        dismissedActionIds: [],
        lockedSince: previousSnapshot?.status === 'role_complete' && !goalChanged
          ? (previousSnapshot.stability?.lockedSince || now)
          : now,
        invalidationReason: prevCompleted ? 'completed' : (goalChanged ? 'goal_changed' : (previousSnapshot ? 'preserved' : 'initial')),
        previousActionId: prevActionId,
        previousRecommendationStatus: prevCompleted ? 'completed' : (goalChanged ? 'expired' : (previousSnapshot?.recommendationStatus || null)),
      },
    };
  }

  // Stability Check: If previous active recommendation is NOT completed, NOT dismissed,
  // Goal did NOT change, and Dependency did NOT change, preserve the EXACT same action!
  if (
    previousSnapshot
    && previousSnapshot.recommendationStatus === 'active'
    && previousSnapshot.recommendation?.actionType === 'assessment_check'
    && topFlaggedProject
    && previousSnapshot.recommendation?.actionId === `nba:assessment:project:${topFlaggedProject.id}`
    && !prevCompleted
    && !wasExplicitlyDismissed
    && !goalChanged
    && !dependencyChanged
    && !dismissedSet.has(prevActionId)
  ) {
    return {
      status: 'ready',
      recommendationStatus: 'active',
      engineVersion: NEXT_BEST_ACTION_ENGINE_VERSION,
      readiness: {
        currentScore: currentReadiness,
        projectedScore: currentReadiness,
        claimedCoverageScore,
      },
      recommendation: buildProjectAssessmentRecommendation(topFlaggedProject),
      stability: {
        dependencyFingerprint,
        dismissedActionIds: baseDismissed,
        lockedSince: previousSnapshot.stability?.lockedSince || now,
        invalidationReason: 'preserved',
        previousActionId: prevActionId,
        previousRecommendationStatus: 'active',
      },
    };
  }

  if (
    previousSnapshot
    && previousSnapshot.recommendationStatus === 'active'
    && previousSnapshot.recommendation?.actionType === 'fast_track_proof'
    && shouldOfferFastTrack
    && !wasExplicitlyDismissed
    && !goalChanged
    && !dependencyChanged
    && !dismissedSet.has(prevActionId)
  ) {
    return {
      status: 'ready',
      recommendationStatus: 'active',
      engineVersion: NEXT_BEST_ACTION_ENGINE_VERSION,
      readiness: {
        currentScore: currentReadiness,
        projectedScore: previousSnapshot.readiness?.projectedScore ?? Math.min(100, currentReadiness + 20),
        claimedCoverageScore,
      },
      recommendation: previousSnapshot.recommendation,
      stability: {
        dependencyFingerprint,
        dismissedActionIds: baseDismissed,
        lockedSince: previousSnapshot.stability?.lockedSince || now,
        invalidationReason: 'preserved',
        previousActionId: prevActionId,
        previousRecommendationStatus: 'active',
      },
    };
  }

  if (
    previousSnapshot
    && previousSnapshot.recommendationStatus === 'active'
    && previousSnapshot.recommendation?.actionType === 'roadmap_node'
    && prevNodeId
    && !prevCompleted
    && !wasExplicitlyDismissed
    && !goalChanged
    && !dependencyChanged
    && !dismissedSet.has(prevActionId)
  ) {
    const preservedCandidate = candidates.find((c) => c.nodeId === prevNodeId);
    if (preservedCandidate) {
      const recommendation = buildNodeRecommendation({
        candidate: preservedCandidate,
        roleTitle,
        currentReadiness,
      });

      return {
        status: 'ready',
        recommendationStatus: 'active',
        engineVersion: NEXT_BEST_ACTION_ENGINE_VERSION,
        readiness: {
          currentScore: currentReadiness,
          projectedScore: recommendation.readinessImpact.projectedReadiness,
          claimedCoverageScore,
        },
        recommendation,
        stability: {
          dependencyFingerprint,
          dismissedActionIds: baseDismissed,
          lockedSince: previousSnapshot.stability?.lockedSince || now,
          invalidationReason: 'preserved',
          previousActionId: prevActionId,
          previousRecommendationStatus: 'active',
        },
      };
    }
  }

  // Trigger Project-Explanation Check when a Fast-Tracked / System-Verified GitHub repo has gaming signals
  // (Decision 3 Option A) and no active node is currently in_progress.
  const hasInProgressNode = candidates.some((c) => c.node.state === 'in_progress');
  if (topFlaggedProject && !hasInProgressNode) {
    const assessmentRec = buildProjectAssessmentRecommendation(topFlaggedProject);
    const invalidationReason = !previousSnapshot
      ? 'initial'
      : (goalChanged ? 'goal_changed' : (wasExplicitlyDismissed ? 'dismissed' : (prevCompleted ? 'completed' : 'dependency_changed')));

    return {
      status: 'ready',
      recommendationStatus: 'active',
      engineVersion: NEXT_BEST_ACTION_ENGINE_VERSION,
      readiness: {
        currentScore: currentReadiness,
        projectedScore: currentReadiness,
        claimedCoverageScore,
      },
      recommendation: assessmentRec,
      stability: {
        dependencyFingerprint,
        dismissedActionIds: baseDismissed,
        lockedSince: now,
        invalidationReason,
        previousActionId: prevActionId,
        previousRecommendationStatus: prevCompleted ? 'completed' : (previousSnapshot?.recommendationStatus || null),
      },
    };
  }

  // Trigger Fast-Track Project Proof when user already has >= 3 claimed unverified skills & 0 verified projects
  // and no active node is currently in_progress.
  if (shouldOfferFastTrack && !hasInProgressNode) {
    const projectedGain = Math.min(35, Math.max(12, claimedUnverifiedCount * 6));
    const projectedReadiness = Math.min(100, currentReadiness + projectedGain);
    const fastTrackRec = {
      actionId: fastTrackActionId,
      actionType: 'fast_track_proof',
      workKind: 'evidence',
      nodeId: null,
      nodeType: null,
      nodeState: null,
      skillId: null,
      skillName: null,
      priorityRule: 'evidence_verification',
      priorityRuleLabel: PRIORITY_RULE_LABELS.evidence_verification,
      priorityTier: 2,
      action: `Verify a GitHub project to fast-track ${claimedUnverifiedCount} claimed skills`,
      reason: `You already list ${claimedUnverifiedCount} unverified skills — one verified GitHub repo can prove up to 6 roadmap nodes at once`,
      whyThisMatters: `Instead of manually checking off skills you already built with, verifying a public GitHub project confirms your real stack and upgrades your ${roleTitle} readiness directly.`,
      readinessImpact: {
        percentagePoints: projectedGain,
        label: `Up to +${projectedGain}%`,
        currentReadiness,
        projectedReadiness,
      },
      estimatedEffort: {
        status: 'known',
        min: 3,
        max: 5,
        unit: 'minutes',
        label: '3–5 Minutes',
      },
      dependency: {
        status: 'ready',
        prerequisitesCleared: true,
        unblocksNodeIds: [],
        unblocksTitles: [],
        unblocksStageTitle: null,
        summary: 'Fast-tracks up to 6 matched skill nodes across Stages 1–4',
      },
      cta: {
        label: 'Fast-Track a GitHub Project',
        to: '/evidence?fastTrack=1',
      },
      evidenceContext: {
        evidenceActionKind: 'fast_track_project',
        claimedUnverifiedCount,
        selfReportedSkillCount,
        portfolioReadinessScore: portfolioScore,
        missingRequirementCode: 'missing_verified_project',
      },
    };

    const invalidationReason = !previousSnapshot
      ? 'initial'
      : (goalChanged ? 'goal_changed' : (wasExplicitlyDismissed ? 'dismissed' : (prevCompleted ? 'completed' : 'dependency_changed')));

    return {
      status: 'ready',
      recommendationStatus: 'active',
      engineVersion: NEXT_BEST_ACTION_ENGINE_VERSION,
      readiness: {
        currentScore: currentReadiness,
        projectedScore: projectedReadiness,
        claimedCoverageScore,
      },
      recommendation: fastTrackRec,
      stability: {
        dependencyFingerprint,
        dismissedActionIds: baseDismissed,
        lockedSince: now,
        invalidationReason,
        previousActionId: prevActionId,
        previousRecommendationStatus: previousSnapshot?.recommendationStatus || null,
      },
    };
  }

  // Filter out dismissed candidates under the current dependency fingerprint
  const nonDismissedCandidates = candidates.filter(
    (c) => !dismissedSet.has(`nba:${roleId}:${c.nodeId}`),
  );

  // If user dismissed every single eligible candidate under the current state:
  if (nonDismissedCandidates.length === 0) {
    const fallbackBest = buildNodeRecommendation({
      candidate: candidates[0],
      roleTitle,
      currentReadiness,
    });

    return {
      status: 'ready',
      recommendationStatus: 'dismissed',
      engineVersion: NEXT_BEST_ACTION_ENGINE_VERSION,
      readiness: {
        currentScore: currentReadiness,
        projectedScore: fallbackBest.readinessImpact.projectedReadiness,
        claimedCoverageScore,
      },
      recommendation: fallbackBest,
      stability: {
        dependencyFingerprint,
        dismissedActionIds: baseDismissed,
        lockedSince: now,
        invalidationReason: 'dismissed',
        previousActionId: prevActionId,
        previousRecommendationStatus: 'dismissed',
      },
    };
  }

  // Pick THE single highest-priority deterministic candidate (Rule 1)
  const winner = nonDismissedCandidates[0];
  const recommendation = buildNodeRecommendation({
    candidate: winner,
    roleTitle,
    currentReadiness,
  });

  let invalidationReason = 'initial';
  let previousRecommendationStatus = null;
  if (previousSnapshot) {
    if (goalChanged) {
      invalidationReason = 'goal_changed';
      previousRecommendationStatus = 'expired';
    } else if (wasExplicitlyDismissed) {
      invalidationReason = 'dismissed';
      previousRecommendationStatus = 'dismissed';
    } else if (prevCompleted) {
      invalidationReason = 'completed';
      previousRecommendationStatus = 'completed';
    } else if (dependencyChanged) {
      invalidationReason = 'dependency_changed';
      previousRecommendationStatus = 'expired';
    } else {
      invalidationReason = 'preserved';
      previousRecommendationStatus = previousSnapshot.recommendationStatus || 'active';
    }
  }

  return {
    status: 'ready',
    recommendationStatus: 'active',
    engineVersion: NEXT_BEST_ACTION_ENGINE_VERSION,
    readiness: {
      currentScore: currentReadiness,
      projectedScore: recommendation.readinessImpact.projectedReadiness,
      claimedCoverageScore,
    },
    recommendation,
    stability: {
      dependencyFingerprint,
      dismissedActionIds: baseDismissed,
      lockedSince: prevActionId === recommendation.actionId && invalidationReason === 'preserved'
        ? (previousSnapshot.stability?.lockedSince || now)
        : now,
      invalidationReason,
      previousActionId: prevActionId,
      previousRecommendationStatus,
    },
  };
}

/**
 * Pure deterministic Recommendation History event builder.
 * Emits append-only lifecycle events (generated, completed, dismissed, expired)
 * ONLY on real state transitions — never on plain refreshes ('preserved').
 */
export function deriveRecommendationHistoryEvents({
  previousSnapshot = null,
  computed,
  goal = null,
  role = null,
  roadmap = null,
  triggerSource = 'api_read',
  now = new Date(),
}) {
  if (!computed?.recommendation) return [];

  const reason = computed.stability?.invalidationReason || 'initial';
  if (reason === 'preserved') {
    return [];
  }

  const events = [];
  const prevRec = previousSnapshot?.recommendation || null;
  const nextRec = computed.recommendation;
  const prevActionId = prevRec?.actionId || null;
  const nextActionId = nextRec.actionId;
  const prevReadiness = previousSnapshot?.readiness?.currentScore ?? 0;
  const nextReadiness = computed.readiness?.currentScore ?? 0;

  const buildEventRecord = ({
    eventType,
    rec,
    invalidationReason,
    eventGoalId,
    eventRoleId,
    eventRoleTitle,
    eventRolePathVersionId,
    eventRoadmapId,
    fingerprint,
    readinessBefore,
    readinessAfter,
  }) => ({
    careerGoalId: eventGoalId || null,
    roleId: eventRoleId || '',
    roleTitle: eventRoleTitle || '',
    rolePathVersionId: eventRolePathVersionId || null,
    roadmapId: eventRoadmapId || null,
    eventType,
    invalidationReason,
    triggerSource,
    actionId: rec.actionId,
    actionType: rec.actionType,
    workKind: rec.workKind,
    nodeId: rec.nodeId || null,
    skillId: rec.skillId || null,
    priorityRule: rec.priorityRule,
    priorityTier: rec.priorityTier,
    actionTitle: rec.action,
    reason: rec.reason,
    readinessImpactPoints: rec.readinessImpact?.percentagePoints ?? 0,
    readinessBefore,
    readinessAfter,
    dependencyFingerprint: fingerprint,
    occurredAt: now,
  });

  // 1. Record terminal outcome of the previous active recommendation (if any)
  if (prevRec && previousSnapshot?.recommendationStatus === 'active') {
    const prevContext = {
      eventGoalId: previousSnapshot.careerGoalId || null,
      eventRoleId: previousSnapshot.roleId || '',
      eventRoleTitle: previousSnapshot.roleTitle || '',
      eventRolePathVersionId: previousSnapshot.rolePathVersionId || null,
      eventRoadmapId: previousSnapshot.roadmapId || null,
      fingerprint: previousSnapshot.stability?.dependencyFingerprint || computed.stability.dependencyFingerprint,
    };

    if (reason === 'completed') {
      events.push(buildEventRecord({
        eventType: 'completed',
        rec: prevRec,
        invalidationReason: 'completed',
        ...prevContext,
        readinessBefore: prevReadiness,
        readinessAfter: nextReadiness,
      }));
    } else if (reason === 'dismissed') {
      events.push(buildEventRecord({
        eventType: 'dismissed',
        rec: prevRec,
        invalidationReason: 'dismissed',
        ...prevContext,
        readinessBefore: prevReadiness,
        readinessAfter: nextReadiness,
      }));
    } else if (
      (reason === 'goal_changed' || reason === 'dependency_changed')
      && (reason === 'goal_changed' || prevActionId !== nextActionId)
    ) {
      events.push(buildEventRecord({
        eventType: 'expired',
        rec: prevRec,
        invalidationReason: reason,
        ...prevContext,
        readinessBefore: prevReadiness,
        readinessAfter: nextReadiness,
      }));
    }
  }

  // 2. Record 'generated' when a new active recommendation enters focus
  const isNewRecommendation = !prevActionId || prevActionId !== nextActionId || reason === 'goal_changed';
  if (computed.recommendationStatus === 'active' && isNewRecommendation) {
    events.push(buildEventRecord({
      eventType: 'generated',
      rec: nextRec,
      invalidationReason: reason,
      eventGoalId: goal?._id || null,
      eventRoleId: role?.roleId || goal?.roleId || '',
      eventRoleTitle: role?.title || '',
      eventRolePathVersionId: goal?.rolePathVersionId || null,
      eventRoadmapId: roadmap?._id || null,
      fingerprint: computed.stability.dependencyFingerprint,
      readinessBefore: nextReadiness,
      readinessAfter: computed.readiness?.projectedScore ?? nextReadiness,
    }));
  }

  return events;
}

