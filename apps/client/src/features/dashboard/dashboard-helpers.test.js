import test from 'node:test';
import assert from 'node:assert/strict';

import {
  deriveDashboardKpis,
  deriveDossierCardState,
  deriveNextActionRoiPills,
  selectCompactRoadmapPhases,
  selectEvidencePreview,
  selectTopSkillGaps,
} from './dashboard-helpers.js';

test('deriveDashboardKpis returns 4 consistent metrics with task-weighted roadmap progress, target denominators, and primary emphasis on Career Readiness', () => {
  const kpis = deriveDashboardKpis({
    viewModel: {
      controlStrip: {
        whereYouAre: {
          score: 24,
          completionPercent: 0,
          completedActivities: 4,
          totalActivities: 15,
          evidencedSkillCount: 3,
          totalSkillCount: 12,
        },
        currentGoal: {
          activeStageNumber: 2,
          totalStages: 6,
          activeStageTitle: 'Core Systems',
        },
        missingProof: {
          remainingSkillCount: 9,
        },
      },
      stagesPipeline: [
        { id: '1', completedCount: 4, totalCount: 5 },
        { id: '2', completedCount: 0, totalCount: 10 },
      ],
    },
    evidenceState: {
      recentItems: [
        { id: '1', verification: { status: 'verified', score: 88 } },
      ],
    },
  });

  assert.equal(kpis.careerReadiness.isPrimary, true);
  assert.equal(kpis.careerReadiness.value, '24%');
  assert.equal(kpis.careerReadiness.denominator, 'Target: 80%');

  assert.equal(kpis.roadmapProgress.value, '27%');
  assert.equal(kpis.roadmapProgress.denominator, '4 / 15 tasks');

  assert.equal(kpis.verifiedProofs.value, '1');
  assert.equal(kpis.verifiedProofs.denominator, '/ 5');
  assert.equal(kpis.verifiedProofs.subtext, 'Target: 5 artifacts for full dossier');

  assert.equal(kpis.skillCoverage.value, '3');
  assert.equal(kpis.skillCoverage.denominator, '/ 12');
  assert.equal(kpis.skillCoverage.subtext, 'Core role skills validated');
});

test('deriveNextActionRoiPills returns impact, effort, and demand metadata pills', () => {
  const pills = deriveNextActionRoiPills({
    hasRecommendation: true,
    impactLabel: '+12%',
    effortLabel: '~3 hrs',
    priorityRuleLabel: 'Critical Skill Gap',
  });

  assert.deepEqual(
    pills.map((p) => p.label),
    ['+12% Readiness', '~3 hrs', 'High Demand'],
  );
});

test('selectTopSkillGaps ranks highest-weight missing skills and attaches 1-click Build Proof / Take Check / Practice actions', () => {
  const gaps = selectTopSkillGaps({
    gaps: [
      { skillId: 's1', skillName: 'CSS Grid', requirementType: 'optional', status: 'missing', priorityScore: 10 },
      { skillId: 's2', skillName: 'PostgreSQL', requirementType: 'core', priority: 'critical', status: 'missing', priorityScore: 95 },
      { skillId: 's3', skillName: 'React State', requirementType: 'core', status: 'claimed_unverified', priorityScore: 70 },
    ],
  }, 4);

  assert.equal(gaps.length, 3);
  assert.equal(gaps[0].skillName, 'PostgreSQL');
  assert.deepEqual(
    gaps[0].actions.map((a) => a.label),
    ['Build Proof', 'Take Check', 'Practice'],
  );
  assert.equal(gaps[1].badgeLabel, 'Needs Proof');
});

test('selectEvidencePreview shows dashed ghost slot when fewer than 3 proofs exist and hides it at 3+', () => {
  const withTwo = selectEvidencePreview({
    recentItems: [
      { id: 'a', title: 'Auth API', evidenceType: 'github_repo', verification: { score: 88, status: 'verified' } },
      { id: 'b', title: 'Billing UI', evidenceType: 'live_demo', verification: { score: 91, status: 'verified' } },
    ],
  });
  assert.equal(withTwo.items.length, 2);
  assert.equal(withTwo.showGhostSlot, true);
  assert.equal(withTwo.items[0].score, 88);

  const withThree = selectEvidencePreview({
    recentItems: [
      { id: 'a', title: 'A', verification: { score: 80 } },
      { id: 'b', title: 'B', verification: { score: 85 } },
      { id: 'c', title: 'C', verification: { score: 90 } },
    ],
  });
  assert.equal(withThree.showGhostSlot, false);
});

test('selectCompactRoadmapPhases limits Active Roadmap summary to 5 compact phases', () => {
  const phases = selectCompactRoadmapPhases([
    { id: '1', stageNumber: 1, title: 'Foundations', percent: 100, completedCount: 4, totalCount: 4, status: 'completed' },
    { id: '2', stageNumber: 2, title: 'Frontend', percent: 50, completedCount: 2, totalCount: 4, status: 'active' },
    { id: '3', stageNumber: 3, title: 'Backend', percent: 0, completedCount: 0, totalCount: 4, status: 'locked' },
    { id: '4', stageNumber: 4, title: 'Systems', percent: 0, completedCount: 0, totalCount: 4, status: 'locked' },
    { id: '5', stageNumber: 5, title: 'Proof', percent: 0, completedCount: 0, totalCount: 4, status: 'locked' },
    { id: '6', stageNumber: 6, title: 'Hiring', percent: 0, completedCount: 0, totalCount: 4, status: 'locked' },
  ]);

  assert.equal(phases.length, 5);
  assert.equal(phases[0].badgeStatus, 'completed');
  assert.equal(phases[1].badgeStatus, 'active');
  assert.equal(phases[2].badgeStatus, 'upcoming');
});

test('deriveDossierCardState gates Recruiter-Ready strictly at readiness >= 80% and never claims ready to share below 80%', () => {
  const draftState = deriveDossierCardState({
    readinessScore: 24,
    verifiedProofCount: 1,
    dossierInbox: { isPublished: true, handle: 'rohan' },
    origin: 'https://talentbridge.app',
  });
  assert.equal(draftState.isRecruiterReady, false);
  assert.equal(draftState.status, 'draft');
  assert.equal(draftState.statusLabel, 'Draft');
  assert.equal(draftState.ctaLabel, 'Preview Draft Dossier');
  assert.match(draftState.coachingCopy, /unlock Recruiter-Ready status/);
  assert.equal(/ready to share with recruiters/i.test(draftState.coachingCopy), false);
  assert.equal(draftState.shareUrl, 'https://talentbridge.app/p/rohan');

  const readyState = deriveDossierCardState({
    readinessScore: 84,
    verifiedProofCount: 4,
    dossierInbox: { isPublished: true, handle: 'rohan' },
    origin: 'https://talentbridge.app',
  });
  assert.equal(readyState.isRecruiterReady, true);
  assert.equal(readyState.status, 'recruiter_ready');
  assert.equal(readyState.statusLabel, 'Recruiter-Ready');
  assert.equal(readyState.shareUrl, 'https://talentbridge.app/p/rohan');
});
