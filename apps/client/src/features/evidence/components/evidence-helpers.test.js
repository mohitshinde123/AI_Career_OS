import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VERIFICATION_LADDER_STEPS,
  getTierMeta,
  groupTimelineByDate,
  isSafeHttpsUrl,
} from './evidence-helpers.js';

test('VERIFICATION_LADDER_STEPS defines exact 4-step founder ladder', () => {
  assert.deepEqual(
    VERIFICATION_LADDER_STEPS.map((s) => s.label),
    ['Completed', 'Evidence Submitted', 'System Verified', 'Assessment Verified'],
  );
  assert.equal(VERIFICATION_LADDER_STEPS[3].availableInPhase8, false);
});

test('isSafeHttpsUrl strictly accepts https:// URLs and rejects javascript:/http:/data:', () => {
  assert.equal(isSafeHttpsUrl('https://github.com/octocat/hello-world'), true);
  assert.equal(isSafeHttpsUrl('https://demo.vercel.app/app'), true);
  assert.equal(isSafeHttpsUrl('http://github.com/octocat/hello-world'), false);
  assert.equal(isSafeHttpsUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpsUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeHttpsUrl(''), false);
});

test('groupTimelineByDate groups chronological entries into Today, Yesterday, and formatted dates', () => {
  const now = new Date('2026-12-01T15:00:00.000Z');
  const entries = [
    { eventId: '1', occurredAt: '2026-12-01T14:00:00.000Z' },
    { eventId: '2', occurredAt: '2026-12-01T09:00:00.000Z' },
    { eventId: '3', occurredAt: '2026-11-30T18:00:00.000Z' },
    { eventId: '4', occurredAt: '2026-11-15T12:00:00.000Z' },
  ];

  const groups = groupTimelineByDate(entries, now);
  assert.equal(groups.length, 3);
  assert.equal(groups[0].heading, 'Today');
  assert.equal(groups[0].entries.length, 2);
  assert.equal(groups[1].heading, 'Yesterday');
  assert.equal(groups[1].entries.length, 1);
  assert.match(groups[2].heading, /Nov 15/);
});

test('getTierMeta resolves all tiers cleanly', () => {
  assert.equal(getTierMeta('self_reported').label, 'Completed');
  assert.equal(getTierMeta('artifact_submitted').label, 'Evidence Submitted');
  assert.equal(getTierMeta('system_verified').label, 'System Verified');
  assert.equal(getTierMeta('externally_validated').label, 'Assessment Verified');
  assert.equal(getTierMeta('none').label, 'No Proof Yet');
});

test('parseGitHubOwnerRepo extracts owner and repo safely from public GitHub URLs', async () => {
  const helpers = await import('./evidence-helpers.js');
  assert.deepEqual(
    helpers.parseGitHubOwnerRepo('https://github.com/octocat/hello-world'),
    { owner: 'octocat', repo: 'hello-world' },
  );
  assert.deepEqual(
    helpers.parseGitHubOwnerRepo('https://github.com/vercel/next.js.git'),
    { owner: 'vercel', repo: 'next.js' },
  );
  assert.equal(helpers.parseGitHubOwnerRepo('https://example.com/octocat/repo'), null);
  assert.equal(helpers.parseGitHubOwnerRepo('http://github.com/octocat/repo'), null);
});

test('deriveEvidenceRubricBreakdown produces 4 transparent dimensions summing strictly to item score', async () => {
  const helpers = await import('./evidence-helpers.js');
  const breakdown = helpers.deriveEvidenceRubricBreakdown({
    description: 'Full-stack SaaS billing platform with PostgreSQL and Stripe webhooks.',
    verification: { score: 88, tier: 'system_verified' },
    artifacts: {
      github: {
        repoUrl: 'https://github.com/acme/billing',
        commitCountChecked: 24,
        readmePresent: true,
        detectedLanguages: ['JavaScript', 'CSS'],
      },
      liveUrl: 'https://billing-demo.vercel.app',
    },
  });

  assert.equal(breakdown.length, 4);
  assert.deepEqual(
    breakdown.map((b) => b.label),
    ['Repo & Commit Signal', 'Code Architecture', 'README & Docs', 'Live Demo & Tests'],
  );
  const sum = breakdown.reduce((acc, part) => acc + part.score, 0);
  assert.equal(sum, 88);
  assert.ok(breakdown.every((part) => part.score >= 0 && part.score <= 25));
});

test('computeEvidenceKpiSummary computes denominators, avg proof score, and neutral pending count', async () => {
  const helpers = await import('./evidence-helpers.js');
  const kpis = helpers.computeEvidenceKpiSummary(
    [
      { verification: { tier: 'system_verified', score: 88, status: 'passed' } },
      { verification: { tier: 'externally_validated', score: 94, status: 'passed' } },
    ],
    { overallScore: 76 },
    { targetCount: 5 },
  );

  assert.equal(kpis.verifiedCount, 2);
  assert.equal(kpis.targetCount, 5);
  assert.equal(kpis.avgProofScore, 91);
  assert.equal(kpis.pendingReviewCount, 0);
  assert.equal(kpis.portfolioScore, 76);
});

test('deriveRequiredRoadmapProofs prioritizes unverified roadmap projects and builds drawer prefill state', async () => {
  const helpers = await import('./evidence-helpers.js');
  const nodes = [
    {
      nodeId: 'NODE_API',
      title: 'REST API Capstone',
      nodeType: 'project',
      state: 'unlocked',
      availability: 'available',
      stageNumber: 2,
      description: 'Build an authenticated Node API.',
    },
    {
      nodeId: 'NODE_DONE',
      title: 'HTML Basics',
      nodeType: 'skill',
      state: 'verified',
      availability: 'available',
      stageNumber: 1,
    },
  ];

  const required = helpers.deriveRequiredRoadmapProofs(nodes, []);
  assert.equal(required.length, 1);
  assert.equal(required[0].nodeId, 'NODE_API');
  assert.equal(required[0].artifactType, 'github_repo');
  assert.equal(required[0].prefillState.openEvidenceDrawer, true);
  assert.equal(required[0].prefillState.nodeId, 'NODE_API');
});

