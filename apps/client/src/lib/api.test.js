import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, publicApiRequest } from './api.js';

function errorResponse(payload, retryAfter, status = 429) {
  return {
    ok: false,
    status,
    headers: new Headers(retryAfter ? { 'Retry-After': retryAfter } : {}),
    async json() {
      return payload;
    },
  };
}

test('API client parses legacy error strings and Retry-After seconds without retrying', async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    return errorResponse({ error: 'Please slow down.' }, '12');
  };

  try {
    await assert.rejects(
      () => publicApiRequest('/test'),
      (error) => error instanceof ApiError
        && error.message.includes('Please slow down.')
        && error.message.includes('Please wait ~12 seconds before trying again.')
        && error.retryAfterSeconds === 12,
    );
    assert.equal(fetchCalls, 1, '429 responses must not trigger an automatic retry');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('API client does not automatically retry 503 responses', async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    return errorResponse({
      error: { code: 'RATE_LIMIT_STORE_UNAVAILABLE', message: 'Rate limiting unavailable.' },
    }, null, 503);
  };

  try {
    await assert.rejects(
      () => publicApiRequest('/test'),
      (error) => error instanceof ApiError
        && error.status === 503
        && error.code === 'RATE_LIMIT_STORE_UNAVAILABLE',
    );
    assert.equal(fetchCalls, 1, '503 responses must not trigger an automatic retry');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('API client parses structured errors and HTTP-date Retry-After values', async () => {
  const originalFetch = globalThis.fetch;
  const retryAt = new Date(Date.now() + 5_000).toUTCString();
  globalThis.fetch = async () => errorResponse({
    error: {
      code: 'AI_RATE_LIMITED',
      message: 'AI quota reached.',
      details: { limit: 20 },
    },
  }, retryAt);

  try {
    await assert.rejects(
      () => publicApiRequest('/test'),
      (error) => {
        const remainingSeconds = Math.ceil((Date.parse(retryAt) - Date.now()) / 1000);
        return error instanceof ApiError
          && error.code === 'AI_RATE_LIMITED'
          && error.details.limit === 20
          && error.message.includes('AI quota reached.')
          && error.retryAfterSeconds >= Math.max(0, remainingSeconds - 1)
          && error.retryAfterSeconds <= 5;
      },
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

