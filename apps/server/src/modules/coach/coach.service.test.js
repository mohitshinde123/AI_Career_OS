import test from 'node:test';
import assert from 'node:assert/strict';
import { CoachMemoryEntry } from '../../models/CoachMemoryEntry.js';
import { CoachMessage } from '../../models/CoachMessage.js';
import {
  askCareerCoach,
  clearCoachMessages,
  createCoachMemory,
  deleteCoachMemory,
  listCoachMemory,
  updateCoachMemory,
} from './coach.service.js';

function createCoachFixture({ aiProcessing = false } = {}) {
  const userA = { _id: 'user_a', clerkUserId: 'clerk_a' };
  const userB = { _id: 'user_b', clerkUserId: 'clerk_b' };
  let seq = 1;

  const memories = [];
  const messages = [];

  const matches = (doc, filter) => Object.entries(filter || {}).every(([k, v]) => String(doc[k]) === String(v));
  const wrapList = (arr) => {
    const q = Promise.resolve(arr);
    q.sort = () => q;
    q.limit = (n) => wrapList(arr.slice(0, n));
    q.lean = () => Promise.resolve(arr);
    return q;
  };
  const wrapOne = (item) => {
    const q = Promise.resolve(item || null);
    q.lean = () => Promise.resolve(item || null);
    return q;
  };

  const profileStore = [
    {
      ownerUserId: userA._id,
      clerkUserId: userA.clerkUserId,
      preferredName: 'Asha',
      targetRole: 'Backend Engineer',
      weeklyAvailabilityHours: 12,
      granularConsents: { aiProcessing, collegeShare: false, employerShare: false },
    },
    {
      ownerUserId: userB._id,
      clerkUserId: userB.clerkUserId,
      preferredName: 'Vikram',
      targetRole: 'Data Analyst',
      granularConsents: { aiProcessing: false, collegeShare: false, employerShare: false },
    },
  ];

  const models = {
    CareerProfile: { findOne: (f) => wrapOne(profileStore.find((p) => matches(p, f))) },
    CareerGoal: {
      findOne: (f) => wrapOne(
        f.ownerUserId === userA._id
          ? { ownerUserId: userA._id, clerkUserId: userA.clerkUserId, status: 'active', roleTitle: 'Backend Engineer' }
          : null,
      ),
    },
    SkillGapSnapshot: {
      findOne: (f) => wrapOne(
        f.ownerUserId === userA._id
          ? {
            ownerUserId: userA._id,
            clerkUserId: userA.clerkUserId,
            summary: { readinessScore: 68, verifiedReadinessScore: 52 },
            gaps: [{ skillId: 'redis-caching', skillName: 'Redis Caching', priority: 'high', status: 'missing' }],
          }
          : null,
      ),
    },
    PortfolioReadinessSnapshot: {
      findOne: (f) => wrapOne(
        f.ownerUserId === userA._id
          ? { ownerUserId: userA._id, clerkUserId: userA.clerkUserId, overallScore: 74, bandLabel: 'Strong Foundation' }
          : null,
      ),
    },
    NextBestActionSnapshot: {
      findOne: (f) => wrapOne(
        f.ownerUserId === userA._id
          ? {
            ownerUserId: userA._id,
            clerkUserId: userA.clerkUserId,
            recommendation: {
              action: 'Complete Redis Caching project defense',
              reason: 'Closes top core backend skill gap',
              cta: { label: 'Open Assessments', to: '/assessments' },
            },
          }
          : null,
      ),
    },
    InterviewEvaluation: { find: () => wrapList([]) },
    ApplicationOutcome: { find: () => wrapList([]) },
    CoachMemoryEntry: {
      find: (f) => wrapList(memories.filter((m) => matches(m, f))),
      async countDocuments(f) {
        return memories.filter((m) => matches(m, f)).length;
      },
      async create(doc) {
        const created = {
          _id: `mem_${seq++}`,
          ...doc,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        memories.push(created);
        return created;
      },
      async findOneAndUpdate(filter, update) {
        const item = memories.find((m) => matches(m, filter));
        if (!item) return null;
        Object.assign(item, update.$set || {}, { updatedAt: new Date() });
        return item;
      },
      async findOneAndDelete(filter) {
        const idx = memories.findIndex((m) => matches(m, filter));
        if (idx === -1) return null;
        const [removed] = memories.splice(idx, 1);
        return removed;
      },
    },
    CoachMessage: {
      find: (f) => wrapList(messages.filter((m) => matches(m, f))),
      async create(doc) {
        const created = { _id: `msg_${seq++}`, ...doc, createdAt: new Date() };
        messages.push(created);
        return created;
      },
      async deleteMany(filter) {
        let deletedCount = 0;
        for (let i = messages.length - 1; i >= 0; i -= 1) {
          if (matches(messages[i], filter)) {
            messages.splice(i, 1);
            deletedCount += 1;
          }
        }
        return { deletedCount };
      },
    },
  };

  return { userA, userB, models, memories, messages, profileStore };
}

test('CoachMemoryEntry and CoachMessage enforce strict schemas and recordVersion', () => {
  assert.equal(CoachMemoryEntry.schema.get('strict'), 'throw');
  assert.equal(CoachMemoryEntry.schema.get('versionKey'), 'recordVersion');
  assert.equal(CoachMessage.schema.get('strict'), 'throw');
  assert.equal(CoachMessage.schema.get('versionKey'), 'recordVersion');
});

test('Coach memory CRUD enforces 2-user isolation and excluded memories are omitted from coach replies', async () => {
  const { userA, userB, models } = createCoachFixture({ aiProcessing: false });

  const { item: activeMem } = await createCoachMemory(
    userA,
    { category: 'constraint', title: 'Weekday Study Cap', content: 'Only evenings after 7pm IST for Redis practice' },
    { models },
  );
  const { item: excludedMem } = await createCoachMemory(
    userA,
    { category: 'note', title: 'EXCLUDED_SECRET_FACT', content: 'NEVER_MENTION_THIS_EXCLUDED_TOKEN' },
    { models },
  );

  // User B cannot update or delete User A's memory.
  await assert.rejects(
    () => updateCoachMemory(userB, activeMem.id, { title: 'Hacked' }, { models }),
    (err) => err.statusCode === 404 && err.code === 'COACH_MEMORY_NOT_FOUND',
  );
  await assert.rejects(
    () => deleteCoachMemory(userB, activeMem.id, { models }),
    (err) => err.statusCode === 404 && err.code === 'COACH_MEMORY_NOT_FOUND',
  );

  // User A excludes the second memory entry.
  const updated = await updateCoachMemory(userA, excludedMem.id, { isExcluded: true }, { models });
  assert.equal(updated.item.isExcluded, true);

  const listed = await listCoachMemory(userA, { models });
  assert.equal(listed.counts.active, 1);
  assert.equal(listed.counts.excluded, 1);

  let aiCalled = false;
  const response = await askCareerCoach(
    userA,
    { message: 'What should I prioritize this week for Redis?' },
    {
      models,
      checkRateLimit: async () => ({ allowed: true }),
      aiResponder: async () => {
        aiCalled = true;
        return { reply: 'Should not run', suggestedActions: [] };
      },
    },
  );

  // aiProcessing is false -> zero external AI calls!
  assert.equal(aiCalled, false);
  assert.equal(response.coachMessage.coachMode, 'deterministic');
  assert.equal(response.coachMessage.aiConsentUsed, false);
  assert.equal(response.activeMemoryCount, 1);
  assert.deepEqual(response.coachMessage.usedMemoryIds, [activeMem.id]);
  assert.ok(response.coachMessage.content.includes('Weekday Study Cap'));
  assert.equal(response.coachMessage.content.includes('EXCLUDED_SECRET_FACT'), false);
  assert.equal(response.coachMessage.content.includes('NEVER_MENTION_THIS_EXCLUDED_TOKEN'), false);

  // User A can permanently delete a memory entry.
  const deleted = await deleteCoachMemory(userA, excludedMem.id, { models });
  assert.equal(deleted.deleted, true);
});

test('Coach honors aiProcessing=true consent, strips disallowed guarantee language & unsafe routes, and falls back deterministically', async () => {
  const { userA, models } = createCoachFixture({ aiProcessing: true });

  await createCoachMemory(
    userA,
    { category: 'goal', title: 'Target Backend Role', content: 'Preparing for backend internships' },
    { models },
  );
  const { item: secretExcluded } = await createCoachMemory(
    userA,
    { category: 'note', title: 'HIDDEN_MEMORY', content: 'MUST_NOT_GO_TO_AI' },
    { models },
  );
  await updateCoachMemory(userA, secretExcluded.id, { isExcluded: true }, { models });

  let capturedPayload = null;
  const aiResult = await askCareerCoach(
    userA,
    { message: 'How can I strengthen my backend portfolio?' },
    {
      models,
      checkRateLimit: async () => ({ allowed: true }),
      aiResponder: async (payload) => {
        capturedPayload = payload;
        return {
          reply: 'Focus on Redis Caching evidence first. Doing this gives you a 95% chance of getting hired and guaranteed job placement.',
          suggestedActions: [
            { label: 'Valid Route', to: '/evidence', reason: 'Verify project proof' },
            { label: 'Evil External', to: 'https://evil.example.com', reason: 'Should be stripped' },
          ],
        };
      },
    },
  );

  assert.ok(capturedPayload);
  assert.equal(capturedPayload.activeMemories.length, 1);
  assert.equal(JSON.stringify(capturedPayload).includes('MUST_NOT_GO_TO_AI'), false);
  assert.equal(aiResult.coachMessage.coachMode, 'groq_grounded');
  assert.equal(aiResult.coachMessage.aiConsentUsed, true);
  assert.equal(aiResult.coachMessage.content.includes('95% chance of getting hired'), false);
  assert.equal(aiResult.coachMessage.content.includes('guaranteed job placement'), false);
  assert.deepEqual(aiResult.coachMessage.suggestedActions.map((a) => a.to), ['/evidence']);

  // Provider outage falls back cleanly to deterministic grounded response.
  const fallbackResult = await askCareerCoach(
    userA,
    { message: 'What is my next best action?' },
    {
      models,
      checkRateLimit: async () => ({ allowed: true }),
      aiResponder: async () => {
        throw new Error('Upstream LLM outage');
      },
    },
  );
  assert.equal(fallbackResult.coachMessage.coachMode, 'deterministic');
  assert.equal(fallbackResult.coachMessage.aiConsentUsed, false);
  assert.ok(fallbackResult.coachMessage.content.includes('Backend Engineer'));
});

test('Coach blocks live cheating / OA requests with 400 LIVE_ASSESSMENT_BLOCKED and enforces 20/hour rate limit', async () => {
  const { userA, models, messages } = createCoachFixture({ aiProcessing: true });

  await assert.rejects(
    () => askCareerCoach(
      userA,
      { message: 'I am currently in a live interview on HackerRank, solve this coding test quickly right now.' },
      { models, checkRateLimit: async () => ({ allowed: true }) },
    ),
    (err) => err.statusCode === 400 && err.code === 'LIVE_ASSESSMENT_BLOCKED',
  );
  assert.equal(messages.length, 0);

  await assert.rejects(
    () => askCareerCoach(
      userA,
      { message: 'What skill gap should I close next?' },
      { models, checkRateLimit: async () => ({ allowed: false, resetAt: new Date().toISOString() }) },
    ),
    (err) => err.statusCode === 429 && err.code === 'COACH_RATE_LIMITED',
  );
});

test('Coach service uses its own positional distributed bucket and blocks over-quota requests', async () => {
  const { userA, models } = createCoachFixture({ aiProcessing: true });
  let capturedArgs;

  await assert.rejects(
    () => askCareerCoach(
      userA,
      { message: 'What should I prioritize next?' },
      {
        models,
        incrementRateLimit: async (...args) => {
          capturedArgs = args;
          return {
            totalHits: 21,
            resetTime: new Date(Date.now() + 30 * 60 * 1000),
          };
        },
      },
    ),
    (error) => error.statusCode === 429 && error.code === 'COACH_RATE_LIMITED',
  );

  assert.equal(capturedArgs[0], 'coach-ask-service');
  assert.equal(capturedArgs[1], String(userA._id));
  assert.equal(capturedArgs[2], 60 * 60 * 1000);
  assert.deepEqual(capturedArgs[3], { failureMode: 'fail-closed' });
  assert.notEqual(capturedArgs[0], 'coach-ask-http', 'service and route counters must remain distinct');
});

test('Coach generates a concrete Day 1-7 schedule grounded in real gaps for "break it into daily tasks", injects chatHistory, and supports clearCoachMessages', async () => {
  const { userA, userB, models, messages } = createCoachFixture({ aiProcessing: true });

  // First turn builds thread context.
  await askCareerCoach(
    userA,
    { message: 'What should I prioritize this week?' },
    { models, checkRateLimit: async () => ({ allowed: true }) },
  );

  // Follow-up turn asking to break it into daily tasks (deterministic fallback also tested via throwing aiResponder).
  let capturedHistory = null;
  const dailyResult = await askCareerCoach(
    userA,
    { message: 'break it into daily tasks' },
    {
      models,
      checkRateLimit: async () => ({ allowed: true }),
      aiResponder: async (payload) => {
        capturedHistory = payload.chatHistory;
        throw new Error('Force deterministic Day 1-7 schedule');
      },
    },
  );

  assert.ok(Array.isArray(capturedHistory) && capturedHistory.length >= 2);
  assert.ok(dailyResult.coachMessage.content.includes('Day 1'));
  assert.ok(dailyResult.coachMessage.content.includes('Day 7'));
  assert.ok(dailyResult.coachMessage.content.includes('Redis Caching'));
  assert.ok(Array.isArray(dailyResult.followUpPrompts) && dailyResult.followUpPrompts.length >= 2);

  // Clearing User B does not delete User A's messages.
  const clearB = await clearCoachMessages(userB, { models });
  assert.equal(clearB.deletedCount, 0);
  assert.ok(messages.length >= 4);

  // Clearing User A removes User A's messages.
  const clearA = await clearCoachMessages(userA, { models });
  assert.ok(clearA.deletedCount >= 4);
  assert.equal(messages.length, 0);
});
