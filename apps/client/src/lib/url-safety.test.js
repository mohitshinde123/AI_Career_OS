import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSignInRedirectUrl,
  isSafeExternalUrl,
  sanitizeRedirectPath,
} from './url-safety.js';

test('isSafeExternalUrl allows valid public http/https URLs and blocks unsafe schemes and private hosts', () => {
  assert.equal(isSafeExternalUrl('https://github.com/octocat/hello-world'), true);
  assert.equal(isSafeExternalUrl('http://example.com/demo?ref=1'), true);
  assert.equal(isSafeExternalUrl('https://meet.google.com/abc-defg-hij'), true);

  // Blocked schemes
  assert.equal(isSafeExternalUrl('javascript:alert(1)'), false);
  assert.equal(isSafeExternalUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeExternalUrl('ftp://example.com/file'), false);
  assert.equal(isSafeExternalUrl(''), false);
  assert.equal(isSafeExternalUrl(null), false);

  // Blocked localhost, internal, and private IP ranges
  assert.equal(isSafeExternalUrl('http://localhost:3000/admin'), false);
  assert.equal(isSafeExternalUrl('http://127.0.0.1:8080'), false);
  assert.equal(isSafeExternalUrl('http://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isSafeExternalUrl('http://10.0.0.5/internal'), false);
  assert.equal(isSafeExternalUrl('http://172.16.0.1/status'), false);
  assert.equal(isSafeExternalUrl('http://192.168.1.10/panel'), false);
  assert.equal(isSafeExternalUrl('https://api.service.internal/v1'), false);
  assert.equal(isSafeExternalUrl('https://printer.local/config'), false);
  assert.equal(isSafeExternalUrl('http://[::1]:3000/'), false);
  assert.equal(isSafeExternalUrl('https://user:pass@example.com'), false);
});

test('sanitizeRedirectPath and buildSignInRedirectUrl preserve relative paths and block open redirects', () => {
  assert.equal(
    sanitizeRedirectPath('/proof/create?returnJobId=65f1234567890abcdef12345'),
    '/proof/create?returnJobId=65f1234567890abcdef12345',
  );
  assert.equal(sanitizeRedirectPath('https://evil.example/phish'), '/dashboard');
  assert.equal(sanitizeRedirectPath('//evil.example/phish'), '/dashboard');
  assert.equal(sanitizeRedirectPath('/\\evil.example'), '/dashboard');
  assert.equal(sanitizeRedirectPath('/sign-in'), '/dashboard');

  assert.equal(
    buildSignInRedirectUrl('/proof/create', '?returnJobId=abc123'),
    '/sign-in?redirect_url=%2Fproof%2Fcreate%3FreturnJobId%3Dabc123',
  );
  assert.equal(buildSignInRedirectUrl('/'), '/sign-in');
});
