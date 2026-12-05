import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeProfileCompleteness,
  deriveControlCenterState,
  selectDashboardViewModel,
} from './career-state-selectors.js';

test('computeProfileCompleteness returns 0% and all 9 missing fields for empty profile', () => {
  const result = computeProfileCompleteness({});
  assert.equal(result.percentage, 0);
  assert.equal(result.completedCount, 0);
  assert.equal(result.totalCount, 9);
  assert.equal(result.missingFields.length, 9);
});

test('computeProfileCompleteness computes exact percentage, completedCount, totalCount for partial profile', () => {
  const result = computeProfileCompleteness({
    preferredName: 'Alex',
    currentStatus: 'employed',
    highestEducation: 'bachelor',
    experienceLevel: '1_to_3_years',
    mainGoal: 'senior_growth',
    selectedRoleId: 'full-stack-developer',
  });

  assert.equal(result.completedCount, 6);
  assert.equal(result.totalCount, 9);
  assert.equal(result.percentage, 67);
  assert.deepEqual(result.missingFields, [
    'Target timeline',
    'Weekly availability',
    'Existing strengths',
  ]);
});

test('computeProfileCompleteness returns 100% when all 9 fields including weeklyAvailabilityHours=0 are filled', () => {
  const result = computeProfileCompleteness({
    preferredName: 'Jordan',
    currentStatus: 'student',
    highestEducation: 'bachelor',
    experienceLevel: 'none',
    mainGoal: 'career_direction',
    targetRole: 'Full Stack Developer',
    targetTimeline: '6 months',
    weeklyAvailabilityHours: 10,
    strengths: ['JavaScript'],
  });

  assert.equal(result.percentage, 100);
  assert.equal(result.completedCount, 9);
  assert.equal(result.totalCount, 9);
  assert.deepEqual(result.missingFields, []);
});

test('deriveControlCenterState separates canonical goal from free-text preferredFocus when no goal is active', () => {
  const state = deriveControlCenterState({
    account: {
      profile: {
        preferredName: 'Sam',
        targetRole: 'Platform Engineer',
        mainGoal: 'senior_growth',
      },
    },
    roadmapState: { status: 'no_active_goal' },
    resumes: [],
    skillGapState: null,
    nextBestActionState: null,
  });

  assert.equal(state.currentGoal.hasCanonicalGoal, false);
  assert.equal(state.currentGoal.roleTitle, 'No role track active');
  assert.equal(state.currentGoal.preferredFocus, 'Platform Engineer');
});

test('deriveControlCenterState sets hasCanonicalGoal=true and uses canonical role title when active', () => {
  const state = deriveControlCenterState({
    account: {
      profile: {
        preferredName: 'Sam',
        targetRole: 'Platform Engineer',
      },
    },
    roadmapState: {
      status: 'ready',
      role: { roleId: 'full-stack-developer', title: 'Full Stack Developer' },
      roadmap: {
        progress: {
          completionPercentage: 25,
          completedNodeCount: 2,
          totalNodeCount: 8,
          inProgressNodeCount: 1,
          availableNodeCount: 2,
        },
      },
    },
    skillGapState: {
      status: 'ready',
      role: { roleId: 'full-stack-developer', title: 'Full Stack Developer' },
      summary: {
        readinessScore: 30,
        claimedCoverageScore: 50,
        totalRequiredSkills: 10,
        evidencedCount: 3,
        claimedUnverifiedCount: 2,
        missingCount: 5,
        inProgressCount: 1,
        totalGapCount: 7,
        unblockedGapCount: 3,
      },
      gaps: [],
    },
  });

  assert.equal(state.currentGoal.hasCanonicalGoal, true);
  assert.equal(state.currentGoal.roleTitle, 'Full Stack Developer');
  assert.equal(state.whereYouAre.readinessScore, 30);
  assert.equal(state.whereYouAre.claimedCoverageScore, 50);
  assert.equal(state.whatIsMissing.evidencedSkillCount, 3);
  assert.equal(state.whatIsMissing.claimedUnverifiedCount, 2);
});

test('selectDashboardViewModel builds deterministic 6-stage pipeline, velocity, skill comparison, and inbox', () => {
  const vm = selectDashboardViewModel({
    account: {
      profile: {
        preferredName: 'Aarav',
        mainGoal: 'first_job',
        targetTimeline: '3 months',
        weeklyAvailabilityHours: 14,
      },
    },
    roadmapState: {
      status: 'ready',
      role: { roleId: 'full-stack-developer', title: 'Full Stack Developer' },
      roadmap: {
        stages: [
          { stageId: 's1', title: 'Web Foundations', nodeIds: ['n1', 'n2'] },
          { stageId: 's2', title: 'Frontend Systems', nodeIds: ['n3', 'n4'] },
          { stageId: 's3', title: 'Backend APIs', nodeIds: ['n5'] },
          { stageId: 's4', title: 'Data & Persistence', nodeIds: ['n6'] },
          { stageId: 's5', title: 'Production Proof', nodeIds: ['n7'] },
          { stageId: 's6', title: 'Hiring Readiness', nodeIds: ['n8'] },
        ],
        progress: {
          completionPercentage: 38,
          completedNodeCount: 3,
          totalNodeCount: 8,
          inProgressNodeCount: 1,
          availableNodeCount: 1,
          analytics: {
            activityHistory: [
              { weekStart: '2026-10-26', label: 'Oct 26', totalEvents: 1, startedCount: 1, evidenceSubmittedCount: 0, completedCount: 0 },
              { weekStart: '2026-11-02', label: 'Nov 2', totalEvents: 3, startedCount: 1, evidenceSubmittedCount: 1, completedCount: 1 },
              { weekStart: '2026-11-09', label: 'Nov 9', totalEvents: 2, startedCount: 0, evidenceSubmittedCount: 1, completedCount: 1 },
              { weekStart: '2026-11-16', label: 'Nov 16', totalEvents: 4, startedCount: 1, evidenceSubmittedCount: 2, completedCount: 1 },
              { weekStart: '2026-11-23', label: 'Nov 23', totalEvents: 0, startedCount: 0, evidenceSubmittedCount: 0, completedCount: 0 },
              { weekStart: '2026-11-30', label: 'Nov 30', totalEvents: 5, startedCount: 2, evidenceSubmittedCount: 1, completedCount: 2 },
            ],
          },
        },
      },
      graph: {
        nodes: [
          { nodeId: 'n1', state: 'completed' },
          { nodeId: 'n2', state: 'verified' },
          { nodeId: 'n3', state: 'completed' },
          { nodeId: 'n4', state: 'in_progress' },
          { nodeId: 'n5', state: 'locked' },
          { nodeId: 'n6', state: 'locked' },
          { nodeId: 'n7', state: 'locked' },
          { nodeId: 'n8', state: 'locked' },
        ],
      },
    },
    resumes: [{ id: 'res-1', title: 'Full Stack Resume', status: 'active' }],
    skillGapState: {
      status: 'ready',
      role: { roleId: 'full-stack-developer', title: 'Full Stack Developer' },
      summary: {
        readinessScore: 42,
        verifiedReadinessScore: 25,
        claimedCoverageScore: 75,
        totalRequiredSkills: 4,
        evidencedCount: 2,
        claimedUnverifiedCount: 1,
        missingCount: 1,
        inProgressCount: 0,
        totalGapCount: 2,
        unblockedGapCount: 1,
      },
      evidencedSkills: [
        { skillId: 'sk1', skillName: 'React', requirementType: 'core', isAlsoClaimed: true, evidenceStatus: 'verified' },
        { skillId: 'sk2', skillName: 'HTML & CSS', requirementType: 'core', isAlsoClaimed: true, evidenceStatus: 'completed' },
      ],
      gaps: [
        { skillId: 'sk3', skillName: 'REST API Design', requirementType: 'core', status: 'claimed_unverified', isClaimed: true },
        { skillId: 'sk4', skillName: 'Docker', requirementType: 'important', status: 'missing', isClaimed: false },
      ],
    },
    nextBestActionState: {
      status: 'ready',
      recommendationStatus: 'active',
      recommendation: {
        actionId: 'nba-1',
        actionType: 'roadmap_node',
        action: 'Complete REST API Design & Auth',
        reason: 'Unblocks Backend Capstone',
        priorityRuleLabel: 'Critical Skill Gap',
        readinessImpact: { label: '+14%', percentagePoints: 14 },
        estimatedEffort: { label: '3–4 hours' },
        dependency: { summary: 'All prerequisites satisfied' },
        cta: { label: 'Continue Node', to: '/roadmap?node=n4' },
      },
    },
    proofDossier: {
      status: 'published',
      handle: 'aarav-builds',
      repoReceipts: [{ repoUrl: 'https://github.com/aarav/api' }],
      founderInquiriesCount: 2,
      founderInquiries: [
        { id: 'i1', actionType: 'fast_track', founderName: 'Rohan', companyName: 'Acme Labs', roleTitle: 'Founding Eng', message: 'Let us chat.' },
        { id: 'i2', actionType: 'clarify', founderName: 'Meera', companyName: 'Northstar', roleTitle: 'Full Stack', message: 'Notice period?' },
      ],
    },
    verifiedApplications: [
      { id: 'app-1', jobTitle: 'Founding Full-Stack Engineer', employerName: 'Acme Labs', status: 'shortlisted' },
    ],
  });

  assert.equal(vm.controlStrip.whereYouAre.score, 42);
  assert.equal(vm.controlStrip.whereYouAre.verifiedReadinessScore, 25);
  assert.equal(vm.controlStrip.currentGoal.activeStageNumber, 2);
  assert.equal(vm.controlStrip.currentGoal.activeStageTitle, 'Frontend Systems');
  assert.equal(vm.controlStrip.missingProof.remainingSkillCount, 2);
  assert.equal(vm.controlStrip.nextBestAction.canDismiss, true);
  assert.equal(vm.velocity.weeks.totalEvents, 15);
  assert.equal(vm.velocity.stages.length, 6);
  assert.equal(vm.velocity.stages[0].value, 100);
  assert.equal(vm.velocity.stages[1].value, 50);
  assert.equal(vm.skillComparison.ready, true);
  assert.equal(vm.skillComparison.overallClaimedPercent, 75);
  assert.equal(vm.skillComparison.overallEvidencedPercent, 42);
  assert.equal(vm.skillComparison.groups[0].key, 'core');
  assert.equal(vm.skillComparison.groups[0].claimedPercent, 100);
  assert.equal(vm.skillComparison.groups[0].evidencedPercent, 67);
  assert.equal(vm.dossierInbox.isPublished, true);
  assert.equal(vm.dossierInbox.fastTrackCount, 1);
  assert.equal(vm.dossierInbox.clarifyCount, 1);
  assert.equal(vm.quickCards.verifiedJobs.applicationsCount, 1);
  assert.equal(vm.quickCards.verifiedJobs.shortlistedCount, 1);
  assert.equal(vm.coachStarterPrompts.length, 3);
});

test('selectDashboardViewModel handles empty new-user state safely without fabricating metrics', () => {
  const vm = selectDashboardViewModel({
    account: { profile: { preferredName: 'Priya' } },
    roadmapState: { status: 'no_active_goal' },
    resumes: [],
    skillGapState: null,
    nextBestActionState: null,
    proofDossier: null,
    verifiedApplications: [],
  });

  assert.equal(vm.controlStrip.whereYouAre.score, 0);
  assert.equal(vm.controlStrip.whereYouAre.ringMode, 'Setup');
  assert.equal(vm.primaryCta.to, '/career-selection');
  assert.equal(vm.velocity.weeks.hasActivity, false);
  assert.equal(vm.stagesPipeline.length, 6);
  assert.equal(vm.skillComparison.ready, false);
  assert.equal(vm.dossierInbox.isPublished, false);
  assert.equal(vm.dossierInbox.inquiriesCount, 0);
  assert.equal(vm.quickCards.verifiedJobs.applicationsCount, 0);
});

