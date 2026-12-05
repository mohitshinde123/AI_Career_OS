import { FULL_STACK_GLOBAL_V1_STAGES } from "@talentbridge/contracts/roadmap-stages";

export const STATE_LABELS = {
  locked: "Locked",
  unlocked: "Unlocked",
  in_progress: "In Progress",
  completed: "Completed",
  verified: "Verified",
};

export const TYPE_LABELS = {
  skill: "Skill",
  technology: "Technology",
  project: "Project",
  assessment: "Assessment",
  interview_readiness: "Interview readiness",
  job_readiness: "Job readiness",
};

const MILESTONE_EYEBROWS = {
  project: "PROJECT MILESTONE",
  assessment: "ASSESSMENT CHECKPOINT",
  interview_readiness: "CAREER MILESTONE",
  job_readiness: "CAREER MILESTONE",
};

export function makeIdempotencyKey() {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }

  return `tb-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
}

export function isNodeComplete(node) {
  return node?.state === "completed" || node?.state === "verified";
}

export function formatEffort(effort) {
  if (!effort || effort.status !== "known" || !effort.unit) {
    return "Not estimated";
  }

  return `${effort.min}–${effort.max} ${effort.unit}`;
}

export function getStageEffort(nodes) {
  if (!nodes.length) {
    return "No activities available";
  }

  const known = nodes
    .map((node) => node.effortEstimate)
    .filter(
      (effort) =>
        effort?.status === "known" &&
        Number.isFinite(Number(effort.min)) &&
        Number.isFinite(Number(effort.max)) &&
        effort.unit,
    );

  if (!known.length) {
    return "Not estimated";
  }

  if (known.length !== nodes.length) {
    return `Partial estimate · ${known.length} of ${nodes.length} activities`;
  }

  const units = [...new Set(known.map((effort) => effort.unit))];

  if (units.length !== 1) {
    return `Different units · ${known.length} activities`;
  }

  const minimum = known.reduce(
    (total, effort) => total + Number(effort.min),
    0,
  );

  const maximum = known.reduce(
    (total, effort) => total + Number(effort.max),
    0,
  );

  return `${minimum}–${maximum} ${units[0]} total`;
}

function buildFallbackStagesFromNodes(graphNodes) {
  const byStageNumber = new Map();
  for (const node of graphNodes) {
    const stageNum = Number(node.stageNumber) || 1;
    if (!byStageNumber.has(stageNum)) {
      byStageNumber.set(stageNum, []);
    }
    byStageNumber.get(stageNum).push(node);
  }

  return [...byStageNumber.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([stageNum, stageNodes]) => ({
      id: `stage-${stageNum}`,
      title: `Stage ${stageNum}`,
      description: `Complete the ${stageNodes.length} activities in Stage ${stageNum}.`,
      outcome: `Finish all Stage ${stageNum} activities to unlock subsequent stages.`,
      nodeIds: stageNodes.map((n) => n.nodeId),
      nodes: stageNodes,
    }));
}

export function deriveJourneyData(tree) {
  const graphNodes = tree?.graph?.nodes || [];
  const nodesById = new Map(graphNodes.map((node) => [node.nodeId, node]));

  const apiStages = Array.isArray(tree?.roadmap?.stages) && tree.roadmap.stages.length
    ? tree.roadmap.stages
    : null;

  let stages;
  if (apiStages) {
    stages = apiStages.map((stage, idx) => ({
      id: stage.stageId || stage.id || `stage-${idx + 1}`,
      title: stage.title || `Stage ${idx + 1}`,
      description: stage.description || "",
      outcome: stage.outcome || "",
      nodeIds: Array.isArray(stage.nodeIds) ? stage.nodeIds : [],
      nodes: (Array.isArray(stage.nodeIds) ? stage.nodeIds : [])
        .map((nodeId) => nodesById.get(nodeId))
        .filter(Boolean),
    }));
  } else {
    const matchesFullStackPreset =
      graphNodes.length > 0 &&
      FULL_STACK_GLOBAL_V1_STAGES.some((stage) =>
        stage.nodeIds.some((id) => nodesById.has(id)),
      );

    if (matchesFullStackPreset) {
      stages = FULL_STACK_GLOBAL_V1_STAGES.map((stage) => ({
        id: stage.stageId,
        title: stage.title,
        description: stage.description,
        outcome: stage.outcome,
        nodeIds: stage.nodeIds,
        nodes: stage.nodeIds.map((id) => nodesById.get(id)).filter(Boolean),
      }));
    } else {
      stages = buildFallbackStagesFromNodes(graphNodes);
    }
  }

  const assignedIds = new Set(stages.flatMap((stage) => stage.nodeIds));
  const ungroupedNodes = graphNodes.filter((node) => !assignedIds.has(node.nodeId));

  const milestones = graphNodes
    .filter((node) => Boolean(MILESTONE_EYEBROWS[node.nodeType]))
    .map((node) => ({
      node,
      eyebrow: MILESTONE_EYEBROWS[node.nodeType],
    }));

  const jobReadinessNodes = graphNodes.filter(
    (node) =>
      node.nodeType === "interview_readiness" ||
      node.nodeType === "job_readiness",
  );

  return {
    nodesById,
    stages,
    ungroupedNodes,
    milestones,
    jobReadinessNodes,
  };
}
