import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  AI_BUSY_ERROR_MESSAGE,
  clearChatHistory,
  getChatState,
  mapHistoryForGemini,
  mapHistoryForOpenAICompatible,
  sendChatMessage,
} from './chat.service.js';
import { OFF_TOPIC_REFUSAL_REPLY } from '../../utils/careerGuidePrompt.js';
import { STARTER_PROMPTS } from '../../utils/careerGuideChips.js';
import {
  chatRouter,
  chatSendRateLimiter,
  createChatSendRateLimiter,
} from './chat.routes.js';

function createChain(result) {
  const chain = {
    sort() { return chain; },
    limit() { return chain; },
    select() { return chain; },
    lean() { return Promise.resolve(result); },
    then(resolve, reject) {
      return Promise.resolve(result).then(resolve, reject);
    },
  };
  return chain;
}

function createInMemoryChatModel(initialRows = []) {
  const rows = [...initialRows];
  let seq = 1;

  return {
    rows,
    find(filter = {}) {
      let filtered = rows.filter((row) =>
        String(row.ownerUserId) === String(filter.ownerUserId)
        && String(row.clerkUserId) === String(filter.clerkUserId),
      );
      let sortOrder = 1;
      let limitVal = Infinity;
      const chain = {
        sort(spec = {}) {
          sortOrder = spec.createdAt === -1 ? -1 : 1;
          return chain;
        },
        limit(n) {
          limitVal = n;
          return chain;
        },
        lean() {
          const ordered = [...filtered].sort((a, b) =>
            sortOrder * (a.createdAt.getTime() - b.createdAt.getTime()),
          );
          return Promise.resolve(ordered.slice(0, limitVal));
        },
      };
      return chain;
    },
    async create(doc) {
      const created = {
        _id: new mongoose.Types.ObjectId(),
        ...doc,
        createdAt: new Date(Date.now() + seq++ * 10),
      };
      rows.push(created);
      return created;
    },
    async deleteOne(filter = {}) {
      const idx = rows.findIndex(
        (row) =>
          String(row._id) === String(filter._id)
          && String(row.ownerUserId) === String(filter.ownerUserId),
      );
      if (idx >= 0) {
        rows.splice(idx, 1);
        return { deletedCount: 1 };
      }
      return { deletedCount: 0 };
    },
    async deleteMany(filter = {}) {
      const before = rows.length;
      for (let i = rows.length - 1; i >= 0; i -= 1) {
        if (
          String(rows[i].ownerUserId) === String(filter.ownerUserId)
          && String(rows[i].clerkUserId) === String(filter.clerkUserId)
        ) {
          rows.splice(i, 1);
        }
      }
      return { deletedCount: before - rows.length };
    },
  };
}

test('chat rate limiter returns standard error envelope and Retry-After before sending', async () => {
  const bucketHits = new Map();
  const store = {
    localKeys: false,
    prefix: 'chat-test:',
    init() {},
    async increment(key) {
      const totalHits = (bucketHits.get(key) || 0) + 1;
      bucketHits.set(key, totalHits);
      return { totalHits, resetTime: new Date(Date.now() + 60_000) };
    },
    async decrement() {},
    async resetKey() {},
  };
  const limiter = createChatSendRateLimiter({ limit: 1, store });
  const postRoute = chatRouter.stack.find(
    (layer) => layer.route?.path === '/' && layer.route.methods.post,
  )?.route;
  assert.ok(postRoute);
  const registeredHandlers = postRoute.stack.map((layer) => layer.handle);
  assert.ok(registeredHandlers.includes(chatSendRateLimiter));
  assert.ok(registeredHandlers.indexOf(chatSendRateLimiter) < registeredHandlers.length - 1);

  async function send(userId) {
    const req = {
      app: { get: () => 0 },
      baseUrl: '/api/chat',
      headers: {},
      ip: '192.0.2.11',
      method: 'POST',
      originalUrl: '/api/chat',
      path: '/',
      requestId: 'req-chat-limit',
      talentBridgeUser: { _id: userId },
      url: '/',
    };
    return new Promise((resolve, reject) => {
      const res = {
        headers: {},
        setHeader(name, value) { this.headers[name] = value; },
        append(name, value) {
          this.headers[name] = this.headers[name] ? `${this.headers[name]}, ${value}` : value;
        },
        status(code) { this.statusCode = code; return this; },
        json(body) {
          this.body = body;
          return resolve({ res: this, passed: false });
        },
      };
      limiter(req, res, (error) => {
        if (error) return reject(error);
        return resolve({ res, passed: true });
      });
    });
  }

  await send('chat-user-1');
  const blocked = await send('chat-user-1');
  const otherUser = await send('chat-user-2');

  assert.equal(blocked.passed, false);
  assert.equal(blocked.res.statusCode, 429);
  assert.equal(blocked.res.body.error.code, 'CHAT_RATE_LIMITED');
  assert.equal(typeof blocked.res.body.error.message, 'string');
  assert.ok(Number(blocked.res.headers['Retry-After']) > 0);
  assert.equal(otherUser.passed, true);
});

function createEmptyModels(ChatMessageModel) {
  return {
    ChatMessage: ChatMessageModel,
    CareerProfile: { findOne: () => createChain(null) },
    CareerGoal: { findOne: () => createChain(null) },
    SkillGapSnapshot: { findOne: () => createChain(null) },
    Roadmap: { findOne: () => createChain(null) },
    RoadmapNodeProgress: { find: () => createChain([]) },
    RoleRoadmapNode: { find: () => createChain([]) },
    EvidenceItem: { find: () => createChain([]) },
    InterviewEvaluation: { find: () => createChain([]) },
    ApplicationOutcome: { find: () => createChain([]) },
    CoachMemoryEntry: { find: () => createChain([]) },
  };
}

test('SDK role mapping strictly translates DB USER/ASSISTANT to Gemini and OpenAI-compatible roles', () => {
  const dbHistory = [
    { role: 'USER', content: 'Hello mentor' },
    { role: 'ASSISTANT', content: 'Hi! Let us check your role.' },
  ];

  assert.deepEqual(mapHistoryForGemini(dbHistory), [
    { role: 'user', parts: [{ text: 'Hello mentor' }] },
    { role: 'model', parts: [{ text: 'Hi! Let us check your role.' }] },
  ]);

  assert.deepEqual(mapHistoryForOpenAICompatible('SYS', dbHistory), [
    { role: 'system', content: 'SYS' },
    { role: 'user', content: 'Hello mentor' },
    { role: 'assistant', content: 'Hi! Let us check your role.' },
  ]);
});

test('brand-new empty user loads GET /chat and completes POST /chat without crashing', async () => {
  const user = {
    _id: new mongoose.Types.ObjectId(),
    clerkUserId: 'clerk_new_user',
    firstName: 'Riya',
  };
  const chatModel = createInMemoryChatModel();
  const models = createEmptyModels(chatModel);

  const initial = await getChatState(user, { models });
  assert.deepEqual(initial.messages, []);
  assert.equal(initial.contextSummary.targetRole, 'No target role yet');
  assert.equal(initial.contextSummary.skillGapCount, 0);
  assert.deepEqual(initial.quickReplies, [...STARTER_PROMPTS]);

  let receivedHistory = null;
  const sent = await sendChatMessage(
    user,
    { content: 'How can I improve my readiness score this week?' },
    {
      models,
      aiResponder: async ({ history }) => {
        receivedHistory = history;
        return 'First choose your target role in TalentBridge, then build one small starter project this week.';
      },
    },
  );

  assert.equal(sent.userMessage.role, 'USER');
  assert.equal(sent.assistantMessage.role, 'ASSISTANT');
  assert.equal(chatModel.rows.length, 2);
  assert.equal(receivedHistory.length, 1);
  assert.equal(sent.quickReplies.length, 3);
  assert.ok(sent.actionLinks.length >= 1 && sent.actionLinks.length <= 2);
});

test('POST /chat rejects empty and >2000 character messages with HTTP 400', async () => {
  const user = { _id: new mongoose.Types.ObjectId(), clerkUserId: 'clerk_val' };
  const models = createEmptyModels(createInMemoryChatModel());

  await assert.rejects(
    () => sendChatMessage(user, { content: '   ' }, { models }),
    (err) => err.statusCode === 400 && err.message === 'Please enter a message.',
  );

  await assert.rejects(
    () => sendChatMessage(user, { content: 'a'.repeat(2001) }, { models }),
    (err) => err.statusCode === 400 && /2000/.test(err.message),
  );
});

test('POST /chat caps history to last 12 chronological messages and handles AI outage cleanly with 502', async () => {
  const user = { _id: new mongoose.Types.ObjectId(), clerkUserId: 'clerk_hist' };
  const baseTime = Date.now() - 60_000;
  const seeded = [];
  for (let i = 0; i < 16; i += 1) {
    seeded.push({
      _id: new mongoose.Types.ObjectId(),
      ownerUserId: user._id,
      clerkUserId: user.clerkUserId,
      role: i % 2 === 0 ? 'USER' : 'ASSISTANT',
      content: `Turn ${i + 1}`,
      createdAt: new Date(baseTime + i * 1000),
    });
  }
  const chatModel = createInMemoryChatModel(seeded);
  const models = createEmptyModels(chatModel);

  let capturedHistory = [];
  await sendChatMessage(
    user,
    { content: 'Latest career question' },
    {
      models,
      aiResponder: async ({ history }) => {
        capturedHistory = history;
        return OFF_TOPIC_REFUSAL_REPLY;
      },
    },
  );

  assert.equal(capturedHistory.length, 12);
  assert.equal(capturedHistory[11].content, 'Latest career question');

  // Verify outage returns 502 and rolls back the orphaned user turn
  const countBeforeFailure = chatModel.rows.length;
  await assert.rejects(
    () =>
      sendChatMessage(
        user,
        { content: 'Trigger outage' },
        {
          models,
          aiResponder: async () => {
            throw new Error('Upstream timeout');
          },
        },
      ),
    (err) => err.statusCode === 502 && err.message === AI_BUSY_ERROR_MESSAGE,
  );
  assert.equal(chatModel.rows.length, countBeforeFailure);
});

test('GET and DELETE /chat strictly isolate users (no cross-user IDOR)', async () => {
  const userA = { _id: new mongoose.Types.ObjectId(), clerkUserId: 'clerk_user_a' };
  const userB = { _id: new mongoose.Types.ObjectId(), clerkUserId: 'clerk_user_b' };
  const chatModel = createInMemoryChatModel([
    {
      _id: new mongoose.Types.ObjectId(),
      ownerUserId: userA._id,
      clerkUserId: userA.clerkUserId,
      role: 'USER',
      content: 'User A private message',
      createdAt: new Date(),
    },
    {
      _id: new mongoose.Types.ObjectId(),
      ownerUserId: userB._id,
      clerkUserId: userB.clerkUserId,
      role: 'USER',
      content: 'User B private message',
      createdAt: new Date(),
    },
  ]);
  const models = createEmptyModels(chatModel);

  const stateA = await getChatState(userA, { models });
  assert.equal(stateA.messages.length, 1);
  assert.equal(stateA.messages[0].content, 'User A private message');

  const clearedA = await clearChatHistory(userA, { models });
  assert.deepEqual(clearedA, { cleared: true, deletedCount: 1 });

  const stateB = await getChatState(userB, { models });
  assert.equal(stateB.messages.length, 1);
  assert.equal(stateB.messages[0].content, 'User B private message');
});
