import test from 'node:test';
import assert from 'node:assert/strict';
import { computePortfolioReadiness } from './portfolio-readiness.engine.js';

const sampleRequirements = [
  { skillId: 'javascript', skillName: 'JavaScript', requirementType: 'core' },
  { skillId: 'react', skillName: 'React', requirementType: 'core' },
  { skillId: 'nodejs', skillName: 'Node.js', requirementType: 'core' },
  { skillId: 'mongodb', skillName: 'MongoDB', requirementType: 'core' },
];

const sampleNodes = [
  { nodeId: 'NODE_JS', title: 'JavaScript Core', nodeType: 'skill', linkedSkillIds: ['javascript'] },
  { nodeId: 'NODE_REACT', title: 'React UI', nodeType: 'technology', linkedSkillIds: ['react'] },
  { nodeId: 'NODE_NODE', title: 'Node & Express APIs', nodeType: 'technology', linkedSkillIds: ['nodejs'] },
  { nodeId: 'NODE_CAPSTONE', title: 'Full-Stack Capstone', nodeType: 'project', linkedSkillIds: ['react', 'nodejs', 'mongodb'] },
];

test('computePortfolioReadiness returns not_started with explicit missing requirements when empty', () => {
  const result = computePortfolioReadiness({
    roleId: 'full_stack_developer',
    roleTitle: 'Full-Stack Developer',
    roleRequirements: sampleRequirements,
    evidenceItems: [],
    nodeProgressList: [],
    roadmapNodes: sampleNodes,
  });

  assert.equal(result.overallScore, 0);
  assert.equal(result.band, 'not_started');
  assert.equal(result.missingRequirements.length >= 2, true);
  assert.equal(result.missingRequirements.some((m) => m.code === 'missing_verified_project'), true);
  assert.equal(result.missingRequirements.some((m) => m.code === 'missing_core_skill_proof'), true);
  assert.equal(result.missingRequirements.every((m) => Boolean(m.ctaTo && m.ctaLabel && m.detail)), true);
});

test('computePortfolioReadiness prevents self-report inflation and tells user to upgrade proof', () => {
  const result = computePortfolioReadiness({
    roleId: 'full_stack_developer',
    roleTitle: 'Full-Stack Developer',
    roleRequirements: sampleRequirements,
    evidenceItems: [
      {
        evidenceType: 'learning_note',
        description: 'Completed JavaScript exercises',
        linkedSkillIds: ['javascript', 'react'],
        linkedNodeIds: ['NODE_JS', 'NODE_REACT'],
        verification: { tier: 'self_reported', status: 'passed' },
        status: 'active',
      },
    ],
    nodeProgressList: [
      { nodeId: 'NODE_JS', state: 'completed', highestEvidenceTier: 'self_reported' },
      { nodeId: 'NODE_REACT', state: 'completed', highestEvidenceTier: 'self_reported' },
    ],
    roadmapNodes: sampleNodes,
  });

  assert.equal(result.overallScore < 40, true);
  assert.equal(result.band, 'building_proof');
  assert.equal(result.missingRequirements.some((m) => m.code === 'upgrade_self_reported_skills'), true);
  assert.equal(result.missingRequirements.some((m) => m.code === 'missing_verified_project'), true);
});

test('computePortfolioReadiness reaches interview_ready with System Verified projects and core proof', () => {
  const result = computePortfolioReadiness({
    roleId: 'full_stack_developer',
    roleTitle: 'Full-Stack Developer',
    roleRequirements: sampleRequirements,
    evidenceItems: [
      {
        evidenceType: 'project_proof',
        description: 'Built a full-stack commerce platform with React, Node.js, and MongoDB.',
        roleContribution: 'Sole full-stack developer',
        linkedSkillIds: ['javascript', 'react', 'nodejs', 'mongodb'],
        linkedNodeIds: ['NODE_JS', 'NODE_REACT', 'NODE_NODE'],
        artifacts: {
          liveUrl: 'https://shop.example.com',
          liveUrlStatusCode: 200,
          github: { readmePresent: true },
        },
        verification: { tier: 'system_verified', status: 'passed' },
        status: 'active',
      },
    ],
    nodeProgressList: [
      { nodeId: 'NODE_CAPSTONE', state: 'verified', highestEvidenceTier: 'system_verified' },
    ],
    roadmapNodes: sampleNodes,
  });

  assert.equal(result.overallScore >= 75, true);
  assert.equal(result.band, 'interview_ready');
  assert.equal(result.metrics.coreSkillsSystemVerified, 4);
  assert.equal(result.metrics.verifiedProjectCount, 1);
  assert.equal(result.metrics.liveDeploymentCount, 1);
});
