import {
  FULL_STACK_GLOBAL_V1_STAGE_IDS,
  FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS,
} from "@talentbridge/contracts/roadmap-stages";

export class RoadmapStageMappingError extends Error {
  constructor(errors) {
    super("The published roadmap does not match the approved stage mapping.");
    this.name = "RoadmapStageMappingError";
    this.code = "ROADMAP_STAGE_MAPPING_INVALID";
    this.details = errors;
  }
}

export function validateRoadmapStageMapping(
  nodes,
  stageNodeIds = FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS,
) {
  const errors = [];
  const graphIds = nodes.map((node) => node.nodeId);
  const graphIdSet = new Set(graphIds);
  const configuredIds = stageNodeIds.flat();
  const configuredCounts = new Map();

  for (const nodeId of configuredIds) {
    configuredCounts.set(nodeId, (configuredCounts.get(nodeId) || 0) + 1);
  }

  for (const [nodeId, count] of configuredCounts) {
    if (count > 1) errors.push(`Configured node ${nodeId} appears ${count} times.`);
    if (!graphIdSet.has(nodeId)) errors.push(`Configured node ${nodeId} is missing from the published graph.`);
  }

  for (const nodeId of graphIdSet) {
    if (!configuredCounts.has(nodeId)) errors.push(`Published node ${nodeId} has no stage assignment.`);
  }

  if (new Set(graphIds).size !== graphIds.length) {
    errors.push("The published graph contains duplicate node IDs.");
  }

  if (stageNodeIds.length !== FULL_STACK_GLOBAL_V1_STAGE_IDS.length) {
    errors.push("The configured stage count does not match the approved seven-stage path.");
  }

  return { valid: errors.length === 0, errors };
}

// Stage completion intentionally requires the exact state "completed".
// Existing "in_progress", "completed" and "verified" states are preserved.
export function deriveStageProgression(
  nodes,
  progressRows,
  stageNodeIds = FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS,
) {
  const validation = validateRoadmapStageMapping(nodes, stageNodeIds);
  if (!validation.valid) throw new RoadmapStageMappingError(validation.errors);

  const progressByNode = new Map(progressRows.map((row) => [row.nodeId, row]));
  const missingProgress = nodes
    .map((node) => node.nodeId)
    .filter((nodeId) => !progressByNode.has(nodeId));

  if (missingProgress.length) {
    throw new RoadmapStageMappingError(
      missingProgress.map((nodeId) => `Progress record missing for published node ${nodeId}.`),
    );
  }

  const stageIndexByNode = new Map();
  stageNodeIds.forEach((nodeIds, stageIndex) => {
    nodeIds.forEach((nodeId) => stageIndexByNode.set(nodeId, stageIndex));
  });

  const stageCompleted = stageNodeIds.map((nodeIds) =>
    nodeIds.every((nodeId) => progressByNode.get(nodeId)?.state === "completed"),
  );

  const stageDetails = stageNodeIds.map((nodeIds, stageIndex) => {
    const previousStageNodeIds = stageIndex === 0 ? [] : stageNodeIds[stageIndex - 1];
    const stageUnlocked = stageIndex === 0 || stageCompleted[stageIndex - 1];
    const stageBlockedBy = stageUnlocked
      ? []
      : previousStageNodeIds.filter(
          (nodeId) => progressByNode.get(nodeId)?.state !== "completed",
        );

    return {
      stageId: FULL_STACK_GLOBAL_V1_STAGE_IDS[stageIndex],
      stageIndex,
      stageNumber: stageIndex + 1,
      stageUnlocked,
      stageCompleted: stageCompleted[stageIndex],
      stageBlockedBy,
    };
  });

  const stateByNode = new Map();
  for (const node of nodes) {
    const stage = stageDetails[stageIndexByNode.get(node.nodeId)];
    const currentState = progressByNode.get(node.nodeId).state;
    const preservedState = ["in_progress", "completed", "verified"].includes(currentState);

    stateByNode.set(node.nodeId, {
      ...stage,
      state: !stage.stageUnlocked && !preservedState ? "locked" : currentState,
    });
  }

  return { stageDetails, stateByNode };
}
