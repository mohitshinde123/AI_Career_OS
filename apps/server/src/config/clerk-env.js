/**
 * Validates and normalizes Clerk key and authorized-party configuration at server startup.
 * Never returns or logs raw key material.
 */

const CLERK_PUB_TOKEN_RE = /^pk_(test|live)_[A-Za-z0-9+/=_-]+$/;
const CLERK_SEC_TOKEN_RE = /^sk_(test|live)_[A-Za-z0-9+/=_-]+$/;

function normalizeClerkKey(rawValue, tokenPattern, envVarName) {
  const trimmed = String(rawValue || '').trim();
  if (!trimmed) {
    return { value: '', warning: null };
  }

  if (!/\s/.test(trimmed)) {
    return { value: trimmed, warning: null };
  }

  const [leadingToken] = trimmed.split(/\s+/);
  if (leadingToken && tokenPattern.test(leadingToken)) {
    return {
      value: leadingToken,
      warning: `[TalentBridge][Clerk] ${envVarName} contained unexpected trailing whitespace/text; using the leading key token. Clean up ${envVarName} in your environment settings.`,
    };
  }

  return { value: trimmed, warning: null };
}

function toOrigin(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    return new URL(withScheme).origin;
  } catch {
    return '';
  }
}

export function resolveAuthorizedParties({
  clientOrigin = '',
  port = 3000,
  appUrl = '',
  sharedAppUrl = '',
  renderExternalUrl = '',
  vercelUrl = '',
  extraAuthorizedParties = '',
} = {}) {
  const origins = new Set();

  const addOrigin = (raw) => {
    const origin = toOrigin(raw);
    if (origin) origins.add(origin);
  };

  addOrigin(clientOrigin);
  if (port) {
    origins.add(`http://localhost:${port}`);
    origins.add(`http://127.0.0.1:${port}`);
  }
  addOrigin(appUrl);
  addOrigin(sharedAppUrl);
  addOrigin(renderExternalUrl);
  addOrigin(vercelUrl);

  for (const entry of String(extraAuthorizedParties || '').split(',')) {
    addOrigin(entry);
  }

  // Derive the trusted sibling preview origin (ais-dev <-> ais-pre) from configured
  // environment URLs so both development and shared preview URLs pass Clerk azp checks
  // without trusting incoming Host headers.
  for (const existing of Array.from(origins)) {
    const match = existing.match(/^https:\/\/ais-(dev|pre)-(.+\.run\.app)$/i);
    if (match) {
      const siblingPrefix = match[1].toLowerCase() === 'dev' ? 'pre' : 'dev';
      origins.add(`https://ais-${siblingPrefix}-${match[2]}`);
    }
  }

  return Array.from(origins);
}

export function inspectClerkKeyConfig({
  publishableKey = '',
  secretKey = '',
  nodeEnv = 'development',
} = {}) {
  const normalizedPub = normalizeClerkKey(
    publishableKey,
    CLERK_PUB_TOKEN_RE,
    'CLERK_PUBLISHABLE_KEY',
  );
  const normalizedSec = normalizeClerkKey(
    secretKey,
    CLERK_SEC_TOKEN_RE,
    'CLERK_SECRET_KEY',
  );

  const pub = normalizedPub.value;
  const sec = normalizedSec.value;
  const warnings = [normalizedPub.warning, normalizedSec.warning].filter(Boolean);

  if (!pub && !sec) {
    return {
      configured: false,
      mode: 'none',
      publishableKey: '',
      secretKey: '',
      warnings:
        nodeEnv === 'production'
          ? [...warnings, 'Clerk authentication keys are not configured while NODE_ENV=production.']
          : warnings,
    };
  }

  if (!pub || !sec) {
    throw new Error(
      'Incomplete Clerk configuration: both CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY must be set together.',
    );
  }

  const pubMode = CLERK_PUB_TOKEN_RE.test(pub)
    ? (pub.startsWith('pk_live_') ? 'production' : 'development')
    : 'invalid';

  const secMode = CLERK_SEC_TOKEN_RE.test(sec)
    ? (sec.startsWith('sk_live_') ? 'production' : 'development')
    : 'invalid';

  if (pubMode === 'invalid' || secMode === 'invalid') {
    throw new Error(
      'Invalid Clerk key format: CLERK_PUBLISHABLE_KEY must start with pk_test_ or pk_live_ and CLERK_SECRET_KEY must start with sk_test_ or sk_live_.',
    );
  }

  if (pubMode !== secMode) {
    throw new Error(
      `Mismatched Clerk key environments: publishable key is ${pubMode} but secret key is ${secMode}. Both keys must belong to the same Clerk instance.`,
    );
  }

  if (nodeEnv === 'production' && pubMode === 'development') {
    warnings.push(
      '[TalentBridge][Clerk] Server is running with NODE_ENV=production using Clerk development keys (pk_test_/sk_test_). Switch to pk_live_/sk_live_ production keys in the Clerk Dashboard before public launch.',
    );
  }

  return {
    configured: true,
    mode: pubMode,
    publishableKey: pub,
    secretKey: sec,
    warnings,
  };
}
