import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMarketplaceRoles,
  computeRoleSkillBreakdown,
  extractRequirementSkillKey,
  extractRequirementSkillLabel,
  getLiveIndustryCount,
  getMatchScoreTone,
  getPublishedRoleCount,
  getUpcomingIndustries,
  sortAndFilterMarketplaceRoles,
} from './catalog-display.js';

test('industry role counts and upcoming filters remain accurate', () => {
  const industries = [
    { industryId: 'swe', name: 'Software Engineering', publishedRoleCount: 3 },
    { industryId: 'bio', name: 'Biotech', publishedRoleCount: 0 },
  ];
  assert.equal(getPublishedRoleCount(industries[0]), 3);
  assert.equal(getLiveIndustryCount(industries), 1);
  assert.equal(getUpcomingIndustries(industries).length, 1);
  assert.equal(extractRequirementSkillLabel({ skill: { name: 'React' } }), 'React');
  assert.equal(extractRequirementSkillKey({ skill: { skillId: 'react-1' } }), 'react-1');
});

test('computeRoleSkillBreakdown places matched skills FIRST before missing skills', () => {
  const skills = [
    { skillId: 'k8s', name: 'Kubernetes', requirementType: 'core', priority: 1 },
    { skillId: 'terraform', name: 'Terraform', requirementType: 'core', priority: 2 },
    { skillId: 'aws', name: 'AWS', requirementType: 'core', priority: 3 },
    { skillId: 'react', name: 'React', requirementType: 'important', priority: 4 },
    { skillId: 'ts', name: 'TypeScript', requirementType: 'optional', priority: 5 },
  ];
  const userSet = new Set(['react', 'typescript']);
  const breakdown = computeRoleSkillBreakdown(skills, userSet);

  assert.equal(breakdown.matchedCount, 2);
  assert.equal(breakdown.totalCount, 5);
  assert.equal(breakdown.gapsLeft, 3);
  // First 2 items MUST be the matched skills so they never hide in "+more"
  assert.equal(breakdown.skills[0].matched, true);
  assert.equal(breakdown.skills[1].matched, true);
  assert.equal(breakdown.skills[2].matched, false);
  // Weighted score: (2 + 1) / (3 + 3 + 3 + 2 + 1) = 3 / 12 = 25% vs raw 40%
  assert.equal(breakdown.weightedMatchPercent, 25);
  assert.equal(breakdown.rawMatchPercent, 40);
});

test('getMatchScoreTone styles 0% in neutral muted tone (never red)', () => {
  assert.equal(getMatchScoreTone(0).tier, 'neutral');
  assert.equal(getMatchScoreTone(22).tier, 'amber');
  assert.equal(getMatchScoreTone(52).tier, 'mid');
  assert.equal(getMatchScoreTone(82).tier, 'high');
});

test('buildMarketplaceRoles includes Junior tracks and pins Active Target role first', () => {
  const serverRoles = [
    {
      roleId: 'backend-engineer',
      title: 'Backend Engineer',
      summary: 'APIs and databases',
      industries: [{ industryId: 'software-engineering', name: 'Software Engineering' }],
    },
    {
      roleId: 'full-stack-developer',
      title: 'Full-Stack Developer',
      summary: 'End-to-end web apps',
      industries: [{ industryId: 'software-engineering', name: 'Software Engineering' }],
    },
  ];
  const userSet = new Set(['react', 'node.js', 'typescript']);
  const enriched = buildMarketplaceRoles({
    serverRoles,
    userSkillSet: userSet,
    activeRoleId: 'backend-engineer',
  });

  const juniorRoles = enriched.filter((r) => r.seniority === 'junior');
  assert.ok(juniorRoles.length >= 2, 'Should include at least 2 Entry/Junior tracks');

  const sorted = sortAndFilterMarketplaceRoles(enriched, { sortBy: 'best_match', seniority: 'all' });
  assert.equal(sorted[0].roleId, 'backend-engineer', 'Active Target role must stay pinned first');

  const juniorOnly = sortAndFilterMarketplaceRoles(enriched, { seniority: 'junior', sortBy: 'best_match' });
  assert.ok(juniorOnly.length >= 2);
  assert.ok(juniorOnly.every((r) => r.seniority === 'junior'));
});
