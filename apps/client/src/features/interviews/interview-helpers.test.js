import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DIFFICULTY_OPTIONS,
  INTERVIEW_STYLE_OPTIONS,
  SESSION_TYPE_OPTIONS,
  TURN_COUNT_OPTIONS,
  buildRecommendedInterviewDrills,
  computeSessionProgressRatio,
  countAnswerWords,
  formatDurationClock,
  getDifficultyLabel,
  getReadinessBandMeta,
  getSessionStatusMeta,
  getSessionTypeLabel,
  getTurnPhaseLabel,
} from './interview-helpers.js';

test('Phase 10 interview client helpers format labels, timers, word counts, and drills accurately', () => {
  assert.equal(SESSION_TYPE_OPTIONS.length, 3);
  assert.equal(DIFFICULTY_OPTIONS.length, 3);
  assert.equal(INTERVIEW_STYLE_OPTIONS.length, 2);
  assert.deepEqual(TURN_COUNT_OPTIONS, [3, 4, 5, 6]);

  assert.equal(getSessionTypeLabel('behavioral'), 'Behavioral (STAR)');
  assert.equal(getSessionTypeLabel('behavioral_system'), 'Behavioral (STAR)');
  assert.equal(getSessionTypeLabel('technical'), 'Technical & System Design');
  assert.equal(getSessionTypeLabel('project_defense'), 'Project Deep-Dive');

  assert.equal(getDifficultyLabel('foundational'), 'L3 Entry');
  assert.equal(getDifficultyLabel('intermediate'), 'L4 Mid');
  assert.equal(getDifficultyLabel('senior'), 'L5 Senior');

  assert.equal(getTurnPhaseLabel('core_question'), 'Core Prompt');
  assert.equal(getTurnPhaseLabel('tradeoff_followup'), 'Follow-up Probe');

  assert.equal(formatDurationClock(0), '00:00');
  assert.equal(formatDurationClock(65), '01:05');
  assert.equal(formatDurationClock(605), '10:05');
  assert.equal(formatDurationClock(-10), '00:00');

  assert.equal(countAnswerWords(''), 0);
  assert.equal(countAnswerWords('  First we isolate   the root cause  '), 6);

  assert.equal(computeSessionProgressRatio(0, 4), 0);
  assert.equal(computeSessionProgressRatio(2, 4), 0.5);
  assert.equal(computeSessionProgressRatio(6, 4), 1);

  assert.equal(getReadinessBandMeta('strong_signal').label, 'Strong Hire Signal');
  assert.equal(getReadinessBandMeta('needs_foundation').label, 'Insufficient Evidence');
  assert.equal(getSessionStatusMeta('completed', true, 84).label, 'Passed Rubric');
  assert.equal(getSessionStatusMeta('completed', false, 10).label, 'Insufficient Evidence');
  assert.equal(getSessionStatusMeta('in_progress').label, 'In Progress');

  const drills = buildRecommendedInterviewDrills({
    roleTitle: 'Full-Stack Developer',
    verifiedProjects: [{ id: 'p1', title: 'TalentBridge', detectedLanguages: ['JavaScript'] }],
    missingSkills: ['PostgreSQL Indexing'],
  });
  assert.equal(drills.length, 3);
  assert.equal(drills[2].targetEvidenceItemId, 'p1');
});
