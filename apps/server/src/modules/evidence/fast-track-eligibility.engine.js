import { isSystemOrHigherTier } from './evidence-verifier.engine.js';

export const MAX_FAST_TRACK_NODES_PER_PROJECT = 6;
export const MAX_FAST_TRACK_STAGE = 4;

const EXCLUDED_FAST_TRACK_NODE_TYPES = new Set([
  'project',
  'assessment',
  'interview_readiness',
  'job_readiness',
]);

export function computeFastTrackEligibility({
  matchedSkillIds = [],
  roadmapNodes = [],
  nodeProgressList = [],
  verificationTier = 'system_verified',
  previewMode = false,
} = {}) {
  const matchedSet = new Set(
    matchedSkillIds.map((id) => String(id || '').trim().toLowerCase()).filter(Boolean),
  );
  const progressByNodeId = new Map(
    nodeProgressList.map((prog) => [String(prog.nodeId || '').toUpperCase(), prog]),
  );

  const canApply = previewMode || isSystemOrHigherTier(verificationTier);
  const skippedReasons = [];

  if (!canApply) {
    return {
      eligible: false,
      creditedNodes: [],
      creditedNodeIds: [],
      creditedSkillIds: [],
      alreadyVerifiedNodeIds: [],
      skippedNodes: [],
      skippedReasons: [
        'Fast-track node crediting requires System Verification (public GitHub repo with 3+ commits, README, and stack match).',
      ],
      cap: MAX_FAST_TRACK_NODES_PER_PROJECT,
      maxStage: MAX_FAST_TRACK_STAGE,
    };
  }

  const orderedNodes = [...roadmapNodes].sort((a, b) => {
    const stageA = Number(a.stageNumber ?? a.stage ?? 1);
    const stageB = Number(b.stageNumber ?? b.stage ?? 1);
    if (stageA !== stageB) return stageA - stageB;
    const orderDiff = Number(a.order ?? a.topoIndex ?? 0) - Number(b.order ?? b.topoIndex ?? 0);
    if (orderDiff !== 0) return orderDiff;
    return String(a.nodeId || '').localeCompare(String(b.nodeId || ''));
  });

  const candidates = [];
  const alreadyVerifiedNodeIds = [];
  const skippedNodes = [];

  for (const node of orderedNodes) {
    const nodeId = String(node.nodeId || '').toUpperCase();
    const rawSkills = [
      ...(Array.isArray(node.linkedSkillIds) ? node.linkedSkillIds : []),
      ...(node.skillId ? [node.skillId] : []),
    ];
    const linkedSkills = [...new Set(rawSkills.map((id) => String(id || '').trim().toLowerCase()).filter(Boolean))];
    const overlap = linkedSkills.filter((id) => matchedSet.has(id));
    if (overlap.length === 0) continue;

    const nodeStage = Number(node.stageNumber ?? node.stage ?? 1);
    const progress = progressByNodeId.get(nodeId);
    if (progress?.state === 'verified') {
      alreadyVerifiedNodeIds.push(nodeId);
      continue;
    }

    if (EXCLUDED_FAST_TRACK_NODE_TYPES.has(node.nodeType)) {
      const reason = `${node.title} (${node.nodeType}) requires dedicated milestone completion and is not auto-skipped by fast-track.`;
      skippedNodes.push({ nodeId, title: node.title, stage: nodeStage, nodeType: node.nodeType, reason });
      skippedReasons.push(reason);
      continue;
    }

    if (nodeStage > MAX_FAST_TRACK_STAGE) {
      const reason = `${node.title} is in Stage ${nodeStage} (fast-track covers Stages 1–${MAX_FAST_TRACK_STAGE}).`;
      skippedNodes.push({ nodeId, title: node.title, stage: nodeStage, nodeType: node.nodeType, reason });
      skippedReasons.push(reason);
      continue;
    }

    candidates.push({
      nodeId,
      title: node.title,
      stage: nodeStage,
      nodeType: node.nodeType,
      previousState: progress?.state || 'locked',
      matchedSkillIds: overlap,
    });
  }

  const creditedNodes = candidates.slice(0, MAX_FAST_TRACK_NODES_PER_PROJECT);
  const overflowNodes = candidates.slice(MAX_FAST_TRACK_NODES_PER_PROJECT);

  if (overflowNodes.length > 0) {
    skippedReasons.push(
      `Capped at ${MAX_FAST_TRACK_NODES_PER_PROJECT} fast-tracked skill nodes per repository (${overflowNodes.length} additional matched node${overflowNodes.length > 1 ? 's' : ''} left for a second project or direct completion).`,
    );
    for (const node of overflowNodes) {
      skippedNodes.push({
        nodeId: node.nodeId,
        title: node.title,
        stage: node.stage,
        nodeType: node.nodeType,
        reason: `Exceeded ${MAX_FAST_TRACK_NODES_PER_PROJECT}-node cap per repository.`,
      });
    }
  }

  const creditedNodeIds = creditedNodes.map((n) => n.nodeId);
  const creditedSkillIds = [...new Set(creditedNodes.flatMap((n) => n.matchedSkillIds))].sort();

  return {
    eligible: creditedNodes.length > 0,
    creditedNodes,
    creditedNodeIds,
    creditedSkillIds,
    alreadyVerifiedNodeIds,
    skippedNodes,
    skippedReasons,
    cap: MAX_FAST_TRACK_NODES_PER_PROJECT,
    maxStage: MAX_FAST_TRACK_STAGE,
  };
}
