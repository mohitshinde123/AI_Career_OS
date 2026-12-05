import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  calculateRequirementWeight,
  computeSkillGapAnalysis,
  derivePriorityTier,
  normalizeSkillToken,
} from '../src/modules/skill-gaps/skill-gap-engine.js';
import {
  skillGapQuerySchema,
  skillGapRefreshBodySchema,
} from '../src/modules/skill-gaps/skill-gap.schemas.js';
import { SkillGapSnapshot } from '../src/models/SkillGapSnapshot.js';
import { apiRouter } from '../src/routes/index.js';
import { requireAuth } from '../src/middleware/require-auth.js';

function buildFixture() {
  const rolePathVersionId = new mongoose.Types.ObjectId();

  const skills = [
    { skillId: 'html-css', normalizedName: 'html and css', name: 'HTML & CSS', aliases: ['HTML', 'CSS', 'HTML/CSS'], category: 'Frontend' },
    { skillId: 'javascript', normalizedName: 'javascript', name: 'JavaScript', aliases: ['JS', 'ES6'], category: 'Frontend' },
    { skillId: 'react', normalizedName: 'react', name: 'React', aliases: ['React.js', 'ReactJS'], category: 'Frontend' },
    { skillId: 'nodejs', normalizedName: 'node.js', name: 'Node.js', aliases: ['Node', 'NodeJS'], category: 'Backend' },
    { skillId: 'docker', normalizedName: 'docker', name: 'Docker', aliases: ['Containers'], category: 'DevOps' },
  ];

  const requirements = [
    { _id: new mongoose.Types.ObjectId(), skillId: 'html-css', requirementType: 'core', priority: 1, evidenceExpectation: 'Build a responsive semantic page' },
    { _id: new mongoose.Types.ObjectId(), skillId: 'javascript', requirementType: 'core', priority: 1, evidenceExpectation: 'Implement async DOM and API logic' },
    { _id: new mongoose.Types.ObjectId(), skillId: 'react', requirementType: 'core', priority: 2, evidenceExpectation: 'Ship a component-based web app' },
    { _id: new mongoose.Types.ObjectId(), skillId: 'nodejs', requirementType: 'important', priority: 2, evidenceExpectation: 'Build an authenticated Express API' },
    { _id: new mongoose.Types.ObjectId(), skillId: 'docker', requirementType: 'optional', priority: 4, evidenceExpectation: 'Containerize a web service' },
  ];

  const roadmapNodes = [
    {
      nodeId: 'NODE_HTML',
      nodeType: 'skill',
      title: 'Semantic HTML & CSS',
      skillId: 'html-css',
      effortEstimate: { status: 'available', min: 6, max: 10, unit: 'hours' },
      requiredEvidence: { artifactRequired: true, evidenceType: 'artifact_reference' },
    },
    {
      nodeId: 'NODE_JS',
      nodeType: 'skill',
      title: 'Modern JavaScript',
      skillId: 'javascript',
      effortEstimate: { status: 'available', min: 12, max: 18, unit: 'hours' },
      requiredEvidence: { artifactRequired: true, evidenceType: 'artifact_reference' },
    },
    {
      nodeId: 'NODE_REACT',
      nodeType: 'skill',
      title: 'React UI Architecture',
      skillId: 'react',
      effortEstimate: { status: 'available', min: 14, max: 20, unit: 'hours' },
      requiredEvidence: { artifactRequired: true, evidenceType: 'artifact_reference' },
    },
    {
      nodeId: 'NODE_NODEJS',
      nodeType: 'skill',
      title: 'Node.js & Express APIs',
      skillId: 'nodejs',
      effortEstimate: { status: 'available', min: 10, max: 16, unit: 'hours' },
      requiredEvidence: { artifactRequired: true, evidenceType: 'artifact_reference' },
    },
    {
      nodeId: 'NODE_DOCKER',
      nodeType: 'skill',
      title: 'Docker Fundamentals',
      skillId: 'docker',
      effortEstimate: { status: 'available', min: 4, max: 6, unit: 'hours' },
      requiredEvidence: { artifactRequired: false, evidenceType: 'self_report' },
    },
  ];

  const roadmapEdges = [
    { edgeId: 'E1', sourceNodeId: 'NODE_HTML', targetNodeId: 'NODE_JS', edgeType: 'required_prerequisite', prerequisiteState: 'completed' },
    { edgeId: 'E2', sourceNodeId: 'NODE_JS', targetNodeId: 'NODE_REACT', edgeType: 'required_prerequisite', prerequisiteState: 'completed' },
    { edgeId: 'E3', sourceNodeId: 'NODE_JS', targetNodeId: 'NODE_NODEJS', edgeType: 'required_prerequisite', prerequisiteState: 'completed' },
    { edgeId: 'E4', sourceNodeId: 'NODE_NODEJS', targetNodeId: 'NODE_DOCKER', edgeType: 'required_prerequisite', prerequisiteState: 'completed' },
  ];

  return { rolePathVersionId, skills, requirements, roadmapNodes, roadmapEdges };
}

test('Phase 6: separates Claimed Skills from Evidenced Skills and never counts unverified claims as evidenced readiness', () => {
  const { rolePathVersionId, skills, requirements, roadmapNodes, roadmapEdges } = buildFixture();

  const analysis = computeSkillGapAnalysis({
    role: { roleId: 'full-stack-developer', title: 'Full-Stack Developer' },
    rolePathVersionId,
    requirements,
    skills,
    profile: {
      strengths: ['HTML', 'React.js', 'Figma'],
    },
    resumes: [
      {
        _id: new mongoose.Types.ObjectId(),
        title: 'Primary Resume',
        status: 'active',
        draftContent: {
          skills: [
            { name: 'NodeJS', sourceKind: 'manual' },
            { name: 'HTML & CSS', sourceKind: 'roadmap' }, // excluded from claimed extraction
          ],
        },
      },
    ],
    roadmapInitialized: true,
    roadmapNodes,
    roadmapEdges,
    nodeProgress: [
      { nodeId: 'NODE_HTML', state: 'verified', blockedBy: [] },
      { nodeId: 'NODE_JS', state: 'in_progress', blockedBy: [] },
      { nodeId: 'NODE_REACT', state: 'locked', blockedBy: ['NODE_JS'] },
      { nodeId: 'NODE_NODEJS', state: 'locked', blockedBy: ['NODE_JS'] },
      { nodeId: 'NODE_DOCKER', state: 'locked', blockedBy: ['NODE_NODEJS'] },
    ],
    taskEvidence: [
      { nodeId: 'NODE_HTML', status: 'accepted', evidenceType: 'artifact_reference' },
    ],
  });

  // Only HTML & CSS is evidenced (verified); React & Node.js are claimed-only, JS is in_progress, Docker is missing
  assert.equal(analysis.summary.totalRequiredSkills, 5);
  assert.equal(analysis.summary.evidencedCount, 1);
  assert.equal(analysis.summary.inProgressCount, 1);
  assert.equal(analysis.summary.claimedUnverifiedCount, 2);
  assert.equal(analysis.summary.missingCount, 1);
  assert.equal(analysis.summary.totalGapCount, 4);

  // Evidenced readiness must be strictly lower than claimedCoverageScore because React & Node.js lack roadmap evidence
  assert.ok(analysis.summary.readinessScore < analysis.summary.claimedCoverageScore);
  assert.equal(analysis.evidencedSkills.length, 1);
  assert.equal(analysis.evidencedSkills[0].skillId, 'html-css');
  assert.equal(analysis.evidencedSkills[0].acceptedEvidenceCount, 1);

  // Unmatched claimed skill ('Figma') is transparently preserved without fabricating a role requirement match
  assert.equal(analysis.claimedSkills.unmatched.length, 1);
  assert.equal(analysis.claimedSkills.unmatched[0].skillName, 'Figma');
  assert.equal(analysis.claimedSkills.unmatched[0].matchedRoleRequirement, false);

  // Every gap includes all 5 required Phase 6 fields: Skill Name, Priority, Reason, Dependency, Readiness Impact
  for (const gap of analysis.gaps) {
    assert.ok(typeof gap.skillName === 'string' && gap.skillName.length > 0);
    assert.ok(['critical', 'high', 'medium', 'low'].includes(gap.priority));
    assert.ok(typeof gap.reason === 'string' && gap.reason.length > 10);
    assert.ok(gap.dependency && typeof gap.dependency.summary === 'string' && gap.dependency.summary.length > 0);
    assert.ok(gap.readinessImpact && typeof gap.readinessImpact.percentagePoints === 'number' && gap.readinessImpact.percentagePoints > 0);
    assert.ok(gap.readinessImpact.label.includes('% readiness'));
  }

  // Deterministic ranking: unblocked critical in-progress JavaScript ranks #1 ahead of blocked critical React (#2)
  assert.equal(analysis.gaps[0].skillId, 'javascript');
  assert.equal(analysis.gaps[0].priority, 'critical');
  assert.equal(analysis.gaps[0].priorityRank, 1);
  assert.equal(analysis.gaps[0].dependency.status, 'ready');

  assert.equal(analysis.gaps[1].skillId, 'react');
  assert.equal(analysis.gaps[1].status, 'claimed_unverified');
  assert.equal(analysis.gaps[1].isClaimed, true);
  assert.equal(analysis.gaps[1].isEvidenced, false);
  assert.equal(analysis.gaps[1].dependency.status, 'blocked');
  assert.deepEqual(analysis.gaps[1].dependency.blockingNodeIds, ['NODE_JS']);
  assert.deepEqual(analysis.gaps[1].dependency.blockingSkills, ['JavaScript']);

  assert.equal(analysis.gaps[2].skillId, 'nodejs');
  assert.equal(analysis.gaps[2].priority, 'high');
  assert.equal(analysis.gaps[2].claimedSources[0].sourceType, 'resume');

  assert.equal(analysis.gaps[3].skillId, 'docker');
  assert.equal(analysis.gaps[3].priority, 'low');
  assert.equal(analysis.gaps[3].status, 'missing');
});

test('Phase 6: prepares structured Phase 7 Next Best Action input contract without executing Phase 7', () => {
  const { rolePathVersionId, skills, requirements, roadmapNodes, roadmapEdges } = buildFixture();

  const analysis = computeSkillGapAnalysis({
    role: { roleId: 'data-analyst', title: 'Data Analyst' },
    rolePathVersionId,
    requirements,
    skills,
    profile: { strengths: [] },
    resumes: [],
    roadmapInitialized: false,
    roadmapNodes,
    roadmapEdges,
    nodeProgress: [],
    taskEvidence: [],
  });

  // Works identically for any role even before roadmap initialization
  assert.equal(analysis.phase7Input.contractVersion, 1);
  assert.equal(analysis.phase7Input.roleId, 'data-analyst');
  assert.equal(analysis.phase7Input.roadmapInitialized, false);
  assert.equal(analysis.phase7Input.candidateTargets.length, 5);
  assert.equal(analysis.phase7Input.candidateTargets[0].actionEligibility, 'needs_roadmap_init');
  assert.equal(analysis.phase7Input.candidateTargets[0].effortEstimate.status, 'available');
  assert.equal(analysis.gaps[0].dependency.status, 'roadmap_pending');
});

test('Phase 6: deterministic helpers & Zod schemas reject invalid queries and unknown fields', () => {
  assert.equal(normalizeSkillToken('  Node.js  '), 'node.js');
  assert.equal(calculateRequirementWeight('core', 1), 3);
  assert.equal(calculateRequirementWeight('optional', 5), 0.6);
  assert.equal(derivePriorityTier('core', 1), 'critical');
  assert.equal(derivePriorityTier('important', 2), 'high');
  assert.equal(derivePriorityTier('important', 4), 'medium');
  assert.equal(derivePriorityTier('optional', 5), 'low');

  assert.deepEqual(skillGapQuerySchema.parse({ priority: 'critical', status: 'missing' }), {
    priority: 'critical',
    status: 'missing',
  });
  assert.throws(() => skillGapQuerySchema.parse({ priority: { $gt: '' } }));
  assert.throws(() => skillGapQuerySchema.parse({ unknownKey: '1' }));
  assert.deepEqual(skillGapRefreshBodySchema.parse({}), {});
  assert.throws(() => skillGapRefreshBodySchema.parse({ triggerSource: 'arbitrary_script' }));
});

test('Phase 6: SkillGapSnapshot Mongoose model validates clean computed documents strictly', async () => {
  const { rolePathVersionId, skills, requirements, roadmapNodes, roadmapEdges } = buildFixture();
  const analysis = computeSkillGapAnalysis({
    role: { roleId: 'full-stack-developer', title: 'Full-Stack Developer' },
    rolePathVersionId,
    requirements,
    skills,
    profile: { strengths: ['React'] },
    resumes: [],
    roadmapInitialized: true,
    roadmapNodes,
    roadmapEdges,
    nodeProgress: [{ nodeId: 'NODE_HTML', state: 'completed', blockedBy: [] }],
    taskEvidence: [],
  });

  const snapshot = new SkillGapSnapshot({
    ownerUserId: new mongoose.Types.ObjectId(),
    clerkUserId: 'user_phase6_test',
    careerGoalId: new mongoose.Types.ObjectId(),
    roleId: 'full-stack-developer',
    roleTitle: 'Full-Stack Developer',
    rolePathVersionId,
    engineVersion: analysis.engineVersion,
    triggerSource: 'unit_test',
    summary: analysis.summary,
    evidencedSkills: analysis.evidencedSkills,
    claimedSkills: analysis.claimedSkills,
    gaps: analysis.gaps,
    phase7Input: analysis.phase7Input,
  });

  await assert.doesNotReject(() => snapshot.validate());
});

test('Phase 6: /skill-gaps/current and /skill-gaps/refresh enforce requireAuth first', () => {
  const routes = apiRouter.stack
    .filter((layer) => layer.route)
    .map((layer) => ({
      path: layer.route.path,
      methods: Object.keys(layer.route.methods),
      firstHandler: layer.route.stack[0]?.handle,
    }));

  const getCurrent = routes.find((r) => r.path === '/skill-gaps/current' && r.methods.includes('get'));
  const postRefresh = routes.find((r) => r.path === '/skill-gaps/refresh' && r.methods.includes('post'));

  assert.ok(getCurrent, 'GET /skill-gaps/current must be registered');
  assert.equal(getCurrent.firstHandler, requireAuth);
  assert.ok(postRefresh, 'POST /skill-gaps/refresh must be registered');
  assert.equal(postRefresh.firstHandler, requireAuth);
});
