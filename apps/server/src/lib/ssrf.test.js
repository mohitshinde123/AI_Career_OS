import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertSafePublicUrl,
  isPrivateIpv4,
  isPrivateOrBlockedIp,
  isSafeExternalUrl,
  parseSafeGitHubRepoUrl,
  safeFetchPublicUrl,
} from './ssrf.js';

test('isPrivateIpv4 and isPrivateOrBlockedIp block loopback, RFC1918, CGNAT, metadata, and private IPv6 / IPv4-mapped IPv6 ranges', () => {
  const blockedIps = [
    '0.0.0.0',
    '10.0.0.1',
    '10.255.255.254',
    '127.0.0.1',
    '127.0.1.1',
    '100.64.0.1',
    '100.127.255.254',
    '169.254.169.254',
    '172.16.0.1',
    '172.31.255.254',
    '192.168.1.1',
    '224.0.0.1',
    '240.0.0.1',
    '::1',
    '::',
    'fc00::1',
    'fd12:3456:789a::1',
    'fe80::1',
    'ff02::1',
    '::ffff:127.0.0.1',
    '::ffff:169.254.169.254',
    '::ffff:10.0.0.5',
    '::ffff:192.168.0.10',
  ];

  for (const ip of blockedIps) {
    assert.equal(isPrivateOrBlockedIp(ip), true, `Expected ${ip} to be blocked`);
  }

  assert.equal(isPrivateIpv4('140.82.121.3'), false);
  assert.equal(isPrivateOrBlockedIp('140.82.121.3'), false);
  assert.equal(isPrivateOrBlockedIp('8.8.8.8'), false);
  assert.equal(isPrivateOrBlockedIp('2606:2800:220:1:248:1893:25c8:1946'), false);
});

test('isSafeExternalUrl blocks dangerous schemes, credentials, localhost, private IPs, and allows public URLs', () => {
  const unsafe = [
    '',
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    'ftp://example.com/file',
    'https://user:pass@github.com/org/repo',
    'http://localhost:3000',
    'http://127.0.0.1:4000/api',
    'http://169.254.169.254/latest/meta-data/',
    'http://metadata.google.internal/computeMetadata/v1/',
    'https://10.0.0.4/internal',
    'https://[::1]/admin',
    'https://internal-host/secret',
    'https://service.local/api',
  ];

  for (const url of unsafe) {
    assert.equal(isSafeExternalUrl(url), false, `Expected ${url} to be rejected`);
  }

  assert.equal(isSafeExternalUrl('https://github.com/vercel/next.js'), true);
  assert.equal(isSafeExternalUrl('https://demo.talentbridge.dev/app'), true);
});

test('assertSafePublicUrl blocks DNS rebinding to private IPv4 and IPv6 addresses', async () => {
  const privateDns = async () => [{ address: '127.0.0.1', family: 4 }];
  const blocked = await assertSafePublicUrl('https://rebind.example.com/data', { dnsLookupFn: privateDns });
  assert.equal(blocked.ok, false);

  const mappedIpv6Dns = async () => [{ address: '::ffff:169.254.169.254', family: 6 }];
  const blockedV6 = await assertSafePublicUrl('https://rebind-v6.example.com', { dnsLookupFn: mappedIpv6Dns });
  assert.equal(blockedV6.ok, false);

  const publicDns = async () => [{ address: '140.82.121.3', family: 4 }];
  const allowed = await assertSafePublicUrl('https://api.github.com/repos/foo/bar', { dnsLookupFn: publicDns });
  assert.equal(allowed.ok, true);
  assert.equal(allowed.url, 'https://api.github.com/repos/foo/bar');
});

test('safeFetchPublicUrl blocks SSRF redirect pivots to cloud metadata endpoints', async () => {
  const publicDns = async () => [{ address: '93.184.216.34', family: 4 }];
  const mockFetch = async () => new Response(null, {
    status: 302,
    headers: { location: 'http://169.254.169.254/latest/meta-data/' },
  });

  await assert.rejects(
    () => safeFetchPublicUrl('https://demo.example.com/start', {
      dnsLookupFn: publicDns,
      fetchImpl: mockFetch,
    }),
    (err) => err.code === 'UNSAFE_URL_BLOCKED',
  );
});

test('parseSafeGitHubRepoUrl accepts canonical GitHub repos and rejects non-GitHub hosts', () => {
  const valid = parseSafeGitHubRepoUrl('https://github.com/TalentBridge-HQ/career-os.git');
  assert.equal(valid.ok, true);
  assert.equal(valid.owner, 'TalentBridge-HQ');
  assert.equal(valid.repo, 'career-os');
  assert.equal(valid.canonicalUrl, 'https://github.com/TalentBridge-HQ/career-os');

  assert.equal(parseSafeGitHubRepoUrl('https://evil.com/org/repo').ok, false);
  assert.equal(parseSafeGitHubRepoUrl('https://github.com/only-owner').ok, false);
  assert.equal(parseSafeGitHubRepoUrl('javascript:alert(1)').ok, false);
});
