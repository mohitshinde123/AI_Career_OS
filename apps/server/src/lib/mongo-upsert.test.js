import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isDuplicateKeyError,
  upsertWithDuplicateKeyRetry,
} from './mongo-upsert.js';

test('isDuplicateKeyError detects MongoDB code 11000, nested cause, and E11000 message', () => {
  assert.equal(isDuplicateKeyError({ code: 11000 }), true);
  assert.equal(isDuplicateKeyError({ cause: { code: 11000 } }), true);
  assert.equal(isDuplicateKeyError(new Error('E11000 duplicate key error collection')), true);
  assert.equal(isDuplicateKeyError(new Error('Validation failed')), false);
  assert.equal(isDuplicateKeyError(null), false);
});

test('upsertWithDuplicateKeyRetry succeeds on first attempt without retry', async () => {
  const calls = [];
  const fakeModel = {
    async findOneAndUpdate(filter, update, options) {
      calls.push({ filter, update, options });
      return { _id: 'doc-1', ...filter };
    },
  };

  const result = await upsertWithDuplicateKeyRetry(
    fakeModel,
    { userId: 'u-1', roleId: 'full-stack-developer' },
    {
      $set: { computedAt: '2026-01-01T00:00:00.000Z' },
      $setOnInsert: { createdAt: '2026-01-01T00:00:00.000Z' },
    },
  );

  assert.equal(result._id, 'doc-1');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.upsert, true);
  assert.equal(calls[0].options.runValidators, true);
  assert.equal(calls[0].options.setDefaultsOnInsert, true);
});

test('upsertWithDuplicateKeyRetry retries once on E11000 and strips $setOnInsert', async () => {
  const calls = [];
  let attempt = 0;
  const fakeModel = {
    async findOneAndUpdate(filter, update, options) {
      attempt += 1;
      calls.push({ filter, update, options });
      if (attempt === 1) {
        const dupError = new Error('E11000 duplicate key error index: userId_1');
        dupError.code = 11000;
        throw dupError;
      }
      return { _id: 'doc-recovered', updated: true };
    },
  };

  const originalUpdate = {
    $set: { readinessScore: 42 },
    $setOnInsert: { userId: 'u-1' },
  };

  const result = await upsertWithDuplicateKeyRetry(
    fakeModel,
    { userId: 'u-1' },
    originalUpdate,
  );

  assert.deepEqual(result, { _id: 'doc-recovered', updated: true });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].options.upsert, true);
  assert.equal('$setOnInsert' in calls[0].update, true);
  assert.equal(calls[1].options.upsert, false);
  assert.equal(calls[1].options.setDefaultsOnInsert, false);
  assert.equal('$setOnInsert' in calls[1].update, false);
  assert.deepEqual(calls[1].update.$set, { readinessScore: 42 });
  // Ensure caller's original update object was not mutated
  assert.equal('$setOnInsert' in originalUpdate, true);
});

test('upsertWithDuplicateKeyRetry rethrows non-11000 errors without retrying', async () => {
  let attempts = 0;
  const fakeModel = {
    async findOneAndUpdate() {
      attempts += 1;
      const err = new Error('Database connection closed');
      err.code = 10107;
      throw err;
    },
  };

  await assert.rejects(
    () => upsertWithDuplicateKeyRetry(fakeModel, { userId: 'u-1' }, { $set: { a: 1 } }),
    /Database connection closed/,
  );
  assert.equal(attempts, 1);
});
