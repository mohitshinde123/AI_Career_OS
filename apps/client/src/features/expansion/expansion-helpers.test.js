import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ALL_USER_ROLES,
  AUDIT_ACTION_LABELS,
  EMPLOYER_VERIFICATION_META,
  getAvailableWorkspaces,
  hasRequiredRole,
  INTERVIEW_SCHEDULE_META,
  JOB_APPROVAL_META,
  sanitizeCohortInviteCode,
  SHORTLIST_STAGE_META,
  validateCohortInviteCode,
} from './expansion-helpers.js';

test('sanitizeCohortInviteCode normalizes uppercase, strips invalid characters, and caps length', () => {
  assert.equal(sanitizeCohortInviteCode('iitb--2026!@#'), 'IITB-2026');
  assert.equal(sanitizeCohortInviteCode('  nit surathkal 2026  '), 'NITSURATHKAL2026');
  assert.equal(sanitizeCohortInviteCode('A'.repeat(40)).length, 24);
});

test('validateCohortInviteCode accepts empty or valid 4-24 char codes and rejects malformed ones', () => {
  assert.equal(validateCohortInviteCode('').valid, true);
  assert.equal(validateCohortInviteCode('IITB-2026').valid, true);
  assert.equal(validateCohortInviteCode('AB').valid, false);
  assert.equal(validateCohortInviteCode('-BADCODE-').valid, false);
});

test('getAvailableWorkspaces strictly gates enterprise portals by User.roles', () => {
  // Plain candidate gets ZERO enterprise portal links
  assert.deepEqual(getAvailableWorkspaces(['candidate']), []);
  assert.deepEqual(getAvailableWorkspaces(undefined), []);

  // TPO admin gets Campus TPO only
  assert.deepEqual(
    getAvailableWorkspaces(['candidate', 'tpo_admin']).map((w) => w.to),
    ['/campus'],
  );

  // Employer recruiter gets Employer Portal only
  assert.deepEqual(
    getAvailableWorkspaces(['employer_recruiter']).map((w) => w.to),
    ['/employer'],
  );

  // Platform admin gets all 3 enterprise portals
  assert.deepEqual(
    getAvailableWorkspaces(['platform_admin']).map((w) => w.to),
    ['/campus', '/employer', '/admin'],
  );
});

test('hasRequiredRole and Phase 12 status metadata maps are complete', () => {
  assert.equal(hasRequiredRole(['candidate'], ['platform_admin']), false);
  assert.equal(hasRequiredRole(['candidate', 'employer_admin'], ['employer_admin', 'platform_admin']), true);

  assert.equal(ALL_USER_ROLES.length, 5);
  assert.ok(EMPLOYER_VERIFICATION_META.verified);
  assert.ok(EMPLOYER_VERIFICATION_META.pending);
  assert.ok(JOB_APPROVAL_META.pending_review);
  assert.ok(JOB_APPROVAL_META.published);
  assert.ok(SHORTLIST_STAGE_META.shortlisted);
  assert.ok(INTERVIEW_SCHEDULE_META.confirmed);
  assert.ok(AUDIT_ACTION_LABELS.dpdp_account_purged);
});
