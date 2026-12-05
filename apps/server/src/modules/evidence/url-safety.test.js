import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertSafeOutboundUrl,
  isPrivateOrBlockedIp,
  parseGitHubRepoUrl,
  validatePublicHttpsUrl,
} from './url-safety.js';

test('parseGitHubRepoUrl accepts valid public GitHub repository URLs', () => {
  const res = parseGitHubRepoUrl('https://github.com/octocat/hello-world');
  assert.equal(res.ok, true);
  assert.equal(res.owner, 'octocat');
  assert.equal(res.repo, 'hello-world');
  assert.equal(res.canonicalUrl, 'https://github.com/octocat/hello-world');

  const withGit = parseGitHubRepoUrl('https://github.com/octocat/hello-world.git/');
  assert.equal(withGit.ok, true);
  assert.equal(withGit.repo, 'hello-world');
});

test('parseGitHubRepoUrl rejects non-HTTPS, non-GitHub, subpaths, and query strings', () => {
  assert.equal(parseGitHubRepoUrl('http://github.com/octocat/hello-world').ok, false);
  assert.equal(parseGitHubRepoUrl('https://gitlab.com/octocat/hello-world').ok, false);
  assert.equal(parseGitHubRepoUrl('https://github.com/octocat/hello-world/issues').ok, false);
  assert.equal(parseGitHubRepoUrl('https://github.com/octocat/hello-world?tab=readme').ok, false);
  assert.equal(parseGitHubRepoUrl('javascript:alert(1)').ok, false);
});

test('validatePublicHttpsUrl blocks localhost, internal hostnames, credentials, and direct IPs', () => {
  assert.equal(validatePublicHttpsUrl('https://example.com/demo').ok, true);
  assert.equal(validatePublicHttpsUrl('http://example.com/demo').ok, false);
  assert.equal(validatePublicHttpsUrl('https://localhost:3000').ok, false);
  assert.equal(validatePublicHttpsUrl('https://169.254.169.254/latest/meta-data').ok, false);
  assert.equal(validatePublicHttpsUrl('https://127.0.0.1/admin').ok, false);
  assert.equal(validatePublicHttpsUrl('https://user:pass@example.com').ok, false);
  assert.equal(validatePublicHttpsUrl('https://metadata.google.internal').ok, false);
});

test('isPrivateOrBlockedIp blocks RFC1918, loopback, link-local, and private IPv6', () => {
  assert.equal(isPrivateOrBlockedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrBlockedIp('10.0.0.5'), true);
  assert.equal(isPrivateOrBlockedIp('172.16.0.1'), true);
  assert.equal(isPrivateOrBlockedIp('192.168.1.10'), true);
  assert.equal(isPrivateOrBlockedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrBlockedIp('::1'), true);
  assert.equal(isPrivateOrBlockedIp('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrBlockedIp('fe80::1'), true);
  assert.equal(isPrivateOrBlockedIp('fc00::1'), true);
  assert.equal(isPrivateOrBlockedIp('93.184.216.34'), false);
  assert.equal(isPrivateOrBlockedIp('2606:2800:220:1:248:1893:25c8:1946'), false);
});

test('assertSafeOutboundUrl blocks domains that resolve to private IPs (DNS rebinding guard)', async () => {
  const blocked = await assertSafeOutboundUrl('https://evil-rebind.example.com', async () => [
    { address: '169.254.169.254', family: 4 },
  ]);
  assert.equal(blocked.ok, false);

  const allowed = await assertSafeOutboundUrl('https://valid.example.com', async () => [
    { address: '93.184.216.34', family: 4 },
  ]);
  assert.equal(allowed.ok, true);
  assert.deepEqual(allowed.addresses, ['93.184.216.34']);
});
