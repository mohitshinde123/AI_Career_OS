import test from 'node:test';
import assert from 'node:assert/strict';
import { CareerProfile } from '../../models/CareerProfile.js';
import { profileUpdateSchema } from '../profiles/profile.schemas.js';
import {
  getPublicProfileByHandle,
  serializePublicProfilePayload,
} from './public-profile.service.js';

function createStubModels({
  profiles = [],
  goals = [],
  portfolios = [],
  skillGaps = [],
  evidence = [],
  assessments = [],
  interviews = [],
} = {}) {
  const match = (doc, filter) => Object.entries(filter || {}).every(([key, value]) => {
    if (value && typeof value === 'object' && Array.isArray(value.$in)) {
      const parts = key.split('.');
      let cur = doc;
      for (const p of parts) cur = cur?.[p];
      return value.$in.includes(cur);
    }
    const parts = key.split('.');
    let cur = doc;
    for (const p of parts) cur = cur?.[p];
    return String(cur) === String(value);
  });

  const wrapList = (arr) => {
    const query = Promise.resolve(arr);
    query.sort = () => query;
    query.limit = () => query;
    query.lean = () => Promise.resolve(arr);
    return query;
  };

  const wrapOne = (item) => {
    const query = Promise.resolve(item || null);
    query.lean = () => Promise.resolve(item || null);
    return query;
  };

  return {
    CareerProfile: { findOne: (f) => wrapOne(profiles.find((p) => match(p, f))) },
    CareerGoal: { findOne: (f) => wrapOne(goals.find((g) => match(g, f))) },
    PortfolioReadinessSnapshot: { findOne: (f) => wrapOne(portfolios.find((p) => match(p, f))) },
    SkillGapSnapshot: { findOne: (f) => wrapOne(skillGaps.find((s) => match(s, f))) },
    EvidenceItem: { find: (f) => wrapList(evidence.filter((e) => match(e, f))) },
    AssessmentAttempt: { find: (f) => wrapList(assessments.filter((a) => match(a, f))) },
    InterviewEvaluation: { find: (f) => wrapList(interviews.filter((i) => match(i, f))) },
  };
}

test('CareerProfile enforces strict schema, private-by-default public flag, and handle validation', () => {
  assert.equal(CareerProfile.schema.get('strict'), 'throw');
  assert.equal(CareerProfile.schema.get('versionKey'), 'recordVersion');
  assert.equal(CareerProfile.schema.path('isPublicProfileEnabled').defaultValue, false);
  assert.equal(CareerProfile.schema.path('handle').defaultValue, undefined);

  const valid = profileUpdateSchema.parse({
    handle: '@Asha-Dev',
    isPublicProfileEnabled: true,
    publicProfileHeadline: 'Backend Engineer · Node & Distributed Systems',
  });
  assert.equal(valid.handle, 'asha-dev');
  assert.equal(valid.isPublicProfileEnabled, true);

  assert.throws(() => profileUpdateSchema.parse({ handle: 'ab' }));
  assert.throws(() => profileUpdateSchema.parse({ handle: '-bad-handle' }));
  assert.throws(() => profileUpdateSchema.parse({ handle: 'admin' }));
  assert.throws(() => profileUpdateSchema.parse({ handle: 'coach' }));
});

test('Public profile lookup returns identical 404 PUBLIC_PROFILE_NOT_FOUND for unknown, reserved, invalid, and private handles', async () => {
  const models = createStubModels({
    profiles: [
      {
        ownerUserId: 'user_private_1',
        clerkUserId: 'clerk_private_1',
        handle: 'private-asha',
        isPublicProfileEnabled: false,
        preferredName: 'Asha Private',
      },
    ],
  });

  const cases = ['private-asha', 'does-not-exist-99', 'admin', 'x', 'bad handle!!'];
  const messages = [];

  for (const candidateHandle of cases) {
    await assert.rejects(
      () => getPublicProfileByHandle(candidateHandle, { models }),
      (err) => {
        assert.equal(err.statusCode, 404);
        assert.equal(err.code, 'PUBLIC_PROFILE_NOT_FOUND');
        messages.push(err.message);
        return true;
      },
    );
  }

  // Every 404 response message is byte-for-byte identical to prevent handle enumeration.
  assert.equal(new Set(messages).size, 1);
});

test('Public profile exposes ONLY Tier 3/4 proof and verified skills with zero leakage of private fields, Tier 1/2 evidence, gaps, failed checks, or raw interview answers', async () => {
  const secretLocation = 'SECRET_HOME_ADDRESS_42';
  const secretConstraint = 'PRIVATE_FAMILY_CONSTRAINT_XYZ';
  const secretRawAnswer = 'MY_RAW_INTERVIEW_TRANSCRIPT_SHOULD_NEVER_LEAK';
  const secretGradingKey = 'OPT_SECRET_ANSWER_KEY';

  const models = createStubModels({
    profiles: [
      {
        ownerUserId: 'user_public_1',
        clerkUserId: 'clerk_public_1',
        handle: 'asha-dev',
        isPublicProfileEnabled: true,
        preferredName: 'Asha Verma',
        publicProfileHeadline: 'Full-Stack Builder',
        githubUsername: 'ashaverma',
        location: secretLocation,
        constraints: secretConstraint,
        strengthsNotes: 'PRIVATE_STRENGTH_NOTES',
        weeklyAvailabilityHours: 14,
        granularConsents: { aiProcessing: true, collegeShare: false, employerShare: false },
      },
    ],
    goals: [
      {
        ownerUserId: 'user_public_1',
        clerkUserId: 'clerk_public_1',
        status: 'active',
        roleTitle: 'Full-Stack Developer',
      },
    ],
    portfolios: [
      {
        ownerUserId: 'user_public_1',
        clerkUserId: 'clerk_public_1',
        overallScore: 84,
        band: 'interview_ready',
        bandLabel: 'Interview Ready',
        summaryExplanation: 'Backed by Tier 3 and Tier 4 artifacts.',
      },
    ],
    skillGaps: [
      {
        ownerUserId: 'user_public_1',
        clerkUserId: 'clerk_public_1',
        evidencedSkills: [
          { skillId: 'node-js', skillName: 'Node.js', category: 'backend', requirementType: 'core', verificationTier: 'externally_validated' },
          { skillId: 'react', skillName: 'React', category: 'frontend', requirementType: 'core', verificationTier: 'system_verified' },
          { skillId: 'k8s', skillName: 'Kubernetes', category: 'devops', requirementType: 'supporting', verificationTier: 'self_reported' },
          { skillId: 'graphql', skillName: 'GraphQL', category: 'backend', requirementType: 'supporting', verificationTier: 'artifact_submitted' },
        ],
        gaps: [
          { skillId: 'system-design', skillName: 'SECRET_MISSING_SKILL_GAP', priority: 'high', status: 'missing' },
        ],
      },
    ],
    evidence: [
      {
        _id: 'ev_tier4',
        ownerUserId: 'user_public_1',
        clerkUserId: 'clerk_public_1',
        status: 'active',
        evidenceType: 'project',
        title: 'Distributed Task Queue',
        description: 'Production Node + Redis queue.',
        verification: { tier: 'externally_validated', score: 92 },
        artifacts: { github: { repoUrl: 'https://github.com/ashaverma/task-queue', detectedLanguages: ['JavaScript'] }, liveUrl: 'https://queue.example.com' },
      },
      {
        _id: 'ev_tier3',
        ownerUserId: 'user_public_1',
        clerkUserId: 'clerk_public_1',
        status: 'active',
        evidenceType: 'project',
        title: 'API Gateway Monitor',
        description: 'System verified GitHub repo.',
        verification: { tier: 'system_verified', score: 78 },
        artifacts: { github: { repoUrl: 'https://github.com/ashaverma/gateway', detectedLanguages: ['JavaScript'] } },
      },
      {
        _id: 'ev_tier1_leak',
        ownerUserId: 'user_public_1',
        clerkUserId: 'clerk_public_1',
        status: 'active',
        evidenceType: 'note',
        title: 'UNVERIFIED_TIER1_CLAIM',
        verification: { tier: 'self_reported', score: 10 },
      },
      {
        _id: 'ev_tier2_leak',
        ownerUserId: 'user_public_1',
        clerkUserId: 'clerk_public_1',
        status: 'active',
        evidenceType: 'project',
        title: 'UNVERIFIED_TIER2_SUBMISSION',
        verification: { tier: 'artifact_submitted', score: 35 },
      },
      {
        _id: 'ev_archived_leak',
        ownerUserId: 'user_public_1',
        clerkUserId: 'clerk_public_1',
        status: 'archived',
        evidenceType: 'project',
        title: 'ARCHIVED_SECRET_PROJECT',
        verification: { tier: 'externally_validated', score: 95 },
      },
    ],
    assessments: [
      {
        ownerUserId: 'user_public_1',
        clerkUserId: 'clerk_public_1',
        status: 'graded',
        passed: true,
        attemptType: 'project_explanation',
        targetTitle: 'Distributed Task Queue Defense',
        score: 90,
        gradingKey: secretGradingKey,
      },
      {
        ownerUserId: 'user_public_1',
        clerkUserId: 'clerk_public_1',
        status: 'graded',
        passed: false,
        attemptType: 'skill_check',
        targetTitle: 'FAILED_ASSESSMENT_SHOULD_NOT_LEAK',
        score: 35,
      },
    ],
    interviews: [
      {
        ownerUserId: 'user_public_1',
        clerkUserId: 'clerk_public_1',
        overallScore: 82,
        passed: true,
        readinessBand: 'interview_ready',
        candidateAnswer: secretRawAnswer,
        improvementAreas: ['PRIVATE_WEAKNESS_NOTE'],
      },
    ],
  });

  const payload = await getPublicProfileByHandle('asha-dev', { models });
  const serialized = JSON.stringify(payload);

  // Positive assertions: verified data is accurately exposed.
  assert.equal(payload.profile.handle, 'asha-dev');
  assert.equal(payload.profile.displayName, 'Asha Verma');
  assert.equal(payload.profile.targetRole, 'Full-Stack Developer');
  assert.equal(payload.readiness.overallScore, 84);
  assert.equal(payload.readiness.externallyValidatedCount, 1);
  assert.equal(payload.readiness.systemVerifiedCount, 1);
  assert.equal(payload.verifiedEvidence.length, 2);
  assert.deepEqual(payload.verifiedSkills.map((s) => s.skillId), ['node-js', 'react']);
  assert.equal(payload.verifiedSummaries.assessments.passedCount, 1);
  assert.equal(payload.verifiedSummaries.interviews.completedCount, 1);
  assert.equal(payload.verifiedSummaries.interviews.bestReadinessBand, 'interview_ready');

  // Strict zero-leakage assertions.
  for (const forbidden of [
    'user_public_1',
    'clerk_public_1',
    secretLocation,
    secretConstraint,
    'PRIVATE_STRENGTH_NOTES',
    secretRawAnswer,
    'PRIVATE_WEAKNESS_NOTE',
    secretGradingKey,
    'UNVERIFIED_TIER1_CLAIM',
    'UNVERIFIED_TIER2_SUBMISSION',
    'ARCHIVED_SECRET_PROJECT',
    'SECRET_MISSING_SKILL_GAP',
    'FAILED_ASSESSMENT_SHOULD_NOT_LEAK',
    'Kubernetes',
    'GraphQL',
  ]) {
    assert.equal(serialized.includes(forbidden), false, `Public profile leaked forbidden value: ${forbidden}`);
  }

  // Serializer itself also refuses private profiles.
  assert.throws(
    () => serializePublicProfilePayload({ profile: { handle: 'test', isPublicProfileEnabled: false } }),
    (err) => err.statusCode === 404 && err.code === 'PUBLIC_PROFILE_NOT_FOUND',
  );
});
