import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveIndustryForRole,
  resolveInitialCareerSelection,
  matchPublishedRoleByTitleOrId,
} from './career-selection-helpers.js';

const ROLES = [
  {
    roleId: 'full-stack-developer',
    title: 'Full Stack Developer',
    industries: [{ industryId: 'technology', name: 'Technology' }],
  },
  {
    roleId: 'data-analyst',
    title: 'Data Analyst',
    industries: [
      { industryId: 'technology', name: 'Technology' },
      { industryId: 'finance', name: 'Finance' },
    ],
  },
];

test('resolveIndustryForRole auto-selects when role belongs to a single industry', () => {
  assert.equal(resolveIndustryForRole(ROLES[0]), 'technology');
  assert.equal(resolveIndustryForRole(ROLES[0], 'non-existent'), 'technology');
});

test('resolveIndustryForRole respects preferred industry on multi-industry roles and leaves empty otherwise', () => {
  assert.equal(resolveIndustryForRole(ROLES[1], 'finance'), 'finance');
  assert.equal(resolveIndustryForRole(ROLES[1], 'FINANCE'), 'finance');
  assert.equal(resolveIndustryForRole(ROLES[1], 'unknown'), '');
  assert.equal(resolveIndustryForRole(ROLES[1]), '');
});

test('resolveInitialCareerSelection honors valid marketplace URL handoff over active goal', () => {
  const result = resolveInitialCareerSelection({
    availableRoles: ROLES,
    activeGoal: { roleId: 'data-analyst', industryId: 'finance' },
    requestedRoleId: 'full-stack-developer',
  });

  assert.deepEqual(result, {
    roleId: 'full-stack-developer',
    industryId: 'technology',
    source: 'marketplace_handoff',
  });
});

test('resolveInitialCareerSelection ignores unknown URL roleId and falls back to active goal', () => {
  const result = resolveInitialCareerSelection({
    availableRoles: ROLES,
    activeGoal: { roleId: 'data-analyst', industryId: 'finance' },
    requestedRoleId: 'not-a-real-role',
  });

  assert.deepEqual(result, {
    roleId: 'data-analyst',
    industryId: 'finance',
    source: 'active_goal',
  });
});

test('resolveInitialCareerSelection returns empty state when no handoff and no active goal', () => {
  const result = resolveInitialCareerSelection({
    availableRoles: ROLES,
    activeGoal: null,
  });

  assert.deepEqual(result, {
    roleId: '',
    industryId: '',
    source: 'none',
  });
});

test('matchPublishedRoleByTitleOrId matches by roleId first, then case-insensitive title', () => {
  assert.equal(
    matchPublishedRoleByTitleOrId(ROLES, { selectedRoleId: 'full-stack-developer' })?.roleId,
    'full-stack-developer',
  );
  assert.equal(
    matchPublishedRoleByTitleOrId(ROLES, { targetRole: '  full stack developer ' })?.roleId,
    'full-stack-developer',
  );
  assert.equal(
    matchPublishedRoleByTitleOrId(ROLES, { targetRole: 'Custom Quantum Architect' }),
    null,
  );
});
