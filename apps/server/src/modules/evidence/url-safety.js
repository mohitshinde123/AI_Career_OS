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
  '169.254.169.254',
]);

function ipv4ToInt(ip) {
  const parts = ip.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return null;
  }
  return (((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]) >>> 0;
}

function isPrivateIpv4(ip) {
  const int = ipv4ToInt(ip);
  if (int === null) return true;
  const first = (int >>> 24) & 0xff;
  const second = (int >>> 16) & 0xff;

  if (first === 0) return true; // 0.0.0.0/8
  if (first === 10) return true; // 10.0.0.0/8
  if (first === 127) return true; // 127.0.0.0/8 loopback
  if (first === 169 && second === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (first === 172 && second >= 16 && second <= 31) return true; // 172.16.0.0/12
  if (first === 192 && second === 168) return true; // 192.168.0.0/16
  if (first === 100 && second >= 64 && second <= 127) return true; // 100.64.0.0/10 CGNAT
  if (first === 192 && second === 0) return true; // 192.0.0.0/16 reserved
  if (first === 198 && (second === 18 || second === 19)) return true; // benchmark
  if (first >= 224) return true; // multicast & reserved
  return false;
}

export function isPrivateOrBlockedIp(rawIp) {
  const ip = String(rawIp || '').trim().toLowerCase();
  if (!ip) return true;

  const ipType = net.isIP(ip);
  if (ipType === 4) {
    return isPrivateIpv4(ip);
  }

  if (ipType === 6) {
    if (ip === '::1' || ip === '::' || ip === '0:0:0:0:0:0:0:1' || ip === '0:0:0:0:0:0:0:0') {
      return true;
    }
    if (ip.startsWith('::ffff:')) {
      const mapped = ip.slice('::ffff:'.length);
      if (net.isIP(mapped) === 4) {
        return isPrivateIpv4(mapped);
      }
      return true;
    }
    // fc00::/7 unique local, fe80::/10 link-local, ff00::/8 multicast
    if (/^(fc|fd|fe[89ab]|ff)/i.test(ip)) {
      return true;
    }
    return false;
  }

  return true;
}

export function validatePublicHttpsUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'URL is required.' };
  }
  if (trimmed.length > MAX_URL_LENGTH) {
    return { ok: false, error: `URL must be ${MAX_URL_LENGTH} characters or fewer.` };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Enter a valid HTTPS URL.' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only public HTTPS URLs are permitted.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: 'URLs must not contain embedded credentials.' };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.localhost') ||
    !hostname.includes('.')
  ) {
    return { ok: false, error: 'Internal, localhost, or private network URLs are not allowed.' };
  }

  const strippedHost = hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname;
  if (net.isIP(strippedHost)) {
    return { ok: false, error: 'Direct IP addresses are not allowed; provide a public HTTPS domain.' };
  }

  return {
    ok: true,
    url: parsed.toString(),
    hostname,
    parsed,
  };
}

export function parseGitHubRepoUrl(rawUrl) {
  const checked = validatePublicHttpsUrl(rawUrl);
  if (!checked.ok) {
    return checked;
  }

  const { parsed, hostname } = checked;
  if (hostname !== 'github.com' && hostname !== 'www.github.com') {
    return { ok: false, error: 'Enter a public GitHub repository URL (https://github.com/owner/repo).' };
  }

  if (parsed.search || parsed.hash) {
    return { ok: false, error: 'Provide the root repository URL without query strings or fragments.' };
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

export async function assertSafeOutboundUrl(rawUrl, dnsLookupFn = dns.lookup) {
  const checked = validatePublicHttpsUrl(rawUrl);
  if (!checked.ok) {
    return checked;
  }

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
