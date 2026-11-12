import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deriveNodeEligibility,
  topologicalOrder,
  validateRoadmapGraph,
} from '../src/modules/roadmaps/roadmap-graph-validator.js';
import {
  buildCandidateTree,
  buildDeterministicNodePositions,
} from '../src/modules/roadmaps/roadmap-graph.service.js';

const nodes = [
  { nodeId: 'NODE_A', nodeType: 'skill', title: 'A', description: 'A', availability: 'available', effortEstimate: { status: 'unknown' } },
  { nodeId: 'NODE_B', nodeType: 'technology', title: 'B', description: 'B', availability: 'available', effortEstimate: { status: 'unknown' } },
  { nodeId: 'NODE_C', nodeType: 'project', title: 'C', description: 'C', availability: 'later_phase', effortEstimate: { status: 'unknown' } },
];

test('validates the six approved node families and the four approved edge types', () => {
  const result = validateRoadmapGraph({ nodes, edges: [
    { edgeId: 'EDGE_1', sourceNodeId: 'NODE_A', targetNodeId: 'NODE_B', edgeType: 'required_prerequisite', prerequisiteState: 'completed' },
    { edgeId: 'EDGE_2', sourceNodeId: 'NODE_A', targetNodeId: 'NODE_C', edgeType: 'recommended_dependency' },
  ] });
  assert.equal(result.valid, true);
});

test('rejects duplicate node identifiers and dangling edge references', () => {
  const result = validateRoadmapGraph({
    nodes: [...nodes, nodes[0]],
    edges: [{ edgeId: 'EDGE_1', sourceNodeId: 'NODE_A', targetNodeId: 'MISSING_NODE', edgeType: 'sequence' }],
  });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes('Duplicate nodeId')));
  assert.ok(result.errors.some((error) => error.includes('outside this graph version')));
});

test('rejects cycles in required, recommended and sequence precedence relationships', () => {
  const result = validateRoadmapGraph({
    nodes: nodes.slice(0, 2),
    edges: [
      { edgeId: 'EDGE_1', sourceNodeId: 'NODE_A', targetNodeId: 'NODE_B', edgeType: 'required_prerequisite', prerequisiteState: 'verified' },
      { edgeId: 'EDGE_2', sourceNodeId: 'NODE_B', targetNodeId: 'NODE_A', edgeType: 'sequence' },
    ],
  });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes('contain a cycle')));
});

test('recommended and sequence relationships do not lock a node', () => {
  const edgeSet = [
    { sourceNodeId: 'NODE_A', targetNodeId: 'NODE_B', edgeType: 'recommended_dependency' },
    { sourceNodeId: 'NODE_A', targetNodeId: 'NODE_C', edgeType: 'sequence' },
  ];
  const derived = deriveNodeEligibility(nodes, edgeSet, []);
  assert.equal(derived.get('NODE_B').state, 'unlocked');
  assert.equal(derived.get('NODE_C').state, 'unlocked');
});

test('required prerequisites distinguish Completed from Verified evidence', () => {
  const edges = [
    { sourceNodeId: 'NODE_A', targetNodeId: 'NODE_B', edgeType: 'required_prerequisite', prerequisiteState: 'completed' },
    { sourceNodeId: 'NODE_A', targetNodeId: 'NODE_C', edgeType: 'required_prerequisite', prerequisiteState: 'verified' },
  ];
  const completedA = [{ nodeId: 'NODE_A', state: 'completed' }, { nodeId: 'NODE_B', state: 'locked' }, { nodeId: 'NODE_C', state: 'locked' }];
  let derived = deriveNodeEligibility(nodes, edges, completedA);
  assert.equal(derived.get('NODE_B').state, 'unlocked');
  assert.equal(derived.get('NODE_C').state, 'locked');
  const verifiedA = [{ nodeId: 'NODE_A', state: 'verified' }, ...completedA.slice(1)];
  derived = deriveNodeEligibility(nodes, edges, verifiedA);
  assert.equal(derived.get('NODE_B').state, 'unlocked');
  assert.equal(derived.get('NODE_C').state, 'unlocked');
});

test('produces_evidence is not treated as a prerequisite lock or a DAG precedence edge', () => {
  const edges = [{ sourceNodeId: 'NODE_C', targetNodeId: 'NODE_A', edgeType: 'produces_evidence' }];
  assert.deepEqual(topologicalOrder(nodes, edges), ['NODE_A', 'NODE_B', 'NODE_C']);
  const derived = deriveNodeEligibility(nodes, edges, []);
  assert.equal(derived.get('NODE_A').state, 'unlocked');
});

test('topological order and graph positions remain deterministic', () => {
  const graphEdges = [
    { sourceNodeId: 'NODE_A', targetNodeId: 'NODE_B', edgeType: 'required_prerequisite', prerequisiteState: 'completed' },
    { sourceNodeId: 'NODE_B', targetNodeId: 'NODE_C', edgeType: 'sequence' },
  ];
  assert.deepEqual(topologicalOrder(nodes, graphEdges), ['NODE_A', 'NODE_B', 'NODE_C']);
  const first = buildDeterministicNodePositions(nodes, graphEdges);
  const second = buildDeterministicNodePositions([...nodes].reverse(), [...graphEdges].reverse());
  assert.deepEqual([...first.entries()].sort(), [...second.entries()].sort());
});

test('publication validation rejects an available node with a pending completion validator', () => {
  const result = validateRoadmapGraph({
    nodes: [{ ...nodes[0], sourceReferences: [{ title: 'Source', publisher: 'Publisher', url: 'https://example.org', checkedAt: new Date() }], contentReviewStatus: 'approved', reviewerClerkUserId: 'reviewer', reviewedAt: new Date(), completionValidator: { status: 'pending_review' }, verificationPolicy: { status: 'pending_review' } }],
    edges: [],
    requirePublicationReadiness: true,
  });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes('no approved completion validator')));
});


test('publication validation requires a supported validator, evidence definition and non-verified policy', () => {
  const reviewedAvailableNode = {
    ...nodes[0],
    sourceReferences: [{ title: 'Source', publisher: 'Publisher', url: 'https://example.org', checkedAt: new Date() }],
    contentReviewStatus: 'approved',
    reviewerClerkUserId: 'reviewer_user',
    reviewedAt: new Date(),
    requiredEvidence: [{ evidenceType: 'self_report', description: 'Explain the completed activity.', required: true }],
    completionValidator: { status: 'configured', validatorKey: 'evidence_submission', version: 1, config: { minimumEvidenceCount: 1 } },
    verificationPolicy: { status: 'not_required' },
  };
  const validResult = validateRoadmapGraph({ nodes: [reviewedAvailableNode], edges: [], requirePublicationReadiness: true });
  assert.equal(validResult.valid, true);

  const pendingVerification = validateRoadmapGraph({
    nodes: [{ ...reviewedAvailableNode, verificationPolicy: { status: 'pending_review' } }],
    edges: [],
    requirePublicationReadiness: true,
  });
  assert.equal(pendingVerification.valid, false);
  assert.ok(pendingVerification.errors.some((error) => error.includes('not_required verification policy')));
});

test('publication validation blocks unsupported evidence types and verified prerequisite edges in this release', () => {
  const reviewedAvailableNode = {
    ...nodes[0],
    sourceReferences: [{ title: 'Source', publisher: 'Publisher', url: 'https://example.org', checkedAt: new Date() }],
    contentReviewStatus: 'approved',
    reviewerClerkUserId: 'reviewer_user',
    reviewedAt: new Date(),
    requiredEvidence: [{ evidenceType: 'review_record', description: 'An independent review record.', required: true }],
    completionValidator: { status: 'configured', validatorKey: 'evidence_submission', version: 1, config: { minimumEvidenceCount: 1 } },
    verificationPolicy: { status: 'not_required' },
  };
  const result = validateRoadmapGraph({
    nodes: [reviewedAvailableNode, { ...reviewedAvailableNode, nodeId: 'NODE_B', title: 'B' }],
    edges: [{ edgeId: 'EDGE_1', sourceNodeId: 'NODE_A', targetNodeId: 'NODE_B', edgeType: 'required_prerequisite', prerequisiteState: 'verified', sourceReferences: reviewedAvailableNode.sourceReferences, contentReviewStatus: 'approved', reviewerClerkUserId: 'reviewer_user', reviewedAt: new Date() }],
    requirePublicationReadiness: true,
  });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes('not supported by the current candidate evidence UI')));
  assert.ok(result.errors.some((error) => error.includes('future authorized verification workflow')));
});


test('rejects node and edge identifiers that do not meet the stable ID format', () => {
  const result = validateRoadmapGraph({
    nodes: [{ ...nodes[0], nodeId: 'NODE_A' }],
    edges: [{ edgeId: '1', sourceNodeId: 'NODE_A', targetNodeId: 'NODE_A', edgeType: 'sequence' }],
  });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes('invalid stable ID format')));
});


test('candidate tree keeps the server-persisted stage lock without changing node prerequisites', () => {
  const nodes = [
    {
      nodeId: 'NODE_STAGE_ONE',
      nodeType: 'skill',
      title: 'Stage one',
      description: 'First stage activity.',
      availability: 'available',
      effortEstimate: { status: 'unknown' },
    },
    {
      nodeId: 'NODE_STAGE_TWO',
      nodeType: 'skill',
      title: 'Stage two',
      description: 'Second stage activity.',
      availability: 'available',
      effortEstimate: { status: 'unknown' },
    },
  ];
  const edges = [{
    edgeId: 'EDGE_STAGE_ONE_TWO',
    sourceNodeId: 'NODE_STAGE_ONE',
    targetNodeId: 'NODE_STAGE_TWO',
    edgeType: 'required_prerequisite',
    prerequisiteState: 'completed',
  }];
  const progressRows = [
    { nodeId: 'NODE_STAGE_ONE', state: 'completed', blockedBy: [] },
    {
      nodeId: 'NODE_STAGE_TWO',
      state: 'locked',
      blockedBy: [],
      stageId: 'javascript-foundations',
      stageNumber: 2,
      stageUnlocked: false,
      stageCompleted: false,
      stageBlockedBy: ['NODE_STAGE_ONE'],
    },
  ];

  const tree = buildCandidateTree(nodes, edges, progressRows);
  const stageTwo = tree.nodes.find((node) => node.nodeId === 'NODE_STAGE_TWO');

  assert.equal(stageTwo.state, 'locked');
  assert.deepEqual(stageTwo.blockedBy, []);
  assert.equal(stageTwo.stageUnlocked, false);
  assert.deepEqual(stageTwo.stageBlockedBy, ['NODE_STAGE_ONE']);
});
