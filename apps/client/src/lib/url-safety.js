/**
 * Shared client-side URL safety & internal redirect sanitization helpers (Pure Modern JS, DOM-free).
 * Blocks javascript:/data: schemes, userinfo credentials, localhost, .local/.internal domains,
 * and private/loopback/link-local IPv4 & IPv6 literals.
 */

const BLOCKED_HOSTS = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
  '0.0.0.0',
  '127.0.0.1',
  '169.254.169.254',
]);

function isPrivateIpv4Literal(host) {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) return false;
  const octets = match.slice(1).map((n) => Number(n));
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = octets;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a >= 224) return true;
  return false;
}

export function isSafeExternalUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return false;

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  if (parsed.username || parsed.password) return false;

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return false;
  if (BLOCKED_HOSTS.has(host)) return false;
  if (
    host.endsWith('.local')
    || host.endsWith('.internal')
    || host.endsWith('.localhost')
  ) {
    return false;
  }
  if (isPrivateIpv4Literal(host)) return false;
  // Block raw IPv6 literals on external public links
  if (host.includes(':')) return false;
  if (!host.includes('.')) return false;

  return true;
}

/**
 * Validates an internal SPA redirect target (e.g. from ?redirect_url=...).
 * Rejects external origins, protocol-relative URLs (//evil.com), and backslash tricks.
 */
export function sanitizeRedirectPath(rawPath, fallback = '/dashboard') {
  if (typeof rawPath !== 'string') return fallback;
  const trimmed = rawPath.trim();
  if (!trimmed) return fallback;
  if (!trimmed.startsWith('/')) return fallback;
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return fallback;
  if (trimmed.includes('://') || /[\r\n]/.test(trimmed)) return fallback;
  if (trimmed.startsWith('/sign-in') || trimmed.startsWith('/sign-up')) return fallback;
  return trimmed;
}

export function buildSignInRedirectUrl(pathname = '', search = '') {
  const combined = `${pathname || ''}${search || ''}`;
  const safeTarget = sanitizeRedirectPath(combined, '');
  if (!safeTarget || safeTarget === '/') {
    return '/sign-in';
  }
  return `/sign-in?redirect_url=${encodeURIComponent(safeTarget)}`;
}
