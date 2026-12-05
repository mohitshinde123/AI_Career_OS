/**
 * Phase 11 Growth Layer — Zero-Leakage Public Verified Profile Service.
 *
 * Security & privacy invariants:
 * 1. Profiles are private by default (`isPublicProfileEnabled: false`).
 * 2. Unknown handles, invalid/reserved handles, and private profiles all return
 *    the EXACT same 404 (`PUBLIC_PROFILE_NOT_FOUND`) response to prevent enumeration.
 * 3. Public payloads NEVER expose internal IDs (`ownerUserId`, `clerkUserId`),
 *    contact details, private profile notes/constraints, unverified self-reported
 *    skills/evidence (Tier 1/2), skill gaps/weaknesses, failed assessments, or
 *    raw interview turn answers.
 * 4. ONLY Tier 3 (`system_verified`) and Tier 4 (`externally_validated`) proof,
 *    verified skills, and aggregate readiness summaries are serialized.
 */

import { CareerProfile } from '../../models/CareerProfile.js';
import { CareerGoal } from '../../models/CareerGoal.js';
import { PortfolioReadinessSnapshot } from '../../models/PortfolioReadinessSnapshot.js';
import { SkillGapSnapshot } from '../../models/SkillGapSnapshot.js';
import { EvidenceItem } from '../../models/EvidenceItem.js';
import { AssessmentAttempt } from '../../models/AssessmentAttempt.js';
import { InterviewEvaluation } from '../../models/InterviewEvaluation.js';
import {
  PUBLIC_HANDLE_REGEX,
  RESERVED_PUBLIC_HANDLES,
} from '../profiles/profile.schemas.js';

export const PUBLIC_VERIFIED_TIERS = Object.freeze([
  'system_verified',
  'externally_validated',
]);

const VERIFIED_TIER_SET = new Set(PUBLIC_VERIFIED_TIERS);

export const PUBLIC_PROFILE_DISCLAIMER =
  'Verified proof reflects TalentBridge Tier 3 (System Verified) and Tier 4 (Externally Validated) evidence only. Readiness bands are formative progress signals and do not guarantee hiring or placement.';

export class PublicProfileError extends Error {
  constructor(message, statusCode = 404, code = 'PUBLIC_PROFILE_NOT_FOUND') {
    super(message);
    this.name = 'PublicProfileError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function createPublicProfileNotFoundError() {
  return new PublicProfileError(
    'This verified profile is either private or does not exist.',
    404,
    'PUBLIC_PROFILE_NOT_FOUND',
  );
}

function safeIso(dateValue) {
  if (!dateValue) return null;
  const parsed = new Date(dateValue);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function safeHttpsUrl(urlValue) {
  const trimmed = String(urlValue || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

/**
 * Pure zero-leakage serializer for `/u/:handle` public verified profiles.
 * Strips all Tier 1/2 evidence, unverified claims, gaps, private fields,
 * internal IDs, failed attempts, and raw interview answers.
 */
export function serializePublicProfilePayload({
  profile,
  goal = null,
  portfolioSnapshot = null,
  skillGapSnapshot = null,
  evidenceItems = [],
  passedAssessments = [],
  interviewEvaluations = [],
}) {
  if (!profile || profile.isPublicProfileEnabled !== true || !profile.handle) {
    throw createPublicProfileNotFoundError();
  }

  // Filter strictly to active Tier 3 (system_verified) and Tier 4 (externally_validated) items.
  const verifiedEvidence = (Array.isArray(evidenceItems) ? evidenceItems : [])
    .filter((item) => (
      item
      && item.status !== 'archived'
      && VERIFIED_TIER_SET.has(item.verification?.tier)
    ))
    .slice(0, 24)
    .map((item) => ({
      id: item._id ? String(item._id) : '',
      evidenceType: item.evidenceType || 'project',
      title: String(item.title || '').trim(),
      description: String(item.description || '').trim().slice(0, 320),
      tier: item.verification.tier,
      score: Number.isFinite(Number(item.verification?.score))
        ? Math.max(0, Math.min(100, Math.round(Number(item.verification.score))))
        : null,
      linkedSkillIds: Array.isArray(item.linkedSkillIds)
        ? item.linkedSkillIds.map((s) => String(s)).slice(0, 12)
        : [],
      githubRepoUrl: safeHttpsUrl(item.artifacts?.github?.repoUrl),
      liveUrl: safeHttpsUrl(item.artifacts?.liveUrl),
      detectedLanguages: Array.isArray(item.artifacts?.github?.detectedLanguages)
        ? item.artifacts.github.detectedLanguages.map((lang) => String(lang)).slice(0, 8)
        : [],
      verifiedAt: safeIso(item.verification?.verifiedAt || item.updatedAt || item.createdAt),
    }));

  const systemVerifiedCount = verifiedEvidence.filter((e) => e.tier === 'system_verified').length;
  const externallyValidatedCount = verifiedEvidence.filter((e) => e.tier === 'externally_validated').length;

  // Strictly expose ONLY evidenced skills whose verificationTier is Tier 3 or Tier 4.
  const verifiedSkills = (Array.isArray(skillGapSnapshot?.evidencedSkills) ? skillGapSnapshot.evidencedSkills : [])
    .filter((skill) => skill && VERIFIED_TIER_SET.has(skill.verificationTier))
    .slice(0, 30)
    .map((skill) => ({
      skillId: String(skill.skillId || ''),
      skillName: String(skill.skillName || skill.skillId || ''),
      category: String(skill.category || ''),
      requirementType: String(skill.requirementType || 'core'),
      verificationTier: skill.verificationTier,
    }));

  // Verified projects subset (Tier 3/4 projects only).
  const verifiedProjects = verifiedEvidence
    .filter((item) => item.evidenceType === 'project')
    .map((item) => ({
      id: item.id,
      title: item.title,
      tier: item.tier,
      score: item.score,
      githubRepoUrl: item.githubRepoUrl,
      liveUrl: item.liveUrl,
      detectedLanguages: item.detectedLanguages,
      verifiedAt: item.verifiedAt,
    }));

  // Passed assessments only — strictly omit failed attempts, missed concepts, and grading keys.
  const validPassedAssessments = (Array.isArray(passedAssessments) ? passedAssessments : [])
    .filter((attempt) => attempt && attempt.status === 'graded' && attempt.passed === true);

  const assessmentAverageScore = validPassedAssessments.length > 0
    ? Math.round(
      validPassedAssessments.reduce((acc, a) => acc + Number(a.score || 0), 0)
      / validPassedAssessments.length,
    )
    : null;

  // Interview readiness summary ONLY — never expose raw candidate answers, transcripts, or weaknesses.
  const validInterviews = (Array.isArray(interviewEvaluations) ? interviewEvaluations : [])
    .filter((ev) => ev && Number.isFinite(Number(ev.overallScore)));

  const passedInterviews = validInterviews.filter((ev) => ev.passed === true);
  const interviewAverageScore = validInterviews.length > 0
    ? Math.round(
      validInterviews.reduce((acc, ev) => acc + Number(ev.overallScore || 0), 0)
      / validInterviews.length,
    )
    : null;

  const bandRank = {
    interview_ready: 4,
    strong_foundation: 3,
    developing: 2,
    early_practice: 1,
  };
  let bestInterviewBand = '';
  let bestRank = 0;
  for (const ev of validInterviews) {
    const rank = bandRank[ev.readinessBand] || 0;
    if (rank > bestRank) {
      bestRank = rank;
      bestInterviewBand = ev.readinessBand;
    }
  }

  const targetRoleTitle = String(
    goal?.roleTitle || portfolioSnapshot?.roleTitle || skillGapSnapshot?.roleTitle || profile.targetRole || '',
  ).trim();

  const readinessOverallScore = Number.isFinite(Number(portfolioSnapshot?.overallScore))
    ? Math.max(0, Math.min(100, Math.round(Number(portfolioSnapshot.overallScore))))
    : null;

  return {
    profile: {
      handle: String(profile.handle).toLowerCase(),
      displayName: String(profile.preferredName || '').trim() || `@${String(profile.handle).toLowerCase()}`,
      headline: String(profile.publicProfileHeadline || '').trim(),
      targetRole: targetRoleTitle,
      githubUsername: String(profile.githubUsername || '').trim(),
      updatedAt: safeIso(profile.updatedAt),
    },
    readiness: {
      overallScore: readinessOverallScore,
      band: String(portfolioSnapshot?.band || ''),
      bandLabel: String(portfolioSnapshot?.bandLabel || 'Verification In Progress'),
      summaryExplanation: String(portfolioSnapshot?.summaryExplanation || '').trim(),
      verifiedEvidenceCount: verifiedEvidence.length,
      systemVerifiedCount,
      externallyValidatedCount,
      verifiedProjectCount: verifiedProjects.length,
      liveDeploymentCount: verifiedProjects.filter((p) => Boolean(p.liveUrl)).length,
      updatedAt: safeIso(portfolioSnapshot?.updatedAt || portfolioSnapshot?.computedAt),
    },
    verifiedSkills,
    verifiedEvidence,
    verifiedSummaries: {
      projects: {
        count: verifiedProjects.length,
        items: verifiedProjects.slice(0, 8),
      },
      assessments: {
        passedCount: validPassedAssessments.length,
        averageScore: assessmentAverageScore,
        recentPassed: validPassedAssessments.slice(0, 6).map((attempt) => ({
          attemptType: attempt.attemptType || 'skill_check',
          targetTitle: String(attempt.targetTitle || '').trim(),
          score: Number.isFinite(Number(attempt.score)) ? Math.round(Number(attempt.score)) : null,
          passedAt: safeIso(attempt.submittedAt || attempt.updatedAt),
        })),
      },
      interviews: {
        completedCount: validInterviews.length,
        passedCount: passedInterviews.length,
        averageScore: interviewAverageScore,
        bestReadinessBand: bestInterviewBand,
        latestEvaluatedAt: safeIso(validInterviews[0]?.evaluatedAt || validInterviews[0]?.createdAt),
      },
    },
    disclaimer: PUBLIC_PROFILE_DISCLAIMER,
  };
}

function runQuery(query) {
  if (!query) return Promise.resolve(null);
  return typeof query.lean === 'function' ? query.lean() : Promise.resolve(query);
}

/**
 * Unauthenticated lookup for `GET /api/v1/public/profiles/:handle`.
 * Returns identical 404 when handle is invalid, reserved, unknown, or private.
 */
export async function getPublicProfileByHandle(rawHandle, { models: overrides = {} } = {}) {
  const normalized = String(rawHandle || '').trim().toLowerCase().replace(/^@+/, '');
  if (!normalized || !PUBLIC_HANDLE_REGEX.test(normalized) || RESERVED_PUBLIC_HANDLES.has(normalized)) {
    throw createPublicProfileNotFoundError();
  }

  const ProfileModel = overrides.CareerProfile || CareerProfile;
  const GoalModel = overrides.CareerGoal || CareerGoal;
  const PortfolioModel = overrides.PortfolioReadinessSnapshot || PortfolioReadinessSnapshot;
  const SkillGapModel = overrides.SkillGapSnapshot || SkillGapSnapshot;
  const EvidenceModel = overrides.EvidenceItem || EvidenceItem;
  const AssessmentModel = overrides.AssessmentAttempt || AssessmentAttempt;
  const InterviewEvalModel = overrides.InterviewEvaluation || InterviewEvaluation;

  const profile = await runQuery(
    ProfileModel.findOne({
      handle: normalized,
      isPublicProfileEnabled: true,
    }),
  );

  if (!profile || profile.isPublicProfileEnabled !== true || !profile.ownerUserId || !profile.clerkUserId) {
    throw createPublicProfileNotFoundError();
  }

  const scope = {
    ownerUserId: profile.ownerUserId,
    clerkUserId: profile.clerkUserId,
  };

  const [
    goal,
    portfolioSnapshot,
    skillGapSnapshot,
    evidenceItems,
    passedAssessments,
    interviewEvaluations,
  ] = await Promise.all([
    runQuery(GoalModel.findOne({ ...scope, status: 'active' })),
    runQuery(PortfolioModel.findOne(scope)),
    runQuery(SkillGapModel.findOne(scope)),
    runQuery(
      EvidenceModel.find({
        ...scope,
        status: 'active',
        'verification.tier': { $in: PUBLIC_VERIFIED_TIERS },
      }).sort?.({ 'verification.verifiedAt': -1, updatedAt: -1 })
        || EvidenceModel.find({
          ...scope,
          status: 'active',
          'verification.tier': { $in: PUBLIC_VERIFIED_TIERS },
        }),
    ),
    runQuery(
      AssessmentModel.find({
        ...scope,
        status: 'graded',
        passed: true,
      }).sort?.({ submittedAt: -1 })
        || AssessmentModel.find({
          ...scope,
          status: 'graded',
          passed: true,
        }),
    ),
    runQuery(
      InterviewEvalModel.find(scope).sort?.({ evaluatedAt: -1 })
        || InterviewEvalModel.find(scope),
    ),
  ]);

  return serializePublicProfilePayload({
    profile,
    goal,
    portfolioSnapshot,
    skillGapSnapshot,
    evidenceItems: Array.isArray(evidenceItems) ? evidenceItems : [],
    passedAssessments: Array.isArray(passedAssessments) ? passedAssessments : [],
    interviewEvaluations: Array.isArray(interviewEvaluations) ? interviewEvaluations : [],
  });
}
