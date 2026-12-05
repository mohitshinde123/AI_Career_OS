import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDependencyIndex,
  buildVerticalDagLayout,
  computeDefaultExpandedStages,
  deriveStageSummary,
  filterProgressionStages,
  getRelatedNodeHighlight,
  selectInitialFocusNodeId,
} from './roadmap-tree-helpers.js';

function createSampleRoadmap() {
  const nodes = [
    {
      nodeId: 'NODE_HTML',
      title: 'Semantic HTML',
      nodeType: 'skill',
      state: 'completed',
      availability: 'available',
      stageUnlocked: true,
      stageCompleted: true,
      blockedBy: [],
    },
    {
      nodeId: 'NODE_REACT_CORE',
      title: 'React Fundamentals',
      nodeType: 'skill',
      state: 'unlocked',
      availability: 'available',
      stageUnlocked: true,
      stageCompleted: false,
      blockedBy: [],
    },
    {
      nodeId: 'NODE_STATE_MGMT',
      title: 'State Management',
      nodeType: 'skill',
      state: 'locked',
      availability: 'available',
      stageUnlocked: true,
      stageCompleted: false,
      blockedBy: ['NODE_REACT_CORE'],
    },
    {
      nodeId: 'NODE_CAPSTONE',
      title: 'Full-Stack Capstone Project',
      nodeType: 'project',
      state: 'locked',
      availability: 'available',
      stageUnlocked: false,
      stageCompleted: false,
      blockedBy: ['NODE_STATE_MGMT'],
    },
  ];

  const edges = [
    {
      edgeId: 'EDGE_1',
      source: 'NODE_HTML',
      target: 'NODE_REACT_CORE',
      edgeType: 'required_prerequisite',
    },
    {
      edgeId: 'EDGE_2',
      source: 'NODE_REACT_CORE',
      target: 'NODE_STATE_MGMT',
      edgeType: 'required_prerequisite',
    },
    {
      edgeId: 'EDGE_3',
      source: 'NODE_STATE_MGMT',
      target: 'NODE_CAPSTONE',
      edgeType: 'required_prerequisite',
    },
  ];

  const stages = [
    { id: 'stage-1', title: 'Understand the Web', nodes: [nodes[0]] },
    { id: 'stage-2', title: 'Create the Frontend', nodes: [nodes[1], nodes[2]] },
    { id: 'stage-3', title: 'Capstone Delivery', nodes: [nodes[3]] },
  ];

  return { nodes, edges, stages };
}

test('buildDependencyIndex resolves human-readable REQUIRES and UNLOCKS NEXT without raw IDs', () => {
  const { nodes, edges, stages } = createSampleRoadmap();
  const index = buildDependencyIndex(nodes, edges, stages);

  const reactInfo = index.infoByNodeId.get('NODE_REACT_CORE');
  assert.equal(reactInfo.requires.length, 1);
  assert.equal(reactInfo.requires[0].title, 'Semantic HTML');
  assert.equal(reactInfo.requires[0].state, 'completed');
  assert.equal(reactInfo.unlocksNext.length, 1);
  assert.equal(reactInfo.unlocksNext[0].title, 'State Management');

  const stateInfo = index.infoByNodeId.get('NODE_STATE_MGMT');
  assert.equal(stateInfo.blockingRequires.length, 1);
  assert.equal(stateInfo.blockingRequires[0].title, 'React Fundamentals');
  assert.notEqual(stateInfo.blockingRequires[0].title, 'NODE_REACT_CORE');
  assert.equal(stateInfo.unlocksNext[0].title, 'Full-Stack Capstone Project');
});

test('computeDefaultExpandedStages auto-expands active stage and collapses completed & locked stages', () => {
  const { stages } = createSampleRoadmap();

  const expanded = computeDefaultExpandedStages(stages, {
    nextBestActionNodeId: 'NODE_REACT_CORE',
  });

  assert.equal(expanded.has('stage-1'), false, 'Completed stage should be collapsed by default');
  assert.equal(expanded.has('stage-2'), true, 'Active stage containing Next Best Action should be auto-expanded');
  assert.equal(expanded.has('stage-3'), false, 'Locked future stage should be collapsed by default');

  const stage1Summary = deriveStageSummary(stages[0], 0, 3);
  const stage2Summary = deriveStageSummary(stages[1], 1, 3);
  const stage3Summary = deriveStageSummary(stages[2], 2, 3);
  assert.equal(stage1Summary.stageStatus, 'completed');
  assert.equal(stage2Summary.stageStatus, 'active');
  assert.equal(stage3Summary.stageStatus, 'locked');
});

test('selectInitialFocusNodeId prioritizes deep link, then Phase 7 Next Best Action, then active work', () => {
  const { nodes } = createSampleRoadmap();

  assert.equal(
    selectInitialFocusNodeId({
      nodes,
      requestedNodeId: 'NODE_STATE_MGMT',
      nextBestActionNodeId: 'NODE_REACT_CORE',
    }),
    'NODE_STATE_MGMT',
  );

  assert.equal(
    selectInitialFocusNodeId({
      nodes,
      requestedNodeId: '',
      nextBestActionNodeId: 'NODE_REACT_CORE',
    }),
    'NODE_REACT_CORE',
  );

  assert.equal(
    selectInitialFocusNodeId({
      nodes,
      requestedNodeId: 'NON_EXISTENT',
      nextBestActionNodeId: '',
    }),
    'NODE_REACT_CORE',
  );
});

test('getRelatedNodeHighlight traces full upstream prerequisites and direct downstream unlocks', () => {
  const { nodes, edges, stages } = createSampleRoadmap();
  const index = buildDependencyIndex(nodes, edges, stages);

  const highlight = getRelatedNodeHighlight('NODE_STATE_MGMT', index);
  assert.equal(highlight.upstreamNodeIds.has('NODE_REACT_CORE'), true);
  assert.equal(highlight.upstreamNodeIds.has('NODE_HTML'), true);
  assert.equal(highlight.downstreamNodeIds.has('NODE_CAPSTONE'), true);
  assert.equal(highlight.connectedEdgeIds.has('EDGE_2'), true);
  assert.equal(highlight.connectedEdgeIds.has('EDGE_3'), true);
});

test('filterProgressionStages filters by status, milestones, and search query cleanly', () => {
  const { stages } = createSampleRoadmap();

  const readyOnly = filterProgressionStages(stages, { filter: 'ready' });
  assert.deepEqual(
    readyOnly.flatMap((s) => s.visibleNodes.map((n) => n.nodeId)),
    ['NODE_REACT_CORE'],
  );

  const milestonesOnly = filterProgressionStages(stages, { filter: 'milestones' });
  assert.deepEqual(
    milestonesOnly.flatMap((s) => s.visibleNodes.map((n) => n.nodeId)),
    ['NODE_CAPSTONE'],
  );

  const searchReact = filterProgressionStages(stages, { query: 'fundamentals' });
  assert.deepEqual(
    searchReact.flatMap((s) => s.visibleNodes.map((n) => n.nodeId)),
    ['NODE_REACT_CORE'],
  );
});

test('buildVerticalDagLayout produces top-to-bottom non-overlapping vertical stage bands', () => {
  const { nodes, edges, stages } = createSampleRoadmap();
  const layout = buildVerticalDagLayout(stages, nodes, edges);

  assert.equal(layout.stageBands.length, 3);
  assert.ok(layout.stageBands[0].y < layout.stageBands[1].y);
  assert.ok(layout.stageBands[1].y < layout.stageBands[2].y);

  const htmlPos = layout.nodePositions.get('NODE_HTML');
  const reactPos = layout.nodePositions.get('NODE_REACT_CORE');
  const statePos = layout.nodePositions.get('NODE_STATE_MGMT');
  const capstonePos = layout.nodePositions.get('NODE_CAPSTONE');

  // Strict top-to-bottom progression along Y axis
  assert.ok(htmlPos.y < reactPos.y, 'Stage 1 node should sit above Stage 2');
  assert.ok(reactPos.y < statePos.y, 'Prerequisite inside Stage 2 should sit above dependent node');
  assert.ok(statePos.y < capstonePos.y, 'Stage 2 node should sit above Stage 3 capstone');
});

test('computeTaskWeightedRoadmapProgress computes task-weighted %, pacing weeks, and custom task updates immediately', async () => {
  const helpers = await import('./roadmap-tree-helpers.js');
  const { stages } = createSampleRoadmap();

  const baseline = helpers.computeTaskWeightedRoadmapProgress(stages, { weeklyHours: 8 });
  assert.equal(baseline.doneTasks, 1);
  assert.equal(baseline.totalTasks, 4);
  assert.equal(baseline.progressPercent, 25);
  assert.equal(baseline.completedPhases, 1);
  assert.equal(baseline.totalPhases, 3);
  assert.ok(baseline.estimatedWeeksRemaining >= 1);

  const withCustomDone = helpers.computeTaskWeightedRoadmapProgress(stages, {
    weeklyHours: 8,
    customTasksByStage: {
      'stage-2': [{ id: 'custom-1', title: 'Build custom hook', hours: 2 }],
    },
    completedCustomTaskIds: ['custom-1'],
  });
  assert.equal(withCustomDone.doneTasks, 2);
  assert.equal(withCustomDone.totalTasks, 5);
  assert.equal(withCustomDone.progressPercent, 40);
});

test('derivePhaseCompletionCriteria, buildCoachDeepLink, and buildEvidencePrefillState produce accurate UX payloads', async () => {
  const helpers = await import('./roadmap-tree-helpers.js');
  const { stages } = createSampleRoadmap();
  const weighted = helpers.computeTaskWeightedRoadmapProgress(stages, { weeklyHours: 8 });

  const criteria = helpers.derivePhaseCompletionCriteria(
    stages[1],
    1,
    weighted.phaseMetricsById['stage-2'],
  );
  assert.match(criteria, /Complete 2 remaining tasks \+ verify 1 proof artifact to complete Phase 2/i);

  const coachLink = helpers.buildCoachDeepLink('React Fundamentals', 'Create the Frontend', 'Full-Stack Engineer');
  assert.ok(coachLink.startsWith('/coach?prompt='));
  assert.match(decodeURIComponent(coachLink), /React Fundamentals/);

  const prefill = helpers.buildEvidencePrefillState(stages[2].nodes[0], stages[2]);
  assert.equal(prefill.openEvidenceDrawer, true);
  assert.equal(prefill.prefillType, 'github_repo');
  assert.equal(prefill.nodeId, 'NODE_CAPSTONE');
  assert.equal(prefill.phaseId, 'stage-3');
  assert.equal(helpers.formatCompactTaskEffort({ status: 'known', min: 2, max: 4, unit: 'hours' }), '~3h');
});

