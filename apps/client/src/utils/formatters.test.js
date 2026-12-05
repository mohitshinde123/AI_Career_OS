import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ARTIFACT_TYPE_META,
  PROFILE_ENUM_LABELS,
  formatArtifactType,
  formatEnumLabel,
  formatProfileEnum,
  formatRelativeTime,
  formatYears,
  getSemanticScoreTone,
  pluralize,
} from './formatters.js';
import {
  WORKSPACE_NAV_GROUPS,
  normalizePortalWorkspaces,
  resolveWorkspacePageTitle,
  shouldShowLogProofCta,
} from '../layouts/navigation-config.js';
import { resolveStatusBadgeMeta } from '../components/ui/status-badge-meta.js';

test('resolveStatusBadgeMeta enforces strict Title Case for every canonical status without raw enum leaks', () => {
  assert.equal(resolveStatusBadgeMeta('verified').label, 'Verified');
  assert.equal(resolveStatusBadgeMeta('active').label, 'Active');
  assert.equal(resolveStatusBadgeMeta('completed').label, 'Completed');
  assert.equal(resolveStatusBadgeMeta('upcoming').label, 'Upcoming');
  assert.equal(resolveStatusBadgeMeta('in_review').label, 'In Review');
  assert.equal(resolveStatusBadgeMeta('draft').label, 'Draft');
  assert.equal(resolveStatusBadgeMeta('recruiter_ready').label, 'Recruiter-Ready');
  assert.equal(resolveStatusBadgeMeta('public').label, 'Public');
  assert.match(resolveStatusBadgeMeta('verified').classes, /text-\[var\(--success\)\]/);
  assert.match(resolveStatusBadgeMeta('recruiter_ready').classes, /border-\[var\(--color-soft-green\)\]/);
  assert.equal(resolveStatusBadgeMeta('github_repo').label, 'GitHub Repository'.includes('Repo') ? 'GitHub Repo' : 'GitHub Repo');
});

test('ARTIFACT_TYPE_META and formatArtifactType map known slugs and Title Case unknown snake_case keys', () => {
  assert.equal(ARTIFACT_TYPE_META.github_repo.label, 'GitHub Repository');
  assert.deepEqual(formatArtifactType('github_repo'), {
    label: 'GitHub Repository',
    iconName: 'Github',
  });
  assert.deepEqual(formatArtifactType('live_demo'), {
    label: 'Live Deployment',
    iconName: 'Globe',
  });
  assert.deepEqual(formatArtifactType('architecture_doc'), {
    label: 'Architecture Doc',
    iconName: 'FileText',
  });
  assert.deepEqual(formatArtifactType('case_study'), {
    label: 'Technical Case Study',
    iconName: 'BookOpen',
  });
  assert.deepEqual(formatArtifactType('custom_system_spec'), {
    label: 'Custom System Spec',
    iconName: 'FileCode2',
  });
});

test('PROFILE_ENUM_LABELS and formatProfileEnum format all profile & interview enums cleanly without raw slugs', () => {
  assert.equal(PROFILE_ENUM_LABELS.experienceLevel.entry, 'Entry (0–2 yrs)');
  assert.equal(PROFILE_ENUM_LABELS.experienceLevel.mid, 'Mid-Level (2–4 yrs)');
  assert.equal(PROFILE_ENUM_LABELS.experienceLevel.senior, 'Senior (4–6 yrs)');
  assert.equal(PROFILE_ENUM_LABELS.experienceLevel.staff, 'Staff+ (7+ yrs)');

  assert.equal(PROFILE_ENUM_LABELS.workMode.remote, 'Remote');
  assert.equal(PROFILE_ENUM_LABELS.workMode.hybrid, 'Hybrid');
  assert.equal(PROFILE_ENUM_LABELS.workMode.onsite, 'On-site');

  assert.equal(PROFILE_ENUM_LABELS.availability.open, 'Open to Work');
  assert.equal(PROFILE_ENUM_LABELS.availability.passive, 'Passively Looking');
  assert.equal(PROFILE_ENUM_LABELS.availability.not_looking, 'Not Looking');

  assert.equal(PROFILE_ENUM_LABELS.interviewType.behavioral, 'Behavioral (STAR)');
  assert.equal(PROFILE_ENUM_LABELS.interviewType.technical, 'Technical & System Design');
  assert.equal(PROFILE_ENUM_LABELS.interviewType.project, 'Project Deep-Dive');

  assert.equal(formatProfileEnum('experienceLevel', 'senior'), 'Senior (4–6 yrs)');
  assert.equal(formatProfileEnum('workMode', 'on-site'), 'On-site');
  assert.equal(formatProfileEnum('availability', 'open'), 'Open to Work');
  assert.equal(formatProfileEnum('interviewType', 'behavioral'), 'Behavioral (STAR)');
  assert.equal(formatProfileEnum('interviewType', 'project_deep_dive'), 'Project Deep-Dive');
  assert.equal(formatEnumLabel('full-stack'), 'Full-Stack');
  assert.equal(formatEnumLabel('recruiter_ready'), 'Recruiter-Ready');
});

test('pluralize, formatYears, formatRelativeTime, and getSemanticScoreTone enforce clean human metrics', () => {
  assert.equal(pluralize(1, 'Project Audited', 'Projects Audited'), '1 Project Audited');
  assert.equal(pluralize(3, 'Project Audited', 'Projects Audited'), '3 Projects Audited');
  assert.equal(pluralize(0, 'Project Audited', 'Projects Audited'), '0 Projects Audited');

  assert.equal(formatYears(1), '1 yr');
  assert.equal(formatYears(0), '0 yrs');
  assert.equal(formatYears(4), '4 yrs');
  assert.equal(formatYears(2.5), '2.5 yrs');

  const now = Date.parse('2026-12-05T12:00:00.000Z');
  assert.equal(formatRelativeTime('2026-12-05T11:59:40.000Z', now), 'just now');
  assert.equal(formatRelativeTime('2026-12-05T11:55:00.000Z', now), '5m ago');
  assert.equal(formatRelativeTime('2026-12-05T09:00:00.000Z', now), '3h ago');
  assert.equal(formatRelativeTime('2026-12-03T12:00:00.000Z', now), '2d ago');
  assert.equal(formatRelativeTime('2026-12-03T12:00:00.000Z', { now, prefix: 'Posted' }), 'Posted 2d ago');

  assert.equal(getSemanticScoreTone(32).tone, 'rose');
  assert.match(getSemanticScoreTone(32).textClass, /text-\[var\(--danger\)\]/);
  assert.equal(getSemanticScoreTone(50).tone, 'amber');
  assert.match(getSemanticScoreTone(68).textClass, /text-\[var\(--warning\)\]/);
  assert.equal(getSemanticScoreTone(75).tone, 'emerald');
  assert.match(getSemanticScoreTone(92).textClass, /text-\[var\(--success\)\]/);
  assert.equal(getSemanticScoreTone(0, { zeroAsNeutral: true }).tone, 'neutral');
  assert.match(getSemanticScoreTone(0, { zeroAsNeutral: true }).textClass, /text-\[var\(--text-muted\)\]/);
});

test('workspace navigation defines 3 grouped candidate sections and moves B2B/admin portals out of candidate nav', () => {
  assert.deepEqual(
    WORKSPACE_NAV_GROUPS.map((g) => g.label),
    ['Core', 'Practice & Prep', 'Showcase & Jobs'],
  );

  const allLabels = WORKSPACE_NAV_GROUPS.flatMap((g) => g.items.map((i) => i.label));
  assert.deepEqual(allLabels, [
    'Dashboard',
    'Career Roadmap',
    'Skill Gap',
    'Evidence Ledger',
    'Assessments',
    'Interview Studio',
    'Career Coach',
    'Resume Studio',
    'Role Marketplace',
    'Verified Jobs',
    'Company Directory',
    'Outcomes',
    'Proof Dossier',
  ]);
  assert.equal(allLabels.includes('Job Market'), false);
  assert.equal(allLabels.includes('Employer Portal'), false);
  assert.equal(allLabels.includes('Campus Portal'), false);
  assert.equal(allLabels.includes('Admin Ops'), false);

  const normalizedPortals = normalizePortalWorkspaces([
    { to: '/employer', label: 'Employer Portal', icon: 'employer' },
    { to: '/campus', label: 'Campus TPO', icon: 'campus' },
    { to: '/admin', label: 'Platform Admin', icon: 'admin' },
  ]);
  assert.deepEqual(
    normalizedPortals.map((p) => p.label),
    ['Employer Portal', 'Campus Portal', 'Admin Ops'],
  );
});

test('TopBar page titles and Log Proof visibility eliminate duplicate primary CTAs and honor Focus Mode', () => {
  assert.equal(resolveWorkspacePageTitle('/roadmap'), 'Career Roadmap');
  assert.equal(resolveWorkspacePageTitle('/interviews'), 'Interview Studio');
  assert.equal(resolveWorkspacePageTitle('/interviews/abc123'), 'Interview Studio');
  assert.equal(resolveWorkspacePageTitle('/roles'), 'Role Marketplace');
  assert.equal(resolveWorkspacePageTitle('/companies'), 'Company Directory');
  assert.equal(resolveWorkspacePageTitle('/dashboard', '#skill-gap-engine-heading'), 'Skill Gap');

  assert.equal(shouldShowLogProofCta({ pathname: '/dashboard' }), true);
  assert.equal(shouldShowLogProofCta({ pathname: '/roadmap' }), true);
  assert.equal(shouldShowLogProofCta({ pathname: '/evidence' }), false);
  assert.equal(shouldShowLogProofCta({ pathname: '/assessments' }), true);
  assert.equal(shouldShowLogProofCta({ pathname: '/assessments', focusMode: 'assessment' }), false);
  assert.equal(shouldShowLogProofCta({ pathname: '/assessments', search: '?attempt=123' }), false);
  assert.equal(shouldShowLogProofCta({ pathname: '/interviews' }), true);
  assert.equal(shouldShowLogProofCta({ pathname: '/interviews/session-42' }), false);
  assert.equal(shouldShowLogProofCta({ pathname: '/interviews', focusMode: 'interview' }), false);
});
