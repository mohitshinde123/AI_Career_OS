import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { verifyClerkWebhookSignature } from './clerk-webhook.service.js';
import { createApp } from '../../app.js';

const RAW_SECRET_BYTES = crypto.randomBytes(32);
const TEST_WEBHOOK_SECRET = `whsec_${RAW_SECRET_BYTES.toString('base64')}`;

function signSvixPayload({ body, svixId = 'msg_test_001', timestamp, secretBytes = RAW_SECRET_BYTES }) {
  const signed = `${svixId}.${timestamp}.${body}`;
  const sig = crypto.createHmac('sha256', secretBytes).update(signed, 'utf8').digest('base64');
  return {
    'svix-id': svixId,
    'svix-timestamp': String(timestamp),
    'svix-signature': `v1,${sig}`,
  };
}

test('verifyClerkWebhookSignature accepts valid Svix HMAC-SHA256 signatures and rotated multi-signature headers', () => {
  const now = 1_700_000_000;
  const body = JSON.stringify({ type: 'user.deleted', data: { id: 'user_123' } });
  const headers = signSvixPayload({ body, timestamp: now - 10 });

  const valid = verifyClerkWebhookSignature({
    rawBody: Buffer.from(body, 'utf8'),
    headers,
    secret: TEST_WEBHOOK_SECRET,
    nowSeconds: now,
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.svixId, 'msg_test_001');

  // Multiple space-separated signatures (key rotation scenario) must pass when any v1 matches.
  const rotatedHeaders = {
    ...headers,
    'svix-signature': `v1,${crypto.randomBytes(32).toString('base64')} ${headers['svix-signature']}`,
  };
  const rotatedValid = verifyClerkWebhookSignature({
    rawBody: Buffer.from(body, 'utf8'),
    headers: rotatedHeaders,
    secret: TEST_WEBHOOK_SECRET,
    nowSeconds: now,
  });
  assert.equal(rotatedValid.ok, true);
});

test('verifyClerkWebhookSignature rejects tampered body, wrong secret, stale/future timestamps, and missing headers', () => {
  const now = 1_700_000_000;
  const body = JSON.stringify({ type: 'user.deleted', data: { id: 'user_123' } });
  const headers = signSvixPayload({ body, timestamp: now });

  const tampered = verifyClerkWebhookSignature({
    rawBody: Buffer.from(JSON.stringify({ type: 'user.deleted', data: { id: 'user_999' } }), 'utf8'),
    headers,
    secret: TEST_WEBHOOK_SECRET,
    nowSeconds: now,
  });
  assert.equal(tampered.ok, false);
  assert.equal(tampered.statusCode, 401);
  assert.equal(tampered.code, 'WEBHOOK_INVALID_SIGNATURE');

  const wrongSecret = verifyClerkWebhookSignature({
    rawBody: Buffer.from(body, 'utf8'),
    headers,
    secret: `whsec_${crypto.randomBytes(32).toString('base64')}`,
    nowSeconds: now,
  });
  assert.equal(wrongSecret.ok, false);
  assert.equal(wrongSecret.statusCode, 401);

  const expiredHeaders = signSvixPayload({ body, timestamp: now - 301 });
  const expired = verifyClerkWebhookSignature({
    rawBody: Buffer.from(body, 'utf8'),
    headers: expiredHeaders,
    secret: TEST_WEBHOOK_SECRET,
    nowSeconds: now,
  });
  assert.equal(expired.ok, false);
  assert.equal(expired.statusCode, 401);
  assert.equal(expired.code, 'WEBHOOK_TIMESTAMP_OUT_OF_RANGE');

  const futureHeaders = signSvixPayload({ body, timestamp: now + 301 });
  const future = verifyClerkWebhookSignature({
    rawBody: Buffer.from(body, 'utf8'),
    headers: futureHeaders,
    secret: TEST_WEBHOOK_SECRET,
    nowSeconds: now,
  });
  assert.equal(future.ok, false);
  assert.equal(future.statusCode, 401);

  const missingHeaders = verifyClerkWebhookSignature({
    rawBody: Buffer.from(body, 'utf8'),
    headers: { 'svix-id': 'msg_1' },
    secret: TEST_WEBHOOK_SECRET,
    nowSeconds: now,
  });
  assert.equal(missingHeaders.ok, false);
  assert.equal(missingHeaders.statusCode, 400);
  assert.equal(missingHeaders.code, 'WEBHOOK_MISSING_HEADERS');

  const unconfigured = verifyClerkWebhookSignature({
    rawBody: Buffer.from(body, 'utf8'),
    headers,
    secret: '',
    nowSeconds: now,
  });
  assert.equal(unconfigured.ok, false);
  assert.equal(unconfigured.statusCode, 503);
  assert.equal(unconfigured.code, 'WEBHOOK_NOT_CONFIGURED');
});

test('POST /api/v1/webhooks/clerk receives raw JSON before express.json(), verifies Svix HMAC, and triggers user.deleted purge', async () => {
  const purgedClerkIds = [];
  const fixedNow = 1_700_000_000;

  const app = createApp({
    clerkWebhookOptions: {
      getSecret: () => TEST_WEBHOOK_SECRET,
      nowSecondsFn: () => fixedNow,
      purgeFn: async ({ clerkUserId }) => {
        purgedClerkIds.push(clerkUserId);
        return { totalDeleted: 17, alreadyDeleted: false, collectionCount: 17 };
      },
    },
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}/api/v1/webhooks/clerk`;

  try {
    // 1. Valid signed user.deleted webhook with non-canonical whitespace to prove raw bytes are preserved.
    const rawDeletePayload = '{ "type" : "user.deleted" , "data" : { "id" : "user_clerk_purge_1" } }';
    const validHeaders = signSvixPayload({ body: rawDeletePayload, timestamp: fixedNow });

    const okRes = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...validHeaders },
      body: rawDeletePayload,
    });
    const okJson = await okRes.json();
    assert.equal(okRes.status, 200);
    assert.equal(okJson.data.received, true);
    assert.equal(okJson.data.handled, true);
    assert.equal(okJson.data.purge.totalDeleted, 17);
    assert.deepEqual(purgedClerkIds, ['user_clerk_purge_1']);

    // 2. Tampered signature is rejected with 401 and never invokes purge.
    const badRes = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...validHeaders },
      body: JSON.stringify({ type: 'user.deleted', data: { id: 'user_victim_2' } }),
    });
    const badJson = await badRes.json();
    assert.equal(badRes.status, 401);
    assert.equal(badJson.error.code, 'WEBHOOK_INVALID_SIGNATURE');
    assert.deepEqual(purgedClerkIds, ['user_clerk_purge_1']);

    // 3. Valid unhandled event type returns 200 handled: false without purging.
    const otherPayload = JSON.stringify({ type: 'user.updated', data: { id: 'user_clerk_other' } });
    const otherHeaders = signSvixPayload({ body: otherPayload, svixId: 'msg_test_002', timestamp: fixedNow });
    const otherRes = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...otherHeaders },
      body: otherPayload,
    });
    const otherJson = await otherRes.json();
    assert.equal(otherRes.status, 200);
    assert.equal(otherJson.data.handled, false);
    assert.deepEqual(purgedClerkIds, ['user_clerk_purge_1']);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
