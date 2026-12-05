import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProjectExplanationPrompts,
  detectFastTrackGamingSignals,
  gradeProjectExplanation,
  gradeSkillSelfCheck,
  sanitizeAttemptForClient,
  selectAndShuffleQuestions,
} from './assessment-rubric.engine.js';
import { SEEDED_ASSESSMENT_TEMPLATES } from './assessment-banks.seed.js';

const reactTemplate = SEEDED_ASSESSMENT_TEMPLATES.find((t) => t.templateKey === 'skill_react_v1');

test('selectAndShuffleQuestions rotates unseen questions first on retry and shuffles options deterministically', () => {
  const first = selectAndShuffleQuestions({
    templateItems: reactTemplate.items,
    count: 5,
    seed: 'seed-user-1-attempt-1',
    excludeItemIds: [],
  });
  assert.equal(first.servedItems.length, 5);
  assert.equal(first.gradingKey.length, 5);

  const firstIds = first.servedItems.map((i) => i.itemId);
  const second = selectAndShuffleQuestions({
    templateItems: reactTemplate.items,
    count: 5,
    seed: 'seed-user-1-attempt-2',
    excludeItemIds: firstIds,
  });

  // React bank has 8 items, so the 3 unseen items MUST appear first on retry
  const unseenCountInFirstThree = second.servedItems
    .slice(0, 3)
    .filter((item) => !firstIds.includes(item.itemId)).length;
  assert.equal(unseenCountInFirstThree, 3);

  // Same seed produces deterministic identical ordering
  const repeat = selectAndShuffleQuestions({
    templateItems: reactTemplate.items,
    count: 5,
    seed: 'seed-user-1-attempt-1',
    excludeItemIds: [],
  });
  assert.deepEqual(
    repeat.servedItems.map((i) => i.itemId),
    firstIds,
  );
});

test('gradeSkillSelfCheck passes at >= 75% and returns zero missed concepts on 100%', () => {
  const { servedItems, gradingKey } = selectAndShuffleQuestions({
    templateItems: reactTemplate.items,
    count: 5,
    seed: 'react-pass-test',
  });

  const responses = gradingKey.map((k) => ({
    itemId: k.itemId,
    selectedOptionId: k.correctOptionId,
  }));

  const graded = gradeSkillSelfCheck({
    servedItems,
    gradingKey,
    responses,
    passThreshold: 75,
    recommendedNodeId: 'FS_REACT',
    recommendedNodeTitle: 'React Fundamentals',
  });

  assert.equal(graded.score, 100);
  assert.equal(graded.passed, true);
  assert.equal(graded.correctCount, 5);
  assert.equal(graded.missedConcepts.length, 0);
  assert.equal(graded.rubricBreakdown.length, 5);
});

test('gradeSkillSelfCheck fails below 75% and reports exact missed concepts with roadmap links', () => {
  const { servedItems, gradingKey } = selectAndShuffleQuestions({
    templateItems: reactTemplate.items,
    count: 5,
    seed: 'react-fail-test',
  });

  // Answer only 2/5 correctly (40%)
  const responses = servedItems.map((item, idx) => {
    const key = gradingKey.find((k) => k.itemId === item.itemId);
    if (idx < 2) {
      return { itemId: item.itemId, selectedOptionId: key.correctOptionId };
    }
    const wrongOption = item.options.find((opt) => opt.optionId !== key.correctOptionId);
    return { itemId: item.itemId, selectedOptionId: wrongOption.optionId };
  });

  const graded = gradeSkillSelfCheck({
    servedItems,
    gradingKey,
    responses,
    passThreshold: 75,
    recommendedNodeId: 'FS_REACT',
    recommendedNodeTitle: 'React Fundamentals',
  });

  assert.equal(graded.score, 40);
  assert.equal(graded.passed, false);
  assert.equal(graded.correctCount, 2);
  assert.equal(graded.missedConcepts.length, 3);
  assert.equal(graded.missedConcepts[0].recommendedNodeId, 'FS_REACT');
  assert.ok(graded.missedConcepts[0].explanation.length > 10);
});

test('gradeProjectExplanation credits canonical synonym groups and passes authentic engineering explanations', () => {
  const evidenceItem = {
    title: 'MERN Expense Ledger',
    description: 'Tracks team expenses with approvals.',
    roleContribution: 'Built backend routes and React dashboard.',
    linkedSkillIds: ['react', 'nodejs', 'mongodb', 'auth'],
    linkedNodeIds: ['FS_REACT', 'FS_NODE', 'FS_MONGO'],
    artifacts: {
      github: {
        repoUrl: 'https://github.com/dev/mern-ledger',
        owner: 'dev',
        repo: 'mern-ledger',
        detectedLanguages: ['JavaScript', 'CSS'],
        detectedDependencies: ['react', 'express', 'mongoose', 'zod'],
        readmePresent: true,
        isFork: false,
        authorMatchedProfile: true,
      },
    },
  };

  const { servedItems, repoContextSnapshot } = buildProjectExplanationPrompts(evidenceItem);
  assert.equal(servedItems.length, 3);

  const graded = gradeProjectExplanation({
    servedItems,
    repoContext: repoContextSnapshot,
    responses: [
      {
        itemId: 'proj_architecture_flow',
        answerText:
          'When a user submits an expense in the React form component, the client sends an authenticated POST request with a Bearer token to our Express route. Auth middleware validates the session and Zod checks the payload before Mongoose writes the scoped document into the MongoDB collection inside a transaction.',
      },
      {
        itemId: 'proj_stack_tradeoff',
        answerText:
          'I chose Mongoose with MongoDB instead of a relational SQL schema because line-item attachments vary per category and embedding them keeps read queries fast. The main tradeoff is enforcing strict cross-collection invariants manually in Express service code and using indexes carefully.',
      },
      {
        itemId: 'proj_failure_debugging',
        answerText:
          'We hit a race condition bug causing duplicate expense records when users double-clicked submit on slow mobile networks. I diagnosed it in the browser network tab and server logs, then fixed it with a unique idempotencyKey index in MongoDB and disabled button state during pending requests.',
      },
    ],
    passThreshold: 75,
    recommendedNodeId: 'FS_NODE',
    recommendedNodeTitle: 'Node.js & Express APIs',
  });

  assert.equal(graded.passed, true);
  assert.ok(graded.score >= 85, `Expected strong authentic score >= 85, got ${graded.score}`);
  assert.equal(graded.antiGamingFlags.length, 0);
  assert.equal(graded.missedConcepts.length, 0);
  assert.equal(graded.rubricBreakdown.length, 4);
});

test('gradeProjectExplanation rejects cross-prompt duplicate pasting and caps score below pass threshold', () => {
  const { servedItems, repoContextSnapshot } = buildProjectExplanationPrompts({
    title: 'Task Manager',
    linkedSkillIds: ['react', 'nodejs', 'mongodb'],
    artifacts: {
      github: {
        repoUrl: 'https://github.com/dev/task-manager',
        owner: 'dev',
        repo: 'task-manager',
        detectedLanguages: ['JavaScript'],
        detectedDependencies: ['react', 'express', 'mongoose'],
      },
    },
  });

  const repeatedText =
    'React frontend sends an Express POST API request validated with auth middleware and persisted to MongoDB mongoose schema because of a race condition bug we fixed with an index tradeoff instead of SQL.';

  const graded = gradeProjectExplanation({
    servedItems,
    repoContext: repoContextSnapshot,
    responses: [
      { itemId: 'proj_architecture_flow', answerText: repeatedText },
      { itemId: 'proj_stack_tradeoff', answerText: repeatedText },
      { itemId: 'proj_failure_debugging', answerText: repeatedText },
    ],
    passThreshold: 75,
  });

  assert.equal(graded.passed, false);
  assert.ok(graded.antiGamingFlags.includes('duplicate_prompt_answers'));
  assert.ok(graded.score <= 60, `Expected capped score <= 60, got ${graded.score}`);
});

test('gradeProjectExplanation flags copied repository summary and repetitive word padding', () => {
  const savedDescription =
    'A full stack React Express MongoDB application with JWT authentication role based permissions real time charts and automated invoice generation for small businesses.';

  const { servedItems, repoContextSnapshot } = buildProjectExplanationPrompts({
    title: 'Invoice App',
    description: savedDescription,
    artifacts: {
      github: {
        repoUrl: 'https://github.com/dev/invoice-app',
        owner: 'dev',
        repo: 'invoice-app',
        detectedLanguages: ['JavaScript'],
        detectedDependencies: ['react', 'express', 'mongoose'],
      },
    },
  });

  const gradedCopy = gradeProjectExplanation({
    servedItems,
    repoContext: repoContextSnapshot,
    responses: [
      { itemId: 'proj_architecture_flow', answerText: savedDescription },
      { itemId: 'proj_stack_tradeoff', answerText: 'react express mongodb because faster simpler tradeoff limitation alternative.' },
      { itemId: 'proj_failure_debugging', answerText: 'error bug crash timeout diagnosed root cause fixed guard retry fallback test.' },
    ],
    passThreshold: 75,
  });

  assert.equal(gradedCopy.passed, false);
  assert.ok(gradedCopy.antiGamingFlags.includes('copied_project_summary'));

  const padded = 'react express mongodb '.repeat(12);
  const gradedPad = gradeProjectExplanation({
    servedItems,
    repoContext: repoContextSnapshot,
    responses: [
      { itemId: 'proj_architecture_flow', answerText: padded },
      { itemId: 'proj_stack_tradeoff', answerText: 'chose react over angular because simpler.' },
      { itemId: 'proj_failure_debugging', answerText: 'fixed timeout bug using retry guard.' },
    ],
    passThreshold: 75,
  });

  assert.equal(gradedPad.passed, false);
  assert.ok(gradedPad.antiGamingFlags.includes('repetitive_word_padding'));
});

test('detectFastTrackGamingSignals flags forked repos, author mismatch on fast-track, and >= 3 fast-tracked nodes at Tier 3', () => {
  const forkedRepo = detectFastTrackGamingSignals({
    verification: { tier: 'system_verified' },
    artifacts: { github: { repoUrl: 'https://github.com/u/r', isFork: true, authorMatchedProfile: true } },
    fastTrack: { applied: false, creditedNodeIds: [] },
  });
  assert.equal(forkedRepo.highPriorityForNba, true);
  assert.ok(forkedRepo.reasons.some((r) => /fork/i.test(r)));

  const bulkFastTrack = detectFastTrackGamingSignals({
    verification: { tier: 'system_verified' },
    artifacts: { github: { repoUrl: 'https://github.com/u/r', isFork: false, authorMatchedProfile: true } },
    fastTrack: { applied: true, creditedNodeIds: ['N1', 'N2', 'N3'] },
  });
  assert.equal(bulkFastTrack.highPriorityForNba, true);

  const alreadyTier4 = detectFastTrackGamingSignals({
    verification: { tier: 'externally_validated' },
    artifacts: { github: { repoUrl: 'https://github.com/u/r', isFork: true, authorMatchedProfile: false } },
    fastTrack: { applied: true, creditedNodeIds: ['N1', 'N2', 'N3', 'N4'] },
  });
  assert.equal(alreadyTier4.highPriorityForNba, false);
  assert.equal(alreadyTier4.needsOwnershipCheck, false);
});

test('sanitizeAttemptForClient guarantees ZERO answer-key leakage while in_progress and exposes breakdown after grading', () => {
  const { servedItems, gradingKey } = selectAndShuffleQuestions({
    templateItems: reactTemplate.items,
    count: 5,
    seed: 'leak-check',
  });

  const inProgressDoc = {
    _id: '507f1f77bcf86cd799439011',
    attemptType: 'skill_self_check',
    templateKey: 'skill_react_v1',
    targetTitle: 'React Fundamentals',
    passThreshold: 75,
    cooldownMinutes: 15,
    status: 'in_progress',
    servedItems,
    gradingKey,
    score: null,
    passed: null,
    rubricBreakdown: [],
    missedConcepts: [],
    startedAt: new Date('2026-12-01T10:00:00Z'),
  };

  const clientInProgress = sanitizeAttemptForClient(inProgressDoc);
  const serialized = JSON.stringify(clientInProgress);
  assert.equal('gradingKey' in clientInProgress, false);
  assert.equal('rubricBreakdown' in clientInProgress, false);
  assert.equal('score' in clientInProgress, false);
  assert.equal(serialized.includes('correctOptionId'), false);
  assert.equal(serialized.includes(gradingKey[0].explanation), false);

  const gradedDoc = {
    ...inProgressDoc,
    status: 'graded',
    score: 80,
    passed: true,
    rubricBreakdown: [
      {
        key: servedItems[0].itemId,
        label: servedItems[0].conceptLabel,
        maxPoints: 20,
        earnedPoints: 20,
        passed: true,
        feedback: 'Correct.',
        selectedOptionId: gradingKey[0].correctOptionId,
        correctOptionId: gradingKey[0].correctOptionId,
        matchedConcepts: [servedItems[0].conceptLabel],
      },
    ],
    missedConcepts: [],
    submittedAt: new Date('2026-12-01T10:04:00Z'),
  };

  const clientGraded = sanitizeAttemptForClient(gradedDoc);
  assert.equal(clientGraded.score, 80);
  assert.equal(clientGraded.passed, true);
  assert.equal(clientGraded.rubricBreakdown.length, 1);
  assert.equal(clientGraded.verificationOutcome.tier, 'externally_validated');
});
