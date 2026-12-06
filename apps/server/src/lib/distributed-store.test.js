import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDistributedRateLimitStore,
  decrementRateLimitBucket,
  deleteDistributedCache,
  getDistributedCache,
  incrementRateLimitBucket,
  RateLimitStoreUnavailableError,
  resetInMemoryDistributedStores,
  resetRateLimitBucket,
  setDistributedCache,
} from './distributed-store.js';
import { ExternalCacheEntry } from '../models/ExternalCacheEntry.js';
import { RateLimitBucket } from '../models/RateLimitBucket.js';
import {
  enforceUserVerificationRateLimit,
  VerificationRateLimitError,
} from '../modules/evidence/github-evidence-verifier.service.js';

test('ExternalCacheEntry and RateLimitBucket enforce strict schemas, recordVersion, and TTL indexes', () => {
  assert.equal(ExternalCacheEntry.schema.get('strict'), 'throw');
  assert.equal(ExternalCacheEntry.schema.get('versionKey'), 'recordVersion');
  const cacheTtl = ExternalCacheEntry.schema.indexes().find(([fields, opts]) => fields.expiresAt === 1 && opts.expireAfterSeconds === 0);
  assert.ok(cacheTtl, 'ExternalCacheEntry must declare TTL index { expiresAt: 1 }, { expireAfterSeconds: 0 }');

  assert.equal(RateLimitBucket.schema.get('strict'), 'throw');
  assert.equal(RateLimitBucket.schema.get('versionKey'), 'recordVersion');
  const bucketTtl = RateLimitBucket.schema.indexes().find(([fields, opts]) => fields.expiresAt === 1 && opts.expireAfterSeconds === 0);
  assert.ok(bucketTtl, 'RateLimitBucket must declare TTL index { expiresAt: 1 }, { expireAfterSeconds: 0 }');
});

test('distributed cache falls back to in-memory TTL store when database is disconnected', async () => {
  resetInMemoryDistributedStores();
  const offline = () => false;
  const t0 = 1_700_000_000_000;

  const setResult = await setDistributedCache('github-repo-audit', 'octocat/demo', { stars: 12 }, 5_000, {
    nowMs: t0,
    isDbReady: offline,
  });
  assert.equal(setResult.source, 'memory');

  const hit = await getDistributedCache('github-repo-audit', 'octocat/demo', {
    nowMs: t0 + 2_000,
    isDbReady: offline,
  });
  assert.equal(hit.source, 'memory');
  assert.deepEqual(hit.data, { stars: 12 });

  const expired = await getDistributedCache('github-repo-audit', 'octocat/demo', {
    nowMs: t0 + 6_000,
    isDbReady: offline,
  });
  assert.equal(expired, null);

  await setDistributedCache('github-repo-audit', 'octocat/demo', { stars: 99 }, 10_000, {
    nowMs: t0,
    isDbReady: offline,
  });
  await deleteDistributedCache('github-repo-audit', 'octocat/demo', { isDbReady: offline });
  assert.equal(
    await getDistributedCache('github-repo-audit', 'octocat/demo', { nowMs: t0 + 100, isDbReady: offline }),
    null,
  );
});

test('distributed rate-limit bucket handles increment, decrement, window expiry, and reset offline', async () => {
  resetInMemoryDistributedStores();
  const offline = () => false;
  const t0 = 1_700_000_000_000;

  const r1 = await incrementRateLimitBucket('test-api', 'ip-1', 10_000, { nowMs: t0, isDbReady: offline });
  const r2 = await incrementRateLimitBucket('test-api', 'ip-1', 10_000, { nowMs: t0 + 1_000, isDbReady: offline });
  assert.equal(r1.totalHits, 1);
  assert.equal(r2.totalHits, 2);
  assert.ok(r2.resetTime instanceof Date);
  assert.equal(r2.resetTime.getTime(), t0 + 10_000);

  await decrementRateLimitBucket('test-api', 'ip-1', { nowMs: t0 + 1_500, isDbReady: offline });
  const r3 = await incrementRateLimitBucket('test-api', 'ip-1', 10_000, { nowMs: t0 + 2_000, isDbReady: offline });
  assert.equal(r3.totalHits, 2);

  // After window expires, counter resets cleanly to 1.
  const rExpired = await incrementRateLimitBucket('test-api', 'ip-1', 10_000, { nowMs: t0 + 11_000, isDbReady: offline });
  assert.equal(rExpired.totalHits, 1);

  await resetRateLimitBucket('test-api', 'ip-1', { isDbReady: offline });
  const rReset = await incrementRateLimitBucket('test-api', 'ip-1', 10_000, { nowMs: t0 + 11_500, isDbReady: offline });
  assert.equal(rReset.totalHits, 1);
});

test('rate-limit store supports logged fail-open fallback and fail-closed 503 errors', async () => {
  resetInMemoryDistributedStores();
  const logs = [];
  const logger = {
    warn: (record) => logs.push(JSON.parse(record)),
    error: (record) => logs.push(JSON.parse(record)),
  };

  const fallback = await incrementRateLimitBucket('fail-open-test', 'user-1', 60_000, {
    isDbReady: () => false,
    logger,
  });
  assert.equal(fallback.source, 'memory');
  assert.equal(logs[0].event, 'rate_limit_store_unavailable');
  assert.equal(logs[0].level, 'warn');
  assert.equal(logs[0].failureMode, 'fail-open');

  await assert.rejects(
    () => incrementRateLimitBucket('fail-closed-test', 'user-1', 60_000, {
      isDbReady: () => true,
      model: {
        findOneAndUpdate() {
          return { lean: async () => { throw new Error('Mongo unavailable'); } };
        },
      },
      failureMode: 'fail-closed',
      logger,
    }),
    (error) => error instanceof RateLimitStoreUnavailableError
      && error.statusCode === 503
      && error.code === 'RATE_LIMIT_STORE_UNAVAILABLE',
  );
  assert.equal(logs[1].level, 'error');
  assert.equal(logs[1].failureMode, 'fail-closed');
  assert.equal(logs[1].errorName, 'Error');
});

test('distributed MongoDB path uses atomic findOneAndUpdate and handles E11000 concurrent upsert race', async () => {
  const rows = new Map();
  let simulateDuplicateOnce = true;

  const mockBucketModel = {
    findOneAndUpdate(filter, update, opts = {}) {
      return {
        async lean() {
          const existing = rows.get(filter.key);
          if (filter.resetAt?.$gt) {
            if (existing && existing.resetAt > filter.resetAt.$gt) {
              existing.hits += update.$inc?.hits || 0;
              return { ...existing };
            }
            return null;
          }

          if (opts.upsert && simulateDuplicateOnce) {
            simulateDuplicateOnce = false;
            rows.set(filter.key, {
              key: filter.key,
              prefix: update.$set.prefix,
              hits: 1,
              resetAt: update.$set.resetAt,
              expiresAt: update.$set.expiresAt,
            });
            const dupErr = new Error('E11000 duplicate key');
            dupErr.code = 11000;
            throw dupErr;
          }

          if (opts.upsert) {
            const next = {
              key: filter.key,
              prefix: update.$set.prefix,
              hits: update.$set.hits,
              resetAt: update.$set.resetAt,
              expiresAt: update.$set.expiresAt,
            };
            rows.set(filter.key, next);
            return { ...next };
          }

          if (existing && update.$inc?.hits) {
            existing.hits += update.$inc.hits;
            return { ...existing };
          }
          return null;
        },
      };
    },
    async deleteOne(filter) {
      rows.delete(filter.key);
    },
  };

  const t0 = 1_700_000_000_000;
  const raced = await incrementRateLimitBucket('api-global', 'client-a', 60_000, {
    nowMs: t0,
    isDbReady: () => true,
    model: mockBucketModel,
  });
  assert.equal(raced.source, 'mongodb');
  assert.equal(raced.totalHits, 2);

  const next = await incrementRateLimitBucket('api-global', 'client-a', 60_000, {
    nowMs: t0 + 1_000,
    isDbReady: () => true,
    model: mockBucketModel,
  });
  assert.equal(next.source, 'mongodb');
  assert.equal(next.totalHits, 3);
});

test('createDistributedRateLimitStore satisfies express-rate-limit v8 store interface', async () => {
  resetInMemoryDistributedStores();
  const store = createDistributedRateLimitStore({
    prefix: 'erl-test',
    windowMs: 30_000,
    isDbReady: () => false,
  });

  assert.equal(store.localKeys, false);
  store.init({ windowMs: 15_000 });

  const first = await store.increment('user-42');
  const second = await store.increment('user-42');
  assert.equal(first.totalHits, 1);
  assert.equal(second.totalHits, 2);
  assert.ok(second.resetTime instanceof Date);

  await store.decrement('user-42');
  const third = await store.increment('user-42');
  assert.equal(third.totalHits, 2);

  await store.resetKey('user-42');
  const afterReset = await store.increment('user-42');
  assert.equal(afterReset.totalHits, 1);
});

test('enforceUserVerificationRateLimit enforces 5/min cap via distributed store and resets after window', async () => {
  resetInMemoryDistributedStores();
  const t0 = 1_700_500_000_000;

  for (let i = 0; i < 5; i += 1) {
    await enforceUserVerificationRateLimit('user-verify-1', t0 + i * 1_000);
  }

  await assert.rejects(
    () => enforceUserVerificationRateLimit('user-verify-1', t0 + 6_000),
    (err) => err instanceof VerificationRateLimitError && err.statusCode === 429 && err.code === 'EVIDENCE_VERIFICATION_RATE_LIMITED',
  );

  // Another user is unaffected.
  await enforceUserVerificationRateLimit('user-verify-2', t0 + 6_000);

  // Original user can verify again after the 60s window rolls over.
  await enforceUserVerificationRateLimit('user-verify-1', t0 + 61_000);
});
