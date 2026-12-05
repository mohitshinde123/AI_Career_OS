/**
 * Verified Proof Dossier & Verified Jobs Proof-Application Service (Pure Modern JS).
 *
 * Security invariants enforced:
 *  1. `email` is excluded from `ProofDossier` via Mongoose `select: false` AND strictly omitted
 *     from the `toPublicDossier` allowlist — public visitors and `/p/:handle` NEVER receive private emails.
 *  2. Outbound GitHub/demo URL verification goes through `ssrf.js` (`assertSafePublicUrl`,
 *     `parseSafeGitHubRepoUrl`, `safeFetchPublicUrl`) blocking DNS/IPv4/IPv6 private ranges & redirect pivots.
 *  3. Every external link returned by `toPublicDossier` is filtered through `isSafeExternalUrl`.
 *  4. Candidate mutations attach `userId`, `ownerUserId`, and `clerkUserId`; employer review routes
 *     enforce `employerId: organization._id` scoping via `resolveActiveEmployerContext`.
 */

import { ProofDossier } from '../../models/ProofDossier.js';
import { VerifiedJobApplication } from '../../models/VerifiedJobApplication.js';
import { EmployerJobPosting } from '../../models/EmployerJobPosting.js';
import { EmployerOrganization } from '../../models/EmployerOrganization.js';
import { resolveActiveEmployerContext } from '../../middleware/require-role.js';
import {
  assertSafePublicUrl,
  isSafeExternalUrl,
  parseSafeGitHubRepoUrl,
  safeFetchPublicUrl,
} from '../../lib/ssrf.js';
import { computeCommercialFit } from './proof-fit.engine.js';

export class ProofDossierError extends Error {
  constructor(message, statusCode = 400, code = 'PROOF_DOSSIER_ERROR', details = null) {
    super(message);
    this.name = 'ProofDossierError';
    this.statusCode = statusCode;
    this.code = code;
    if (details) this.details = details;
  }
}

function runQuery(query) {
  if (!query) return Promise.resolve(null);
  return typeof query.lean === 'function' ? query.lean() : Promise.resolve(query);
}

function sanitizePublicLink(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  return isSafeExternalUrl(trimmed) ? trimmed : '';
}

function sanitizeRepoReceipt(receipt) {
  if (!receipt || typeof receipt !== 'object') return null;
  const repoUrl = sanitizePublicLink(receipt.repoUrl);
  if (!repoUrl) return null;
  return {
    repoUrl,
    owner: String(receipt.owner || ''),
    repoName: String(receipt.repoName || ''),
    title: String(receipt.title || ''),
    summary: String(receipt.summary || ''),
    architectureHighlight: String(receipt.architectureHighlight || ''),
    liveDemoUrl: sanitizePublicLink(receipt.liveDemoUrl),
    liveDemoStatus: receipt.liveDemoStatus ?? null,
    primaryLanguage: String(receipt.primaryLanguage || ''),
    languages: Array.isArray(receipt.languages) ? receipt.languages.map((l) => String(l)).slice(0, 12) : [],
    stars: Number.isFinite(Number(receipt.stars)) ? Number(receipt.stars) : 0,
    forks: Number.isFinite(Number(receipt.forks)) ? Number(receipt.forks) : 0,
    defaultBranch: String(receipt.defaultBranch || 'main'),
    lastPushedAt: receipt.lastPushedAt || null,
    hasReadme: Boolean(receipt.hasReadme),
    hasTests: Boolean(receipt.hasTests),
    recentCommitCount: Number.isFinite(Number(receipt.recentCommitCount)) ? Number(receipt.recentCommitCount) : 0,
    verifiedAt: receipt.verifiedAt || null,
    verificationMode: receipt.verificationMode || 'url_verified',
  };
}

/**
 * STRICT PUBLIC ALLOWLIST — NEVER includes `email`, `userId`, `ownerUserId`, `clerkUserId`, or `founderInquiries`.
 */
export function toPublicDossier(doc) {
  if (!doc) return null;
  const commercial = doc.commercialProfile || {};
  return {
    id: doc._id ? String(doc._id) : '',
    handle: String(doc.handle || '').toLowerCase(),
    displayName: String(doc.displayName || ''),
    headline: String(doc.headline || ''),
    targetRole: String(doc.targetRole || ''),
    summary: String(doc.summary || ''),
    githubUrl: sanitizePublicLink(doc.githubUrl),
    linkedinUrl: sanitizePublicLink(doc.linkedinUrl),
    portfolioUrl: sanitizePublicLink(doc.portfolioUrl),
    verifiedSkills: Array.isArray(doc.verifiedSkills) ? doc.verifiedSkills.map((s) => String(s)).slice(0, 24) : [],
    repoReceipts: (Array.isArray(doc.repoReceipts) ? doc.repoReceipts : [])
      .map(sanitizeRepoReceipt)
      .filter(Boolean),
    commercialProfile: {
      expectedCtcLpa: commercial.expectedCtcLpa ?? null,
      minCtcLpa: commercial.minCtcLpa ?? null,
      currency: String(commercial.currency || 'INR'),
      noticePeriodDays: commercial.noticePeriodDays ?? 30,
      location: String(commercial.location || ''),
      preferredWorkModes: Array.isArray(commercial.preferredWorkModes)
        ? commercial.preferredWorkModes
        : ['remote', 'hybrid'],
      openToRelocation: Boolean(commercial.openToRelocation),
    },
    defenseQAs: (Array.isArray(doc.defenseQAs) ? doc.defenseQAs : []).slice(0, 3).map((qa) => ({
      questionId: String(qa.questionId || ''),
      category: String(qa.category || 'architecture'),
      question: String(qa.question || ''),
      answer: String(qa.answer || ''),
    })),
    status: doc.status || 'published',
    publishedAt: doc.publishedAt || null,
    updatedAt: doc.updatedAt || null,
  };
}

/**
 * Owner-only projection (returned exclusively to the authenticated dossier owner).
 */
export function toOwnerDossier(doc) {
  if (!doc) return null;
  const base = toPublicDossier(doc);
  const inquiries = Array.isArray(doc.founderInquiries) ? doc.founderInquiries : [];
  return {
    ...base,
    email: typeof doc.email === 'string' ? doc.email : '',
    hasPrivateEmail: Boolean(doc.email),
    founderInquiriesCount: inquiries.length,
    founderInquiries: inquiries
      .slice()
      .reverse()
      .slice(0, 25)
      .map((item) => ({
        id: item._id ? String(item._id) : '',
        actionType: item.actionType || 'interview',
        founderName: item.founderName || '',
        companyName: item.companyName || '',
        founderEmail: item.founderEmail || '',
        roleTitle: item.roleTitle || '',
        message: item.message || '',
        createdAt: item.createdAt || null,
      })),
  };
}

export function toPublicJobApplication(doc, job = null, employerOrg = null) {
  if (!doc) return null;
  const safeSnapshot = doc.dossierSnapshot ? toPublicDossier(doc.dossierSnapshot) : null;
  return {
    id: doc._id ? String(doc._id) : '',
    jobPostingId: doc.jobPostingId ? String(doc.jobPostingId) : '',
    jobTitle: job?.title || '',
    employerId: doc.employerId ? String(doc.employerId) : '',
    employerName: employerOrg?.name || '',
    dossierId: doc.dossierId ? String(doc.dossierId) : null,
    candidateHandle: doc.candidateHandle || safeSnapshot?.handle || '',
    candidateDisplayName: doc.candidateDisplayName || safeSnapshot?.displayName || '',
    ctcFit: doc.ctcFit || { status: 'unspecified', label: 'Compensation not specified' },
    noticeFit: doc.noticeFit || { status: 'unspecified', label: 'Notice period not specified' },
    dossierSnapshot: safeSnapshot,
    coverNote: doc.coverNote || '',
    status: doc.status || 'submitted',
    reviewerNotes: doc.reviewerNotes || '',
    reviewedAt: doc.reviewedAt || null,
    createdAt: doc.createdAt || null,
    updatedAt: doc.updatedAt || null,
  };
}

/**
 * Live GitHub repository & live demo verifier protected by `ssrf.js`.
 */
export async function verifyGitHubRepoReceipt(
  { repoUrl, liveDemoUrl = '' },
  { fetchImpl = fetch, dnsLookupFn } = {},
) {
  const parsed = parseSafeGitHubRepoUrl(repoUrl);
  if (!parsed.ok) {
    throw new ProofDossierError(parsed.error, 400, 'INVALID_GITHUB_REPO_URL');
  }

  const githubHeaders = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'TalentBridge-ProofVerifier/1.0',
    ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
  };

  let primaryLanguage = '';
  let languages = [];
  let stars = 0;
  let forks = 0;
  let defaultBranch = 'main';
  let lastPushedAt = null;
  let hasReadme = false;
  let hasTests = false;
  let recentCommitCount = 0;
  let summary = '';
  let verificationMode = 'url_verified';

  const apiBase = `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}`;

  try {
    const repoResp = await safeFetchPublicUrl(apiBase, {
      headers: githubHeaders,
      timeoutMs: 6500,
      dnsLookupFn,
      fetchImpl,
    });

    if (repoResp.status === 404) {
      throw new ProofDossierError(
        'Public GitHub repository not found. Make sure the repository is public and the URL is spelled correctly.',
        404,
        'GITHUB_REPO_NOT_FOUND',
      );
    }

    if (repoResp.ok) {
      const repoData = await repoResp.json();
      if (repoData.private) {
        throw new ProofDossierError('Only public GitHub repositories can be attached as live proof receipts.', 400, 'PRIVATE_REPO_NOT_ALLOWED');
      }
      primaryLanguage = String(repoData.language || '');
      stars = Number(repoData.stargazers_count || 0);
      forks = Number(repoData.forks_count || 0);
      defaultBranch = String(repoData.default_branch || 'main');
      lastPushedAt = repoData.pushed_at ? new Date(repoData.pushed_at).toISOString() : null;
      summary = String(repoData.description || '').slice(0, 600);
      verificationMode = 'github_live';

      const [langsResp, contentsResp, commitsResp] = await Promise.all([
        safeFetchPublicUrl(`${apiBase}/languages`, { headers: githubHeaders, timeoutMs: 4500, dnsLookupFn, fetchImpl }).catch(() => null),
        safeFetchPublicUrl(`${apiBase}/contents`, { headers: githubHeaders, timeoutMs: 4500, dnsLookupFn, fetchImpl }).catch(() => null),
        safeFetchPublicUrl(`${apiBase}/commits?per_page=10`, { headers: githubHeaders, timeoutMs: 4500, dnsLookupFn, fetchImpl }).catch(() => null),
      ]);

      if (langsResp?.ok) {
        const langObj = await langsResp.json().catch(() => ({}));
        languages = Object.keys(langObj || {}).slice(0, 8);
      } else if (primaryLanguage) {
        languages = [primaryLanguage];
      }

      if (contentsResp?.ok) {
        const entries = await contentsResp.json().catch(() => []);
        if (Array.isArray(entries)) {
          const names = entries.map((e) => String(e?.name || '').toLowerCase());
          hasReadme = names.some((n) => n.startsWith('readme'));
          hasTests = names.some((n) => (
            n === 'test'
            || n === 'tests'
            || n === '__tests__'
            || n === 'spec'
            || n.includes('.test.')
            || n.includes('.spec.')
            || n === 'jest.config.js'
            || n === 'vitest.config.js'
            || n === 'playwright.config.js'
          ));
        }
      }

      if (commitsResp?.ok) {
        const commits = await commitsResp.json().catch(() => []);
        if (Array.isArray(commits)) {
          recentCommitCount = commits.length;
        }
      }
    }
  } catch (err) {
    if (err instanceof ProofDossierError || err?.code === 'UNSAFE_URL_BLOCKED') {
      throw err;
    }
    // Rate-limit or offline fallback keeps URL verified without crashing candidate onboarding.
    verificationMode = 'url_verified';
  }

  let liveDemoStatus = null;
  let safeDemoUrl = '';
  if (liveDemoUrl) {
    const demoCheck = await assertSafePublicUrl(liveDemoUrl, { requireHttps: false, dnsLookupFn });
    if (!demoCheck.ok) {
      throw new ProofDossierError(demoCheck.error, 400, 'UNSAFE_DEMO_URL');
    }
    safeDemoUrl = demoCheck.url;
    try {
      const demoResp = await safeFetchPublicUrl(safeDemoUrl, {
        method: 'HEAD',
        requireHttps: false,
        timeoutMs: 4500,
        dnsLookupFn,
        fetchImpl,
      });
      liveDemoStatus = demoResp.status;
    } catch {
      liveDemoStatus = null;
    }
  }

  return {
    repoUrl: parsed.canonicalUrl,
    owner: parsed.owner,
    repoName: parsed.repo,
    title: parsed.repo.replace(/[-_]+/g, ' '),
    summary,
    liveDemoUrl: safeDemoUrl,
    liveDemoStatus,
    primaryLanguage,
    languages,
    stars,
    forks,
    defaultBranch,
    lastPushedAt,
    hasReadme,
    hasTests,
    recentCommitCount,
    verifiedAt: new Date().toISOString(),
    verificationMode,
  };
}

export async function getMyProofDossier(user, { models: overrides = {} } = {}) {
  const DossierModel = overrides.ProofDossier || ProofDossier;
  const query = DossierModel.findOne({
    ownerUserId: user._id,
    clerkUserId: user.clerkUserId,
  });
  const doc = typeof query?.select === 'function'
    ? await query.select('+email +founderInquiries').lean()
    : await runQuery(query);
  return {
    dossier: doc ? toOwnerDossier(doc) : null,
  };
}

export async function upsertProofDossierForUser(
  user,
  input,
  { models: overrides = {}, dnsLookupFn } = {},
) {
  const DossierModel = overrides.ProofDossier || ProofDossier;

  // Validate external links & GitHub repo receipts strictly before saving.
  const normalizedReceipts = [];
  for (const receipt of input.repoReceipts) {
    const parsedRepo = parseSafeGitHubRepoUrl(receipt.repoUrl);
    if (!parsedRepo.ok) {
      throw new ProofDossierError(parsedRepo.error, 400, 'INVALID_GITHUB_REPO_URL');
    }
    if (receipt.liveDemoUrl) {
      if (!isSafeExternalUrl(receipt.liveDemoUrl)) {
        throw new ProofDossierError('Live demo URL must be a valid public URL.', 400, 'UNSAFE_URL_BLOCKED');
      }
      if (dnsLookupFn) {
        const dnsRes = await assertSafePublicUrl(receipt.liveDemoUrl, { requireHttps: false, dnsLookupFn });
        if (!dnsRes.ok) {
          throw new ProofDossierError(dnsRes.error, 400, 'UNSAFE_URL_BLOCKED');
        }
      }
    }
    normalizedReceipts.push({
      ...receipt,
      repoUrl: parsedRepo.canonicalUrl,
      owner: parsedRepo.owner,
      repoName: parsedRepo.repo,
      title: receipt.title || parsedRepo.repo.replace(/[-_]+/g, ' '),
      verifiedAt: receipt.verifiedAt ? new Date(receipt.verifiedAt) : new Date(),
      lastPushedAt: receipt.lastPushedAt ? new Date(receipt.lastPushedAt) : null,
    });
  }

  for (const optionalLink of [input.githubUrl, input.linkedinUrl, input.portfolioUrl]) {
    if (optionalLink && !isSafeExternalUrl(optionalLink)) {
      throw new ProofDossierError('External profile links must use valid public http:// or https:// domains.', 400, 'UNSAFE_URL_BLOCKED');
    }
  }

  // Ensure handle is not claimed by another user.
  const existingHandleOwner = await runQuery(
    DossierModel.findOne({ handle: input.handle }),
  );
  if (existingHandleOwner && String(existingHandleOwner.ownerUserId) !== String(user._id)) {
    throw new ProofDossierError('That dossier handle is already taken. Choose another handle.', 409, 'HANDLE_ALREADY_TAKEN');
  }

  const now = new Date();
  const existingUserDossier = await runQuery(
    DossierModel.findOne({ ownerUserId: user._id, clerkUserId: user.clerkUserId }),
  );

  const nextFields = {
    handle: input.handle,
    displayName: input.displayName,
    headline: input.headline,
    targetRole: input.targetRole,
    summary: input.summary || '',
    email: input.email || '',
    githubUrl: input.githubUrl || '',
    linkedinUrl: input.linkedinUrl || '',
    portfolioUrl: input.portfolioUrl || '',
    verifiedSkills: Array.isArray(input.verifiedSkills) ? input.verifiedSkills : [],
    repoReceipts: normalizedReceipts,
    commercialProfile: input.commercialProfile || {},
    defenseQAs: input.defenseQAs,
    status: input.status || 'published',
    publishedAt: (input.status || 'published') === 'published'
      ? (existingUserDossier?.publishedAt || now)
      : null,
  };

  let savedDoc;
  try {
    if (existingUserDossier) {
      const updateQuery = DossierModel.findOneAndUpdate(
        { _id: existingUserDossier._id, ownerUserId: user._id, clerkUserId: user.clerkUserId },
        { $set: nextFields },
        { returnDocument: 'after', runValidators: true },
      );
      savedDoc = typeof updateQuery?.select === 'function'
        ? await updateQuery.select('+email +founderInquiries').lean()
        : await runQuery(updateQuery);
    } else {
      const created = await DossierModel.create({
        userId: user._id,
        ownerUserId: user._id,
        clerkUserId: user.clerkUserId,
        ...nextFields,
      });
      savedDoc = typeof created?.toObject === 'function' ? created.toObject() : created;
    }
  } catch (error) {
    if (error?.code === 11000) {
      throw new ProofDossierError('That dossier handle is already claimed. Choose another handle.', 409, 'HANDLE_ALREADY_TAKEN');
    }
    throw error;
  }

  return {
    dossier: toOwnerDossier(savedDoc),
    publicPath: `/p/${savedDoc.handle}`,
  };
}

/**
 * Unauthenticated public dossier fetch for `/p/:handle`.
 * Double-layered email exclusion: Mongoose `email: select: false` + `toPublicDossier` allowlist.
 */
export async function getPublicDossierByHandle(handle, { models: overrides = {} } = {}) {
  const DossierModel = overrides.ProofDossier || ProofDossier;
  const normalized = String(handle || '').trim().toLowerCase();

  const doc = await runQuery(
    DossierModel.findOne({ handle: normalized, status: 'published' }),
  );

  if (!doc || doc.status !== 'published') {
    throw new ProofDossierError('This verified proof dossier could not be found.', 404, 'DOSSIER_NOT_FOUND');
  }

  return {
    dossier: toPublicDossier(doc),
  };
}

/**
 * Zero-login founder outreach action from `FounderActionBar` on `/p/:handle`.
 * Stores inquiry privately on the candidate's dossier without exposing candidate email.
 */
export async function submitFounderInquiry(handle, input, { models: overrides = {} } = {}) {
  const DossierModel = overrides.ProofDossier || ProofDossier;
  const normalized = String(handle || '').trim().toLowerCase();

  const actionType = input.actionType || 'interview';

  const updated = await runQuery(
    DossierModel.findOneAndUpdate(
      { handle: normalized, status: 'published' },
      {
        $push: {
          founderInquiries: {
            $each: [{
              actionType,
              founderName: input.founderName,
              companyName: input.companyName,
              founderEmail: input.founderEmail,
              roleTitle: input.roleTitle || '',
              message: input.message,
              createdAt: new Date(),
            }],
            $slice: -50,
          },
        },
      },
      { returnDocument: 'after', runValidators: true },
    ),
  );

  if (!updated) {
    throw new ProofDossierError('This verified proof dossier could not be found.', 404, 'DOSSIER_NOT_FOUND');
  }

  return {
    sent: true,
    handle: normalized,
    actionType,
    receivedAt: new Date().toISOString(),
  };
}

/**
 * `POST /api/v1/verified-jobs/:jobId/apply-with-proof`
 * Applies to a verified, published job posting using the candidate's published ProofDossier.
 * Auto-computes `ctcFit` and `noticeFit`.
 * If user lacks a published ProofDossier, returns `409 PROOF_DOSSIER_REQUIRED` with redirect URL.
 */
export async function applyToVerifiedJobWithProof(
  user,
  jobId,
  input = {},
  { models: overrides = {} } = {},
) {
  const JobModel = overrides.EmployerJobPosting || EmployerJobPosting;
  const OrgModel = overrides.EmployerOrganization || EmployerOrganization;
  const DossierModel = overrides.ProofDossier || ProofDossier;
  const AppModel = overrides.VerifiedJobApplication || VerifiedJobApplication;

  const job = await runQuery(JobModel.findOne({ _id: jobId, approvalStatus: 'published' }));
  if (!job || job.approvalStatus !== 'published') {
    throw new ProofDossierError('This verified job posting is not currently open for applications.', 404, 'JOB_NOT_FOUND');
  }

  const org = await runQuery(OrgModel.findOne({ _id: job.employerId, verificationStatus: 'verified' }));
  if (!org || org.verificationStatus !== 'verified') {
    throw new ProofDossierError('This employer organization is not currently verified.', 404, 'EMPLOYER_NOT_VERIFIED');
  }

  const dossier = await runQuery(
    DossierModel.findOne({
      ownerUserId: user._id,
      clerkUserId: user.clerkUserId,
      status: 'published',
    }),
  );

  if (!dossier || dossier.status !== 'published') {
    throw new ProofDossierError(
      'Publish your Verified Proof Dossier before applying to Verified Jobs.',
      409,
      'PROOF_DOSSIER_REQUIRED',
      { redirectTo: `/proof/create?returnJobId=${encodeURIComponent(String(job._id))}` },
    );
  }

  const { ctcFit, noticeFit } = computeCommercialFit(job, dossier);
  const publicSnapshot = toPublicDossier(dossier);

  // Check if candidate already applied to this job — return idempotently with latest fit info.
  const existing = await runQuery(
    AppModel.findOne({ jobPostingId: job._id, candidateUserId: user._id }),
  );
  if (existing) {
    return {
      alreadyApplied: true,
      application: toPublicJobApplication(existing, job, org),
    };
  }

  try {
    const created = await AppModel.create({
      jobPostingId: job._id,
      employerId: org._id,
      candidateUserId: user._id,
      candidateClerkUserId: user.clerkUserId,
      dossierId: dossier._id,
      candidateHandle: publicSnapshot.handle,
      candidateDisplayName: publicSnapshot.displayName,
      ctcFit,
      noticeFit,
      dossierSnapshot: publicSnapshot,
      coverNote: input.coverNote || '',
      status: 'submitted',
    });

    return {
      alreadyApplied: false,
      application: toPublicJobApplication(created, job, org),
    };
  } catch (error) {
    if (error?.code === 11000) {
      const retry = await runQuery(
        AppModel.findOne({ jobPostingId: job._id, candidateUserId: user._id }),
      );
      if (retry) {
        return {
          alreadyApplied: true,
          application: toPublicJobApplication(retry, job, org),
        };
      }
    }
    throw error;
  }
}

export async function listCandidateProofApplications(user, { models: overrides = {} } = {}) {
  const AppModel = overrides.VerifiedJobApplication || VerifiedJobApplication;
  const JobModel = overrides.EmployerJobPosting || EmployerJobPosting;
  const OrgModel = overrides.EmployerOrganization || EmployerOrganization;

  const docs = await runQuery(
    AppModel.find({
      candidateUserId: user._id,
      candidateClerkUserId: user.clerkUserId,
    }).sort?.({ createdAt: -1 })
      || AppModel.find({
        candidateUserId: user._id,
        candidateClerkUserId: user.clerkUserId,
      }),
  );

  const list = Array.isArray(docs) ? docs : [];
  const jobIds = [...new Set(list.map((d) => d.jobPostingId).filter(Boolean))];
  const orgIds = [...new Set(list.map((d) => d.employerId).filter(Boolean))];

  const [jobs, orgs] = await Promise.all([
    jobIds.length ? runQuery(JobModel.find({ _id: { $in: jobIds } })) : [],
    orgIds.length ? runQuery(OrgModel.find({ _id: { $in: orgIds } })) : [],
  ]);

  const jobMap = new Map((Array.isArray(jobs) ? jobs : []).map((j) => [String(j._id), j]));
  const orgMap = new Map((Array.isArray(orgs) ? orgs : []).map((o) => [String(o._id), o]));

  return {
    items: list.map((doc) => toPublicJobApplication(
      doc,
      jobMap.get(String(doc.jobPostingId)),
      orgMap.get(String(doc.employerId)),
    )),
  };
}

export async function listEmployerJobApplications(
  user,
  { jobId = '' } = {},
  { models: overrides = {} } = {},
) {
  const { organization } = await resolveActiveEmployerContext(user, {
    requireVerified: false,
    models: overrides,
  });

  const AppModel = overrides.VerifiedJobApplication || VerifiedJobApplication;
  const JobModel = overrides.EmployerJobPosting || EmployerJobPosting;

  const filter = { employerId: organization._id };
  if (jobId) {
    filter.jobPostingId = jobId;
  }

  const [apps, jobs] = await Promise.all([
    runQuery(AppModel.find(filter).sort?.({ createdAt: -1 }) || AppModel.find(filter)),
    runQuery(JobModel.find({ employerId: organization._id })),
  ]);

  const jobMap = new Map((Array.isArray(jobs) ? jobs : []).map((j) => [String(j._id), j]));
  const list = Array.isArray(apps) ? apps : [];

  return {
    totalCount: list.length,
    items: list.map((doc) => toPublicJobApplication(doc, jobMap.get(String(doc.jobPostingId)), organization)),
  };
}

export async function updateEmployerJobApplication(
  user,
  applicationId,
  input,
  { models: overrides = {} } = {},
) {
  const { organization } = await resolveActiveEmployerContext(user, {
    requireVerified: true,
    models: overrides,
  });

  const AppModel = overrides.VerifiedJobApplication || VerifiedJobApplication;
  const JobModel = overrides.EmployerJobPosting || EmployerJobPosting;

  const setFields = {
    reviewedByUserId: user._id,
    reviewedAt: new Date(),
  };
  if (input.status !== undefined) setFields.status = input.status;
  if (input.reviewerNotes !== undefined) setFields.reviewerNotes = input.reviewerNotes;

  const updated = await AppModel.findOneAndUpdate(
    { _id: applicationId, employerId: organization._id },
    { $set: setFields },
    { returnDocument: 'after', runValidators: true },
  );

  if (!updated) {
    throw new ProofDossierError('Job application was not found in your organization.', 404, 'APPLICATION_NOT_FOUND');
  }

  const job = await runQuery(JobModel.findOne({ _id: updated.jobPostingId, employerId: organization._id }));
  return {
    item: toPublicJobApplication(updated, job, organization),
  };
}
