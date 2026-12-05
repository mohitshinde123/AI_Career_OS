import test from 'node:test';
import assert from 'node:assert/strict';
import {
  exportUserAccountData,
  purgeUserAccountData,
  USER_OWNED_COLLECTION_SPECS,
} from './account.service.js';
import {
  buildConsentAuditEntries,
  onboardingSchema,
  profileUpdateSchema,
  toPublicProfile,
} from '../profiles/profile.schemas.js';
import { CareerProfile } from '../../models/CareerProfile.js';

function matchesFilter(doc, filter) {
  return Object.entries(filter).every(([key, value]) => String(doc[key]) === String(value));
}

function createInMemoryMultiUserFixture() {
  const userA = { _id: 'user_a_id', clerkUserId: 'clerk_user_a', accountStatus: 'active' };
  const userB = { _id: 'user_b_id', clerkUserId: 'clerk_user_b', accountStatus: 'active' };

  const store = new Map();
  const mockModels = {};

  for (const spec of USER_OWNED_COLLECTION_SPECS) {
    const docs = [];
    if (spec.scope === 'user_root') {
      docs.push({ ...userA }, { ...userB });
    } else if (spec.scope === 'owner_and_created_by_clerk') {
      docs.push(
        { _id: `${spec.key}_a`, ownerUserId: userA._id, createdByClerkUserId: userA.clerkUserId, version: 1 },
        { _id: `${spec.key}_b`, ownerUserId: userB._id, createdByClerkUserId: userB.clerkUserId, version: 1 },
      );
    } else if (spec.scope === 'candidate_and_clerk') {
      docs.push(
        { _id: `${spec.key}_a`, candidateUserId: userA._id, candidateClerkUserId: userA.clerkUserId },
        { _id: `${spec.key}_b`, candidateUserId: userB._id, candidateClerkUserId: userB.clerkUserId },
      );
    } else if (spec.key === 'assessmentAttempts') {
      docs.push(
        {
          _id: 'attempt_a_active',
          ownerUserId: userA._id,
          clerkUserId: userA.clerkUserId,
          status: 'in_progress',
          gradingKey: [{ itemId: 'q1', correctOptionId: 'opt_secret' }],
          servedItems: [{ itemId: 'q1', prompt: 'Explain REST' }],
        },
        {
          _id: 'attempt_a_graded',
          ownerUserId: userA._id,
          clerkUserId: userA.clerkUserId,
          status: 'graded',
          score: 90,
          passed: true,
          gradingKey: [{ itemId: 'q2', correctOptionId: 'opt_public_after_grade' }],
        },
        {
          _id: 'attempt_b_active',
          ownerUserId: userB._id,
          clerkUserId: userB.clerkUserId,
          status: 'in_progress',
          gradingKey: [{ itemId: 'q9', correctOptionId: 'opt_b_secret' }],
        },
      );
    } else if (spec.key === 'interviewTurns') {
      docs.push(
        {
          _id: 'turn_a_pending',
          ownerUserId: userA._id,
          clerkUserId: userA.clerkUserId,
          status: 'pending',
          promptText: 'Explain idempotency in payment APIs.',
          expectedSignals: ['idempotency key', 'unique constraint'],
          rubricFocusKeywords: ['idempotency', 'retry'],
        },
        {
          _id: 'turn_a_answered',
          ownerUserId: userA._id,
          clerkUserId: userA.clerkUserId,
          status: 'answered',
          promptText: 'Walk through caching trade-offs.',
          candidateAnswer: 'We used TTL caches with explicit invalidation on write.',
          expectedSignals: ['cache invalidation', 'ttl'],
          rubricFocusKeywords: ['cache', 'invalidation'],
        },
        {
          _id: 'turn_b_pending',
          ownerUserId: userB._id,
          clerkUserId: userB.clerkUserId,
          status: 'pending',
          expectedSignals: ['secret_b'],
        },
      );
    } else {
      docs.push(
        { _id: `${spec.key}_a`, ownerUserId: userA._id, clerkUserId: userA.clerkUserId },
        { _id: `${spec.key}_b`, ownerUserId: userB._id, clerkUserId: userB.clerkUserId },
      );
    }

    store.set(spec.modelName, docs);

    mockModels[spec.modelName] = {
      find(filter) {
        return {
          async lean() {
            return store.get(spec.modelName).filter((doc) => matchesFilter(doc, filter));
          },
        };
      },
      findOne(filter) {
        return {
          async lean() {
            return store.get(spec.modelName).find((doc) => matchesFilter(doc, filter)) || null;
          },
        };
      },
      async deleteMany(filter) {
        const list = store.get(spec.modelName);
        const kept = [];
        let deletedCount = 0;
        for (const doc of list) {
          if (matchesFilter(doc, filter)) {
            deletedCount += 1;
          } else {
            kept.push(doc);
          }
        }
        store.set(spec.modelName, kept);
        return { deletedCount };
      },
    };
  }

  const auditEvents = [];
  mockModels.AuditEvent = {
    async create(doc) {
      auditEvents.push(doc);
      return { _id: `audit_${auditEvents.length}`, ...doc };
    },
  };

  return { userA, userB, store, mockModels, auditEvents };
}

test('USER_OWNED_COLLECTION_SPECS covers all 32 user-owned collections', () => {
  assert.equal(USER_OWNED_COLLECTION_SPECS.length, 32);
  const names = new Set(USER_OWNED_COLLECTION_SPECS.map((s) => s.modelName));
  for (const required of [
    'User',
    'CareerProfile',
    'CareerGoal',
    'Roadmap',
    'RoadmapVersion',
    'RoadmapNodeProgress',
    'RoadmapTaskEvidence',
    'RoadmapProgressEvent',
    'Resume',
    'ResumeVersion',
    'JobMatchHistory',
    'CompanyPrepPlan',
    'SkillGapSnapshot',
    'NextBestActionSnapshot',
    'NextBestActionHistoryEvent',
    'EvidenceItem',
    'EvidenceVerificationCheck',
    'PortfolioReadinessSnapshot',
    'AssessmentAttempt',
    'InterviewSession',
    'InterviewTurn',
    'InterviewEvaluation',
    'CoachMemoryEntry',
    'CoachMessage',
    'ChatMessage',
    'ApplicationOutcome',
    'InstitutionMembership',
    'EmployerMembership',
    'EmployerShortlist',
    'InterviewSchedule',
    'ProofDossier',
    'VerifiedJobApplication',
  ]) {
    assert.ok(names.has(required), `Missing user-owned model ${required}`);
  }
});

test('DPDP export returns only User A data across 32 collections and redacts active assessment keys & unanswered interview turn signals', async () => {
  const { userA, mockModels } = createInMemoryMultiUserFixture();
  const bundle = await exportUserAccountData(userA, { models: mockModels });

  assert.equal(bundle.schemaVersion, 'dpdp-export-v1');
  assert.equal(bundle.collectionCount, 32);
  assert.equal(bundle.subject.userId, userA._id);
  assert.equal(bundle.totalRecords, 34); // 30 collections * 1 + 2 assessment attempts + 2 interview turns

  // Every exported record belongs to User A; zero User B records leak.
  assert.equal(bundle.collections.users.length, 1);
  assert.equal(bundle.collections.users[0].clerkUserId, 'clerk_user_a');
  assert.equal(bundle.collections.roadmapVersions.length, 1);
  assert.equal(bundle.collections.roadmapVersions[0].createdByClerkUserId, 'clerk_user_a');

  // Active in_progress assessment attempt has gradingKey stripped.
  const activeAttempt = bundle.collections.assessmentAttempts.find((a) => a._id === 'attempt_a_active');
  const gradedAttempt = bundle.collections.assessmentAttempts.find((a) => a._id === 'attempt_a_graded');
  assert.ok(activeAttempt);
  assert.equal('gradingKey' in activeAttempt, false);
  assert.ok(gradedAttempt);
  assert.equal(gradedAttempt.score, 90);

  // Unanswered interview turn has expectedSignals and rubricFocusKeywords stripped; answered turn retains them.
  const pendingTurn = bundle.collections.interviewTurns.find((t) => t._id === 'turn_a_pending');
  const answeredTurn = bundle.collections.interviewTurns.find((t) => t._id === 'turn_a_answered');
  assert.ok(pendingTurn);
  assert.equal('expectedSignals' in pendingTurn, false);
  assert.equal('rubricFocusKeywords' in pendingTurn, false);
  assert.ok(answeredTurn);
  assert.ok(Array.isArray(answeredTurn.expectedSignals));
});

test('DPDP cascading purge deletes all 30 collections for User A inside transaction, emits PII-free AuditEvent, and leaves User B 100% intact', async () => {
  const { userA, userB, store, mockModels, auditEvents } = createInMemoryMultiUserFixture();
  let txStarted = false;
  let sessionEnded = false;

  const result = await purgeUserAccountData({
    ownerUserId: userA._id,
    clerkUserId: userA.clerkUserId,
    models: mockModels,
    startSession: async () => ({
      async withTransaction(fn) {
        txStarted = true;
        await fn();
      },
      async endSession() {
        sessionEnded = true;
      },
    }),
  });

  assert.equal(txStarted, true);
  assert.equal(sessionEnded, true);
  assert.equal(result.transactionMode, 'transactional');
  assert.equal(result.collectionCount, 32);
  assert.equal(result.totalDeleted, 34);
  assert.equal(result.alreadyDeleted, false);
  assert.equal(result.auditLogged, true);
  assert.equal(auditEvents.length, 1);
  assert.equal(auditEvents[0].action, 'dpdp_account_purged');
  assert.equal(JSON.stringify(auditEvents[0]).includes('clerk_user_a'), false);

  // Confirm 100% of User B's 27 collections remain untouched and 0 User A docs remain.
  for (const spec of USER_OWNED_COLLECTION_SPECS) {
    const remaining = store.get(spec.modelName);
    assert.equal(remaining.length, 1, `${spec.modelName} should still hold User B's record`);
    const ownerField = spec.scope === 'user_root'
      ? '_id'
      : spec.scope === 'candidate_and_clerk'
        ? 'candidateUserId'
        : 'ownerUserId';
    assert.equal(remaining[0][ownerField], userB._id);
  }

  // Re-running purge is idempotent.
  const second = await purgeUserAccountData({
    clerkUserId: userA.clerkUserId,
    models: mockModels,
    startSession: async () => ({
      async withTransaction(fn) {
        await fn();
      },
      async endSession() {},
    }),
  });
  assert.equal(second.totalDeleted, 0);
  assert.equal(second.alreadyDeleted, true);
});

test('DPDP purge falls back cleanly on standalone MongoDB transaction error (code 20) and resolves clerkUserId-only webhook purges', async () => {
  const { userA, userB, store, mockModels } = createInMemoryMultiUserFixture();

  const result = await purgeUserAccountData({
    clerkUserId: userA.clerkUserId,
    models: mockModels,
    startSession: async () => ({
      async withTransaction() {
        const err = new Error('Transaction numbers are only allowed on a replica set member or mongos');
        err.code = 20;
        err.codeName = 'IllegalOperation';
        throw err;
      },
      async endSession() {},
    }),
  });

  assert.equal(result.transactionMode, 'sequential_fallback');
  assert.equal(result.totalDeleted, 34);

  for (const spec of USER_OWNED_COLLECTION_SPECS) {
    const remaining = store.get(spec.modelName);
    assert.equal(remaining.length, 1);
    const ownerField = spec.scope === 'user_root'
      ? '_id'
      : spec.scope === 'candidate_and_clerk'
        ? 'candidateUserId'
        : 'ownerUserId';
    assert.equal(remaining[0][ownerField], userB._id);
  }
});

test('DPDP purge fails closed when neither ownerUserId nor clerkUserId is provided', async () => {
  await assert.rejects(
    () => purgeUserAccountData({}),
    (err) => err.statusCode === 400 && err.code === 'INVALID_PURGE_TARGET',
  );
});

test('CareerProfile granularConsents and consentAuditLog validate strictly and emit append-only audit diffs', () => {
  assert.equal(CareerProfile.schema.get('strict'), 'throw');
  assert.equal(CareerProfile.schema.get('versionKey'), 'recordVersion');

  const parsedUpdate = profileUpdateSchema.parse({
    granularConsents: { aiProcessing: true, employerShare: false },
  });
  assert.deepEqual(parsedUpdate.granularConsents, { aiProcessing: true, employerShare: false });

  assert.throws(() => profileUpdateSchema.parse({ granularConsents: {} }));
  assert.throws(() => profileUpdateSchema.parse({ granularConsents: { unknownFlag: true } }));

  const parsedOnboarding = onboardingSchema.parse({
    preferredName: 'Asha',
    currentStatus: 'student',
    highestEducation: 'bachelor',
    experienceLevel: 'none',
    mainGoal: 'senior_growth',
    targetRole: 'Full-Stack Developer',
    profilePersonalizationConsent: true,
    granularConsents: { aiProcessing: true, collegeShare: false, employerShare: false },
  });
  assert.equal(parsedOnboarding.granularConsents.aiProcessing, true);

  const t1 = new Date('2026-12-01T10:00:00.000Z');
  const initialEntries = buildConsentAuditEntries(null, parsedOnboarding, { source: 'onboarding', recordedAt: t1 });
  assert.equal(initialEntries.length, 4);
  assert.equal(initialEntries[0].consentType, 'profile_personalization');
  assert.equal(initialEntries[0].previousValue, null);
  assert.equal(initialEntries[0].newValue, true);

  // Updating an unchanged value produces zero duplicate audit entries; changing one produces exactly one.
  const existingProfile = {
    profilePersonalizationConsent: true,
    granularConsents: { aiProcessing: true, collegeShare: false, employerShare: false },
    consentAuditLog: initialEntries,
  };
  const diffEntries = buildConsentAuditEntries(
    existingProfile,
    { granularConsents: { aiProcessing: true, employerShare: true } },
    { source: 'profile_update', recordedAt: t1 },
  );
  assert.equal(diffEntries.length, 1);
  assert.deepEqual(diffEntries[0], {
    consentType: 'employer_share',
    previousValue: false,
    newValue: true,
    source: 'profile_update',
    recordedAt: t1,
  });

  const publicProfile = toPublicProfile({
    ...existingProfile,
    ownerUserId: 'internal-1',
    clerkUserId: 'clerk-1',
  });
  assert.deepEqual(publicProfile.granularConsents, {
    aiProcessing: true,
    collegeShare: false,
    employerShare: false,
  });
  assert.equal(publicProfile.consentAuditLog.length, 4);
  assert.equal('ownerUserId' in publicProfile, false);
});
