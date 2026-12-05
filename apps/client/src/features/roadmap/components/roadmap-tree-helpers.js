/**
 * Pure client-side helpers for the Role Tree Progression Tree & Vertical Dependency Map.
 *
 * Strictly presentation & interaction derivation — zero changes to backend
 * roadmap rules, stage-gating logic, or prerequisite eligibility.
 */

export const READY_STATES = new Set(['unlocked', 'in_progress']);
export const COMPLETE_STATES = new Set(['completed', 'verified']);
export const MILESTONE_NODE_TYPES = new Set([
  'project',
  'assessment',
  'interview_readiness',
  'job_readiness',
]);

export function deriveStageSummary(stage, index, totalStages = 1) {
  const nodes = Array.isArray(stage?.nodes) ? stage.nodes : [];
  const totalCount = nodes.length;
  const completedCount = nodes.filter((n) => n.state === 'completed').length;
  const verifiedCount = nodes.filter((n) => n.state === 'verified').length;
  const doneCount = completedCount + verifiedCount;
  const inProgressCount = nodes.filter((n) => n.state === 'in_progress').length;
  const unlockedCount = nodes.filter((n) => n.state === 'unlocked').length;
  const lockedCount = nodes.filter((n) => n.state === 'locked').length;

  const stageUnlocked = nodes.length === 0 ? true : nodes.some((n) => n.stageUnlocked !== false);
  const stageCompleted =
    totalCount > 0 &&
    (nodes.every((n) => n.stageCompleted === true) || doneCount === totalCount);

  let stageStatus = 'active';
  if (stageCompleted) {
    stageStatus = 'completed';
  } else if (!stageUnlocked && inProgressCount === 0 && doneCount === 0) {
    stageStatus = 'locked';
  }

  const progressPercent = totalCount
    ? Math.round(((doneCount + inProgressCount * 0.5) / totalCount) * 100)
    : 0;

  return {
    stageNumber: index + 1,
    totalStages,
    totalCount,
    completedCount,
    verifiedCount,
    doneCount,
    inProgressCount,
    unlockedCount,
    lockedCount,
    stageUnlocked,
    stageCompleted,
    stageStatus,
    progressPercent: Math.max(0, Math.min(100, progressPercent)),
  };
}

/**
 * Builds human-readable upstream (REQUIRES) and downstream (UNLOCKS NEXT) maps
 * from the server-authoritative graph nodes, edges, and stages.
 * Never exposes raw node IDs as display labels when node titles exist.
 */
export function buildDependencyIndex(nodes = [], edges = [], stages = []) {
  const nodeById = new Map(nodes.map((node) => [node.nodeId, node]));
  const stageMetaByNodeId = new Map();

  stages.forEach((stage, stageIndex) => {
    const stageNodes = stage.nodes || [];
    const incompleteNodes = stageNodes.filter((n) => !COMPLETE_STATES.has(n.state));
    const nextStage = stages[stageIndex + 1] || null;
    const nextStageUnlocked = nextStage
      ? (nextStage.nodes || []).some((n) => n.stageUnlocked !== false)
      : true;

    for (const node of stageNodes) {
      stageMetaByNodeId.set(node.nodeId, {
        stageId: stage.id,
        stageIndex,
        stageNumber: stageIndex + 1,
        stageTitle: stage.title,
        remainingInStage: incompleteNodes.length,
        nextStage: nextStage && !nextStageUnlocked
          ? { id: nextStage.id, stageNumber: stageIndex + 2, title: nextStage.title }
          : null,
      });
    }
  });

  const incomingEdgesByNode = new Map(nodes.map((n) => [n.nodeId, []]));
  const outgoingEdgesByNode = new Map(nodes.map((n) => [n.nodeId, []]));

  for (const edge of edges) {
    const sourceId = edge.source || edge.sourceNodeId;
    const targetId = edge.target || edge.targetNodeId;
    if (!sourceId || !targetId) continue;
    if (incomingEdgesByNode.has(targetId)) {
      incomingEdgesByNode.get(targetId).push({ ...edge, source: sourceId, target: targetId });
    }
    if (outgoingEdgesByNode.has(sourceId)) {
      outgoingEdgesByNode.get(sourceId).push({ ...edge, source: sourceId, target: targetId });
    }
  }

  const infoByNodeId = new Map();

  for (const node of nodes) {
    const blockerSet = new Set(node.blockedBy || []);
    const incoming = incomingEdgesByNode.get(node.nodeId) || [];
    const outgoing = outgoingEdgesByNode.get(node.nodeId) || [];

    // Upstream REQUIRES: combine explicit required/recommended incoming edges + any server blockedBy IDs
    const requiresMap = new Map();
    for (const edge of incoming) {
      if (edge.edgeType === 'produces_evidence') continue;
      const srcNode = nodeById.get(edge.source);
      if (!srcNode) continue;
      const existing = requiresMap.get(srcNode.nodeId);
      const isRequired = edge.edgeType === 'required_prerequisite' || blockerSet.has(srcNode.nodeId);
      if (!existing || isRequired) {
        requiresMap.set(srcNode.nodeId, {
          nodeId: srcNode.nodeId,
          title: srcNode.title,
          nodeType: srcNode.nodeType,
          state: srcNode.state,
          edgeType: edge.edgeType,
          isRequired,
          isBlocking: blockerSet.has(srcNode.nodeId),
          stageTitle: stageMetaByNodeId.get(srcNode.nodeId)?.stageTitle || null,
        });
      }
    }

    // Ensure every server-reported blockedBy ID resolves to a human-readable record
    for (const blockerId of blockerSet) {
      if (!requiresMap.has(blockerId)) {
        const srcNode = nodeById.get(blockerId);
        requiresMap.set(blockerId, {
          nodeId: blockerId,
          title: srcNode?.title || 'Prerequisite activity',
          nodeType: srcNode?.nodeType || 'skill',
          state: srcNode?.state || 'locked',
          edgeType: 'required_prerequisite',
          isRequired: true,
          isBlocking: true,
          stageTitle: stageMetaByNodeId.get(blockerId)?.stageTitle || null,
        });
      }
    }

    const requires = [...requiresMap.values()].sort(
      (a, b) =>
        Number(b.isBlocking) - Number(a.isBlocking) ||
        Number(b.isRequired) - Number(a.isRequired) ||
        a.title.localeCompare(b.title),
    );

    // Downstream UNLOCKS NEXT
    const unlocksMap = new Map();
    for (const edge of outgoing) {
      if (edge.edgeType === 'produces_evidence') continue;
      const tgtNode = nodeById.get(edge.target);
      if (!tgtNode) continue;
      const existing = unlocksMap.get(tgtNode.nodeId);
      const isRequired = edge.edgeType === 'required_prerequisite';
      if (!existing || isRequired) {
        unlocksMap.set(tgtNode.nodeId, {
          nodeId: tgtNode.nodeId,
          title: tgtNode.title,
          nodeType: tgtNode.nodeType,
          state: tgtNode.state,
          edgeType: edge.edgeType,
          isRequired,
          stageTitle: stageMetaByNodeId.get(tgtNode.nodeId)?.stageTitle || null,
        });
      }
    }

    const unlocksNext = [...unlocksMap.values()].sort(
      (a, b) =>
        Number(b.isRequired) - Number(a.isRequired) ||
        a.title.localeCompare(b.title),
    );

    const stageMeta = stageMetaByNodeId.get(node.nodeId) || null;
    const unlocksStage =
      stageMeta &&
      !COMPLETE_STATES.has(node.state) &&
      stageMeta.remainingInStage === 1 &&
      stageMeta.nextStage
        ? stageMeta.nextStage
        : null;

    infoByNodeId.set(node.nodeId, {
      nodeId: node.nodeId,
      stageMeta,
      requires,
      blockingRequires: requires.filter((r) => r.isBlocking),
      unlocksNext,
      unlocksStage,
    });
  }

  return {
    nodeById,
    stageMetaByNodeId,
    incomingEdgesByNode,
    outgoingEdgesByNode,
    infoByNodeId,
  };
}

/**
 * Computes direct + transitive upstream prerequisites and direct downstream unlocks
 * for visual dependency highlighting in both Progression Tree and Dependency Map.
 */
export function getRelatedNodeHighlight(nodeId, dependencyIndex) {
  const upstreamNodeIds = new Set();
  const downstreamNodeIds = new Set();
  const connectedEdgeIds = new Set();

  if (!nodeId || !dependencyIndex) {
    return { upstreamNodeIds, downstreamNodeIds, connectedEdgeIds };
  }

  // Walk upstream prerequisite chain (BFS)
  const upQueue = [nodeId];
  const visitedUp = new Set([nodeId]);
  while (upQueue.length > 0) {
    const currentId = upQueue.shift();
    const incoming = dependencyIndex.incomingEdgesByNode.get(currentId) || [];
    for (const edge of incoming) {
      if (edge.edgeType === 'produces_evidence') continue;
      connectedEdgeIds.add(edge.edgeId);
      if (!visitedUp.has(edge.source)) {
        visitedUp.add(edge.source);
        upstreamNodeIds.add(edge.source);
        upQueue.push(edge.source);
      }
    }
  }

  // Direct downstream unlocks
  const outgoing = dependencyIndex.outgoingEdgesByNode.get(nodeId) || [];
  for (const edge of outgoing) {
    if (edge.edgeType === 'produces_evidence') continue;
    connectedEdgeIds.add(edge.edgeId);
    downstreamNodeIds.add(edge.target);
  }

  return { upstreamNodeIds, downstreamNodeIds, connectedEdgeIds };
}

/**
 * Determines which stages should be expanded on initial load:
 * - Current active stage (containing Next Best Action, requested node, or first active/incomplete stage): EXPANDED
 * - Completed stages: COLLAPSED
 * - Locked future stages: COLLAPSED
 */
export function computeDefaultExpandedStages(
  stages = [],
  { nextBestActionNodeId = null, selectedNodeId = null } = {},
) {
  const expanded = new Set();
  if (!stages.length) return expanded;

  const targetIds = [selectedNodeId, nextBestActionNodeId].filter(Boolean);
  for (const targetId of targetIds) {
    const match = stages.find((stage) =>
      (stage.nodes || []).some((node) => node.nodeId === targetId),
    );
    if (match) {
      expanded.add(match.id);
      return expanded;
    }
  }

  // Otherwise expand the first active (non-completed, unlocked) stage
  const summaries = stages.map((stage, idx) => ({
    stage,
    summary: deriveStageSummary(stage, idx, stages.length),
  }));

  const activeStage = summaries.find((item) => item.summary.stageStatus === 'active');
  if (activeStage) {
    expanded.add(activeStage.stage.id);
    return expanded;
  }

  // Fallback: expand the last stage (e.g., all stages completed)
  expanded.add(stages[stages.length - 1].id);
  return expanded;
}

/**
 * Picks the best initial node to focus when opening the Roadmap:
 * 1. Explicit deep-link (?node=NODE_ID)
 * 2. Phase 7 Next Best Action nodeId
 * 3. First in_progress node
 * 4. First unlocked available node
 * 5. First node in tree
 */
export function selectInitialFocusNodeId({
  nodes = [],
  requestedNodeId = '',
  nextBestActionNodeId = '',
} = {}) {
  if (!nodes.length) return '';

  const exists = (id) => Boolean(id && nodes.some((n) => n.nodeId === id));
  if (exists(requestedNodeId)) return requestedNodeId;
  if (exists(nextBestActionNodeId)) return nextBestActionNodeId;

  const inProgress = nodes.find(
    (n) => n.availability === 'available' && n.state === 'in_progress',
  );
  if (inProgress) return inProgress.nodeId;

  const unlocked = nodes.find(
    (n) => n.availability === 'available' && n.state === 'unlocked',
  );
  if (unlocked) return unlocked.nodeId;

  return nodes[0].nodeId;
}

/**
 * Client-side filter + search over progression stages without mutating server data.
 */
export function filterProgressionStages(stages = [], { filter = 'all', query = '' } = {}) {
  const normalizedQuery = String(query || '').trim().toLowerCase();

  const matchesFilter = (node) => {
    if (filter === 'ready') return READY_STATES.has(node.state);
    if (filter === 'milestones') return MILESTONE_NODE_TYPES.has(node.nodeType);
    if (filter === 'completed') return COMPLETE_STATES.has(node.state);
    return true;
  };

  const matchesQuery = (node, stage) => {
    if (!normalizedQuery) return true;
    const haystack = [
      node.title,
      node.description,
      node.nodeType,
      node.specialization,
      stage?.title,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(normalizedQuery);
  };

  return stages.map((stage) => {
    const visibleNodes = (stage.nodes || []).filter(
      (node) => matchesFilter(node) && matchesQuery(node, stage),
    );
    return {
      ...stage,
      visibleNodes,
      hasMatches: visibleNodes.length > 0,
    };
  });
}

/**
 * Computes a clean Top-to-Bottom Vertical DAG layout grouped by Career Stage swimlanes
 * for the secondary lazy-loaded Dependency Map view.
 */
export function buildVerticalDagLayout(stages = [], nodes = [], edges = []) {
  const nodeWidth = 256;
  const nodeHeight = 104;
  const colGapX = 296;
  const rowGapY = 144;
  const stageHeaderHeight = 52;
  const stagePaddingBottom = 42;
  const stageGapY = 36;
  const maxNodesPerRow = 3;

  const stageNodeIds = new Set();
  const orderedStages = stages.length
    ? stages
    : [{ id: 'all', title: 'Career Path', nodes }];

  // Pre-calculate incoming edges within each stage to sort nodes topologically inside each band
  const incomingByTarget = new Map();
  for (const edge of edges) {
    if (edge.edgeType === 'produces_evidence') continue;
    const src = edge.source || edge.sourceNodeId;
    const tgt = edge.target || edge.targetNodeId;
    if (!src || !tgt) continue;
    if (!incomingByTarget.has(tgt)) incomingByTarget.set(tgt, []);
    incomingByTarget.get(tgt).push(src);
  }

  const nodePositions = new Map();
  const stageBands = [];
  let cursorY = 24;

  const maxColumnsAcrossStages = Math.max(
    1,
    Math.min(
      maxNodesPerRow,
      ...orderedStages.map((s) => Math.max(1, Math.min(maxNodesPerRow, (s.nodes || []).length))),
    ),
  );
  const canvasWidth = Math.max(920, maxColumnsAcrossStages * colGapX + 80);

  orderedStages.forEach((stage, stageIndex) => {
    const stageNodes = stage.nodes || [];
    if (!stageNodes.length) return;

    const stageIdSet = new Set(stageNodes.map((n) => n.nodeId));
    stageNodes.forEach((n) => stageNodeIds.add(n.nodeId));

    // Local depth inside this stage based on intra-stage edges
    const localDepth = new Map(stageNodes.map((n) => [n.nodeId, 0]));
    for (let pass = 0; pass < stageNodes.length; pass += 1) {
      let changed = false;
      for (const node of stageNodes) {
        const parents = (incomingByTarget.get(node.nodeId) || []).filter((pid) =>
          stageIdSet.has(pid),
        );
        if (parents.length) {
          const nextDepth = Math.max(...parents.map((pid) => (localDepth.get(pid) ?? 0) + 1));
          if (nextDepth > (localDepth.get(node.nodeId) ?? 0)) {
            localDepth.set(node.nodeId, nextDepth);
            changed = true;
          }
        }
      }
      if (!changed) break;
    }

    // Group by local depth and wrap wide depths to maxNodesPerRow so canvas stays compact vertically
    const depthBuckets = new Map();
    for (const node of stageNodes) {
      const d = localDepth.get(node.nodeId) ?? 0;
      if (!depthBuckets.has(d)) depthBuckets.set(d, []);
      depthBuckets.get(d).push(node);
    }

    const rows = [];
    for (const [, bucket] of [...depthBuckets.entries()].sort((a, b) => a[0] - b[0])) {
      for (let i = 0; i < bucket.length; i += maxNodesPerRow) {
        rows.push(bucket.slice(i, i + maxNodesPerRow));
      }
    }

    const bandTop = cursorY;
    let rowY = bandTop + stageHeaderHeight + 16;

    for (const row of rows) {
      const rowTotalWidth = (row.length - 1) * colGapX + nodeWidth;
      const startX = Math.round((canvasWidth - rowTotalWidth) / 2);
      row.forEach((node, colIdx) => {
        nodePositions.set(node.nodeId, {
          x: startX + colIdx * colGapX,
          y: rowY,
        });
      });
      rowY += rowGapY;
    }

    const bandHeight = Math.max(180, rowY - bandTop - (rowGapY - nodeHeight) + stagePaddingBottom);
    const summary = deriveStageSummary(stage, stageIndex, orderedStages.length);

    stageBands.push({
      id: `stage-band-${stage.id}`,
      stageId: stage.id,
      stageNumber: stageIndex + 1,
      title: stage.title,
      stageStatus: summary.stageStatus,
      doneCount: summary.doneCount,
      totalCount: summary.totalCount,
      x: 16,
      y: bandTop,
      width: canvasWidth - 32,
      height: bandHeight,
    });

    cursorY = bandTop + bandHeight + stageGapY;
  });

  // Handle any ungrouped nodes safely below stage bands
  const ungrouped = nodes.filter((n) => !stageNodeIds.has(n.nodeId));
  if (ungrouped.length) {
    let rowY = cursorY + 24;
    for (let i = 0; i < ungrouped.length; i += maxNodesPerRow) {
      const row = ungrouped.slice(i, i + maxNodesPerRow);
      const rowTotalWidth = (row.length - 1) * colGapX + nodeWidth;
      const startX = Math.round((canvasWidth - rowTotalWidth) / 2);
      row.forEach((node, colIdx) => {
        nodePositions.set(node.nodeId, {
          x: startX + colIdx * colGapX,
          y: rowY,
        });
      });
      rowY += rowGapY;
    }
  }

  return {
    nodePositions,
    stageBands,
    canvasWidth,
    nodeWidth,
    nodeHeight,
  };
}

export const WEEKLY_HOURS_OPTIONS = Object.freeze([5, 8, 10, 12, 15, 20]);

/**
 * Estimates numeric hours for a single roadmap activity or custom task.
 */
export function parseTaskEffortHours(effortEstimate, fallbackHours = 2) {
  if (typeof effortEstimate === 'number' && Number.isFinite(effortEstimate) && effortEstimate > 0) {
    return Math.round(effortEstimate * 10) / 10;
  }

  if (!effortEstimate || effortEstimate.status !== 'known') {
    return fallbackHours;
  }

  const min = Number(effortEstimate.min);
  const max = Number(effortEstimate.max);
  const validMin = Number.isFinite(min) && min > 0 ? min : null;
  const validMax = Number.isFinite(max) && max > 0 ? max : null;

  if (validMin === null && validMax === null) {
    return fallbackHours;
  }

  const midpoint = validMin !== null && validMax !== null
    ? (validMin + validMax) / 2
    : (validMin ?? validMax);

  const unit = String(effortEstimate.unit || 'hours').toLowerCase();
  if (unit.startsWith('week')) {
    return Math.max(1, Math.round(midpoint * 6));
  }
  if (unit.startsWith('day')) {
    return Math.max(1, Math.round(midpoint * 2.5));
  }
  return Math.max(1, Math.round(midpoint));
}

/**
 * Formats compact inline task effort (`~2h`, `~4h`, `~6h`) to replace redundant `To do` text.
 */
export function formatCompactTaskEffort(effortEstimate, fallbackHours = 2) {
  const hours = parseTaskEffortHours(effortEstimate, fallbackHours);
  return `~${hours}h`;
}

/**
 * Resolves the primary required proof artifact slug for a roadmap node
 * so callers always pass it through `formatArtifactType()` and never leak raw enums.
 */
export function resolveNodeProofArtifactType(node) {
  const required = Array.isArray(node?.requiredEvidence) ? node.requiredEvidence : [];
  const types = required.map((item) => String(item?.evidenceType || '').toLowerCase());

  if (node?.nodeType === 'project' || types.includes('github_repo') || types.includes('project_proof')) {
    return 'github_repo';
  }
  if (types.includes('deployment_link') || types.includes('live_demo')) {
    return 'live_demo';
  }
  if (node?.nodeType === 'assessment' || types.includes('assessment_result')) {
    return 'assessment_pass';
  }
  if (types.includes('artifact_reference') || types.includes('artifact_link')) {
    return 'artifact_link';
  }
  if (types.includes('architecture_doc')) {
    return 'architecture_doc';
  }
  return 'github_repo';
}

/**
 * Computes task-weighted roadmap progress (`doneTasks / totalTasks`) across all phases
 * and optional user-added custom tasks, plus remaining pacing weeks at `weeklyHours`.
 */
export function computeTaskWeightedRoadmapProgress(
  stages = [],
  {
    weeklyHours = 8,
    customTasksByStage = {},
    completedCustomTaskIds = [],
  } = {},
) {
  const safeWeeklyHours = Number.isFinite(Number(weeklyHours)) && Number(weeklyHours) > 0
    ? Number(weeklyHours)
    : 8;
  const completedCustomSet = new Set(Array.isArray(completedCustomTaskIds) ? completedCustomTaskIds : []);

  let totalTasks = 0;
  let doneTasks = 0;
  let completedPhases = 0;
  let remainingHours = 0;

  const phaseMetricsById = {};

  stages.forEach((stage, index) => {
    const baseNodes = Array.isArray(stage?.nodes) ? stage.nodes : [];
    const customTasks = Array.isArray(customTasksByStage?.[stage.id])
      ? customTasksByStage[stage.id]
      : [];

    const stageTotal = baseNodes.length + customTasks.length;
    let stageDone = 0;
    let stageRemainingHours = 0;

    for (const node of baseNodes) {
      const isDone = COMPLETE_STATES.has(node.state);
      if (isDone) {
        stageDone += 1;
      } else {
        const hours = parseTaskEffortHours(node.effortEstimate, node.nodeType === 'project' ? 6 : 2);
        stageRemainingHours += node.state === 'in_progress' ? Math.max(1, Math.round(hours * 0.5)) : hours;
      }
    }

    for (const task of customTasks) {
      const isDone = completedCustomSet.has(task.id);
      if (isDone) {
        stageDone += 1;
      } else {
        stageRemainingHours += parseTaskEffortHours(task.hours, 2);
      }
    }

    const baseSummary = deriveStageSummary(stage, index, stages.length);
    const allStageTasksDone = stageTotal > 0 && stageDone === stageTotal;
    if (allStageTasksDone) {
      completedPhases += 1;
    }

    totalTasks += stageTotal;
    doneTasks += stageDone;
    remainingHours += stageRemainingHours;

    phaseMetricsById[stage.id] = {
      ...baseSummary,
      doneTasks: stageDone,
      totalTasks: stageTotal,
      remainingTasks: Math.max(0, stageTotal - stageDone),
      progressPercent: stageTotal > 0 ? Math.round((stageDone / stageTotal) * 100) : 0,
      remainingHours: stageRemainingHours,
      statusKey: allStageTasksDone
        ? 'completed'
        : baseSummary.stageStatus === 'locked' && stageDone === 0
          ? 'upcoming'
          : 'active',
    };
  });

  const progressPercent = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;
  const estimatedWeeksRemaining = remainingHours > 0
    ? Math.max(1, Math.ceil(remainingHours / safeWeeklyHours))
    : 0;

  return {
    doneTasks,
    totalTasks,
    remainingTasks: Math.max(0, totalTasks - doneTasks),
    progressPercent: Math.max(0, Math.min(100, progressPercent)),
    completedPhases,
    totalPhases: stages.length,
    weeklyHours: safeWeeklyHours,
    remainingHours,
    estimatedWeeksRemaining,
    phaseMetricsById,
  };
}

/**
 * Generates explicit, unambiguous completion criteria text for an expanded phase card.
 */
export function derivePhaseCompletionCriteria(stage, stageIndex, phaseMetrics) {
  const phaseNumber = stageIndex + 1;
  const remainingTasks = phaseMetrics?.remainingTasks ?? 0;
  const nodes = Array.isArray(stage?.nodes) ? stage.nodes : [];
  const verifiedProofCount = nodes.filter((n) => n.state === 'verified').length;
  const needsProofCount = verifiedProofCount > 0 ? 0 : 1;

  if (remainingTasks === 0) {
    return `All tasks complete — Phase ${phaseNumber} unlocked and synced to readiness.`;
  }

  const taskPhrase = `${remainingTasks} remaining ${remainingTasks === 1 ? 'task' : 'tasks'}`;
  if (needsProofCount > 0) {
    return `Complete ${taskPhrase} + verify 1 proof artifact to complete Phase ${phaseNumber}.`;
  }
  return `Complete ${taskPhrase} to finish Phase ${phaseNumber}.`;
}

/**
 * Builds a pre-populated Career Coach deep link for any roadmap task row.
 */
export function buildCoachDeepLink(nodeTitle = '', stageTitle = '', roleTitle = '') {
  const cleanNode = String(nodeTitle || 'this milestone').trim();
  const cleanStage = String(stageTitle || '').trim();
  const cleanRole = String(roleTitle || 'my target role').trim();
  const prompt = cleanStage
    ? `Help me break "${cleanNode}" (${cleanStage}) for ${cleanRole} into a focused 7-day execution plan and suggest the strongest proof artifact to build.`
    : `Help me break "${cleanNode}" for ${cleanRole} into concrete daily steps and suggest what proof artifact to verify.`;
  return `/coach?prompt=${encodeURIComponent(prompt)}`;
}

/**
 * Builds router navigation state for `Submit Proof →` -> `/evidence`,
 * allowing LogEvidenceDrawer to open pre-populated with roadmap context.
 */
export function buildEvidencePrefillState(node, stage = null) {
  const artifactType = resolveNodeProofArtifactType(node);
  const rawSkills = [];
  if (Array.isArray(node?.skills)) {
    for (const s of node.skills) {
      const label = typeof s === 'string' ? s : s?.name || s?.skillName || s?.title;
      if (label) rawSkills.push(String(label).trim());
    }
  }
  if (node?.title && rawSkills.length === 0) {
    rawSkills.push(String(node.title).trim());
  }

  return {
    openEvidenceDrawer: true,
    prefillTitle: node?.title ? `${node.title} Proof` : '',
    prefillType: artifactType === 'live_demo' ? 'deployment_link' : artifactType === 'artifact_link' ? 'artifact_link' : 'github_repo',
    phaseId: stage?.id || '',
    nodeId: node?.nodeId || '',
    skills: [...new Set(rawSkills)].slice(0, 6),
    prefillDescription: node?.description
      ? `Implemented and verified proof for ${node.title}: ${node.description}`
      : '',
  };
}

const ROADMAP_PREFS_PREFIX = 'tb:roadmap-prefs:';

export function loadRoadmapLocalPrefs(roadmapId) {
  const defaults = {
    weeklyHours: 8,
    targetLevel: 'mid',
    keepVerifiedProofs: true,
    customTasksByStage: {},
    completedCustomTaskIds: [],
  };
  if (!roadmapId || typeof window === 'undefined' || !window.localStorage) {
    return defaults;
  }
  try {
    const raw = window.localStorage.getItem(`${ROADMAP_PREFS_PREFIX}${roadmapId}`);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      weeklyHours: Number(parsed?.weeklyHours) > 0 ? Number(parsed.weeklyHours) : 8,
      targetLevel: typeof parsed?.targetLevel === 'string' ? parsed.targetLevel : 'mid',
      keepVerifiedProofs: parsed?.keepVerifiedProofs !== false,
      customTasksByStage:
        parsed?.customTasksByStage && typeof parsed.customTasksByStage === 'object'
          ? parsed.customTasksByStage
          : {},
      completedCustomTaskIds: Array.isArray(parsed?.completedCustomTaskIds)
        ? parsed.completedCustomTaskIds
        : [],
    };
  } catch {
    return defaults;
  }
}

export function saveRoadmapLocalPrefs(roadmapId, prefs) {
  if (!roadmapId || typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(`${ROADMAP_PREFS_PREFIX}${roadmapId}`, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota / privacy mode failures cleanly
  }
}

