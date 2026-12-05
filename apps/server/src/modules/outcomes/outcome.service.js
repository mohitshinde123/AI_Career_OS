/**
 * Phase 11 Growth Layer — Application Outcome Tracking & Calibration Loop Service.
 *
 * Guarantees:
 * 1. Strict `{ ownerUserId, clerkUserId }` scoping on all outcome and resumeVersion queries.
 * 2. Append-only immutable `statusHistory[]` on creation and every status transition.
 * 3. Automatic `readinessSnapshotAtLog` capture at creation from live Career OS snapshots.
 * 4. Pure calibration metrics engine correlating readiness scores with funnel advancement.
 */

import {
  APPLICATION_OUTCOME_STATUSES,
  ApplicationOutcome,
} from '../../models/ApplicationOutcome.js';
import { CareerGoal } from '../../models/CareerGoal.js';
import { CareerProfile } from '../../models/CareerProfile.js';
import { SkillGapSnapshot } from '../../models/SkillGapSnapshot.js';
import { PortfolioReadinessSnapshot } from '../../models/PortfolioReadinessSnapshot.js';
import { InterviewEvaluation } from '../../models/InterviewEvaluation.js';
import { ResumeVersion } from '../../models/ResumeVersion.js';

export const OUTCOME_CALIBRATION_DISCLAIMER =
  'Calibration metrics reflect your logged application funnel alongside your TalentBridge readiness snapshots at application time. Observational learning signal only — never a hiring guarantee.';

const PRE_SUBMISSION_STATUSES = new Set(['saved', 'interested']);
const ADVANCING_STATUSES = new Set(['phone_screen', 'assessment', 'technical', 'interview', 'offer']);
const RESPONDED_STATUSES = new Set(['phone_screen', 'assessment', 'technical', 'interview', 'offer', 'rejected']);
const INTERVIEW_PLUS_STATUSES = new Set(['phone_screen', 'technical', 'interview', 'offer']);

export class OutcomeError extends Error {
  constructor(message, statusCode = 400, code = 'OUTCOME_INVALID') {
    super(message);
    this.name = 'OutcomeError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function ownerScope(user) {
  if (!user?._id || !user?.clerkUserId) {
    throw new OutcomeError('Authenticated user context is required.', 401, 'UNAUTHENTICATED');
  }
  return {
    ownerUserId: user._id,
    clerkUserId: user.clerkUserId,
  };
}

function runQuery(query) {
  if (!query) return Promise.resolve(null);
  return typeof query.lean === 'function' ? query.lean() : Promise.resolve(query);
}

function effectiveReadinessScore(outcome) {
  if (Number.isFinite(Number(outcome?.readinessAtApply)) && outcome.readinessAtApply !== null) {
    return Number(outcome.readinessAtApply);
  }
  const snap = outcome?.readinessSnapshotAtLog;
  if (!snap) return null;
  if (Number.isFinite(Number(snap.verifiedReadinessScore)) && snap.verifiedReadinessScore !== null) {
    return Number(snap.verifiedReadinessScore);
  }
  if (Number.isFinite(Number(snap.skillReadinessScore)) && snap.skillReadinessScore !== null) {
    return Number(snap.skillReadinessScore);
  }
  if (Number.isFinite(Number(snap.portfolioReadinessScore)) && snap.portfolioReadinessScore !== null) {
    return Number(snap.portfolioReadinessScore);
  }
  return null;
}

function averageOrNull(values) {
  const valid = values.filter((v) => Number.isFinite(v));
  if (valid.length === 0) return null;
  return Math.round(valid.reduce((sum, v) => sum + v, 0) / valid.length);
}

/**
 * Pure outcome calibration helper.
 * Computes funnel distribution, response rate, interview conversion rate,
 * and average readiness score for advancing vs. non-advancing applications.
 */
export function computeOutcomeCalibrationMetrics(outcomes = []) {
  const list = Array.isArray(outcomes) ? outcomes : [];
  const funnelCounts = Object.fromEntries(APPLICATION_OUTCOME_STATUSES.map((s) => [s, 0]));

  for (const item of list) {
    if (item?.status && Object.prototype.hasOwnProperty.call(funnelCounts, item.status)) {
      funnelCounts[item.status] += 1;
    }
  }

  const submitted = list.filter((item) => item?.status && !PRE_SUBMISSION_STATUSES.has(item.status));
  const responded = submitted.filter((item) => RESPONDED_STATUSES.has(item.status));
  const advancing = submitted.filter((item) => ADVANCING_STATUSES.has(item.status));
  const nonAdvancing = submitted.filter((item) => !ADVANCING_STATUSES.has(item.status));
  const interviewPlus = submitted.filter((item) => INTERVIEW_PLUS_STATUSES.has(item.status));

  const advancingScores = advancing.map(effectiveReadinessScore).filter((v) => v !== null);
  const nonAdvancingScores = nonAdvancing.map(effectiveReadinessScore).filter((v) => v !== null);

  const bands = [
    { key: 'strong', label: '70–100% Readiness', min: 70, max: 100, applications: 0, advancing: 0 },
    { key: 'building', label: '40–69% Readiness', min: 40, max: 69, applications: 0, advancing: 0 },
    { key: 'early', label: '0–39% Readiness', min: 0, max: 39, applications: 0, advancing: 0 },
    { key: 'unmeasured', label: 'Unmeasured', min: null, max: null, applications: 0, advancing: 0 },
  ];

  for (const item of submitted) {
    const score = effectiveReadinessScore(item);
    const isAdvancing = ADVANCING_STATUSES.has(item.status);
    let targetBand;
    if (score === null) {
      targetBand = bands[3];
    } else if (score >= 70) {
      targetBand = bands[0];
    } else if (score >= 40) {
      targetBand = bands[1];
    } else {
      targetBand = bands[2];
    }
    targetBand.applications += 1;
    if (isAdvancing) targetBand.advancing += 1;
  }

  return {
    totalApplications: list.length,
    submittedCount: submitted.length,
    respondedCount: responded.length,
    advancingCount: advancing.length,
    interviewCount: interviewPlus.length,
    offerCount: funnelCounts.offer,
    responseRate: submitted.length > 0 ? Math.round((responded.length / submitted.length) * 100) : null,
    interviewConversionRate: submitted.length > 0 ? Math.round((interviewPlus.length / submitted.length) * 100) : null,
    averageReadinessAdvancing: averageOrNull(advancingScores),
    averageReadinessNonAdvancing: averageOrNull(nonAdvancingScores),
    funnelCounts,
    readinessBands: bands.map((band) => ({
      key: band.key,
      label: band.label,
      applications: band.applications,
      advancing: band.advancing,
      advancementRate: band.applications > 0 ? Math.round((band.advancing / band.applications) * 100) : null,
    })),
    disclaimer: OUTCOME_CALIBRATION_DISCLAIMER,
  };
}

export function toPublicOutcome(doc) {
  if (!doc) return null;
  const snap = doc.readinessSnapshotAtLog || {};
  return {
    id: String(doc._id),
    companyName: doc.companyName || '',
    roleTitle: doc.roleTitle || '',
    jobUrl: doc.jobUrl || '',
    location: doc.location || '',
    source: doc.source || '',
    salaryRange: doc.salaryRange || '',
    readinessAtApply: doc.readinessAtApply ?? effectiveReadinessScore(doc),
    status: doc.status || 'applied',
    statusHistory: (Array.isArray(doc.statusHistory) ? doc.statusHistory : []).map((entry) => ({
      status: entry.status,
      changedAt: entry.changedAt || null,
      note: entry.note || '',
    })),
    resumeId: doc.resumeId ? String(doc.resumeId) : null,
    resumeVersionId: doc.resumeVersionId ? String(doc.resumeVersionId) : null,
    resumeVersionNumber: doc.resumeVersionNumber ?? null,
    notes: doc.notes || '',
    appliedAt: doc.appliedAt || doc.createdAt || null,
    readinessSnapshotAtLog: {
      roleId: snap.roleId || '',
      roleTitle: snap.roleTitle || '',
      skillReadinessScore: snap.skillReadinessScore ?? null,
      verifiedReadinessScore: snap.verifiedReadinessScore ?? null,
      portfolioReadinessScore: snap.portfolioReadinessScore ?? null,
      portfolioBand: snap.portfolioBand || '',
      latestInterviewScore: snap.latestInterviewScore ?? null,
      capturedAt: snap.capturedAt || null,
    },
    createdAt: doc.createdAt || null,
    updatedAt: doc.updatedAt || null,
  };
}

async function captureReadinessSnapshot(scope, overrides = {}) {
  const ProfileModel = overrides.CareerProfile || CareerProfile;
  const GoalModel = overrides.CareerGoal || CareerGoal;
  const SkillGapModel = overrides.SkillGapSnapshot || SkillGapSnapshot;
  const PortfolioModel = overrides.PortfolioReadinessSnapshot || PortfolioReadinessSnapshot;
  const InterviewEvalModel = overrides.InterviewEvaluation || InterviewEvaluation;

  const [profile, goal, skillGap, portfolio, latestInterviews] = await Promise.all([
    runQuery(ProfileModel.findOne(scope)),
    runQuery(GoalModel.findOne({ ...scope, status: 'active' })),
    runQuery(SkillGapModel.findOne(scope)),
    runQuery(PortfolioModel.findOne(scope)),
    runQuery(
      InterviewEvalModel.find(scope).sort?.({ evaluatedAt: -1 }).limit?.(1)
        || InterviewEvalModel.find(scope),
    ),
  ]);

  const latestInterview = Array.isArray(latestInterviews) ? latestInterviews[0] : latestInterviews;

  return {
    roleId: String(goal?.roleId || skillGap?.roleId || portfolio?.roleId || '').toLowerCase(),
    roleTitle: String(goal?.roleTitle || skillGap?.roleTitle || portfolio?.roleTitle || profile?.targetRole || '').trim().slice(0, 140),
    skillReadinessScore: Number.isFinite(Number(skillGap?.summary?.readinessScore))
      ? Math.round(Number(skillGap.summary.readinessScore))
      : null,
    verifiedReadinessScore: Number.isFinite(Number(skillGap?.summary?.verifiedReadinessScore))
      ? Math.round(Number(skillGap.summary.verifiedReadinessScore))
      : null,
    portfolioReadinessScore: Number.isFinite(Number(portfolio?.overallScore))
      ? Math.round(Number(portfolio.overallScore))
      : null,
    portfolioBand: String(portfolio?.bandLabel || portfolio?.band || '').slice(0, 60),
    latestInterviewScore: Number.isFinite(Number(latestInterview?.overallScore))
      ? Math.round(Number(latestInterview.overallScore))
      : null,
    capturedAt: new Date(),
  };
}

async function resolveOwnerResumeVersion(scope, resumeVersionId, overrides = {}) {
  if (!resumeVersionId) {
    return { resumeId: null, resumeVersionId: null, resumeVersionNumber: null };
  }
  const ResumeVersionModel = overrides.ResumeVersion || ResumeVersion;
  const version = await runQuery(
    ResumeVersionModel.findOne({ _id: resumeVersionId, ...scope }),
  );
  if (!version) {
    throw new OutcomeError(
      'The selected resume version was not found in your account.',
      404,
      'RESUME_VERSION_NOT_FOUND',
    );
  }
  return {
    resumeId: version.resumeId || null,
    resumeVersionId: version._id,
    resumeVersionNumber: Number.isFinite(Number(version.versionNumber)) ? Number(version.versionNumber) : null,
  };
}

export async function listOutcomes(user, { status } = {}, { models: overrides = {} } = {}) {
  const scope = ownerScope(user);
  const OutcomeModel = overrides.ApplicationOutcome || ApplicationOutcome;
  const ResumeVersionModel = overrides.ResumeVersion || ResumeVersion;

  const [allDocs, versionDocs] = await Promise.all([
    runQuery(
      OutcomeModel.find(scope).sort?.({ updatedAt: -1, createdAt: -1 })
        || OutcomeModel.find(scope),
    ),
    runQuery(
      ResumeVersionModel.find(scope).sort?.({ createdAt: -1 }).limit?.(25)
        || ResumeVersionModel.find(scope),
    ),
  ]);

  const allOutcomes = Array.isArray(allDocs) ? allDocs : [];
  const filteredOutcomes = status
    ? allOutcomes.filter((doc) => doc.status === status)
    : allOutcomes;

  const calibration = computeOutcomeCalibrationMetrics(allOutcomes);

  const availableResumeVersions = (Array.isArray(versionDocs) ? versionDocs : []).map((version) => ({
    id: String(version._id),
    resumeId: version.resumeId ? String(version.resumeId) : '',
    versionNumber: version.versionNumber ?? null,
    targetRole: version.targetRole || '',
    label: version.note || version.snapshot?.title || `Version ${version.versionNumber || 1}`,
    createdAt: version.createdAt || null,
  }));

  return {
    items: filteredOutcomes.map(toPublicOutcome),
    calibration,
    availableResumeVersions,
  };
}

export async function createOutcome(user, input, { models: overrides = {} } = {}) {
  const scope = ownerScope(user);
  const OutcomeModel = overrides.ApplicationOutcome || ApplicationOutcome;

  const [resumeLink, readinessSnapshotAtLog] = await Promise.all([
    resolveOwnerResumeVersion(scope, input.resumeVersionId, overrides),
    captureReadinessSnapshot(scope, overrides),
  ]);

  const now = new Date();
  const initialStatus = input.status || 'applied';
  const computedReadinessAtApply = Number.isFinite(Number(input.readinessAtApply)) && input.readinessAtApply !== null
    ? Math.round(Number(input.readinessAtApply))
    : (readinessSnapshotAtLog.verifiedReadinessScore
      ?? readinessSnapshotAtLog.skillReadinessScore
      ?? readinessSnapshotAtLog.portfolioReadinessScore
      ?? null);

  const created = await OutcomeModel.create({
    ...scope,
    companyName: input.companyName,
    roleTitle: input.roleTitle,
    jobUrl: input.jobUrl || '',
    location: input.location || '',
    source: input.source || '',
    salaryRange: input.salaryRange || '',
    readinessAtApply: computedReadinessAtApply,
    status: initialStatus,
    statusHistory: [
      {
        status: initialStatus,
        changedAt: now,
        note: input.statusNote || 'Application logged',
      },
    ],
    resumeId: resumeLink.resumeId,
    resumeVersionId: resumeLink.resumeVersionId,
    resumeVersionNumber: resumeLink.resumeVersionNumber,
    notes: input.notes || '',
    appliedAt: input.appliedAt || now,
    readinessSnapshotAtLog,
  });

  return { item: toPublicOutcome(created) };
}

export async function updateOutcome(user, outcomeId, input, { models: overrides = {} } = {}) {
  const scope = ownerScope(user);
  const OutcomeModel = overrides.ApplicationOutcome || ApplicationOutcome;

  const existing = await runQuery(OutcomeModel.findOne({ _id: outcomeId, ...scope }));
  if (!existing) {
    throw new OutcomeError('Application outcome record was not found.', 404, 'OUTCOME_NOT_FOUND');
  }

  const setFields = {};
  if (input.companyName !== undefined) setFields.companyName = input.companyName;
  if (input.roleTitle !== undefined) setFields.roleTitle = input.roleTitle;
  if (input.jobUrl !== undefined) setFields.jobUrl = input.jobUrl;
  if (input.location !== undefined) setFields.location = input.location;
  if (input.source !== undefined) setFields.source = input.source;
  if (input.salaryRange !== undefined) setFields.salaryRange = input.salaryRange;
  if (input.readinessAtApply !== undefined) setFields.readinessAtApply = input.readinessAtApply;
  if (input.notes !== undefined) setFields.notes = input.notes;
  if (input.appliedAt !== undefined) setFields.appliedAt = input.appliedAt;

  if (input.resumeVersionId !== undefined) {
    const resumeLink = await resolveOwnerResumeVersion(scope, input.resumeVersionId, overrides);
    setFields.resumeId = resumeLink.resumeId;
    setFields.resumeVersionId = resumeLink.resumeVersionId;
    setFields.resumeVersionNumber = resumeLink.resumeVersionNumber;
  }

  const updateDoc = {};
  const statusChanged = input.status !== undefined && input.status !== existing.status;

  if (statusChanged) {
    setFields.status = input.status;
    updateDoc.$push = {
      statusHistory: {
        status: input.status,
        changedAt: new Date(),
        note: input.statusNote || '',
      },
    };
  }

  if (Object.keys(setFields).length > 0) {
    updateDoc.$set = setFields;
  }

  // If only status === existing.status and no other fields changed, return existing cleanly.
  if (!updateDoc.$set && !updateDoc.$push) {
    return { item: toPublicOutcome(existing) };
  }

  const updated = await OutcomeModel.findOneAndUpdate(
    { _id: outcomeId, ...scope },
    updateDoc,
    { returnDocument: 'after', runValidators: true },
  );

  if (!updated) {
    throw new OutcomeError('Application outcome record was not found.', 404, 'OUTCOME_NOT_FOUND');
  }

  return { item: toPublicOutcome(updated) };
}

export async function deleteOutcome(user, outcomeId, { models: overrides = {} } = {}) {
  const scope = ownerScope(user);
  const OutcomeModel = overrides.ApplicationOutcome || ApplicationOutcome;

  const deleted = await OutcomeModel.findOneAndDelete({ _id: outcomeId, ...scope });
  if (!deleted) {
    throw new OutcomeError('Application outcome record was not found.', 404, 'OUTCOME_NOT_FOUND');
  }

  return {
    deleted: true,
    id: String(deleted._id),
  };
}
