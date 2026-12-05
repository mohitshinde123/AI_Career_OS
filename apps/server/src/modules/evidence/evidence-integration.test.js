import test from 'node:test';
import assert from 'node:assert/strict';
import { computeSkillGapAnalysis, SKILL_GAP_ENGINE_VERSION } from '../skill-gaps/skill-gap-engine.js';
import { computeNextBestAction, NEXT_BEST_ACTION_ENGINE_VERSION } from '../next-best-action/next-best-action-engine.js';
import { apiRouter } from '../../routes/index.js';
import { requireAuth } from '../../middleware/require-auth.js';

test('Phase 8 Skill Gap integration: Decision 1 Option A keeps readinessScore and adds verifiedReadinessScore', () => {
  const analysis = computeSkillGapAnalysis({
    role: { roleId: 'full_stack_developer', title: 'Full-Stack Developer' },
    rolePathVersionId: '507f1f77bcf86cd799439011',
    requirements: [
      { skillId: 'html', requirementType: 'core', priority: 1 },
      { skillId: 'react', requirementType: 'core', priority: 1 },
      { skillId: 'nodejs', requirementType: 'core', priority: 1 },
    ],
    skills: [
      { skillId: 'html', name: 'HTML', category: 'Frontend', aliases: [] },
      { skillId: 'react', name: 'React', category: 'Frontend', aliases: [] },
      { skillId: 'nodejs', name: 'Node.js', category: 'Backend', aliases: [] },
    ],
    roadmapInitialized: true,
    roadmapNodes: [
      { nodeId: 'NODE_HTML', nodeType: 'skill', title: 'HTML', skillId: 'html' },
      { nodeId: 'NODE_REACT', nodeType: 'technology', title: 'React', skillId: 'react' },
      { nodeId: 'NODE_NODE', nodeType: 'technology', title: 'Node.js', skillId: 'nodejs' },
    ],
    nodeProgress: [
      { nodeId: 'NODE_HTML', state: 'completed', highestEvidenceTier: 'self_reported' },
    ],
    evidenceItems: [
      {
        _id: '507f1f77bcf86cd799439099',
        linkedNodeIds: ['NODE_REACT'],
        linkedSkillIds: ['react'],
        verification: { tier: 'system_verified', status: 'passed' },
        status: 'active',
      },
    ],
  });

  assert.equal(analysis.engineVersion, SKILL_GAP_ENGINE_VERSION);
  assert.equal(analysis.summary.evidencedCount, 2);
  assert.equal(analysis.summary.verifiedSkillCount, 1);
  assert.equal(analysis.summary.selfReportedSkillCount, 1);
  assert.equal(analysis.summary.readinessScore, 67);
  assert.equal(analysis.summary.verifiedReadinessScore, 33);
  const reactSkill = analysis.evidencedSkills.find((s) => s.skillId === 'react');
  assert.equal(reactSkill?.verificationTier, 'system_verified');
  assert.equal(reactSkill?.evidenceStatus, 'verified');
});

test('Phase 8 NBA integration: triggers fast_track_proof when >= 3 claimed unverified skills & 0 verified projects, and falls back when dismissed', () => {
  const goal = { _id: '507f1f77bcf86cd799439012', roleId: 'full_stack_developer', rolePathVersionId: '507f1f77bcf86cd799439011' };
  const role = { roleId: 'full_stack_developer', title: 'Full-Stack Developer' };
  const roadmap = { _id: '507f1f77bcf86cd799439013', activeRoadmapVersionId: '507f1f77bcf86cd799439014', graphVersion: 1 };
  const nodes = [
    { nodeId: 'NODE_HTML', nodeType: 'skill', title: 'HTML', availability: 'available', skillId: 'html' },
  ];
  const progress = [{ nodeId: 'NODE_HTML', state: 'unlocked', blockedBy: [] }];
  const skillGapAnalysis = {
    summary: { readinessScore: 0, claimedCoverageScore: 60, claimedUnverifiedCount: 4, selfReportedSkillCount: 0, verifiedSkillCount: 0 },
    gaps: [{ skillId: 'html', skillName: 'HTML', status: 'claimed_unverified', priority: 'critical', priorityRank: 1, readinessImpact: { percentagePoints: 15 } }],
  };
  const portfolioReadiness = {
    overallScore: 0,
    band: 'not_started',
    bandLabel: 'Not Started',
    metrics: { verifiedProjectCount: 0 },
    missingRequirements: [],
  };

  const first = computeNextBestAction({
    goal,
    role,
    roadmap,
    roadmapNodes: nodes,
    roadmapEdges: [],
    nodeProgress: progress,
    skillGapAnalysis,
    portfolioReadiness,
  });

  assert.equal(first.engineVersion, NEXT_BEST_ACTION_ENGINE_VERSION);
  assert.equal(first.recommendation.actionType, 'fast_track_proof');
  assert.equal(first.recommendation.cta.to, '/evidence?fastTrack=1');

  // Dismissing fast_track_proof cleanly falls back to roadmap_node
  const afterDismiss = computeNextBestAction({
    goal,
    role,
    roadmap,
    roadmapNodes: nodes,
    roadmapEdges: [],
    nodeProgress: progress,
    skillGapAnalysis,
    portfolioReadiness,
    previousSnapshot: {
      careerGoalId: goal._id,
      rolePathVersionId: goal.rolePathVersionId,
      recommendationStatus: 'active',
      recommendation: first.recommendation,
      stability: first.stability,
    },
    dismissActionId: first.recommendation.actionId,
  });

  assert.equal(afterDismiss.recommendation.actionType, 'roadmap_node');
  assert.equal(afterDismiss.recommendation.nodeId, 'NODE_HTML');
});

test('Phase 8 API routes all enforce requireAuth middleware first', () => {
  const expectedRoutes = [
    ['get', '/evidence/summary'],
    ['post', '/evidence/fast-track/preview'],
    ['get', '/evidence'],
    ['post', '/evidence'],
    ['get', '/evidence/:evidenceId'],
    ['post', '/evidence/:evidenceId/verify'],
    ['patch', '/evidence/:evidenceId'],
    ['delete', '/evidence/:evidenceId'],
    ['get', '/roadmaps/:roadmapId/nodes/:nodeId/evidence'],
  ];

  for (const [method, path] of expectedRoutes) {
    const layer = apiRouter.stack.find(
      (entry) => entry.route && entry.route.path === path && entry.route.methods[method],
    );
    assert.ok(layer, `Expected route ${method.toUpperCase()} ${path} to be mounted`);
    assert.equal(
      layer.route.stack[0].handle,
      requireAuth,
      `Expected ${method.toUpperCase()} ${path} to enforce requireAuth first`,
    );
  }
});
