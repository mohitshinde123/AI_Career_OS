const NODE_TYPES = new Set(['skill', 'technology', 'project', 'assessment', 'interview_readiness', 'job_readiness']);
const EDGE_TYPES = new Set(['required_prerequisite', 'recommended_dependency', 'sequence', 'produces_evidence']);
const PRECEDENCE_EDGE_TYPES = new Set(['required_prerequisite', 'recommended_dependency', 'sequence']);

export function topologicalOrder(nodes, edges) {
  const ids = nodes.map((node) => node.nodeId);
  const indegree = new Map(ids.map((id) => [id, 0]));
  const outgoing = new Map(ids.map((id) => [id, []]));

  for (const edge of edges) {
    if (!PRECEDENCE_EDGE_TYPES.has(edge.edgeType)) continue;
    outgoing.get(edge.sourceNodeId)?.push(edge.targetNodeId);
    if (indegree.has(edge.targetNodeId)) indegree.set(edge.targetNodeId, indegree.get(edge.targetNodeId) + 1);
  }

  const ready = ids.filter((id) => indegree.get(id) === 0).sort((a, b) => a.localeCompare(b));
  const order = [];
  while (ready.length) {
    const id = ready.shift();
    order.push(id);
    const targets = [...(outgoing.get(id) || [])].sort((a, b) => a.localeCompare(b));
    for (const target of targets) {
      const next = indegree.get(target) - 1;
      indegree.set(target, next);
      if (next === 0) {
        ready.push(target);
        ready.sort((a, b) => a.localeCompare(b));
      }
    }
  }
  return order.length === ids.length ? order : null;
}

export function validateRoadmapGraph({ nodes = [], edges = [], requirePublicationReadiness = false } = {}) {
  const errors = [];
  const nodeIds = new Set();
  const edgeIds = new Set();

  if (!Array.isArray(nodes) || nodes.length === 0) errors.push('A roadmap graph must contain at least one node.');
  if (!Array.isArray(edges)) errors.push('Roadmap edges must be an array.');

  for (const node of nodes) {
    if (!node?.nodeId || typeof node.nodeId !== 'string') {
      errors.push('Every roadmap node requires a stable nodeId.');
      continue;
    }
    if (!/^[A-Z0-9][A-Z0-9_-]{2,79}$/.test(node.nodeId)) errors.push(`Node ${node.nodeId} has an invalid stable ID format.`);
    if (nodeIds.has(node.nodeId)) errors.push(`Duplicate nodeId: ${node.nodeId}.`);
    nodeIds.add(node.nodeId);
    if (!NODE_TYPES.has(node.nodeType)) errors.push(`Node ${node.nodeId} has an unsupported node type.`);
    if (!node.title?.trim() || !node.description?.trim()) errors.push(`Node ${node.nodeId} requires a title and description.`);
    if (!['available', 'later_phase', 'unavailable'].includes(node.availability)) errors.push(`Node ${node.nodeId} has an invalid availability state.`);
    if (!node.effortEstimate || !['known', 'unknown'].includes(node.effortEstimate.status)) {
      errors.push(`Node ${node.nodeId} must declare known or unknown effort.`);
    } else if (node.effortEstimate.status === 'known') {
      const { min, max, unit } = node.effortEstimate;
      if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max < min || !['hours', 'days', 'weeks'].includes(unit)) {
        errors.push(`Node ${node.nodeId} has an invalid effort range.`);
      }
    }
    if (requirePublicationReadiness) {
      if (!Array.isArray(node.sourceReferences) || node.sourceReferences.length === 0) errors.push(`Node ${node.nodeId} has no source references.`);
      if (node.contentReviewStatus !== 'approved' || !node.reviewerClerkUserId || !node.reviewedAt) {
        errors.push(`Node ${node.nodeId} has not completed subject-matter review.`);
      }
      if (node.availability === 'available' && node.completionValidator?.status !== 'configured') {
        errors.push(`Available node ${node.nodeId} has no approved completion validator.`);
      }
      if (node.availability === 'available' && node.completionValidator?.validatorKey !== 'evidence_submission') {
        errors.push(`Available node ${node.nodeId} uses a completion validator that the current candidate engine does not support.`);
      }
      if (node.availability === 'available') {
        const minimumEvidenceCount = Number(node.completionValidator?.config?.minimumEvidenceCount);
        if (!Number.isInteger(minimumEvidenceCount) || minimumEvidenceCount < 1) {
          errors.push(`Available node ${node.nodeId} requires a positive minimumEvidenceCount in its completion validator.`);
        }
        const requiredEvidence = Array.isArray(node.requiredEvidence) ? node.requiredEvidence.filter((item) => item.required !== false) : [];
        if (!requiredEvidence.length) errors.push(`Available node ${node.nodeId} has no required evidence definition.`);
        const supportedEvidenceTypes = new Set(['self_report', 'artifact_reference']);
        for (const evidence of requiredEvidence) {
          if (!supportedEvidenceTypes.has(evidence.evidenceType)) {
            errors.push(`Available node ${node.nodeId} requires evidence type ${evidence.evidenceType}, which is not supported by the current candidate evidence UI.`);
          }
        }
      }
      if (node.availability === 'available' && node.verificationPolicy?.status !== 'not_required') {
        errors.push(`Available node ${node.nodeId} must use a reviewed not_required verification policy until an authorized verification workflow is implemented.`);
      }
    }
  }

  for (const edge of edges) {
    if (!edge?.edgeId || typeof edge.edgeId !== 'string') {
      errors.push('Every roadmap edge requires a stable edgeId.');
      continue;
    }
    if (!/^[A-Z0-9][A-Z0-9_-]{2,79}$/.test(edge.edgeId)) errors.push(`Edge ${edge.edgeId} has an invalid stable ID format.`);
    if (edgeIds.has(edge.edgeId)) errors.push(`Duplicate edgeId: ${edge.edgeId}.`);
    edgeIds.add(edge.edgeId);
    if (!EDGE_TYPES.has(edge.edgeType)) errors.push(`Edge ${edge.edgeId} has an unsupported edge type.`);
    if (!nodeIds.has(edge.sourceNodeId) || !nodeIds.has(edge.targetNodeId)) {
      errors.push(`Edge ${edge.edgeId} references a node outside this graph version.`);
    }
    if (edge.sourceNodeId === edge.targetNodeId) errors.push(`Edge ${edge.edgeId} cannot connect a node to itself.`);
    if (edge.edgeType === 'required_prerequisite' && !['completed', 'verified'].includes(edge.prerequisiteState)) {
      errors.push(`Required prerequisite edge ${edge.edgeId} must specify completed or verified.`);
    }
    if (requirePublicationReadiness && edge.edgeType === 'required_prerequisite' && edge.prerequisiteState === 'verified') {
      errors.push(`Required prerequisite edge ${edge.edgeId} requires the future authorized verification workflow; it cannot be published in this candidate release.`);
    }
    if (edge.edgeType !== 'required_prerequisite' && edge.prerequisiteState) {
      errors.push(`Edge ${edge.edgeId} may only specify prerequisiteState for a required prerequisite.`);
    }
    if (requirePublicationReadiness) {
      if (!Array.isArray(edge.sourceReferences) || edge.sourceReferences.length === 0) errors.push(`Edge ${edge.edgeId} has no source references.`);
      if (edge.contentReviewStatus !== 'approved' || !edge.reviewerClerkUserId || !edge.reviewedAt) {
        errors.push(`Edge ${edge.edgeId} has not completed subject-matter review.`);
      }
    }
  }

  if (nodeIds.size === nodes.length) {
    const order = topologicalOrder(nodes, edges);
    if (!order) errors.push('Roadmap precedence relationships contain a cycle. Required, recommended and sequence edges must form an acyclic layout graph.');
  }

  return { valid: errors.length === 0, errors };
}

export function deriveNodeEligibility(nodes, edges, progressRows) {
  const progressByNode = new Map(progressRows.map((row) => [row.nodeId, row]));
  const result = new Map();
  const ordered = topologicalOrder(nodes, edges) || nodes.map((node) => node.nodeId).sort();

  for (const nodeId of ordered) {
    const blockers = edges
      .filter((edge) => edge.edgeType === 'required_prerequisite' && edge.targetNodeId === nodeId)
      .filter((edge) => {
        const prerequisiteState = progressByNode.get(edge.sourceNodeId)?.state;
        if (edge.prerequisiteState === 'verified') return prerequisiteState !== 'verified';
        return !['completed', 'verified'].includes(prerequisiteState);
      })
      .map((edge) => edge.sourceNodeId);

    const current = progressByNode.get(nodeId);
    const currentState = current?.state || 'locked';
    let state = currentState;
    if (['locked', 'unlocked'].includes(currentState)) state = blockers.length ? 'locked' : 'unlocked';
    result.set(nodeId, { state, blockedBy: blockers });
  }
  return result;
}

export const ROADMAP_NODE_TYPES = Object.freeze([...NODE_TYPES]);
export const ROADMAP_EDGE_TYPES = Object.freeze([...EDGE_TYPES]);
