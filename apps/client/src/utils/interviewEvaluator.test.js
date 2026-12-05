import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INSUFFICIENT_SCORE_CAP,
  MIN_EVIDENCE_AVG_WORDS,
  buildModelL4Rewrite,
  countWords,
  detectStarCoverage,
  evaluateSessionGuardrail,
  getHiringBarVerdict,
  getWordCountFeedback,
} from './interviewEvaluator.js';

test('evaluateSessionGuardrail catches "i just did it" on Q1 as Insufficient Evidence with <= 15/100 and zero strengths', () => {
  const turns = [
    { turnIndex: 0, status: 'answered', candidateAnswer: 'i just did it' },
    { turnIndex: 1, status: 'pending', candidateAnswer: '' },
    { turnIndex: 2, status: 'pending', candidateAnswer: '' },
    { turnIndex: 3, status: 'pending', candidateAnswer: '' },
  ];

  // Even if an upstream evaluator tried to return an inflated 62/100 and fake strength:
  const inflatedRaw = {
    overallScore: 62,
    passed: false,
    strengths: ['Completed structured mock-interview turns with recorded evidence for iterative review.'],
    criteria: [
      { key: 'technical_correctness', label: 'Technical Correctness', weight: 30, score: 62 },
      { key: 'architecture_tradeoffs', label: 'Architecture & Trade-offs', weight: 25, score: 60 },
      { key: 'problem_solving_clarity', label: 'Problem-Solving Clarity', weight: 20, score: 65 },
      { key: 'grounded_project_depth', label: 'Grounded Project Depth', weight: 25, score: 61 },
    ],
  };

  const result = evaluateSessionGuardrail(turns, 4, inflatedRaw);

  assert.equal(result.isInsufficient, true);
  assert.equal(result.isIncomplete, true);
  assert.ok(result.overallScore <= INSUFFICIENT_SCORE_CAP, `Expected <= 15, got ${result.overallScore}`);
  assert.equal(result.verdict, 'Insufficient Evidence');
  assert.equal(result.verdictMeta.tone, 'rose');
  assert.deepEqual(result.strengths, []);
  assert.equal(result.answeredCount, 1);
  assert.equal(result.totalQuestions, 4);
  assert.ok(result.avgWords < MIN_EVIDENCE_AVG_WORDS);
  assert.ok(result.guidance.some((g) => /STAR/i.test(g)));
  for (const c of result.criteria) {
    assert.ok(c.score <= INSUFFICIENT_SCORE_CAP);
  }
});

test('evaluateSessionGuardrail handles zero answered turns cleanly with 0/100 and Insufficient Evidence', () => {
  const result = evaluateSessionGuardrail([], 4, null);
  assert.equal(result.isInsufficient, true);
  assert.equal(result.overallScore, 0);
  assert.equal(result.verdict, 'Insufficient Evidence');
  assert.deepEqual(result.strengths, []);
});

test('evaluateSessionGuardrail applies proportional penalty when ending early with substantive answers', () => {
  const strongAnswer =
    'In our Express and PostgreSQL billing service, I had to eliminate duplicate webhook charges under burst retries. Instead of an in-memory lock, I introduced a unique idempotency key constraint backed by an atomic database transaction, accepting a slight write overhead for guaranteed consistency. After deploying with integration tests, duplicate charges dropped to zero across 50k daily events.';

  const turns = [
    { turnIndex: 0, status: 'answered', candidateAnswer: strongAnswer },
    { turnIndex: 1, status: 'pending', candidateAnswer: '' },
    { turnIndex: 2, status: 'pending', candidateAnswer: '' },
    { turnIndex: 3, status: 'pending', candidateAnswer: '' },
  ];

  const rawEval = {
    overallScore: 84,
    passThreshold: 70,
    passed: true,
    strengths: ['Technical Correctness (84/100): Strong reasoning.'],
    criteria: [
      { key: 'technical_correctness', label: 'Technical Correctness', weight: 30, score: 84 },
      { key: 'architecture_tradeoffs', label: 'Architecture & Trade-offs', weight: 25, score: 84 },
      { key: 'problem_solving_clarity', label: 'Problem-Solving Clarity', weight: 20, score: 84 },
      { key: 'grounded_project_depth', label: 'Grounded Project Depth', weight: 25, score: 84 },
    ],
  };

  const result = evaluateSessionGuardrail(turns, 4, rawEval);

  assert.equal(result.isInsufficient, false);
  assert.equal(result.isIncomplete, true);
  assert.equal(result.answeredCount, 1);
  assert.equal(result.totalQuestions, 4);
  // 84 * (1/4) = 21
  assert.equal(result.overallScore, 21);
  assert.equal(result.passed, false);
  assert.equal(result.verdict, 'Needs Practice');
  assert.deepEqual(result.strengths, []);
});

test('evaluateSessionGuardrail awards Strong Hire Signal for full substantive sessions', () => {
  const strongAnswer =
    'In our production Node.js API, latency spiked to 900ms during peak traffic because of unindexed MongoDB queries. I added a compound index on ownerUserId and updatedAt, introduced Redis TTL caching with explicit invalidation instead of blind caching, and validated the change with load tests. P95 latency dropped from 900ms to 42ms with zero stale reads.';

  const turns = [0, 1, 2, 3].map((idx) => ({
    turnIndex: idx,
    status: 'answered',
    candidateAnswer: strongAnswer,
  }));

  const rawEval = {
    overallScore: 86,
    passThreshold: 70,
    passed: true,
    strengths: ['Technical Correctness (88/100): Strong mechanics.'],
    criteria: [
      { key: 'technical_correctness', label: 'Technical Correctness', weight: 30, score: 88 },
      { key: 'architecture_tradeoffs', label: 'Architecture & Trade-offs', weight: 25, score: 84 },
      { key: 'problem_solving_clarity', label: 'Problem-Solving Clarity', weight: 20, score: 86 },
      { key: 'grounded_project_depth', label: 'Grounded Project Depth', weight: 25, score: 86 },
    ],
  };

  const result = evaluateSessionGuardrail(turns, 4, rawEval);
  assert.equal(result.isInsufficient, false);
  assert.equal(result.isIncomplete, false);
  assert.equal(result.overallScore, 86);
  assert.equal(result.passed, true);
  assert.equal(result.verdict, 'Strong Hire Signal');
  assert.equal(result.verdictMeta.tone, 'emerald');
  assert.equal(result.strengths.length, 1);
});

test('verdict bands, word-count feedback, STAR detector, and model rewrite behave deterministically', () => {
  assert.equal(getHiringBarVerdict(10, true).label, 'Insufficient Evidence');
  assert.equal(getHiringBarVerdict(48, false).label, 'Needs Practice');
  assert.equal(getHiringBarVerdict(72, false).label, 'Lean Hire');
  assert.equal(getHiringBarVerdict(85, false).label, 'Strong Hire Signal');

  assert.equal(countWords('i just did it'), 4);
  assert.equal(getWordCountFeedback(4).status, 'too_short');
  assert.equal(getWordCountFeedback(50).status, 'building');
  assert.equal(getWordCountFeedback(110).status, 'optimal');

  const star = detectStarCoverage(
    'During a production traffic spike, I needed to prevent partial writes. I implemented an atomic transaction instead of separate updates and reduced failed orders by 100%.',
  );
  assert.equal(star.situation, true);
  assert.equal(star.task, true);
  assert.equal(star.action, true);
  assert.equal(star.result, true);

  const rewrite = buildModelL4Rewrite(
    { targetConcept: 'PostgreSQL Indexing', expectedSignals: ['compound index ordering', 'write amplification trade-off'] },
    'Backend Engineer',
  );
  assert.match(rewrite, /PostgreSQL Indexing/);
  assert.match(rewrite, /Situation & Task/);
  assert.match(rewrite, /Result & Verification/);
});
