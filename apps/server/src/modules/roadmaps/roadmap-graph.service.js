import {
  deriveNodeEligibility,
  topologicalOrder,
} from "./roadmap-graph-validator.js";

export function buildDeterministicNodePositions(nodes, edges) {
  const ordered = topologicalOrder(nodes, edges);
  if (!ordered) return new Map();

  const nodeById = new Map(nodes.map((node) => [node.nodeId, node]));
  const incoming = new Map(nodes.map((node) => [node.nodeId, []]));
  const level = new Map(nodes.map((node) => [node.nodeId, 0]));
  for (const edge of edges) {
    if (edge.edgeType === "produces_evidence") continue;
    incoming.get(edge.targetNodeId)?.push(edge.sourceNodeId);
  }
  for (const nodeId of ordered) {
    const parents = incoming.get(nodeId) || [];
    if (parents.length)
      level.set(
        nodeId,
        Math.max(...parents.map((parentId) => level.get(parentId) + 1)),
      );
  }

  const layers = new Map();
  for (const nodeId of ordered) {
    const layer = level.get(nodeId);
    if (!layers.has(layer)) layers.set(layer, []);
    layers.get(layer).push(nodeId);
  }

  const positions = new Map();
  const layerGapX = 360;
  const nodeGapY = 152;
  for (const [layer, nodeIds] of [...layers.entries()].sort(
    (a, b) => a[0] - b[0],
  )) {
    const sorted = nodeIds.sort((a, b) => a.localeCompare(b));
    const totalHeight = (sorted.length - 1) * nodeGapY;
    sorted.forEach((nodeId, index) => {
      positions.set(nodeId, {
        x: layer * layerGapX,
        y: index * nodeGapY - totalHeight / 2,
      });
    });
  }
  return positions;
}

export function buildCandidateTree(nodes, edges, progressRows) {
  const eligibility = deriveNodeEligibility(nodes, edges, progressRows);
  const progressByNode = new Map(
    progressRows.map((row) => [row.nodeId, row]),
  );
  const positions = buildDeterministicNodePositions(nodes, edges);

  return {
    nodes: nodes.map((node) => {
      const derived = eligibility.get(node.nodeId) || {
        state: 'locked',
        blockedBy: [],
      };

      const progress = progressByNode.get(node.nodeId);

      return {
        nodeId: node.nodeId,
        nodeType: node.nodeType,
        title: node.title,
        description: node.description,
        availability: node.availability,
        specialization: node.specialization || '',

        // Used by Journey View to count distinct linked skills.
        // This exposes the existing reference; it does not change the schema.
        skillId: node.skillId?.toString?.() || null,

        effortEstimate: node.effortEstimate,
        requiredEvidence: node.requiredEvidence || [],
        completionValidator: node.completionValidator,
        verificationPolicy: node.verificationPolicy,

        // The server has already applied node and stage eligibility before
        // building the candidate tree. Do not overwrite that authoritative state.
        state: progress?.state || derived.state,
        blockedBy: derived.blockedBy,
        stageId: progress?.stageId || null,
        stageNumber: progress?.stageNumber ?? null,
        stageUnlocked: progress?.stageUnlocked ?? true,
        stageCompleted: progress?.stageCompleted ?? false,
        stageBlockedBy: progress?.stageBlockedBy || [],

        evidenceCount: Math.max(progress?.evidenceIds?.length || 0, progress?.evidenceItemIds?.length || 0),
        highestEvidenceTier: progress?.highestEvidenceTier || (progress?.state === 'verified' ? 'system_verified' : progress?.state === 'completed' ? 'self_reported' : 'none'),
        verificationSource: progress?.verificationSource || 'none',
        startedAt: progress?.startedAt || null,
        completedAt: progress?.completedAt || null,
        verifiedAt: progress?.verifiedAt || null,

        position: positions.get(node.nodeId) || {
          x: 0,
          y: 0,
        },
      };
    }),

    edges: edges.map((edge) => ({
      edgeId: edge.edgeId,
      source: edge.sourceNodeId,
      target: edge.targetNodeId,
      edgeType: edge.edgeType,
      prerequisiteState: edge.prerequisiteState || null,
      rationale: edge.rationale || '',
    })),
  };
}