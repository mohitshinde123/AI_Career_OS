import {
  FULL_STACK_GLOBAL_V1_STAGE_IDS,
  FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS,
  FULL_STACK_GLOBAL_V1_STAGES,
} from "@talentbridge/contracts/roadmap-stages";
import { topologicalOrder } from "./roadmap-graph-validator.js";

export class RoadmapStageMappingError extends Error {
  constructor(errors) {
    super("The published roadmap does not match the approved stage mapping.");
    this.name = "RoadmapStageMappingError";
    this.code = "ROADMAP_STAGE_MAPPING_INVALID";
    this.details = errors;
  }
}

export function buildDynamicStagesForRole(nodes = [], edges = []) {
  if (!nodes.length) return [];

  const ordered = topologicalOrder(nodes, edges) || nodes.map((n) => n.nodeId);
  const nodeById = new Map(nodes.map((node) => [node.nodeId, node]));

  const readinessIds = [];
  const projectIds = [];
  const learningIds = [];

  for (const nodeId of ordered) {
    const node = nodeById.get(nodeId);
    if (!node) continue;
    if (["interview_readiness", "job_readiness"].includes(node.nodeType)) {
      readinessIds.push(nodeId);
    } else if (["project", "assessment"].includes(node.nodeType)) {
      projectIds.push(nodeId);
    } else {
      learningIds.push(nodeId);
    }
  }

  const stages = [];
  if (learningIds.length) {
    const splitPoint = learningIds.length >= 6 ? Math.ceil(learningIds.length / 2) : learningIds.length;
    const foundations = learningIds.slice(0, splitPoint);
    const core = learningIds.slice(splitPoint);

    stages.push({
      stageId: "core-foundations",
      title: "Core Foundations",
      description: "Build the foundational concepts and core technical skills required for this role.",
      outcome: "Establish dependable fluency across the role's primary building blocks.",
      nodeIds: foundations,
    });

    if (core.length) {
      stages.push({
        stageId: "applied-competencies",
        title: "Applied Competencies",
        description: "Deepen specialization skills and connect core tools into production workflows.",
        outcome: "Apply core skills together across realistic engineering scenarios.",
        nodeIds: core,
      });
    }
  }

  if (projectIds.length) {
    stages.push({
      stageId: "projects-and-validation",
      title: "Projects & Validation",
      description: "Demonstrate role readiness through practical projects and milestone assessments.",
      outcome: "Produce concrete proof of skill through completed projects and reviews.",
      nodeIds: projectIds,
    });
  }

  if (readinessIds.length) {
    stages.push({
      stageId: "career-readiness",
      title: "Career & Interview Readiness",
      description: "Prepare to articulate your technical work and transition into role opportunities.",
      outcome: "Present verified work clearly in technical interviews and hiring loops.",
      nodeIds: readinessIds,
    });
  }

  return stages;
}

export function resolveStagesForDefinition(roadmap, definition, nodes = [], edges = []) {
  if (Array.isArray(definition?.stageDefinitions) && definition.stageDefinitions.length > 0) {
    return definition.stageDefinitions.map((stage, index) => ({
      stageId: stage.stageId || `stage-${index + 1}`,
      title: stage.title || `Stage ${index + 1}`,
      description: stage.description || "",
      outcome: stage.outcome || "",
      nodeIds: Array.isArray(stage.nodeIds) ? stage.nodeIds : [],
    }));
  }

  if (
    roadmap?.roleId === "full-stack-developer" &&
    roadmap?.graphVersion === 1 &&
    definition?.geographyScope === "global" &&
    definition?.geographyCode == null
  ) {
    return FULL_STACK_GLOBAL_V1_STAGES.map((stage) => ({
      ...stage,
      nodeIds: [...stage.nodeIds],
    }));
  }

  return buildDynamicStagesForRole(nodes, edges);
}

export function validateRoadmapStageMapping(
  nodes,
  stageNodeIds = FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS,
  stageIds = null,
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

  const expectedStageIds = stageIds || (
    stageNodeIds === FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS
      ? FULL_STACK_GLOBAL_V1_STAGE_IDS
      : null
  );

  if (expectedStageIds && stageNodeIds.length !== expectedStageIds.length) {
    errors.push("The configured stage count does not match the approved stage path.");
  }

  if (!stageNodeIds.length) {
    errors.push("At least one roadmap stage must be configured.");
  }

  return { valid: errors.length === 0, errors };
}

// Stage completion intentionally requires the exact state "completed".
// Existing "in_progress", "completed" and "verified" states are preserved.
export function deriveStageProgression(
  nodes,
  progressRows,
  stageNodeIds = FULL_STACK_GLOBAL_V1_STAGE_NODE_IDS,
  stageIds = FULL_STACK_GLOBAL_V1_STAGE_IDS,
) {
  const effectiveStageIds =
    Array.isArray(stageIds) && stageIds.length === stageNodeIds.length
      ? stageIds
      : stageNodeIds.map((_, index) => `stage-${index + 1}`);

  const validation = validateRoadmapStageMapping(nodes, stageNodeIds, effectiveStageIds);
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
      stageId: effectiveStageIds[stageIndex],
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

