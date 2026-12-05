/**
 * Phase 12 Expansion — Employer Portal & Verified Talent Network Service.
 *
 * Security & privacy invariants:
 * 1. Candidate discovery filters AT THE DATABASE LAYER for BOTH
 *    `isPublicProfileEnabled: true` AND `granularConsents.employerShare: true`,
 *    exposing ONLY Tier 3 (`system_verified`) and Tier 4 (`externally_validated`) proof.
 * 2. Unverified EmployerOrganization (`verificationStatus !== 'verified'`) is strictly
 *    blocked (`403 EMPLOYER_VERIFICATION_REQUIRED`) from creating job postings,
 *    shortlisting candidates, or scheduling interviews.
 * 3. Every job posting starts in `approvalStatus: 'pending_review'` and NEVER appears
 *    in `GET /api/v1/jobs/verified` until approved (`published`) by a `platform_admin`
 *    for a verified employer organization.
 */

import { CareerProfile } from '../../models/CareerProfile.js';
import { PortfolioReadinessSnapshot } from '../../models/PortfolioReadinessSnapshot.js';
import { SkillGapSnapshot } from '../../models/SkillGapSnapshot.js';
import { EvidenceItem } from '../../models/EvidenceItem.js';
import { EmployerOrganization } from '../../models/EmployerOrganization.js';
import { EmployerJobPosting } from '../../models/EmployerJobPosting.js';
import { EmployerShortlist } from '../../models/EmployerShortlist.js';
import { InterviewSchedule } from '../../models/InterviewSchedule.js';
import { VerifiedJobApplication } from '../../models/VerifiedJobApplication.js';
import { resolveActiveEmployerContext } from '../../middleware/require-role.js';
import { PUBLIC_VERIFIED_TIERS } from '../public-profile/public-profile.service.js';
import { toPublicJobApplication } from '../proof-dossiers/proof-dossier.service.js';

const VERIFIED_TIER_SET = new Set(PUBLIC_VERIFIED_TIERS);

export class EmployerError extends Error {
  constructor(message, statusCode = 400, code = 'EMPLOYER_INVALID') {
    super(message);
    this.name = 'EmployerError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function runQuery(query) {
  if (!query) return Promise.resolve([]);
  return typeof query.lean === 'function' ? query.lean() : Promise.resolve(query);
}

export function toPublicJobPosting(doc, employerOrg = null) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    employerId: String(doc.employerId),
    employerName: employerOrg?.name || '',
    employerIndustry: employerOrg?.industry || '',
    employerWebsiteUrl: employerOrg?.websiteUrl || '',
    employerVerificationStatus: employerOrg?.verificationStatus || '',
    title: doc.title || '',
    roleId: doc.roleId || '',
    location: doc.location || '',
    workMode: doc.workMode || 'hybrid',
    employmentType: doc.employmentType || 'full_time',
    description: doc.description || '',
    requiredSkills: Array.isArray(doc.requiredSkills) ? doc.requiredSkills : [],
    minReadinessScore: doc.minReadinessScore ?? 60,
    compensationRange: doc.compensationRange || '',
    minCtcLpa: doc.minCtcLpa ?? null,
    maxCtcLpa: doc.maxCtcLpa ?? null,
    maxNoticePeriodDays: doc.maxNoticePeriodDays ?? null,
    proofRequired: Boolean(doc.proofRequired),
    applicationUrl: doc.applicationUrl || '',
    approvalStatus: doc.approvalStatus || 'pending_review',
    moderationNotes: doc.moderationNotes || '',
    publishedAt: doc.publishedAt || null,
    createdAt: doc.createdAt || null,
    updatedAt: doc.updatedAt || null,
  };
}

export function toPublicShortlist(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    employerId: String(doc.employerId),
    candidateHandle: doc.candidateHandle || '',
    jobPostingId: doc.jobPostingId ? String(doc.jobPostingId) : null,
    dossierId: doc.dossierId ? String(doc.dossierId) : null,
    stage: doc.stage || 'shortlisted',
    notes: doc.notes || '',
    createdAt: doc.createdAt || null,
    updatedAt: doc.updatedAt || null,
  };
}

export function toPublicSchedule(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    employerId: String(doc.employerId),
    shortlistId: doc.shortlistId ? String(doc.shortlistId) : null,
    jobPostingId: doc.jobPostingId ? String(doc.jobPostingId) : null,
    title: doc.title || '',
    scheduledFor: doc.scheduledFor || null,
    durationMinutes: doc.durationMinutes ?? 45,
    meetingLink: doc.meetingLink || '',
    status: doc.status || 'proposed',
    notes: doc.notes || '',
    createdAt: doc.createdAt || null,
    updatedAt: doc.updatedAt || null,
  };
}

export async function getEmployerWorkspaceOverview(user, { models: overrides = {} } = {}) {
  // Intentionally `requireVerified: false` so pending employers see their verification state cleanly.
  const { membership, organization } = await resolveActiveEmployerContext(user, {
    requireVerified: false,
    models: overrides,
  });

  const JobModel = overrides.EmployerJobPosting || EmployerJobPosting;
  const ShortlistModel = overrides.EmployerShortlist || EmployerShortlist;
  const ScheduleModel = overrides.InterviewSchedule || InterviewSchedule;
  const AppModel = overrides.VerifiedJobApplication || (Object.keys(overrides).length > 0 ? null : VerifiedJobApplication);

  const orgFilter = { employerId: organization._id };
  const [jobs, shortlists, schedules, applications] = await Promise.all([
    runQuery(JobModel.find(orgFilter).sort?.({ updatedAt: -1 }) || JobModel.find(orgFilter)),
    runQuery(ShortlistModel.find(orgFilter).sort?.({ updatedAt: -1 }) || ShortlistModel.find(orgFilter)),
    runQuery(ScheduleModel.find(orgFilter).sort?.({ scheduledFor: 1 }) || ScheduleModel.find(orgFilter)),
    AppModel
      ? runQuery(AppModel.find(orgFilter).sort?.({ createdAt: -1 }) || AppModel.find(orgFilter))
      : Promise.resolve([]),
  ]);

  const jobList = Array.isArray(jobs) ? jobs : [];
  const shortlistList = Array.isArray(shortlists) ? shortlists : [];
  const scheduleList = Array.isArray(schedules) ? schedules : [];
  const applicationList = Array.isArray(applications) ? applications : [];
  const jobMap = new Map(jobList.map((j) => [String(j._id), j]));

  return {
    organization: {
      id: String(organization._id),
      name: organization.name,
      slug: organization.slug,
      websiteUrl: organization.websiteUrl || '',
      industry: organization.industry || '',
      companySize: organization.companySize || '',
      verificationStatus: organization.verificationStatus,
      verificationNotes: organization.verificationNotes || '',
      verifiedAt: organization.verifiedAt || null,
    },
    membershipRole: membership.role,
    canPublishAndHire: organization.verificationStatus === 'verified',
    metrics: {
      totalJobs: jobList.length,
      publishedJobs: jobList.filter((j) => j.approvalStatus === 'published').length,
      pendingJobs: jobList.filter((j) => j.approvalStatus === 'pending_review').length,
      shortlistedCount: shortlistList.filter((s) => s.stage !== 'archived').length,
      scheduledInterviews: scheduleList.filter((s) => s.status === 'proposed' || s.status === 'confirmed').length,
      proofApplicationsCount: applicationList.length,
    },
    jobs: jobList.map((doc) => toPublicJobPosting(doc, organization)),
    shortlists: shortlistList.map(toPublicShortlist),
    schedules: scheduleList.map(toPublicSchedule),
    applications: applicationList.map((doc) => toPublicJobApplication(
      doc,
      jobMap.get(String(doc.jobPostingId)),
      organization,
    )),
  };
}

/**
 * Consented Verified Candidate Discovery (`GET /api/v1/employer/candidates`).
 * Filters AT THE DB LAYER for `isPublicProfileEnabled: true` AND `granularConsents.employerShare: true`.
 * Exposes ONLY Tier 3 & Tier 4 verified proof & verified skills.
 */
export async function discoverVerifiedCandidates(
  user,
  { role = '', skill = '', minScore = 0, limit = 30 } = {},
  { models: overrides = {} } = {},
) {
  const { organization } = await resolveActiveEmployerContext(user, {
    requireVerified: false,
    models: overrides,
  });

  const ProfileModel = overrides.CareerProfile || CareerProfile;
  const PortfolioModel = overrides.PortfolioReadinessSnapshot || PortfolioReadinessSnapshot;
  const SkillGapModel = overrides.SkillGapSnapshot || SkillGapSnapshot;
  const EvidenceModel = overrides.EvidenceItem || EvidenceItem;

  // Database-layer consent & public-profile boundary.
  const rawProfiles = await runQuery(
    ProfileModel.find({
      isPublicProfileEnabled: true,
      'granularConsents.employerShare': true,
    }),
  );

  // Defensive JS-layer enforcement.
  const eligibleProfiles = (Array.isArray(rawProfiles) ? rawProfiles : []).filter(
    (profile) => (
      profile
      && profile.isPublicProfileEnabled === true
      && profile.granularConsents?.employerShare === true
      && Boolean(profile.handle)
    ),
  );

  const ownerIds = eligibleProfiles.map((p) => p.ownerUserId).filter(Boolean);

  let portfolios = [];
  let skillGaps = [];
  let verifiedEvidence = [];

  if (ownerIds.length > 0) {
    const [prDocs, sgDocs, evDocs] = await Promise.all([
      runQuery(PortfolioModel.find({ ownerUserId: { $in: ownerIds } })),
      runQuery(SkillGapModel.find({ ownerUserId: { $in: ownerIds } })),
      runQuery(
        EvidenceModel.find({
          ownerUserId: { $in: ownerIds },
          status: 'active',
          'verification.tier': { $in: PUBLIC_VERIFIED_TIERS },
        }),
      ),
    ]);
    portfolios = Array.isArray(prDocs) ? prDocs : [];
    skillGaps = Array.isArray(sgDocs) ? sgDocs : [];
    verifiedEvidence = Array.isArray(evDocs) ? evDocs : [];
  }

  const portfolioByOwner = new Map(portfolios.map((doc) => [String(doc.ownerUserId), doc]));
  const skillGapByOwner = new Map(skillGaps.map((doc) => [String(doc.ownerUserId), doc]));
  const evidenceByOwner = new Map();

  for (const item of verifiedEvidence) {
    if (!item || item.status === 'archived' || !VERIFIED_TIER_SET.has(item.verification?.tier)) {
      continue;
    }
    const key = String(item.ownerUserId);
    const bucket = evidenceByOwner.get(key) || [];
    bucket.push({
      id: item._id ? String(item._id) : '',
      title: String(item.title || '').trim(),
      evidenceType: item.evidenceType || 'project',
      tier: item.verification.tier,
      score: Number.isFinite(Number(item.verification?.score)) ? Math.round(Number(item.verification.score)) : null,
      githubRepoUrl: item.artifacts?.github?.repoUrl || '',
      liveUrl: item.artifacts?.liveUrl || '',
    });
    evidenceByOwner.set(key, bucket);
  }

  const roleFilter = String(role || '').trim().toLowerCase();
  const skillFilter = String(skill || '').trim().toLowerCase();
  const minScoreNum = Math.max(0, Math.min(100, Number(minScore) || 0));

  const candidates = eligibleProfiles
    .map((profile) => {
      const key = String(profile.ownerUserId);
      const pr = portfolioByOwner.get(key);
      const sg = skillGapByOwner.get(key);
      const proofs = evidenceByOwner.get(key) || [];

      // Strictly Tier 3 & Tier 4 verified skills ONLY — zero gaps or unverified claims!
      const verifiedSkills = (Array.isArray(sg?.evidencedSkills) ? sg.evidencedSkills : [])
        .filter((s) => s && VERIFIED_TIER_SET.has(s.verificationTier))
        .slice(0, 16)
        .map((s) => ({
          skillId: String(s.skillId || ''),
          skillName: String(s.skillName || s.skillId || ''),
          verificationTier: s.verificationTier,
        }));

      const portfolioScore = Number.isFinite(Number(pr?.overallScore))
        ? Math.round(Number(pr.overallScore))
        : 0;

      return {
        handle: String(profile.handle).toLowerCase(),
        displayName: String(profile.preferredName || '').trim() || `@${String(profile.handle).toLowerCase()}`,
        headline: String(profile.publicProfileHeadline || '').trim(),
        targetRole: String(sg?.roleTitle || pr?.roleTitle || profile.targetRole || '').trim(),
        githubUsername: String(profile.githubUsername || '').trim(),
        portfolioScore,
        portfolioBand: String(pr?.bandLabel || pr?.band || 'Verification In Progress'),
        verifiedProofCount: proofs.length,
        tier4Count: proofs.filter((p) => p.tier === 'externally_validated').length,
        tier3Count: proofs.filter((p) => p.tier === 'system_verified').length,
        verifiedSkills,
        verifiedEvidencePreview: proofs.slice(0, 4),
      };
    })
    .filter((candidate) => {
      if (candidate.portfolioScore < minScoreNum) return false;
      if (roleFilter && !candidate.targetRole.toLowerCase().includes(roleFilter)) return false;
      if (
        skillFilter
        && !candidate.verifiedSkills.some(
          (s) => s.skillName.toLowerCase().includes(skillFilter) || s.skillId.toLowerCase().includes(skillFilter),
        )
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => b.portfolioScore - a.portfolioScore || b.verifiedProofCount - a.verifiedProofCount)
    .slice(0, Math.max(1, Math.min(60, Number(limit) || 30)));

  return {
    employerVerificationStatus: organization.verificationStatus,
    canPublishAndHire: organization.verificationStatus === 'verified',
    totalCount: candidates.length,
    items: candidates,
  };
}

export async function createEmployerJobPosting(user, input, { models: overrides = {} } = {}) {
  const { organization } = await resolveActiveEmployerContext(user, {
    requireVerified: true,
    models: overrides,
  });

  const JobModel = overrides.EmployerJobPosting || EmployerJobPosting;

  // Always enters `pending_review` until approved by a `platform_admin`.
  const created = await JobModel.create({
    employerId: organization._id,
    createdByUserId: user._id,
    title: input.title,
    roleId: input.roleId || '',
    location: input.location || '',
    workMode: input.workMode || 'hybrid',
    employmentType: input.employmentType || 'full_time',
    description: input.description,
    requiredSkills: Array.isArray(input.requiredSkills) ? input.requiredSkills : [],
    minReadinessScore: input.minReadinessScore ?? 60,
    compensationRange: input.compensationRange || '',
    minCtcLpa: input.minCtcLpa ?? null,
    maxCtcLpa: input.maxCtcLpa ?? null,
    maxNoticePeriodDays: input.maxNoticePeriodDays ?? null,
    proofRequired: Boolean(input.proofRequired),
    applicationUrl: input.applicationUrl || '',
    approvalStatus: 'pending_review',
    moderationNotes: '',
    reviewedByUserId: null,
    reviewedAt: null,
    publishedAt: null,
  });

  return { item: toPublicJobPosting(created, organization) };
}

export async function createShortlistEntry(user, input, { models: overrides = {} } = {}) {
  const { organization } = await resolveActiveEmployerContext(user, {
    requireVerified: true,
    models: overrides,
  });

  const ProfileModel = overrides.CareerProfile || CareerProfile;
  const JobModel = overrides.EmployerJobPosting || EmployerJobPosting;
  const ShortlistModel = overrides.EmployerShortlist || EmployerShortlist;

  // Verify candidate is discoverable & explicitly consented (`employerShare: true`).
  const candidateProfile = await runQuery(
    ProfileModel.findOne({
      handle: input.candidateHandle,
      isPublicProfileEnabled: true,
      'granularConsents.employerShare': true,
    }),
  );

  if (
    !candidateProfile
    || candidateProfile.isPublicProfileEnabled !== true
    || candidateProfile.granularConsents?.employerShare !== true
  ) {
    throw new EmployerError(
      'This candidate is not available in the verified employer talent network.',
      404,
      'CANDIDATE_NOT_DISCOVERABLE',
    );
  }

  let validatedJobId = null;
  if (input.jobPostingId) {
    const job = await runQuery(
      JobModel.findOne({ _id: input.jobPostingId, employerId: organization._id }),
    );
    if (!job) {
      throw new EmployerError('Job posting was not found in your organization.', 404, 'JOB_NOT_FOUND');
    }
    validatedJobId = job._id;
  }

  try {
    const created = await ShortlistModel.create({
      employerId: organization._id,
      recruiterUserId: user._id,
      candidateUserId: candidateProfile.ownerUserId,
      candidateClerkUserId: candidateProfile.clerkUserId,
      candidateHandle: candidateProfile.handle,
      jobPostingId: validatedJobId,
      dossierId: input.dossierId || null,
      stage: 'shortlisted',
      notes: input.notes || '',
    });
    return { item: toPublicShortlist(created) };
  } catch (error) {
    if (error?.code === 11000) {
      throw new EmployerError('Candidate is already shortlisted for this role.', 409, 'ALREADY_SHORTLISTED');
    }
    throw error;
  }
}

export async function updateShortlistEntry(user, shortlistId, input, { models: overrides = {} } = {}) {
  const { organization } = await resolveActiveEmployerContext(user, {
    requireVerified: true,
    models: overrides,
  });

  const ShortlistModel = overrides.EmployerShortlist || EmployerShortlist;
  const setFields = {};
  if (input.stage !== undefined) setFields.stage = input.stage;
  if (input.notes !== undefined) setFields.notes = input.notes;

  const updated = await ShortlistModel.findOneAndUpdate(
    { _id: shortlistId, employerId: organization._id },
    { $set: setFields },
    { returnDocument: 'after', runValidators: true },
  );

  if (!updated) {
    throw new EmployerError('Shortlist record was not found in your organization.', 404, 'SHORTLIST_NOT_FOUND');
  }

  return { item: toPublicShortlist(updated) };
}

export async function createInterviewSchedule(user, input, { models: overrides = {} } = {}) {
  const { organization } = await resolveActiveEmployerContext(user, {
    requireVerified: true,
    models: overrides,
  });

  const ProfileModel = overrides.CareerProfile || CareerProfile;
  const ShortlistModel = overrides.EmployerShortlist || EmployerShortlist;
  const JobModel = overrides.EmployerJobPosting || EmployerJobPosting;
  const ScheduleModel = overrides.InterviewSchedule || InterviewSchedule;

  let candidateUserId = null;
  let candidateClerkUserId = null;
  let shortlistId = null;
  let jobPostingId = null;

  if (input.shortlistId) {
    const shortlist = await runQuery(
      ShortlistModel.findOne({ _id: input.shortlistId, employerId: organization._id }),
    );
    if (!shortlist) {
      throw new EmployerError('Shortlist entry was not found in your organization.', 404, 'SHORTLIST_NOT_FOUND');
    }
    candidateUserId = shortlist.candidateUserId;
    candidateClerkUserId = shortlist.candidateClerkUserId;
    shortlistId = shortlist._id;
    jobPostingId = shortlist.jobPostingId || null;
  } else if (input.candidateHandle) {
    const candidateProfile = await runQuery(
      ProfileModel.findOne({
        handle: input.candidateHandle,
        isPublicProfileEnabled: true,
        'granularConsents.employerShare': true,
      }),
    );
    if (
      !candidateProfile
      || candidateProfile.isPublicProfileEnabled !== true
      || candidateProfile.granularConsents?.employerShare !== true
    ) {
      throw new EmployerError(
        'This candidate is not available for scheduling in the verified talent network.',
        404,
        'CANDIDATE_NOT_DISCOVERABLE',
      );
    }
    candidateUserId = candidateProfile.ownerUserId;
    candidateClerkUserId = candidateProfile.clerkUserId;
  }

  if (input.jobPostingId) {
    const job = await runQuery(
      JobModel.findOne({ _id: input.jobPostingId, employerId: organization._id }),
    );
    if (!job) {
      throw new EmployerError('Job posting was not found in your organization.', 404, 'JOB_NOT_FOUND');
    }
    jobPostingId = job._id;
  }

  const created = await ScheduleModel.create({
    employerId: organization._id,
    recruiterUserId: user._id,
    candidateUserId,
    candidateClerkUserId,
    shortlistId,
    jobPostingId,
    title: input.title,
    scheduledFor: input.scheduledFor,
    durationMinutes: input.durationMinutes ?? 45,
    meetingLink: input.meetingLink || '',
    status: 'proposed',
    notes: input.notes || '',
  });

  return { item: toPublicSchedule(created) };
}

export async function updateInterviewSchedule(user, scheduleId, input, { models: overrides = {} } = {}) {
  const { organization } = await resolveActiveEmployerContext(user, {
    requireVerified: true,
    models: overrides,
  });

  const ScheduleModel = overrides.InterviewSchedule || InterviewSchedule;
  const setFields = {};
  if (input.status !== undefined) setFields.status = input.status;
  if (input.scheduledFor !== undefined) setFields.scheduledFor = input.scheduledFor;
  if (input.durationMinutes !== undefined) setFields.durationMinutes = input.durationMinutes;
  if (input.meetingLink !== undefined) setFields.meetingLink = input.meetingLink;
  if (input.notes !== undefined) setFields.notes = input.notes;

  const updated = await ScheduleModel.findOneAndUpdate(
    { _id: scheduleId, employerId: organization._id },
    { $set: setFields },
    { returnDocument: 'after', runValidators: true },
  );

  if (!updated) {
    throw new EmployerError('Interview schedule was not found in your organization.', 404, 'SCHEDULE_NOT_FOUND');
  }

  return { item: toPublicSchedule(updated) };
}

/**
 * Verified Jobs Feed (`GET /api/v1/jobs/verified`).
 * Surfaces ONLY `approvalStatus: 'published'` jobs belonging to `verificationStatus: 'verified'` employers.
 */
export async function listVerifiedJobs(
  { roleId = '', workMode, employmentType, search = '' } = {},
  { models: overrides = {} } = {},
) {
  const JobModel = overrides.EmployerJobPosting || EmployerJobPosting;
  const OrgModel = overrides.EmployerOrganization || EmployerOrganization;

  const [verifiedOrgs, publishedJobs] = await Promise.all([
    runQuery(OrgModel.find({ verificationStatus: 'verified' })),
    runQuery(
      JobModel.find({ approvalStatus: 'published' }).sort?.({ publishedAt: -1, createdAt: -1 })
        || JobModel.find({ approvalStatus: 'published' }),
    ),
  ]);

  const verifiedOrgMap = new Map(
    (Array.isArray(verifiedOrgs) ? verifiedOrgs : [])
      .filter((org) => org && org.verificationStatus === 'verified')
      .map((org) => [String(org._id), org]),
  );

  const searchLower = String(search || '').trim().toLowerCase();
  const roleFilter = String(roleId || '').trim().toLowerCase();

  const items = (Array.isArray(publishedJobs) ? publishedJobs : [])
    .filter((job) => job && job.approvalStatus === 'published' && verifiedOrgMap.has(String(job.employerId)))
    .filter((job) => {
      if (roleFilter && String(job.roleId || '').toLowerCase() !== roleFilter) return false;
      if (workMode && job.workMode !== workMode) return false;
      if (employmentType && job.employmentType !== employmentType) return false;
      if (searchLower) {
        const org = verifiedOrgMap.get(String(job.employerId));
        const haystack = `${job.title} ${org?.name || ''} ${job.location || ''} ${(job.requiredSkills || []).join(' ')}`.toLowerCase();
        if (!haystack.includes(searchLower)) return false;
      }
      return true;
    })
    .map((job) => toPublicJobPosting(job, verifiedOrgMap.get(String(job.employerId))));

  return {
    totalCount: items.length,
    items,
  };
}
