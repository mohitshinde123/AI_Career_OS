import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCareerGuideSystemPrompt,
  OFF_TOPIC_REFUSAL_REPLY,
} from './careerGuidePrompt.js';
import {
  STARTER_PROMPTS,
  buildContextualChips,
  isOffTopicRefusal,
} from './careerGuideChips.js';

const VALID_APP_ROUTES = new Set([
  '/dashboard',
  '/profile',
  '/industries',
  '/roles',
  '/roadmap',
  '/evidence',
  '/proof/create',
  '/assessments',
  '/interviews',
  '/coach',
  '/outcomes',
  '/jobs',
  '/resumes',
]);

test('buildCareerGuideSystemPrompt embeds Indian English rules, career-only guardrails, and live context', () => {
  const prompt = buildCareerGuideSystemPrompt({
    userName: 'Aarav',
    currentStatus: 'student',
    experienceLevel: 'fresher',
    targetRole: 'Backend Engineer',
    readinessScore: 54,
    verifiedReadinessScore: 42,
    weeklyAvailabilityHours: 12,
    verifiedSkills: ['Node.js', 'SQL'],
    claimedSkills: ['Express', 'Docker'],
    topGaps: [
      { skillName: 'System Design', priority: 'critical', status: 'missing', impactPoints: 14 },
      { skillName: 'Redis Caching', priority: 'high', status: 'claimed_unverified', impactPoints: 9 },
    ],
    roadmap: {
      completedNodes: 3,
      totalNodes: 10,
      activeTasks: ['Build REST Auth Service'],
      nextUnlockedTasks: ['Add Rate Limiting & Caching'],
    },
    verifiedProofsCount: 2,
    totalProofsCount: 3,
    proofs: [{ title: 'Orders API', evidenceType: 'github_repo', tier: 'system_verified' }],
    recentInterviews: [{ overallScore: 68, readinessBand: 'developing', improvementAreas: ['DB indexing'] }],
    activeApplicationsCount: 4,
    totalApplicationsCount: 6,
    memories: [{ title: 'Goal', content: 'Targeting Bangalore product startups by July' }],
  });

  assert.match(prompt, /simple, clear, everyday Indian English/i);
  assert.match(prompt, /synergy/i);
  assert.match(prompt, /ONLY answer questions related to: careers/i);
  assert.match(prompt, /Aarav/);
  assert.match(prompt, /Backend Engineer/);
  assert.match(prompt, /54%/);
  assert.match(prompt, /System Design/);
  assert.match(prompt, /3\/10 roadmap milestones completed/);
  assert.match(prompt, /Orders API/);
  assert.match(prompt, /68\/100/);
  assert.match(prompt, /Bangalore product startups/);
});

test('buildCareerGuideSystemPrompt handles completely empty new-user context safely', () => {
  const prompt = buildCareerGuideSystemPrompt({});
  assert.match(prompt, /Target Role: Not set yet/);
  assert.match(prompt, /Overall Readiness Score: Not available yet/);
  assert.match(prompt, /Roadmap not started yet/);
  assert.match(prompt, /No active skill gaps recorded yet/);
});

test('buildContextualChips detects off-topic refusal and returns starter chips + roadmap link', () => {
  assert.equal(isOffTopicRefusal(OFF_TOPIC_REFUSAL_REPLY), true);

  const result = buildContextualChips(
    { targetRole: 'Backend Engineer', topGaps: [{ skillName: 'Docker' }] },
    OFF_TOPIC_REFUSAL_REPLY,
  );

  assert.deepEqual(result.quickReplies, STARTER_PROMPTS.slice(0, 3));
  assert.deepEqual(result.actionLinks, [{ label: 'View Career Roadmap', to: '/roadmap' }]);
});

test('buildContextualChips returns 3 unique quick replies and <= 2 verified routes across intents', () => {
  const ctx = {
    targetRole: 'Full Stack Developer',
    verifiedProofsCount: 1,
    topGaps: [{ skillName: 'PostgreSQL' }],
  };

  const repliesToTest = [
    'Here is your 7-day study plan. Day 1: review SQL joins.',
    'Build a GitHub project with a clear README and live deployment.',
    'Let us prepare for your technical round mock interview using the rubric.',
    'Before you apply, tighten your resume bullets for ATS keywords.',
    'Here is a crisp LinkedIn cold email template for hiring managers.',
    'Focus on closing your top missing skill gap first.',
  ];

  for (const sampleReply of repliesToTest) {
    const chips = buildContextualChips(ctx, sampleReply);
    assert.equal(chips.quickReplies.length, 3);
    assert.equal(new Set(chips.quickReplies.map((q) => q.toLowerCase())).size, 3);
    assert.ok(chips.actionLinks.length >= 1 && chips.actionLinks.length <= 2);
    for (const action of chips.actionLinks) {
      assert.ok(VALID_APP_ROUTES.has(action.to), `Unexpected route: ${action.to}`);
    }
  }
});

test('buildContextualChips guides users with no target role toward /roles', () => {
  const chips = buildContextualChips({}, 'Welcome! Let us figure out your career direction.');
  assert.equal(chips.quickReplies.length, 3);
  assert.equal(chips.actionLinks[0].to, '/roles');
});
