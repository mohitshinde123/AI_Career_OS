/**
 * SSRF & External URL Safety Guard (Pure Modern JS).
 *
 * Enforces:
 *  - Scheme allowlist (`https:` / `http:` only; rejects `javascript:`, `data:`, `file:`, etc.)
 *  - No embedded credentials in URLs
 *  - Blocking of localhost, `.local`, `.internal`, `.localhost`, metadata hostnames
 *  - Blocking of direct IP literals and DNS-resolved IPv4/IPv6 private, loopback,
 *    link-local, CGNAT, multicast, and reserved ranges (including IPv4-mapped IPv6).
 *  - Safe outbound fetch with manual redirect re-validation to block redirect-based SSRF pivots.
 */

import dns from 'node:dns/promises';
import net from 'node:net';

const MAX_URL_LENGTH = 1000;
const GITHUB_REPO_PATH_REGEX = /^\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?)\/([A-Za-z0-9_.-]{1,100}?)(?:\.git)?\/?$/;

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata.goog',
  'metadata',
  'instance-data',
  '169.254.169.254',
]);

function ipv4ToInt(ip) {
  const parts = String(ip).split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return null;
  }
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
}

export function isPrivateIpv4(ip) {
  const int = ipv4ToInt(ip);
  if (int === null) return true;
  const first = (int >>> 24) & 0xff;
  const second = (int >>> 16) & 0xff;
  const third = (int >>> 8) & 0xff;

  if (first === 0) return true; // 0.0.0.0/8 "this network"
  if (first === 10) return true; // 10.0.0.0/8 RFC1918
  if (first === 100 && second >= 64 && second <= 127) return true; // 100.64.0.0/10 CGNAT
  if (first === 127) return true; // 127.0.0.0/8 loopback
  if (first === 169 && second === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (first === 172 && second >= 16 && second <= 31) return true; // 172.16.0.0/12 RFC1918
  if (first === 192 && second === 0 && (third === 0 || third === 2)) return true; // 192.0.0.0/24, 192.0.2.0/24
  if (first === 192 && second === 168) return true; // 192.168.0.0/16 RFC1918
  if (first === 198 && (second === 18 || second === 19)) return true; // 198.18.0.0/15 benchmark
  if (first === 198 && second === 51 && third === 100) return true; // TEST-NET-2
  if (first === 203 && second === 0 && third === 113) return true; // TEST-NET-3
  if (first >= 224) return true; // multicast & reserved (224.0.0.0/4+)
  return false;
}

function parseMappedIpv4FromIpv6Hex(hexTail) {
  const parts = hexTail.split(':').filter(Boolean);
  if (parts.length !== 2) return null;
  const hi = Number.parseInt(parts[0], 16);
  const lo = Number.parseInt(parts[1], 16);
  if (Number.isNaN(hi) || Number.isNaN(lo) || hi < 0 || hi > 0xffff || lo < 0 || lo > 0xffff) {
    return null;
  }
  return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
}

export function isPrivateOrBlockedIp(rawIp) {
  const ip = String(rawIp || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!ip) return true;

  // Strip IPv6 zone index if present (e.g., fe80::1%eth0)
  const cleanIp = ip.split('%')[0];
  const ipType = net.isIP(cleanIp);

  if (ipType === 4) {
    return isPrivateIpv4(cleanIp);
  }

  if (ipType === 6) {
    if (
      cleanIp === '::1'
      || cleanIp === '::'
      || cleanIp === '0:0:0:0:0:0:0:1'
      || cleanIp === '0:0:0:0:0:0:0:0'
    ) {
      return true;
    }

    // IPv4-mapped IPv6 (::ffff:127.0.0.1 or ::ffff:7f00:1)
    if (cleanIp.startsWith('::ffff:')) {
      const mapped = cleanIp.slice('::ffff:'.length);
      if (net.isIP(mapped) === 4) {
        return isPrivateIpv4(mapped);
      }
      const hexIpv4 = parseMappedIpv4FromIpv6Hex(mapped);
      return hexIpv4 ? isPrivateIpv4(hexIpv4) : true;
    }

    // 6to4 (2002::/16) or Teredo (2001:0000::/32) or documentation (2001:db8::/32)
    if (cleanIp.startsWith('2002:') || cleanIp.startsWith('2001:db8:') || cleanIp.startsWith('2001:0:')) {
      return true;
    }

    // Unique local (fc00::/7), link-local (fe80::/10), site-local (fec0::/10), multicast (ff00::/8)
    if (/^(fc|fd|fe[89ab]|fe[cdef]|ff)/i.test(cleanIp)) {
      return true;
    }

    return false;
  }

  return true;
}

export function validateExternalUrl(rawUrl, { requireHttps = false } = {}) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'URL is required.' };
  }
  if (trimmed.length > MAX_URL_LENGTH) {
    return { ok: false, error: `URL must be ${MAX_URL_LENGTH} characters or fewer.` };
  }
  if (/[\r\n\t\0]/.test(trimmed)) {
    return { ok: false, error: 'URL contains invalid control characters.' };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Enter a valid public URL.' };
  }

  const allowedProtocols = requireHttps ? ['https:'] : ['https:', 'http:'];
  if (!allowedProtocols.includes(parsed.protocol)) {
    return {
      ok: false,
      error: requireHttps
        ? 'Only public HTTPS URLs are permitted.'
        : 'Only http:// and https:// URLs are permitted.',
    };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: 'URLs must not contain embedded credentials.' };
  }

  const hostname = parsed.hostname.toLowerCase();
  const strippedHost = hostname.startsWith('[') && hostname.endsWith(']')
    ? hostname.slice(1, -1)
    : hostname;

  if (
    !strippedHost
    || BLOCKED_HOSTNAMES.has(strippedHost)
    || strippedHost.endsWith('.local')
    || strippedHost.endsWith('.internal')
    || strippedHost.endsWith('.localhost')
    || strippedHost.endsWith('.home.arpa')
    || !strippedHost.includes('.')
  ) {
    return { ok: false, error: 'Internal, localhost, or private network URLs are not allowed.' };
  }

  if (net.isIP(strippedHost)) {
    return { ok: false, error: 'Direct IP addresses are not allowed; provide a public domain.' };
  }

  return {
    ok: true,
    url: parsed.toString(),
    hostname: strippedHost,
    parsed,
  };
}

export function isSafeExternalUrl(rawUrl, options = {}) {
  return validateExternalUrl(rawUrl, options).ok;
}

export function parseSafeGitHubRepoUrl(rawUrl) {
  const checked = validateExternalUrl(rawUrl, { requireHttps: true });
  if (!checked.ok) return checked;

  const { parsed, hostname } = checked;
  if (hostname !== 'github.com' && hostname !== 'www.github.com') {
    return { ok: false, error: 'Enter a public GitHub repository URL (https://github.com/owner/repo).' };
  }

  if (parsed.search || parsed.hash) {
    return { ok: false, error: 'Provide the root GitHub repository URL without query strings or fragments.' };
  }

  const match = GITHUB_REPO_PATH_REGEX.exec(parsed.pathname);
  if (!match) {
    return { ok: false, error: 'Enter a root GitHub repository URL like https://github.com/owner/repository.' };
  }

  const owner = match[1];
  const repo = match[2];
  if (repo === '.' || repo === '..' || repo.includes('..')) {
    return { ok: false, error: 'Invalid GitHub repository name.' };
  }

  return {
    ok: true,
    owner,
    repo,
    canonicalUrl: `https://github.com/${owner}/${repo}`,
  };
}

export async function assertSafePublicUrl(rawUrl, { requireHttps = true, dnsLookupFn = dns.lookup } = {}) {
  const checked = validateExternalUrl(rawUrl, { requireHttps });
  if (!checked.ok) return checked;

  try {
    const records = await dnsLookupFn(checked.hostname, { all: true });
    const list = Array.isArray(records) ? records : [records];
    if (!list.length) {
      return { ok: false, error: 'Could not resolve the target host.' };
    }
    for (const record of list) {
      const address = record?.address;
      if (!address || isPrivateOrBlockedIp(address)) {
        return { ok: false, error: 'Target URL resolves to a blocked or private network address.' };
      }
    }
    return {
      ok: true,
      url: checked.url,
      hostname: checked.hostname,
      addresses: list.map((r) => r.address),
    };
  } catch {
    return { ok: false, error: 'Could not resolve the target domain over DNS.' };
  }
}

export async function safeFetchPublicUrl(
  rawUrl,
  {
    method = 'GET',
    headers = {},
    timeoutMs = 6000,
    maxRedirects = 3,
    requireHttps = true,
    dnsLookupFn = dns.lookup,
    fetchImpl = fetch,
  } = {},
) {
  let currentUrl = rawUrl;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const safeCheck = await assertSafePublicUrl(currentUrl, { requireHttps, dnsLookupFn });
    if (!safeCheck.ok) {
      const err = new Error(safeCheck.error || 'Blocked unsafe outbound URL.');
      err.statusCode = 400;
      err.code = 'UNSAFE_URL_BLOCKED';
      throw err;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let response;
    try {
      response = await fetchImpl(safeCheck.url, {
        method,
        headers,
        redirect: 'manual',
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers?.get?.('location');
      if (!location) {
        return response;
      }
      if (hop === maxRedirects) {
        const err = new Error('Too many redirects while checking external URL.');
        err.statusCode = 400;
        err.code = 'TOO_MANY_REDIRECTS';
        throw err;
      }
      currentUrl = new URL(location, safeCheck.url).toString();
      continue;
    }

    return response;
  }

  const err = new Error('Could not complete safe outbound request.');
  err.statusCode = 400;
  err.code = 'UNSAFE_URL_BLOCKED';
  throw err;
}
