import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildRoadmapAnalyticsSnapshot,
  buildSixWeekActivityHistory,
} from '../src/modules/roadmaps/roadmap-analytics.service.js';

test('six-week activity history contains six calendar weeks', () => {
  const now = new Date('2026-10-31T12:00:00.000Z');

  const history = buildSixWeekActivityHistory([], now);

  assert.equal(history.length, 6);
  assert.equal(history[0].weekStart, '2026-09-21');
  assert.equal(history[5].weekStart, '2026-10-26');

  for (const week of history) {
    assert.equal(week.totalEvents, 0);
    assert.equal(week.completedCount, 0);
  }
});

test('activity events are grouped into the correct UTC week', () => {
  const now = new Date('2026-10-31T12:00:00.000Z');

  const history = buildSixWeekActivityHistory([
    {
      eventType: 'node_started',
      occurredAt: new Date('2026-10-27T10:00:00.000Z'),
    },
    {
      eventType: 'evidence_submitted',
      occurredAt: new Date('2026-10-28T10:00:00.000Z'),
    },
    {
      eventType: 'node_completed',
      occurredAt: new Date('2026-10-29T10:00:00.000Z'),
    },
  ], now);

  const currentWeek = history[5];

  assert.equal(currentWeek.weekStart, '2026-10-26');
  assert.equal(currentWeek.startedCount, 1);
  assert.equal(currentWeek.evidenceSubmittedCount, 1);
  assert.equal(currentWeek.completedCount, 1);
  assert.equal(currentWeek.totalEvents, 3);
});

test('roadmap analytics calculates completion and selects an eligible next action', () => {
  const nodes = [
    {
      nodeId: 'NODE_A',
      nodeType: 'skill',
      title: 'JavaScript foundations',
      description: 'JavaScript fundamentals.',
      availability: 'available',
      skillId: 'javascript',
    },
    {
      nodeId: 'NODE_B',
      nodeType: 'technology',
      title: 'Node.js runtime',
      description: 'Server-side JavaScript runtime.',
      availability: 'available',
      skillId: 'node-js',
    },
    {
      nodeId: 'NODE_PROJECT',
      nodeType: 'project',
      title: 'MERN capstone',
      description: 'Build a full-stack project.',
      availability: 'available',
      skillId: null,
    },
    {
      nodeId: 'NODE_INTERVIEW',
      nodeType: 'interview_readiness',
      title: 'Interview readiness',
      description: 'Prepare to explain your work.',
      availability: 'available',
      skillId: null,
    },
  ];

  const edges = [
    {
      sourceNodeId: 'NODE_A',
      targetNodeId: 'NODE_B',
      edgeType: 'required_prerequisite',
      prerequisiteState: 'completed',
    },
    {
      sourceNodeId: 'NODE_B',
      targetNodeId: 'NODE_PROJECT',
      edgeType: 'sequence',
    },
  ];

  const progressRows = [
    { nodeId: 'NODE_A', state: 'completed', evidenceIds: ['evidence-a'] },
    { nodeId: 'NODE_B', state: 'unlocked', evidenceIds: [] },
    { nodeId: 'NODE_PROJECT', state: 'locked', evidenceIds: [] },
    { nodeId: 'NODE_INTERVIEW', state: 'locked', evidenceIds: [] },
  ];

  const skills = [
    {
      skillId: 'javascript',
      name: 'JavaScript',
      category: 'programming',
    },
    {
      skillId: 'node-js',
      name: 'Node.js',
      category: 'backend',
    },
  ];

  const analytics = buildRoadmapAnalyticsSnapshot({
    nodes,
    edges,
    progressRows,
    skills,
    events: [],
    now: new Date('2026-10-31T12:00:00.000Z'),
  });

  assert.equal(analytics.completionPercentage, 25);

  assert.equal(
    analytics.nextRecommendedAction.nodeId,
    'NODE_B',
  );

  assert.equal(
    analytics.nextRecommendedAction.action,
    'start',
  );

  assert.equal(analytics.skills.total, 2);
  assert.equal(analytics.skills.completed, 1);
  assert.equal(analytics.skills.available, 1);

  assert.equal(analytics.projects.total, 1);
  assert.equal(analytics.projects.completed, 0);
  assert.equal(analytics.projects.items[0].isCapstone, true);
  assert.equal(analytics.projects.items[0].state, 'locked');

  assert.equal(analytics.milestones.total, 1);
  assert.equal(analytics.milestones.items[0].state, 'locked');
  assert.equal(analytics.activityHistory.length, 6);
});

test('in-progress activity is recommended before another unlocked activity', () => {
  const nodes = [
    {
      nodeId: 'NODE_A',
      nodeType: 'skill',
      title: 'Current activity',
      availability: 'available',
    },
    {
      nodeId: 'NODE_B',
      nodeType: 'skill',
      title: 'Next activity',
      availability: 'available',
    },
  ];

  const analytics = buildRoadmapAnalyticsSnapshot({
    nodes,
    edges: [],
    progressRows: [
      { nodeId: 'NODE_A', state: 'in_progress', evidenceIds: [] },
      { nodeId: 'NODE_B', state: 'unlocked', evidenceIds: [] },
    ],
    skills: [],
    events: [],
  });

  assert.equal(
    analytics.nextRecommendedAction.nodeId,
    'NODE_A',
  );

  assert.equal(
    analytics.nextRecommendedAction.action,
    'continue',
  );
});

test('analytics does not invent skill catalogue entries for unknown skill references', () => {
  const nodes = [
    {
      nodeId: 'NODE_A',
      nodeType: 'skill',
      title: 'Unknown skill node',
      availability: 'available',
      skillId: 'missing-skill',
    },
  ];

  const analytics = buildRoadmapAnalyticsSnapshot({
    nodes,
    edges: [],
    progressRows: [
      { nodeId: 'NODE_A', state: 'unlocked', evidenceIds: [] },
    ],
    skills: [],
    events: [],
  });

  assert.equal(analytics.skills.total, 0);
  assert.deepEqual(analytics.skills.items, []);
});

test('analytics respects a server-locked stage node even when node prerequisites are clear', () => {
  const nodes = [
    {
      nodeId: 'NODE_STAGE_ONE',
      nodeType: 'skill',
      title: 'Stage one activity',
      availability: 'available',
    },
    {
      nodeId: 'NODE_STAGE_TWO',
      nodeType: 'skill',
      title: 'Stage two activity',
      availability: 'available',
    },
  ];

  const analytics = buildRoadmapAnalyticsSnapshot({
    nodes,
    edges: [],
    progressRows: [
      { nodeId: 'NODE_STAGE_ONE', state: 'completed', evidenceIds: [] },
      {
        nodeId: 'NODE_STAGE_TWO',
        state: 'locked',
        stageUnlocked: false,
        evidenceIds: [],
      },
    ],
    skills: [],
    events: [],
  });

  assert.equal(analytics.completionPercentage, 50);
  assert.equal(analytics.nextRecommendedAction, null);
});
