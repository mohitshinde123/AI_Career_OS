import { env } from '../../config/env.js';
import {
  getDistributedCache,
  incrementRateLimitBucket,
  setDistributedCache,
} from '../../lib/distributed-store.js';
import {
  extractDependencyNamesFromPackageJson,
  extractDependencyNamesFromRequirementsTxt,
} from './evidence-verifier.engine.js';
import { assertSafeOutboundUrl, parseGitHubRepoUrl } from './url-safety.js';

const OUTBOUND_TIMEOUT_MS = 5000;
const MAX_BODY_BYTES = 256 * 1024; // 256 KB cap
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const USER_RATE_WINDOW_MS = 60 * 1000; // 1 minute
const USER_RATE_MAX_REQUESTS = 5;
const GITHUB_CACHE_NAMESPACE = 'github-repo-audit';
const GITHUB_USER_RATE_PREFIX = 'evidence-verify-user';

export class VerificationRateLimitError extends Error {
  constructor(retryAfterSeconds = 60) {
    super('Too many verification checks right now. Wait a moment before retrying.');
    this.name = 'VerificationRateLimitError';
    this.statusCode = 429;
    this.code = 'EVIDENCE_VERIFICATION_RATE_LIMITED';
    this.details = { retryAfterSeconds };
  }
}

export async function enforceUserVerificationRateLimit(userId, nowMs = Date.now()) {
  const key = String(userId || '').trim();
  if (!key) return;
  const bucket = await incrementRateLimitBucket(
    GITHUB_USER_RATE_PREFIX,
    key,
    USER_RATE_WINDOW_MS,
    { nowMs },
  );
  if (bucket.totalHits > USER_RATE_MAX_REQUESTS) {
    const resetMs = bucket.resetTime instanceof Date ? bucket.resetTime.getTime() : nowMs + USER_RATE_WINDOW_MS;
    const retryAfterSeconds = Math.max(1, Math.ceil((resetMs - nowMs) / 1000));
    throw new VerificationRateLimitError(retryAfterSeconds);
  }
}

async function readBoundedText(response, maxBytes = MAX_BODY_BYTES) {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        const remaining = maxBytes - (total - value.byteLength);
        if (remaining > 0) {
          chunks.push(value.slice(0, remaining));
        }
        await reader.cancel();
        break;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
}

async function safeFetchJson(url, headers = {}) {
  const safety = await assertSafeOutboundUrl(url);
  if (!safety.ok) {
    return { ok: false, status: 0, error: safety.error, data: null };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OUTBOUND_TIMEOUT_MS);

  try {
    const response = await fetch(safety.url, {
      method: 'GET',
      headers,
      redirect: 'manual',
      signal: controller.signal,
    });

    if (response.status >= 300 && response.status < 400) {
      return { ok: false, status: response.status, error: 'Unexpected redirect from API host.', data: null };
    }

    const text = await readBoundedText(response);
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }

    return {
      ok: response.ok,
      status: response.status,
      headers: response.headers,
      data,
    };
  } catch (error) {
    const isAbort = error?.name === 'AbortError';
    return {
      ok: false,
      status: 0,
      error: isAbort ? 'Outbound request timed out.' : 'Network error reaching remote host.',
      data: null,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function probePublicHttpsUrl(rawUrl) {
  if (!rawUrl) return null;

  let currentUrl = rawUrl;
  const maxRedirects = 2;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const safety = await assertSafeOutboundUrl(currentUrl);
    if (!safety.ok) {
      return { ok: false, statusCode: null, error: safety.error };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), OUTBOUND_TIMEOUT_MS);

    try {
      let response = await fetch(safety.url, {
        method: 'HEAD',
        redirect: 'manual',
        headers: {
          'User-Agent': 'TalentBridge-Evidence-Verifier/1.0',
          Accept: 'text/html,application/json;q=0.9,*/*;q=0.8',
        },
        signal: controller.signal,
      });

      if (response.status === 405 || response.status === 501) {
        response = await fetch(safety.url, {
          method: 'GET',
          redirect: 'manual',
          headers: {
            'User-Agent': 'TalentBridge-Evidence-Verifier/1.0',
            Range: 'bytes=0-1024',
          },
          signal: controller.signal,
        });
      }

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          return { ok: false, statusCode: response.status, error: 'Redirect response missing Location header.' };
        }
        if (hop === maxRedirects) {
          return { ok: false, statusCode: response.status, error: 'Too many redirects.' };
        }
        try {
          currentUrl = new URL(location, safety.url).toString();
        } catch {
          return { ok: false, statusCode: response.status, error: 'Invalid redirect URL.' };
        }
        continue;
      }

      if (response.status >= 200 && response.status < 400) {
        return { ok: true, statusCode: response.status, finalUrl: safety.url };
      }

      return {
        ok: false,
        statusCode: response.status,
        error: `Live URL returned HTTP ${response.status}.`,
      };
    } catch (error) {
      return {
        ok: false,
        inconclusive: true,
        statusCode: null,
        error: error?.name === 'AbortError'
          ? 'Live URL check timed out after 5 seconds.'
          : 'Could not reach the submitted URL right now.',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return { ok: false, statusCode: null, error: 'Too many redirects.' };
}

function buildGitHubHeaders() {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'TalentBridge-Evidence-Verifier/1.0',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${env.GITHUB_TOKEN}`;
  }
  return headers;
}

function decodeBase64Content(base64Str) {
  if (!base64Str || typeof base64Str !== 'string') return '';
  try {
    return Buffer.from(base64Str.replace(/\s+/g, ''), 'base64').toString('utf8');
  } catch {
    return '';
  }
}

export async function inspectPublicGitHubRepository(rawRepoUrl, { profileGithubUsername = '', skipCache = false } = {}) {
  const parsed = parseGitHubRepoUrl(rawRepoUrl);
  if (!parsed.ok) {
    return {
      accessible: false,
      error: parsed.error,
      repoUrl: rawRepoUrl,
    };
  }

  const cacheKey = `${parsed.owner.toLowerCase()}/${parsed.repo.toLowerCase()}`;
  const cached = !skipCache ? await getDistributedCache(GITHUB_CACHE_NAMESPACE, cacheKey) : null;
  if (cached && cached.data) {
    const normalizedUser = String(profileGithubUsername || '').trim().toLowerCase();
    const authorMatchedProfile = Boolean(
      normalizedUser && (
        String(cached.data.owner || '').toLowerCase() === normalizedUser ||
        (cached.data.commitAuthors || []).includes(normalizedUser)
      ),
    );
    return { ...cached.data, authorMatchedProfile, fromCache: true };
  }

  const headers = buildGitHubHeaders();
  const apiBase = `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}`;

  const repoRes = await safeFetchJson(apiBase, headers);
  if (repoRes.status === 403 || repoRes.status === 429) {
    return {
      accessible: false,
      inconclusive: true,
      inconclusiveReason: 'GitHub public API rate limit reached. Evidence has been saved and can be re-verified shortly.',
      repoUrl: parsed.canonicalUrl,
      owner: parsed.owner,
      repo: parsed.repo,
      httpStatus: repoRes.status,
    };
  }

  if (!repoRes.ok || !repoRes.data) {
    return {
      accessible: false,
      isPrivate: repoRes.status === 404,
      error: repoRes.status === 404
        ? 'GitHub repository was not found or is set to private.'
        : (repoRes.error || `GitHub returned HTTP ${repoRes.status}.`),
      repoUrl: parsed.canonicalUrl,
      owner: parsed.owner,
      repo: parsed.repo,
      httpStatus: repoRes.status || null,
    };
  }

  const repoData = repoRes.data;
  const [langsRes, commitsRes, readmeRes, pkgRes, reqTxtRes] = await Promise.all([
    safeFetchJson(`${apiBase}/languages`, headers),
    safeFetchJson(`${apiBase}/commits?per_page=10`, headers),
    safeFetchJson(`${apiBase}/readme`, headers),
    safeFetchJson(`${apiBase}/contents/package.json`, headers),
    safeFetchJson(`${apiBase}/contents/requirements.txt`, headers),
  ]);

  const detectedLanguages = langsRes.ok && langsRes.data && typeof langsRes.data === 'object'
    ? Object.keys(langsRes.data)
    : (repoData.language ? [repoData.language] : []);

  const commits = Array.isArray(commitsRes.data) ? commitsRes.data : [];
  const commitAuthors = [...new Set(
    commits
      .map((c) => String(c?.author?.login || '').trim().toLowerCase())
      .filter(Boolean),
  )];

  const readmeText = readmeRes.ok && readmeRes.data?.content
    ? decodeBase64Content(readmeRes.data.content)
    : '';
  const readmeBytes = readmeRes.ok
    ? Number(readmeRes.data?.size || Buffer.byteLength(readmeText, 'utf8'))
    : 0;

  const detectedDependencies = new Set();
  if (pkgRes.ok && pkgRes.data?.content) {
    try {
      const parsedPkg = JSON.parse(decodeBase64Content(pkgRes.data.content));
      for (const dep of extractDependencyNamesFromPackageJson(parsedPkg)) {
        detectedDependencies.add(dep);
      }
    } catch {
      // Ignore malformed package.json
    }
  }
  if (reqTxtRes.ok && reqTxtRes.data?.content) {
    const reqText = decodeBase64Content(reqTxtRes.data.content);
    for (const dep of extractDependencyNamesFromRequirementsTxt(reqText)) {
      detectedDependencies.add(dep);
    }
  }

  const normalizedUser = String(profileGithubUsername || '').trim().toLowerCase();
  const canonicalOwner = String(repoData.owner?.login || parsed.owner);
  const canonicalRepo = String(repoData.name || parsed.repo);
  const authorMatchedProfile = Boolean(
    normalizedUser && (canonicalOwner.toLowerCase() === normalizedUser || commitAuthors.includes(normalizedUser)),
  );

  const metadata = {
    accessible: true,
    isPrivate: Boolean(repoData.private),
    repoUrl: `https://github.com/${canonicalOwner}/${canonicalRepo}`,
    owner: canonicalOwner,
    repo: canonicalRepo,
    defaultBranch: String(repoData.default_branch || 'main'),
    isFork: Boolean(repoData.fork),
    pushedAt: repoData.pushed_at ? new Date(repoData.pushed_at) : null,
    commitCountChecked: commits.length,
    commitAuthors,
    detectedLanguages,
    detectedDependencies: [...detectedDependencies].sort(),
    readmePresent: Boolean(readmeRes.ok && readmeBytes > 0),
    readmeBytes,
    description: String(repoData.description || '').slice(0, 500),
    authorMatchedProfile,
    httpStatus: 200,
  };

  await setDistributedCache(GITHUB_CACHE_NAMESPACE, cacheKey, metadata, CACHE_TTL_MS);
  return metadata;
}
