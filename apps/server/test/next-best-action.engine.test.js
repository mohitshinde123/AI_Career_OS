import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  NEXT_BEST_ACTION_ENGINE_VERSION,
  classifyWorkKind,
  formatEffortEstimate,
  computeDependencyFingerprint,
  computeNextBestAction,
  deriveRecommendationHistoryEvents,
} from '../src/modules/next-best-action/next-best-action-engine.js';
import {
  nextBestActionQuerySchema,
  nextBestActionRefreshBodySchema,
  nextBestActionDismissBodySchema,
  nextBestActionHistoryQuerySchema,
} from '../src/modules/next-best-action/next-best-action.schemas.js';
import { NextBestActionSnapshot } from '../src/models/NextBestActionSnapshot.js';
import { NextBestActionHistoryEvent } from '../src/models/NextBestActionHistoryEvent.js';
import { apiRouter } from '../src/routes/index.js';
import { requireAuth } from '../src/middleware/require-auth.js';

function createBaseFixture() {
  const goalId = new mongoose.Types.ObjectId();
  const rolePathVersionId = new mongoose.Types.ObjectId();
  const roadmapId = new mongoose.Types.ObjectId();
  const activeRoadmapVersionId = new mongoose.Types.ObjectId();
  const definitionId = new mongoose.Types.ObjectId();

  const goal = {
    _id: goalId,
    roleId: 'full-stack-developer',
    rolePathVersionId,
    targetTimeline: '6 months',
  };

  const role = {
    roleId: 'full-stack-developer',
    title: 'Full-Stack Developer',
  };

  const stageDefinitions = [
    { stageId: 'stage_1', stageNumber: 1, title: 'Foundations', nodeIds: ['NODE_REACT', 'NODE_STATE', 'NODE_CSS_OPT', 'NODE_PROJ_UI'] },
    { stageId: 'stage_2', stageNumber: 2, title: 'Backend & Capstone', nodeIds: ['NODE_NODE_API', 'NODE_ASSESS'] },
  ];

  const roadmap = {
    _id: roadmapId,
    activeRoadmapVersionId,
    graphVersion: 1,
  };

  const definition = {
    _id: definitionId,
    graphVersion: 1,
    stageDefinitions,
  };

  const roadmapNodes = [
    {
      nodeId: 'NODE_REACT',
      title: 'React Fundamentals',
      nodeType: 'skill',
      availability: 'available',
      skillId: 'react',
      effortEstimate: { status: 'known', min: 3, max: 3, unit: 'hours' },
    },
    {
      nodeId: 'NODE_STATE',
      title: 'State Management',
      nodeType: 'skill',
      availability: 'available',
      skillId: 'state-management',
      effortEstimate: { status: 'known', min: 4, max: 6, unit: 'hours' },
    },
    {
      nodeId: 'NODE_CSS_OPT',
      title: 'Tailwind Utility Patterns',
      nodeType: 'skill',
      availability: 'available',
      skillId: 'tailwind',
      effortEstimate: { status: 'known', min: 2, max: 2, unit: 'hours' },
    },
    {
      nodeId: 'NODE_PROJ_UI',
      title: 'Interactive Dashboard App',
      nodeType: 'project',
      availability: 'available',
      skillId: 'react',
      effortEstimate: { status: 'known', min: 6, max: 8, unit: 'hours' },
    },
    {
      nodeId: 'NODE_NODE_API',
      title: 'Node.js API Service',
      nodeType: 'skill',
      availability: 'available',
      skillId: 'nodejs',
      effortEstimate: { status: 'unknown' },
    },
    {
      nodeId: 'NODE_ASSESS',
      title: 'Full-Stack Readiness Check',
      nodeType: 'assessment',
      availability: 'available',
      skillId: null,
      effortEstimate: { status: 'known', min: 1, max: 1, unit: 'hours' },
    },
  ];

  const roadmapEdges = [
    { sourceNodeId: 'NODE_REACT', targetNodeId: 'NODE_STATE', edgeType: 'required_prerequisite' },
    { sourceNodeId: 'NODE_STATE', targetNodeId: 'NODE_PROJ_UI', edgeType: 'required_prerequisite' },
  ];

  const skillGapAnalysis = {
    summary: {
      totalRequiredSkills: 4,
      evidencedCount: 0,
      inProgressCount: 0,
      claimedUnverifiedCount: 1,
      missingCount: 3,
      totalGapCount: 4,
      unblockedGapCount: 2,
      readinessScore: 15,
      claimedCoverageScore: 30,
    },
    gaps: [
      {
        skillId: 'react',
        skillName: 'React',
        requirementType: 'core',
        priority: 'critical',
        priorityRank: 1,
        status: 'missing',
        readinessImpact: { percentagePoints: 4 },
        dependency: { status: 'ready' },
      },
      {
        skillId: 'state-management',
        skillName: 'State Management',
        requirementType: 'core',
        priority: 'critical',
        priorityRank: 2,
        status: 'missing',
        readinessImpact: { percentagePoints: 6 },
        dependency: { status: 'blocked' },
      },
      {
        skillId: 'tailwind',
        skillName: 'Tailwind CSS',
        requirementType: 'optional',
        priority: 'low',
        priorityRank: 4,
        status: 'missing',
        readinessImpact: { percentagePoints: 2 },
        dependency: { status: 'ready' },
      },
      {
        skillId: 'nodejs',
        skillName: 'Node.js',
        requirementType: 'important',
        priority: 'high',
        priorityRank: 3,
        status: 'claimed_unverified',
        readinessImpact: { percentagePoints: 5 },
        dependency: { status: 'ready' },
      },
    ],
  };

  return { goal, role, roadmap, definition, roadmapNodes, roadmapEdges, skillGapAnalysis };
}

test('Phase 7 Rule 1 & Rule 3: generates ONE primary recommendation with every required display field', () => {
  const fixture = createBaseFixture();
  const result = computeNextBestAction({
    ...fixture,
    nodeProgress: [
      { nodeId: 'NODE_REACT', state: 'unlocked', blockedBy: [] },
      { nodeId: 'NODE_STATE', state: 'locked', blockedBy: ['NODE_REACT'] },
      { nodeId: 'NODE_CSS_OPT', state: 'unlocked', blockedBy: [] },
      { nodeId: 'NODE_PROJ_UI', state: 'locked', blockedBy: ['NODE_STATE'] },
      { nodeId: 'NODE_NODE_API', state: 'locked', blockedBy: [] },
      { nodeId: 'NODE_ASSESS', state: 'locked', blockedBy: [] },
    ],
  });

  assert.equal(result.status, 'ready');
  assert.equal(result.recommendationStatus, 'active');
  assert.equal(result.engineVersion, NEXT_BEST_ACTION_ENGINE_VERSION);
  assert.equal(Array.isArray(result.recommendation), false, 'Must return ONE recommendation object, never an array');

  const rec = result.recommendation;
  assert.equal(rec.nodeId, 'NODE_REACT');
  assert.equal(rec.priorityRule, 'blocked_progress');
  assert.equal(rec.priorityTier, 1);
  assert.equal(rec.action, 'Complete React Fundamentals');
  assert.match(rec.reason, /Required dependency for State Management/i);
  assert.equal(rec.readinessImpact.percentagePoints, 4);
  assert.equal(rec.readinessImpact.label, '+4%');
  assert.equal(rec.readinessImpact.currentReadiness, 15);
  assert.equal(rec.readinessImpact.projectedReadiness, 19);
  assert.equal(rec.estimatedEffort.status, 'known');
  assert.equal(rec.estimatedEffort.label, '3 Hours');
  assert.equal(rec.dependency.status, 'unblocks_downstream');
  assert.deepEqual(rec.dependency.unblocksNodeIds, ['NODE_STATE', 'NODE_PROJ_UI']);
  assert.match(rec.dependency.summary, /Unblocks State Management/i);
  assert.ok(rec.whyThisMatters.length > 15);
  assert.equal(rec.cta.to, '/roadmap?node=NODE_REACT');
});

test('Phase 7 Rule 2 Priority Order: Blocked Progress > Critical Skill Gap > Readiness Improvement > Milestone Completion', () => {
  const base = createBaseFixture();

  // Case A: Blocked Progress (Tier 1) beats unlocked Critical Skill Gap (Tier 2)
  const nodesA = [
    { nodeId: 'NODE_BLOCKER', title: 'HTTP Basics', nodeType: 'skill', availability: 'available', skillId: 'http', effortEstimate: { status: 'known', min: 2, max: 2, unit: 'hours' } },
    { nodeId: 'NODE_DOWNSTREAM', title: 'REST APIs', nodeType: 'skill', availability: 'available', skillId: 'rest', effortEstimate: { status: 'known', min: 3, max: 3, unit: 'hours' } },
    { nodeId: 'NODE_CRIT', title: 'TypeScript Core', nodeType: 'skill', availability: 'available', skillId: 'typescript', effortEstimate: { status: 'known', min: 4, max: 4, unit: 'hours' } },
  ];
  const edgesA = [{ sourceNodeId: 'NODE_BLOCKER', targetNodeId: 'NODE_DOWNSTREAM', edgeType: 'required_prerequisite' }];
  const gapsA = {
    summary: { readinessScore: 20, claimedCoverageScore: 25 },
    gaps: [
      { skillId: 'http', skillName: 'HTTP', requirementType: 'optional', priority: 'low', priorityRank: 4, status: 'missing', readinessImpact: { percentagePoints: 1 }, dependency: { status: 'ready' } },
      { skillId: 'typescript', skillName: 'TypeScript', requirementType: 'core', priority: 'critical', priorityRank: 1, status: 'missing', readinessImpact: { percentagePoints: 12 }, dependency: { status: 'ready' } },
    ],
  };

  const resTier1 = computeNextBestAction({
    goal: base.goal,
    role: base.role,
    roadmap: { _id: base.roadmap._id, activeRoadmapVersionId: base.roadmap.activeRoadmapVersionId, graphVersion: 1 },
    definition: { _id: base.definition._id, graphVersion: 1, stageDefinitions: [{ stageId: 's1', stageNumber: 1, title: 'S1', nodeIds: ['NODE_BLOCKER', 'NODE_DOWNSTREAM', 'NODE_CRIT'] }] },
    roadmapNodes: nodesA,
    roadmapEdges: edgesA,
    nodeProgress: [
      { nodeId: 'NODE_BLOCKER', state: 'unlocked', blockedBy: [] },
      { nodeId: 'NODE_DOWNSTREAM', state: 'locked', blockedBy: ['NODE_BLOCKER'] },
      { nodeId: 'NODE_CRIT', state: 'unlocked', blockedBy: [] },
    ],
    skillGapAnalysis: gapsA,
  });
  assert.equal(resTier1.recommendation.nodeId, 'NODE_BLOCKER');
  assert.equal(resTier1.recommendation.priorityRule, 'blocked_progress');

  // Case B: Once blocker is completed, Critical Skill Gap (Tier 2) beats Readiness Improvement (Tier 3) and Milestone (Tier 4)
  const nodesB = [
    { nodeId: 'NODE_CRIT', title: 'TypeScript Core', nodeType: 'skill', availability: 'available', skillId: 'typescript', effortEstimate: { status: 'known', min: 4, max: 4, unit: 'hours' } },
    { nodeId: 'NODE_OPT', title: 'CSS Animations', nodeType: 'skill', availability: 'available', skillId: 'css-anim', effortEstimate: { status: 'known', min: 1, max: 1, unit: 'hours' } },
    { nodeId: 'NODE_ASSESS', title: 'Milestone Check', nodeType: 'assessment', availability: 'available', skillId: null, effortEstimate: { status: 'known', min: 1, max: 1, unit: 'hours' } },
  ];
  const gapsB = {
    summary: { readinessScore: 40, claimedCoverageScore: 40 },
    gaps: [
      { skillId: 'typescript', skillName: 'TypeScript', requirementType: 'core', priority: 'critical', priorityRank: 1, status: 'missing', readinessImpact: { percentagePoints: 8 }, dependency: { status: 'ready' } },
      { skillId: 'css-anim', skillName: 'CSS Animations', requirementType: 'optional', priority: 'low', priorityRank: 3, status: 'missing', readinessImpact: { percentagePoints: 3 }, dependency: { status: 'ready' } },
    ],
  };

  const resTier2 = computeNextBestAction({
    goal: base.goal,
    role: base.role,
    roadmap: { _id: base.roadmap._id, activeRoadmapVersionId: base.roadmap.activeRoadmapVersionId, graphVersion: 1 },
    definition: { _id: base.definition._id, graphVersion: 1, stageDefinitions: [{ stageId: 's1', stageNumber: 1, title: 'S1', nodeIds: ['NODE_CRIT', 'NODE_OPT', 'NODE_ASSESS'] }] },
    roadmapNodes: nodesB,
    roadmapEdges: [],
    nodeProgress: nodesB.map((n) => ({ nodeId: n.nodeId, state: 'unlocked', blockedBy: [] })),
    skillGapAnalysis: gapsB,
  });
  assert.equal(resTier2.recommendation.nodeId, 'NODE_CRIT');
  assert.equal(resTier2.recommendation.priorityRule, 'critical_skill_gap');

  // Case C: When critical gaps are cleared, Readiness Improvement (Tier 3) beats Milestone Completion (Tier 4)
  const resTier3 = computeNextBestAction({
    goal: base.goal,
    role: base.role,
    roadmap: { _id: base.roadmap._id, activeRoadmapVersionId: base.roadmap.activeRoadmapVersionId, graphVersion: 1 },
    definition: { _id: base.definition._id, graphVersion: 1, stageDefinitions: [{ stageId: 's1', stageNumber: 1, title: 'S1', nodeIds: ['NODE_CRIT', 'NODE_OPT', 'NODE_ASSESS'] }] },
    roadmapNodes: nodesB,
    roadmapEdges: [],
    nodeProgress: [
      { nodeId: 'NODE_CRIT', state: 'completed', blockedBy: [] },
      { nodeId: 'NODE_OPT', state: 'unlocked', blockedBy: [] },
      { nodeId: 'NODE_ASSESS', state: 'unlocked', blockedBy: [] },
    ],
    skillGapAnalysis: {
      summary: { readinessScore: 70, claimedCoverageScore: 70 },
      gaps: [
        { skillId: 'css-anim', skillName: 'CSS Animations', requirementType: 'optional', priority: 'low', priorityRank: 1, status: 'missing', readinessImpact: { percentagePoints: 3 }, dependency: { status: 'ready' } },
      ],
    },
  });
  assert.equal(resTier3.recommendation.nodeId, 'NODE_OPT');
  assert.equal(resTier3.recommendation.priorityRule, 'readiness_improvement');

  // Case D: When only milestone assessment remains (0 readiness gap points), Tier 4 Milestone Completion wins
  const resTier4 = computeNextBestAction({
    goal: base.goal,
    role: base.role,
    roadmap: { _id: base.roadmap._id, activeRoadmapVersionId: base.roadmap.activeRoadmapVersionId, graphVersion: 1 },
    definition: { _id: base.definition._id, graphVersion: 1, stageDefinitions: [{ stageId: 's1', stageNumber: 1, title: 'S1', nodeIds: ['NODE_CRIT', 'NODE_OPT', 'NODE_ASSESS'] }] },
    roadmapNodes: nodesB,
    roadmapEdges: [],
    nodeProgress: [
      { nodeId: 'NODE_CRIT', state: 'completed', blockedBy: [] },
      { nodeId: 'NODE_OPT', state: 'completed', blockedBy: [] },
      { nodeId: 'NODE_ASSESS', state: 'unlocked', blockedBy: [] },
    ],
    skillGapAnalysis: { summary: { readinessScore: 95, claimedCoverageScore: 95 }, gaps: [] },
  });
  assert.equal(resTier4.recommendation.nodeId, 'NODE_ASSESS');
  assert.equal(resTier4.recommendation.priorityRule, 'milestone_completion');
});

test('Phase 7 Skills vs. Projects arbitration follows approved deterministic rules', () => {
  const base = createBaseFixture();

  // 1. Missing core skill beats non-blocking project in Tier 2
  const stageAll = { stageId: 's1', stageNumber: 1, title: 'Stage 1', nodeIds: ['NODE_SKILL_CORE', 'NODE_PROJ_APPLY'] };
  const resMissingCore = computeNextBestAction({
    goal: base.goal,
    role: base.role,
    roadmap: { _id: base.roadmap._id, activeRoadmapVersionId: base.roadmap.activeRoadmapVersionId, graphVersion: 1 },
    definition: { _id: base.definition._id, graphVersion: 1, stageDefinitions: [stageAll] },
    roadmapNodes: [
      { nodeId: 'NODE_SKILL_CORE', title: 'SQL Fundamentals', nodeType: 'skill', availability: 'available', skillId: 'sql', effortEstimate: { status: 'known', min: 4, max: 4, unit: 'hours' } },
      { nodeId: 'NODE_PROJ_APPLY', title: 'Inventory Service Project', nodeType: 'project', availability: 'available', skillId: 'sql', effortEstimate: { status: 'known', min: 6, max: 6, unit: 'hours' } },
    ],
    roadmapEdges: [],
    nodeProgress: [
      { nodeId: 'NODE_SKILL_CORE', state: 'unlocked', blockedBy: [] },
      { nodeId: 'NODE_PROJ_APPLY', state: 'unlocked', blockedBy: [] },
    ],
    skillGapAnalysis: {
      summary: { readinessScore: 30, claimedCoverageScore: 30 },
      gaps: [
        { skillId: 'sql', skillName: 'SQL', requirementType: 'core', priority: 'critical', priorityRank: 1, status: 'missing', readinessImpact: { percentagePoints: 10 }, dependency: { status: 'ready' } },
      ],
    },
  });
  assert.equal(resMissingCore.recommendation.nodeId, 'NODE_SKILL_CORE');
  assert.equal(resMissingCore.recommendation.workKind, 'skill');

  // 2. Project proving a claimed_unverified critical skill beats skill node for the same claimed skill
  const resClaimedProofProject = computeNextBestAction({
    goal: base.goal,
    role: base.role,
    roadmap: { _id: base.roadmap._id, activeRoadmapVersionId: base.roadmap.activeRoadmapVersionId, graphVersion: 1 },
    definition: { _id: base.definition._id, graphVersion: 1, stageDefinitions: [stageAll] },
    roadmapNodes: [
      { nodeId: 'NODE_SKILL_CORE', title: 'SQL Fundamentals', nodeType: 'skill', availability: 'available', skillId: 'sql', effortEstimate: { status: 'known', min: 4, max: 4, unit: 'hours' } },
      { nodeId: 'NODE_PROJ_APPLY', title: 'Inventory Service Project', nodeType: 'project', availability: 'available', skillId: 'sql', effortEstimate: { status: 'known', min: 6, max: 6, unit: 'hours' } },
    ],
    roadmapEdges: [],
    nodeProgress: [
      { nodeId: 'NODE_SKILL_CORE', state: 'unlocked', blockedBy: [] },
      { nodeId: 'NODE_PROJ_APPLY', state: 'unlocked', blockedBy: [] },
    ],
    skillGapAnalysis: {
      summary: { readinessScore: 30, claimedCoverageScore: 60 },
      gaps: [
        { skillId: 'sql', skillName: 'SQL', requirementType: 'core', priority: 'critical', priorityRank: 1, status: 'claimed_unverified', readinessImpact: { percentagePoints: 10 }, dependency: { status: 'ready' } },
      ],
    },
  });
  assert.equal(resClaimedProofProject.recommendation.nodeId, 'NODE_PROJ_APPLY');
  assert.equal(resClaimedProofProject.recommendation.workKind, 'project');
  assert.equal(resClaimedProofProject.recommendation.action, 'Build Inventory Service Project');
  assert.match(resClaimedProofProject.recommendation.reason, /claimed SQL skill into verified proof/i);

  // 3. In Tier 3 (no critical/high gaps left), unlocked Project beats optional/low skill
  const stageTier3 = { stageId: 's1', stageNumber: 1, title: 'Stage 1', nodeIds: ['NODE_OPT_SKILL', 'NODE_PORTFOLIO_PROJ'] };
  const resProjectOverOptional = computeNextBestAction({
    goal: base.goal,
    role: base.role,
    roadmap: { _id: base.roadmap._id, activeRoadmapVersionId: base.roadmap.activeRoadmapVersionId, graphVersion: 1 },
    definition: { _id: base.definition._id, graphVersion: 1, stageDefinitions: [stageTier3] },
    roadmapNodes: [
      { nodeId: 'NODE_OPT_SKILL', title: 'GraphQL Basics', nodeType: 'skill', availability: 'available', skillId: 'graphql', effortEstimate: { status: 'known', min: 2, max: 2, unit: 'hours' } },
      { nodeId: 'NODE_PORTFOLIO_PROJ', title: 'Full-Stack SaaS Capstone', nodeType: 'project', availability: 'available', skillId: null, effortEstimate: { status: 'known', min: 10, max: 10, unit: 'hours' } },
    ],
    roadmapEdges: [],
    nodeProgress: [
      { nodeId: 'NODE_OPT_SKILL', state: 'unlocked', blockedBy: [] },
      { nodeId: 'NODE_PORTFOLIO_PROJ', state: 'unlocked', blockedBy: [] },
    ],
    skillGapAnalysis: {
      summary: { readinessScore: 75, claimedCoverageScore: 80 },
      gaps: [
        { skillId: 'graphql', skillName: 'GraphQL', requirementType: 'optional', priority: 'low', priorityRank: 1, status: 'missing', readinessImpact: { percentagePoints: 3 }, dependency: { status: 'ready' } },
      ],
    },
  });
  assert.equal(resProjectOverOptional.recommendation.nodeId, 'NODE_PORTFOLIO_PROJ');
  assert.equal(resProjectOverOptional.recommendation.workKind, 'project');
  assert.equal(resProjectOverOptional.recommendation.priorityRule, 'readiness_improvement');
});

test('Phase 7 Stage-Lock & Availability Enforcement: never recommends locked, stage-locked, or later_phase nodes', () => {
  const fixture = createBaseFixture();
  const laterPhaseNode = {
    nodeId: 'NODE_LATER',
    title: 'Future Phase Feature',
    nodeType: 'skill',
    availability: 'later_phase',
    skillId: 'future',
    effortEstimate: { status: 'known', min: 1, max: 1, unit: 'hours' },
  };
  const nodes = [...fixture.roadmapNodes, laterPhaseNode];
  const stageDefinitions = [
    { stageId: 'stage_1', stageNumber: 1, title: 'Foundations', nodeIds: ['NODE_REACT', 'NODE_STATE', 'NODE_CSS_OPT', 'NODE_PROJ_UI'] },
    { stageId: 'stage_2', stageNumber: 2, title: 'Backend & Capstone', nodeIds: ['NODE_NODE_API', 'NODE_ASSESS', 'NODE_LATER'] },
  ];

  // Stage 1 only has NODE_PROJ_UI left (closes Stage 1 and unlocks Stage 2); Stage 2 nodes must stay locked
  const result = computeNextBestAction({
    goal: fixture.goal,
    role: fixture.role,
    roadmap: fixture.roadmap,
    definition: { ...fixture.definition, stageDefinitions },
    roadmapNodes: nodes,
    roadmapEdges: fixture.roadmapEdges,
    nodeProgress: [
      { nodeId: 'NODE_REACT', state: 'completed', blockedBy: [] },
      { nodeId: 'NODE_STATE', state: 'completed', blockedBy: [] },
      { nodeId: 'NODE_CSS_OPT', state: 'completed', blockedBy: [] },
      { nodeId: 'NODE_PROJ_UI', state: 'unlocked', blockedBy: [] },
      { nodeId: 'NODE_LATER', state: 'unlocked', blockedBy: [] },
      { nodeId: 'NODE_NODE_API', state: 'unlocked', blockedBy: [] },
      { nodeId: 'NODE_ASSESS', state: 'unlocked', blockedBy: [] },
    ],
    skillGapAnalysis: fixture.skillGapAnalysis,
  });

  assert.equal(result.recommendation.nodeId, 'NODE_PROJ_UI');
  assert.notEqual(result.recommendation.nodeId, 'NODE_NODE_API');
  assert.notEqual(result.recommendation.nodeId, 'NODE_LATER');
  assert.equal(result.recommendation.priorityRule, 'blocked_progress');
  assert.equal(result.recommendation.dependency.status, 'unblocks_stage');
  assert.equal(result.recommendation.dependency.unblocksStageTitle, 'Backend & Capstone');

  // Even when only a later_phase node is left unlocked in an open stage, it is NEVER recommended
  const laterOnly = computeNextBestAction({
    goal: fixture.goal,
    role: fixture.role,
    roadmap: fixture.roadmap,
    definition: { ...fixture.definition, stageDefinitions: [{ stageId: 'stage_1', stageNumber: 1, title: 'S1', nodeIds: ['NODE_LATER'] }] },
    roadmapNodes: [laterPhaseNode],
    roadmapEdges: [],
    nodeProgress: [{ nodeId: 'NODE_LATER', state: 'unlocked', blockedBy: [] }],
    skillGapAnalysis: { summary: { readinessScore: 100, claimedCoverageScore: 100 }, gaps: [] },
  });
  assert.equal(laterOnly.status, 'role_complete');
  assert.notEqual(laterOnly.recommendation.nodeId, 'NODE_LATER');
});

test('Phase 7 Recommendation Stability Rule: stays locked across refreshes and invalidates ONLY on completed, dismissed, goal_changed, or dependency_changed', () => {
  const fixture = createBaseFixture();
  const initialProgress = [
    { nodeId: 'NODE_REACT', state: 'unlocked', blockedBy: [] },
    { nodeId: 'NODE_STATE', state: 'locked', blockedBy: ['NODE_REACT'] },
    { nodeId: 'NODE_CSS_OPT', state: 'unlocked', blockedBy: [] },
    { nodeId: 'NODE_PROJ_UI', state: 'locked', blockedBy: ['NODE_STATE'] },
    { nodeId: 'NODE_NODE_API', state: 'locked', blockedBy: [] },
    { nodeId: 'NODE_ASSESS', state: 'locked', blockedBy: [] },
  ];

  // 1. Initial computation
  const t0 = new Date('2026-11-30T10:00:00Z');
  const snap1 = computeNextBestAction({ ...fixture, nodeProgress: initialProgress, now: t0 });
  assert.equal(snap1.recommendation.nodeId, 'NODE_REACT');
  assert.equal(snap1.recommendationStatus, 'active');
  assert.equal(snap1.stability.invalidationReason, 'initial');

  const persistedSnap1 = {
    careerGoalId: fixture.goal._id,
    rolePathVersionId: fixture.goal.rolePathVersionId,
    status: snap1.status,
    recommendationStatus: snap1.recommendationStatus,
    recommendation: snap1.recommendation,
    stability: snap1.stability,
  };

  // 2. Refresh with unchanged Career State → MUST preserve exact recommendation & lockedSince
  const t1 = new Date('2026-11-30T10:05:00Z');
  const snapPreserved = computeNextBestAction({
    ...fixture,
    nodeProgress: initialProgress,
    previousSnapshot: persistedSnap1,
    now: t1,
  });
  assert.equal(snapPreserved.recommendation.actionId, snap1.recommendation.actionId);
  assert.equal(snapPreserved.recommendationStatus, 'active');
  assert.equal(snapPreserved.stability.invalidationReason, 'preserved');
  assert.equal(snapPreserved.stability.lockedSince.toISOString(), t0.toISOString());

  // 3. Dismiss current recommendation → invalidates with 'dismissed', moves to next eligible candidate (NODE_CSS_OPT)
  const snapDismissed = computeNextBestAction({
    ...fixture,
    nodeProgress: initialProgress,
    previousSnapshot: persistedSnap1,
    dismissActionId: snap1.recommendation.actionId,
    now: new Date('2026-11-30T10:10:00Z'),
  });
  assert.equal(snapDismissed.recommendation.nodeId, 'NODE_CSS_OPT');
  assert.equal(snapDismissed.recommendationStatus, 'active');
  assert.equal(snapDismissed.stability.invalidationReason, 'dismissed');
  assert.equal(snapDismissed.stability.previousRecommendationStatus, 'dismissed');
  assert.ok(snapDismissed.stability.dismissedActionIds.includes(snap1.recommendation.actionId));

  // 3b. Dismissing the last remaining eligible action marks recommendationStatus = 'dismissed'
  const persistedAfterFirstDismiss = {
    careerGoalId: fixture.goal._id,
    rolePathVersionId: fixture.goal.rolePathVersionId,
    status: snapDismissed.status,
    recommendationStatus: snapDismissed.recommendationStatus,
    recommendation: snapDismissed.recommendation,
    stability: snapDismissed.stability,
  };
  const snapAllDismissed = computeNextBestAction({
    ...fixture,
    nodeProgress: initialProgress,
    previousSnapshot: persistedAfterFirstDismiss,
    dismissActionId: snapDismissed.recommendation.actionId,
    now: new Date('2026-11-30T10:11:00Z'),
  });
  assert.equal(snapAllDismissed.recommendationStatus, 'dismissed');
  assert.equal(snapAllDismissed.stability.invalidationReason, 'dismissed');

  // 4. Completing the recommended node invalidates with 'completed' and promotes newly unlocked NODE_STATE
  const progressAfterComplete = [
    { nodeId: 'NODE_REACT', state: 'completed', blockedBy: [] },
    { nodeId: 'NODE_STATE', state: 'unlocked', blockedBy: [] },
    { nodeId: 'NODE_CSS_OPT', state: 'unlocked', blockedBy: [] },
    { nodeId: 'NODE_PROJ_UI', state: 'locked', blockedBy: ['NODE_STATE'] },
    { nodeId: 'NODE_NODE_API', state: 'locked', blockedBy: [] },
    { nodeId: 'NODE_ASSESS', state: 'locked', blockedBy: [] },
  ];
  const snapCompleted = computeNextBestAction({
    ...fixture,
    nodeProgress: progressAfterComplete,
    previousSnapshot: persistedSnap1,
    now: new Date('2026-11-30T10:20:00Z'),
  });
  assert.equal(snapCompleted.recommendation.nodeId, 'NODE_STATE');
  assert.equal(snapCompleted.recommendationStatus, 'active');
  assert.equal(snapCompleted.stability.invalidationReason, 'completed');
  assert.equal(snapCompleted.stability.previousRecommendationStatus, 'completed');

  // 5. Dependency change (completing another node while recommended node is unchanged) invalidates with 'dependency_changed'
  const progressOtherChanged = [
    { nodeId: 'NODE_REACT', state: 'unlocked', blockedBy: [] },
    { nodeId: 'NODE_STATE', state: 'locked', blockedBy: ['NODE_REACT'] },
    { nodeId: 'NODE_CSS_OPT', state: 'completed', blockedBy: [] },
    { nodeId: 'NODE_PROJ_UI', state: 'locked', blockedBy: ['NODE_STATE'] },
    { nodeId: 'NODE_NODE_API', state: 'locked', blockedBy: [] },
    { nodeId: 'NODE_ASSESS', state: 'locked', blockedBy: [] },
  ];
  const snapDepChanged = computeNextBestAction({
    ...fixture,
    nodeProgress: progressOtherChanged,
    previousSnapshot: persistedSnap1,
    now: new Date('2026-11-30T10:25:00Z'),
  });
  assert.equal(snapDepChanged.stability.invalidationReason, 'dependency_changed');
  assert.equal(snapDepChanged.stability.previousRecommendationStatus, 'expired');
  assert.deepEqual(snapDepChanged.stability.dismissedActionIds, []);

  // 6. Goal change invalidates with 'goal_changed' and resets dismissed actions
  const newGoal = { ...fixture.goal, _id: new mongoose.Types.ObjectId() };
  const snapGoalChanged = computeNextBestAction({
    ...fixture,
    goal: newGoal,
    nodeProgress: initialProgress,
    previousSnapshot: persistedAfterFirstDismiss,
    now: new Date('2026-11-30T10:30:00Z'),
  });
  assert.equal(snapGoalChanged.stability.invalidationReason, 'goal_changed');
  assert.equal(snapGoalChanged.stability.previousRecommendationStatus, 'expired');
  assert.deepEqual(snapGoalChanged.stability.dismissedActionIds, []);
  assert.equal(snapGoalChanged.recommendation.nodeId, 'NODE_REACT');
});

test('Phase 7 Guard States: no_active_goal, ready_to_create, and role_complete', () => {
  const fixture = createBaseFixture();

  // Guard 1: No active goal
  const noGoal = computeNextBestAction({ goal: null });
  assert.equal(noGoal.status, 'setup_required');
  assert.equal(noGoal.recommendationStatus, 'active');
  assert.equal(noGoal.recommendation.actionType, 'select_role');
  assert.equal(noGoal.recommendation.action, 'Select your target role');
  assert.equal(noGoal.recommendation.cta.to, '/career-selection');

  // Guard 2: Active goal without initialized roadmap
  const noRoadmap = computeNextBestAction({
    goal: fixture.goal,
    role: fixture.role,
    roadmap: null,
    skillGapAnalysis: fixture.skillGapAnalysis,
  });
  assert.equal(noRoadmap.status, 'setup_required');
  assert.equal(noRoadmap.recommendationStatus, 'active');
  assert.equal(noRoadmap.recommendation.actionType, 'initialize_roadmap');
  assert.match(noRoadmap.recommendation.action, /Initialize your Full-Stack Developer roadmap/);
  assert.equal(noRoadmap.recommendation.cta.to, '/roadmap');

  // Terminal Guard 3: All roadmap nodes completed
  const allComplete = computeNextBestAction({
    ...fixture,
    nodeProgress: fixture.roadmapNodes.map((n) => ({ nodeId: n.nodeId, state: 'completed', blockedBy: [] })),
    skillGapAnalysis: { summary: { readinessScore: 100, claimedCoverageScore: 100 }, gaps: [] },
  });
  assert.equal(allComplete.status, 'role_complete');
  assert.equal(allComplete.recommendationStatus, 'completed');
  assert.equal(allComplete.recommendation.actionType, 'role_complete');
  assert.equal(allComplete.recommendation.cta.to, '/resumes');
});

test('Phase 7 Helpers, Fingerprint Determinism, and Strict Zod Schemas', () => {
  assert.equal(classifyWorkKind('project'), 'project');
  assert.equal(classifyWorkKind('assessment'), 'milestone');
  assert.equal(classifyWorkKind('skill'), 'skill');

  assert.equal(formatEffortEstimate({ status: 'known', min: 3, max: 3, unit: 'hours' }).label, '3 Hours');
  assert.equal(formatEffortEstimate({ status: 'known', min: 1, max: 1, unit: 'hours' }).label, '1 Hour');
  assert.equal(formatEffortEstimate({ status: 'known', min: 4, max: 6, unit: 'hours' }).label, '4–6 Hours');
  assert.equal(formatEffortEstimate({ status: 'unknown' }).label, 'Estimate pending');

  const fpA = computeDependencyFingerprint({ goal: { _id: 'g1', roleId: 'fsd' }, authoritativeNodes: [{ nodeId: 'B', state: 'locked' }, { nodeId: 'A', state: 'unlocked' }] });
  const fpB = computeDependencyFingerprint({ goal: { _id: 'g1', roleId: 'fsd' }, authoritativeNodes: [{ nodeId: 'A', state: 'unlocked' }, { nodeId: 'B', state: 'locked' }] });
  assert.equal(fpA, fpB, 'Fingerprint must be order-independent and deterministic');

  // Zod validation checks
  assert.deepEqual(nextBestActionQuerySchema.parse({}), {});
  assert.throws(() => nextBestActionQuerySchema.parse({ extra: 'nope' }));
  assert.deepEqual(nextBestActionRefreshBodySchema.parse({ triggerSource: 'dashboard' }), { triggerSource: 'dashboard' });
  assert.throws(() => nextBestActionRefreshBodySchema.parse({ triggerSource: 'arbitrary' }));
  assert.deepEqual(nextBestActionDismissBodySchema.parse({ actionId: 'nba:full-stack-developer:NODE_REACT' }), {
    actionId: 'nba:full-stack-developer:NODE_REACT',
  });
  assert.throws(() => nextBestActionDismissBodySchema.parse({ actionId: '' }));
  assert.throws(() => nextBestActionDismissBodySchema.parse({ actionId: { $gt: '' } }));
  assert.throws(() => nextBestActionDismissBodySchema.parse({ actionId: 'ok', injected: true }));
});

test('Phase 7 Mongoose Model: NextBestActionSnapshot validates strictly including recommendationStatus enum', async () => {
  const fixture = createBaseFixture();
  const computed = computeNextBestAction({
    ...fixture,
    nodeProgress: [
      { nodeId: 'NODE_REACT', state: 'unlocked', blockedBy: [] },
      { nodeId: 'NODE_STATE', state: 'locked', blockedBy: ['NODE_REACT'] },
      { nodeId: 'NODE_CSS_OPT', state: 'unlocked', blockedBy: [] },
      { nodeId: 'NODE_PROJ_UI', state: 'locked', blockedBy: ['NODE_STATE'] },
      { nodeId: 'NODE_NODE_API', state: 'locked', blockedBy: [] },
      { nodeId: 'NODE_ASSESS', state: 'locked', blockedBy: [] },
    ],
  });

  const validDoc = new NextBestActionSnapshot({
    ownerUserId: new mongoose.Types.ObjectId(),
    clerkUserId: 'user_phase7_test',
    careerGoalId: fixture.goal._id,
    roleId: 'full-stack-developer',
    roleTitle: 'Full-Stack Developer',
    rolePathVersionId: fixture.goal.rolePathVersionId,
    roadmapId: fixture.roadmap._id,
    status: computed.status,
    recommendationStatus: computed.recommendationStatus,
    engineVersion: computed.engineVersion,
    triggerSource: 'unit_test',
    readiness: computed.readiness,
    recommendation: computed.recommendation,
    stability: computed.stability,
  });

  await assert.doesNotReject(() => validDoc.validate());

  const invalidStatusDoc = new NextBestActionSnapshot({
    ownerUserId: new mongoose.Types.ObjectId(),
    clerkUserId: 'user_phase7_test',
    status: computed.status,
    recommendationStatus: 'invalid_state',
    engineVersion: computed.engineVersion,
    readiness: computed.readiness,
    recommendation: computed.recommendation,
    stability: computed.stability,
  });

  await assert.rejects(() => invalidStatusDoc.validate());
});

test('Phase 7 Route Security: /next-best-action/* endpoints enforce requireAuth as first handler', () => {
  const routes = apiRouter.stack
    .filter((layer) => layer.route)
    .map((layer) => ({
      path: layer.route.path,
      methods: Object.keys(layer.route.methods),
      firstHandler: layer.route.stack[0]?.handle,
    }));

  const getCurrent = routes.find((r) => r.path === '/next-best-action/current' && r.methods.includes('get'));
  const postRefresh = routes.find((r) => r.path === '/next-best-action/refresh' && r.methods.includes('post'));
  const postDismiss = routes.find((r) => r.path === '/next-best-action/dismiss' && r.methods.includes('post'));
  const getHistory = routes.find((r) => r.path === '/next-best-action/history' && r.methods.includes('get'));

  assert.ok(getCurrent, 'GET /next-best-action/current must be registered');
  assert.equal(getCurrent.firstHandler, requireAuth);
  assert.ok(postRefresh, 'POST /next-best-action/refresh must be registered');
  assert.equal(postRefresh.firstHandler, requireAuth);
  assert.ok(postDismiss, 'POST /next-best-action/dismiss must be registered');
  assert.equal(postDismiss.firstHandler, requireAuth);
  assert.ok(getHistory, 'GET /next-best-action/history must be registered');
  assert.equal(getHistory.firstHandler, requireAuth);
});

test('Phase 7 Recommendation History: tracks Generated, Completed, Dismissed, and Expired without refresh spam', async () => {
  const fixture = createBaseFixture();
  const initialProgress = [
    { nodeId: 'NODE_REACT', state: 'unlocked', blockedBy: [] },
    { nodeId: 'NODE_STATE', state: 'locked', blockedBy: ['NODE_REACT'] },
    { nodeId: 'NODE_CSS_OPT', state: 'unlocked', blockedBy: [] },
    { nodeId: 'NODE_PROJ_UI', state: 'locked', blockedBy: ['NODE_STATE'] },
    { nodeId: 'NODE_NODE_API', state: 'locked', blockedBy: [] },
    { nodeId: 'NODE_ASSESS', state: 'locked', blockedBy: [] },
  ];

  // 1. Initial generation emits exactly one 'generated' event
  const snap1 = computeNextBestAction({ ...fixture, nodeProgress: initialProgress });
  const initEvents = deriveRecommendationHistoryEvents({
    previousSnapshot: null,
    computed: snap1,
    goal: fixture.goal,
    role: fixture.role,
    roadmap: fixture.roadmap,
    triggerSource: 'api_read',
  });
  assert.equal(initEvents.length, 1);
  assert.equal(initEvents[0].eventType, 'generated');
  assert.equal(initEvents[0].nodeId, 'NODE_REACT');

  const persistedSnap1 = {
    careerGoalId: fixture.goal._id,
    roleId: fixture.role.roleId,
    roleTitle: fixture.role.title,
    rolePathVersionId: fixture.goal.rolePathVersionId,
    roadmapId: fixture.roadmap._id,
    status: snap1.status,
    recommendationStatus: snap1.recommendationStatus,
    readiness: snap1.readiness,
    recommendation: snap1.recommendation,
    stability: snap1.stability,
  };

  // 2. Preserved refresh emits ZERO history events (no refresh spam)
  const snapPreserved = computeNextBestAction({
    ...fixture,
    nodeProgress: initialProgress,
    previousSnapshot: persistedSnap1,
  });
  const preservedEvents = deriveRecommendationHistoryEvents({
    previousSnapshot: persistedSnap1,
    computed: snapPreserved,
    goal: fixture.goal,
    role: fixture.role,
    roadmap: fixture.roadmap,
    triggerSource: 'api_read',
  });
  assert.equal(preservedEvents.length, 0);

  // 3. Completing NODE_REACT emits ['completed', 'generated']
  const snapCompleted = computeNextBestAction({
    ...fixture,
    nodeProgress: [
      { nodeId: 'NODE_REACT', state: 'completed', blockedBy: [] },
      { nodeId: 'NODE_STATE', state: 'unlocked', blockedBy: [] },
      { nodeId: 'NODE_CSS_OPT', state: 'unlocked', blockedBy: [] },
      { nodeId: 'NODE_PROJ_UI', state: 'locked', blockedBy: ['NODE_STATE'] },
      { nodeId: 'NODE_NODE_API', state: 'locked', blockedBy: [] },
      { nodeId: 'NODE_ASSESS', state: 'locked', blockedBy: [] },
    ],
    previousSnapshot: persistedSnap1,
  });
  const completedEvents = deriveRecommendationHistoryEvents({
    previousSnapshot: persistedSnap1,
    computed: snapCompleted,
    goal: fixture.goal,
    role: fixture.role,
    roadmap: fixture.roadmap,
    triggerSource: 'roadmap_node_completed',
  });
  assert.deepEqual(completedEvents.map((e) => e.eventType), ['completed', 'generated']);
  assert.equal(completedEvents[0].nodeId, 'NODE_REACT');
  assert.equal(completedEvents[1].nodeId, 'NODE_STATE');

  // 4. Dismissing NODE_REACT emits ['dismissed', 'generated']
  const snapDismissed = computeNextBestAction({
    ...fixture,
    nodeProgress: initialProgress,
    previousSnapshot: persistedSnap1,
    dismissActionId: snap1.recommendation.actionId,
  });
  const dismissedEvents = deriveRecommendationHistoryEvents({
    previousSnapshot: persistedSnap1,
    computed: snapDismissed,
    goal: fixture.goal,
    role: fixture.role,
    roadmap: fixture.roadmap,
    triggerSource: 'user_dismissed',
  });
  assert.deepEqual(dismissedEvents.map((e) => e.eventType), ['dismissed', 'generated']);
  assert.equal(dismissedEvents[0].nodeId, 'NODE_REACT');
  assert.equal(dismissedEvents[1].nodeId, 'NODE_CSS_OPT');

  // 5. Goal change emits ['expired', 'generated']
  const newGoal = { ...fixture.goal, _id: new mongoose.Types.ObjectId() };
  const snapGoalChanged = computeNextBestAction({
    ...fixture,
    goal: newGoal,
    nodeProgress: initialProgress,
    previousSnapshot: persistedSnap1,
  });
  const expiredGoalEvents = deriveRecommendationHistoryEvents({
    previousSnapshot: persistedSnap1,
    computed: snapGoalChanged,
    goal: newGoal,
    role: fixture.role,
    roadmap: fixture.roadmap,
    triggerSource: 'career_goal_update',
  });
  assert.deepEqual(expiredGoalEvents.map((e) => e.eventType), ['expired', 'generated']);
  assert.equal(expiredGoalEvents[0].invalidationReason, 'goal_changed');

  // 6. Strict Zod query validation & Mongoose NextBestActionHistoryEvent schema validation
  assert.deepEqual(nextBestActionHistoryQuerySchema.parse({ eventType: 'completed', limit: '15' }), {
    eventType: 'completed',
    limit: 15,
  });
  assert.throws(() => nextBestActionHistoryQuerySchema.parse({ eventType: 'invalid_type' }));
  assert.throws(() => nextBestActionHistoryQuerySchema.parse({ limit: 500 }));
  assert.throws(() => nextBestActionHistoryQuerySchema.parse({ eventType: { $ne: 'x' } }));
  assert.throws(() => nextBestActionHistoryQuerySchema.parse({ extra: 'nope' }));

  const historyDoc = new NextBestActionHistoryEvent({
    ownerUserId: new mongoose.Types.ObjectId(),
    clerkUserId: 'user_phase7_history_test',
    ...completedEvents[0],
  });
  await assert.doesNotReject(() => historyDoc.validate());

  const badHistoryDoc = new NextBestActionHistoryEvent({
    ownerUserId: new mongoose.Types.ObjectId(),
    clerkUserId: 'user_phase7_history_test',
    ...completedEvents[0],
    eventType: 'unknown_event',
  });
  await assert.rejects(() => badHistoryDoc.validate());
});

