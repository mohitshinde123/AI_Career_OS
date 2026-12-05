import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFastTrackEligibility,
  MAX_FAST_TRACK_NODES_PER_PROJECT,
  MAX_FAST_TRACK_STAGE,
} from './fast-track-eligibility.engine.js';

const buildSampleNodes = () => [
  { nodeId: 'NODE_HTML', title: 'HTML', stage: 1, order: 1, nodeType: 'skill', linkedSkillIds: ['html'] },
  { nodeId: 'NODE_CSS', title: 'CSS', stage: 1, order: 2, nodeType: 'skill', linkedSkillIds: ['css'] },
  { nodeId: 'NODE_JS', title: 'JavaScript', stage: 1, order: 3, nodeType: 'skill', linkedSkillIds: ['javascript'] },
  { nodeId: 'NODE_GIT', title: 'Git & GitHub', stage: 2, order: 1, nodeType: 'technology', linkedSkillIds: ['git'] },
  { nodeId: 'NODE_REACT', title: 'React', stage: 2, order: 2, nodeType: 'technology', linkedSkillIds: ['react'] },
  { nodeId: 'NODE_NODE', title: 'Node.js', stage: 3, order: 1, nodeType: 'technology', linkedSkillIds: ['nodejs'] },
  { nodeId: 'NODE_MONGO', title: 'MongoDB', stage: 4, order: 1, nodeType: 'technology', linkedSkillIds: ['mongodb'] },
  { nodeId: 'NODE_CAPSTONE', title: 'Capstone Project', stage: 4, order: 2, nodeType: 'project', linkedSkillIds: ['react', 'nodejs', 'mongodb'] },
  { nodeId: 'NODE_INTERVIEW', title: 'Interview Prep', stage: 5, order: 1, nodeType: 'interview_readiness', linkedSkillIds: ['javascript'] },
  { nodeId: 'NODE_STAGE5_SKILL', title: 'System Scaling', stage: 5, order: 2, nodeType: 'skill', linkedSkillIds: ['nodejs'] },
];

test('computeFastTrackEligibility enforces max 6 skill/tech nodes across Stages 1-4 and never skips projects/Stage 5', () => {
  const result = computeFastTrackEligibility({
    matchedSkillIds: ['html', 'css', 'javascript', 'git', 'react', 'nodejs', 'mongodb'],
    roadmapNodes: buildSampleNodes(),
    nodeProgressList: [],
    verificationTier: 'system_verified',
  });

  assert.equal(result.eligible, true);
  assert.equal(result.cap, MAX_FAST_TRACK_NODES_PER_PROJECT);
  assert.equal(result.maxStage, MAX_FAST_TRACK_STAGE);
  assert.equal(result.creditedNodeIds.length, 6);
  assert.deepEqual(result.creditedNodeIds, [
    'NODE_HTML',
    'NODE_CSS',
    'NODE_JS',
    'NODE_GIT',
    'NODE_REACT',
    'NODE_NODE',
  ]);
  assert.equal(result.creditedNodeIds.includes('NODE_CAPSTONE'), false);
  assert.equal(result.creditedNodeIds.includes('NODE_INTERVIEW'), false);
  assert.equal(result.creditedNodeIds.includes('NODE_STAGE5_SKILL'), false);
  assert.equal(result.skippedReasons.some((r) => r.includes('Capstone Project')), true);
  assert.equal(result.skippedReasons.some((r) => r.includes('Capped at 6')), true);
});

test('computeFastTrackEligibility refuses to apply credits when verification tier is below system_verified', () => {
  const result = computeFastTrackEligibility({
    matchedSkillIds: ['react', 'nodejs'],
    roadmapNodes: buildSampleNodes(),
    nodeProgressList: [],
    verificationTier: 'artifact_submitted',
    previewMode: false,
  });

  assert.equal(result.eligible, false);
  assert.equal(result.creditedNodeIds.length, 0);
});

test('computeFastTrackEligibility skips already verified nodes and credits remaining nodes', () => {
  const result = computeFastTrackEligibility({
    matchedSkillIds: ['html', 'css', 'javascript'],
    roadmapNodes: buildSampleNodes(),
    nodeProgressList: [{ nodeId: 'NODE_HTML', state: 'verified' }],
    verificationTier: 'system_verified',
  });

  assert.deepEqual(result.alreadyVerifiedNodeIds, ['NODE_HTML']);
  assert.deepEqual(result.creditedNodeIds, ['NODE_CSS', 'NODE_JS']);
});
