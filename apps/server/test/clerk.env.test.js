import test from 'node:test';
import assert from 'node:assert/strict';
import {
  inspectClerkKeyConfig,
  resolveAuthorizedParties,
} from '../src/config/clerk-env.js';

test('inspectClerkKeyConfig accepts matching development keys in development without warnings', () => {
  const result = inspectClerkKeyConfig({
    publishableKey: 'pk_test_example',
    secretKey: 'sk_test_example',
    nodeEnv: 'development',
  });
  assert.equal(result.configured, true);
  assert.equal(result.mode, 'development');
  assert.equal(result.warnings.length, 0);
});

test('inspectClerkKeyConfig accepts matching production keys in production without warnings', () => {
  const result = inspectClerkKeyConfig({
    publishableKey: 'pk_live_example',
    secretKey: 'sk_live_example',
    nodeEnv: 'production',
  });
  assert.equal(result.configured, true);
  assert.equal(result.mode, 'production');
  assert.equal(result.warnings.length, 0);
});

test('inspectClerkKeyConfig emits a warning when development keys are used under NODE_ENV=production', () => {
  const result = inspectClerkKeyConfig({
    publishableKey: 'pk_test_example',
    secretKey: 'sk_test_example',
    nodeEnv: 'production',
  });
  assert.equal(result.configured, true);
  assert.equal(result.mode, 'development');
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /pk_live_\/sk_live_/);
});

test('inspectClerkKeyConfig recovers cleanly from trailing whitespace-concatenated env text in CLERK_SECRET_KEY', () => {
  const result = inspectClerkKeyConfig({
    publishableKey: 'pk_test_clean_pub_key',
    secretKey: 'sk_test_clean_secret_token OTHER_ENV_VAR=accidental_trailing_value',
    nodeEnv: 'development',
  });
  assert.equal(result.configured, true);
  assert.equal(result.secretKey, 'sk_test_clean_secret_token');
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /CLERK_SECRET_KEY contained unexpected trailing whitespace/);
  assert.doesNotMatch(result.warnings[0], /sk_test_clean_secret_token/);
});

test('inspectClerkKeyConfig rejects mismatched, half-configured, or malformed Clerk keys', () => {
  assert.throws(() => inspectClerkKeyConfig({
    publishableKey: 'pk_live_example',
    secretKey: 'sk_test_example',
    nodeEnv: 'production',
  }), /Mismatched Clerk key environments/);

  assert.throws(() => inspectClerkKeyConfig({
    publishableKey: 'pk_test_example',
    secretKey: '',
    nodeEnv: 'development',
  }), /Incomplete Clerk configuration/);

  assert.throws(() => inspectClerkKeyConfig({
    publishableKey: 'invalid_key',
    secretKey: 'sk_test_example',
    nodeEnv: 'development',
  }), /Invalid Clerk key format/);
});

test('resolveAuthorizedParties normalizes origins and derives sibling preview URLs safely', () => {
  const parties = resolveAuthorizedParties({
    clientOrigin: 'http://localhost:5173/',
    port: 3000,
    appUrl: 'https://ais-dev-example123.asia-northeast1.run.app/',
    extraAuthorizedParties: 'https://talentbridge.app/dashboard, https://staging.talentbridge.app/',
  });

  assert.ok(parties.includes('http://localhost:5173'));
  assert.ok(parties.includes('http://localhost:3000'));
  assert.ok(parties.includes('http://127.0.0.1:3000'));
  assert.ok(parties.includes('https://ais-dev-example123.asia-northeast1.run.app'));
  assert.ok(parties.includes('https://ais-pre-example123.asia-northeast1.run.app'));
  assert.ok(parties.includes('https://talentbridge.app'));
  assert.ok(parties.includes('https://staging.talentbridge.app'));
});
