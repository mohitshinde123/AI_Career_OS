import { databaseIsReady } from '../config/database.js';
import { ExternalCacheEntry } from '../models/ExternalCacheEntry.js';
import { RateLimitBucket } from '../models/RateLimitBucket.js';

const memoryCache = new Map();
const memoryRateBuckets = new Map();
const rateLimitStoreFailureLogAt = new Map();
const RATE_LIMIT_STORE_LOG_INTERVAL_MS = 60_000;

export class RateLimitStoreUnavailableError extends Error {
  constructor() {
    super('Rate limiting is temporarily unavailable. Please try again shortly.');
    this.name = 'RateLimitStoreUnavailableError';
    this.statusCode = 503;
    this.code = 'RATE_LIMIT_STORE_UNAVAILABLE';
  }
}

function validateFailureMode(failureMode) {
  if (failureMode !== 'fail-open' && failureMode !== 'fail-closed') {
    throw new TypeError("failureMode must be 'fail-open' or 'fail-closed'.");
  }
}

function reportRateLimitStoreFailure(prefix, failureMode, error, logger) {
  const namespace = String(prefix || 'default').trim().slice(0, 80) || 'default';
  const logKey = `${failureMode}:${namespace}`;
  const nowMs = Date.now();
  const lastLoggedAt = rateLimitStoreFailureLogAt.get(logKey) || 0;
  const record = {
    level: failureMode === 'fail-closed' ? 'error' : 'warn',
    event: 'rate_limit_store_unavailable',
    namespace,
    failureMode,
    errorName: error?.name || 'Error',
    errorCode: error?.code,
  };
  if (nowMs - lastLoggedAt >= RATE_LIMIT_STORE_LOG_INTERVAL_MS) {
    const writeLog = failureMode === 'fail-closed' ? logger?.error : logger?.warn;
    writeLog?.call(logger, JSON.stringify(record));
    rateLimitStoreFailureLogAt.set(logKey, nowMs);
  }

  if (failureMode === 'fail-closed') {
    throw new RateLimitStoreUnavailableError();
  }
}

function buildNamespacedKey(namespace, rawKey) {
  const safeNamespace = String(namespace || 'default').trim().slice(0, 80) || 'default';
  const safeKey = String(rawKey || '').trim().slice(0, 210);
  return `${safeNamespace}:${safeKey}`;
}

function pruneExpiredMemoryEntry(store, key, nowMs) {
  const entry = store.get(key);
  if (!entry) {
    return null;
  }
  if (entry.expiresAtMs <= nowMs) {
    store.delete(key);
    return null;
  }
  return entry;
}

export function resetInMemoryDistributedStores() {
  memoryCache.clear();
  memoryRateBuckets.clear();
  rateLimitStoreFailureLogAt.clear();
}

/**
 * Distributed TTL cache backed by MongoDB `external_cache_entries` with automatic
 * in-memory fallback when MongoDB is disconnected (e.g., offline hermetic tests).
 */
export async function getDistributedCache(
  namespace,
  rawKey,
  { nowMs = Date.now(), isDbReady = databaseIsReady, model = ExternalCacheEntry } = {},
) {
  const fullKey = buildNamespacedKey(namespace, rawKey);

  if (isDbReady()) {
    try {
      const doc = await model.findOne({
        key: fullKey,
        expiresAt: { $gt: new Date(nowMs) },
      }).lean();

      if (!doc) {
        return null;
      }

      return {
        data: doc.payload,
        cachedAt: doc.cachedAt ? new Date(doc.cachedAt).getTime() : nowMs,
        expiresAt: new Date(doc.expiresAt).getTime(),
        source: 'mongodb',
      };
    } catch {
      // Fall back to in-memory cache if a transient DB error occurs so callers degrade gracefully.
    }
  }

  const entry = pruneExpiredMemoryEntry(memoryCache, fullKey, nowMs);
  if (!entry) {
    return null;
  }

  return {
    data: entry.payload,
    cachedAt: entry.cachedAtMs,
    expiresAt: entry.expiresAtMs,
    source: 'memory',
  };
}

export async function setDistributedCache(
  namespace,
  rawKey,
  payload,
  ttlMs,
  { nowMs = Date.now(), isDbReady = databaseIsReady, model = ExternalCacheEntry } = {},
) {
  const fullKey = buildNamespacedKey(namespace, rawKey);
  const safeTtlMs = Math.max(1000, Number(ttlMs) || 60_000);
  const expiresAtMs = nowMs + safeTtlMs;
  const cachedAt = new Date(nowMs);
  const expiresAt = new Date(expiresAtMs);

  if (isDbReady()) {
    try {
      await model.findOneAndUpdate(
        { key: fullKey },
        {
          $set: {
            namespace: String(namespace || 'default').trim().slice(0, 80) || 'default',
            payload,
            cachedAt,
            expiresAt,
          },
          $setOnInsert: {
            key: fullKey,
          },
        },
        { upsert: true, returnDocument: 'after' },
      );
      return { source: 'mongodb', expiresAt: expiresAtMs };
    } catch {
      // Fall back to process memory on transient Mongo error.
    }
  }

  memoryCache.set(fullKey, {
    payload,
    cachedAtMs: nowMs,
    expiresAtMs,
  });
  return { source: 'memory', expiresAt: expiresAtMs };
}

export async function deleteDistributedCache(
  namespace,
  rawKey,
  { isDbReady = databaseIsReady, model = ExternalCacheEntry } = {},
) {
  const fullKey = buildNamespacedKey(namespace, rawKey);
  memoryCache.delete(fullKey);

  if (isDbReady()) {
    try {
      await model.deleteOne({ key: fullKey });
    } catch {
      // Best-effort cache eviction.
    }
  }
}

/**
 * Atomic fixed-window rate-limit counter backed by MongoDB `rate_limit_buckets`
 * with configurable in-memory fallback when MongoDB is unavailable.
 */
export async function incrementRateLimitBucket(
  prefix,
  rawKey,
  windowMs,
  {
    nowMs = Date.now(),
    isDbReady = databaseIsReady,
    model = RateLimitBucket,
    failureMode = 'fail-open',
    logger = console,
  } = {},
) {
  validateFailureMode(failureMode);
  const safePrefix = String(prefix || 'default').trim().slice(0, 80) || 'default';
  const fullKey = buildNamespacedKey(safePrefix, rawKey);
  const safeWindowMs = Math.max(1000, Number(windowMs) || 60_000);
  const nowDate = new Date(nowMs);
  const nextResetDate = new Date(nowMs + safeWindowMs);
  let storeFailure = null;
  let dbReady = false;

  try {
    dbReady = Boolean(isDbReady());
  } catch (error) {
    storeFailure = error;
  }

  if (dbReady && !storeFailure) {
    try {
      // 1. Atomic increment on active (non-expired) bucket.
      const incremented = await model.findOneAndUpdate(
        { key: fullKey, resetAt: { $gt: nowDate } },
        { $inc: { hits: 1 } },
        { returnDocument: 'after' },
      ).lean();

      if (incremented) {
        return {
          totalHits: incremented.hits,
          resetTime: new Date(incremented.resetAt),
          source: 'mongodb',
        };
      }

      // 2. Atomic reset if the bucket expired (or upsert a fresh bucket).
      try {
        const created = await model.findOneAndUpdate(
          {
            key: fullKey,
            $or: [
              { resetAt: { $lte: nowDate } },
              { resetAt: { $exists: false } },
            ],
          },
          {
            $set: {
              prefix: safePrefix,
              hits: 1,
              resetAt: nextResetDate,
              expiresAt: nextResetDate,
            },
            $setOnInsert: {
              key: fullKey,
            },
          },
          { upsert: true, returnDocument: 'after' },
        ).lean();

        return {
          totalHits: created.hits,
          resetTime: new Date(created.resetAt),
          source: 'mongodb',
        };
      } catch (err) {
        // Concurrent upsert race (E11000): bucket now exists & is active, so increment it.
        if (err?.code === 11000) {
          const retried = await model.findOneAndUpdate(
            { key: fullKey },
            { $inc: { hits: 1 } },
            { returnDocument: 'after' },
          ).lean();
          if (retried) {
            return {
              totalHits: retried.hits,
              resetTime: new Date(retried.resetAt),
              source: 'mongodb',
            };
          }
        }
        throw err;
      }
    } catch (error) {
      storeFailure = error;
    }
  } else if (!storeFailure) {
    storeFailure = new Error('MongoDB rate-limit store is unavailable.');
  }

  if (storeFailure) {
    reportRateLimitStoreFailure(prefix, failureMode, storeFailure, logger);
  }

  const existing = pruneExpiredMemoryEntry(memoryRateBuckets, fullKey, nowMs);
  if (existing) {
    existing.hits += 1;
    return {
      totalHits: existing.hits,
      resetTime: new Date(existing.expiresAtMs),
      source: 'memory',
    };
  }

  const expiresAtMs = nowMs + safeWindowMs;
  memoryRateBuckets.set(fullKey, {
    hits: 1,
    expiresAtMs,
  });
  return {
    totalHits: 1,
    resetTime: new Date(expiresAtMs),
    source: 'memory',
  };
}

export async function decrementRateLimitBucket(
  prefix,
  rawKey,
  {
    nowMs = Date.now(),
    isDbReady = databaseIsReady,
    model = RateLimitBucket,
    failureMode = 'fail-open',
    logger = console,
  } = {},
) {
  validateFailureMode(failureMode);
  const fullKey = buildNamespacedKey(prefix, rawKey);
  let storeFailure = null;
  let dbReady = false;

  try {
    dbReady = Boolean(isDbReady());
  } catch (error) {
    storeFailure = error;
  }

  if (dbReady && !storeFailure) {
    try {
      await model.findOneAndUpdate(
        { key: fullKey, hits: { $gt: 0 }, resetAt: { $gt: new Date(nowMs) } },
        { $inc: { hits: -1 } },
      );
      return;
    } catch (error) {
      storeFailure = error;
    }
  } else if (!storeFailure) {
    storeFailure = new Error('MongoDB rate-limit store is unavailable.');
  }

  if (storeFailure) {
    reportRateLimitStoreFailure(prefix, failureMode, storeFailure, logger);
  }

  const existing = pruneExpiredMemoryEntry(memoryRateBuckets, fullKey, nowMs);
  if (existing && existing.hits > 0) {
    existing.hits -= 1;
  }
}

export async function resetRateLimitBucket(
  prefix,
  rawKey,
  {
    isDbReady = databaseIsReady,
    model = RateLimitBucket,
    failureMode = 'fail-open',
    logger = console,
  } = {},
) {
  validateFailureMode(failureMode);
  const fullKey = buildNamespacedKey(prefix, rawKey);
  memoryRateBuckets.delete(fullKey);

  let storeFailure = null;
  let dbReady = false;
  try {
    dbReady = Boolean(isDbReady());
  } catch (error) {
    storeFailure = error;
  }

  if (dbReady && !storeFailure) {
    try {
      await model.deleteOne({ key: fullKey });
      return;
    } catch (error) {
      storeFailure = error;
    }
  } else if (!storeFailure) {
    storeFailure = new Error('MongoDB rate-limit store is unavailable.');
  }

  if (storeFailure) {
    reportRateLimitStoreFailure(prefix, failureMode, storeFailure, logger);
  }
}

/**
 * Creates a fresh `express-rate-limit` v8 compatible distributed store instance.
 * Each `rateLimit(...)` middleware must instantiate its own store with a unique `prefix`.
 */
export function createDistributedRateLimitStore({
  prefix = 'api',
  windowMs: defaultWindowMs = 60_000,
  isDbReady = databaseIsReady,
  model = RateLimitBucket,
  failureMode = 'fail-open',
  logger = console,
} = {}) {
  validateFailureMode(failureMode);
  let effectiveWindowMs = Math.max(1000, Number(defaultWindowMs) || 60_000);

  return {
    localKeys: false,
    prefix: `${prefix}:`,

    init(options) {
      if (options && typeof options.windowMs === 'number' && options.windowMs > 0) {
        effectiveWindowMs = options.windowMs;
      }
    },

    async increment(key) {
      const result = await incrementRateLimitBucket(prefix, key, effectiveWindowMs, {
        isDbReady,
        model,
        failureMode,
        logger,
      });
      return {
        totalHits: result.totalHits,
        resetTime: result.resetTime,
      };
    },

    async decrement(key) {
      await decrementRateLimitBucket(prefix, key, { isDbReady, model, failureMode, logger });
    },

    async resetKey(key) {
      await resetRateLimitBucket(prefix, key, { isDbReady, model, failureMode, logger });
    },
  };
}
