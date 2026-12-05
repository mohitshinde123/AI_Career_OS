import mongoose from 'mongoose';
import { User } from '../../models/User.js';
import { CareerProfile } from '../../models/CareerProfile.js';
import { CareerGoal } from '../../models/CareerGoal.js';
import { Roadmap } from '../../models/Roadmap.js';
import { RoadmapVersion } from '../../models/RoadmapVersion.js';
import { RoadmapNodeProgress } from '../../models/RoadmapNodeProgress.js';
import { RoadmapTaskEvidence } from '../../models/RoadmapTaskEvidence.js';
import { RoadmapProgressEvent } from '../../models/RoadmapProgressEvent.js';
import { Resume } from '../../models/Resume.js';
import { ResumeVersion } from '../../models/ResumeVersion.js';
import { SkillGapSnapshot } from '../../models/SkillGapSnapshot.js';
import { NextBestActionSnapshot } from '../../models/NextBestActionSnapshot.js';
import { NextBestActionHistoryEvent } from '../../models/NextBestActionHistoryEvent.js';
import { EvidenceItem } from '../../models/EvidenceItem.js';
import { EvidenceVerificationCheck } from '../../models/EvidenceVerificationCheck.js';
import { PortfolioReadinessSnapshot } from '../../models/PortfolioReadinessSnapshot.js';
import { AssessmentAttempt } from '../../models/AssessmentAttempt.js';
import { InterviewEvaluation } from '../../models/InterviewEvaluation.js';
import { InterviewTurn } from '../../models/InterviewTurn.js';
import { InterviewSession } from '../../models/InterviewSession.js';
import { CoachMessage } from '../../models/CoachMessage.js';
import { ChatMessage } from '../../models/ChatMessage.js';
import { CoachMemoryEntry } from '../../models/CoachMemoryEntry.js';
import { ApplicationOutcome } from '../../models/ApplicationOutcome.js';
import { InstitutionMembership } from '../../models/InstitutionMembership.js';
import { EmployerMembership } from '../../models/EmployerMembership.js';
import { EmployerShortlist } from '../../models/EmployerShortlist.js';
import { InterviewSchedule } from '../../models/InterviewSchedule.js';
import { VerifiedJobApplication } from '../../models/VerifiedJobApplication.js';
import { ProofDossier } from '../../models/ProofDossier.js';
import { JobMatchHistory } from '../../models/JobMatchHistory.js';
import { CompanyPrepPlan } from '../../models/CompanyPrepPlan.js';
import { recordAuditEvent } from '../audit/audit.service.js';

/**
 * Exhaustive registry of all 30 user-owned / user-linked collections in TalentBridge.
 * Order for deletion removes child/derived records first and User last.
 */
export const USER_OWNED_COLLECTION_SPECS = Object.freeze([
  { key: 'verifiedJobApplications', modelName: 'VerifiedJobApplication', model: VerifiedJobApplication, scope: 'candidate_and_clerk' },
  { key: 'proofDossiers', modelName: 'ProofDossier', model: ProofDossier, scope: 'owner_and_clerk' },
  { key: 'interviewSchedules', modelName: 'InterviewSchedule', model: InterviewSchedule, scope: 'candidate_and_clerk' },
  { key: 'employerShortlists', modelName: 'EmployerShortlist', model: EmployerShortlist, scope: 'candidate_and_clerk' },
  { key: 'employerMemberships', modelName: 'EmployerMembership', model: EmployerMembership, scope: 'owner_and_clerk' },
  { key: 'institutionMemberships', modelName: 'InstitutionMembership', model: InstitutionMembership, scope: 'owner_and_clerk' },
  { key: 'chatMessages', modelName: 'ChatMessage', model: ChatMessage, scope: 'owner_and_clerk' },
  { key: 'coachMessages', modelName: 'CoachMessage', model: CoachMessage, scope: 'owner_and_clerk' },
  { key: 'coachMemoryEntries', modelName: 'CoachMemoryEntry', model: CoachMemoryEntry, scope: 'owner_and_clerk' },
  { key: 'applicationOutcomes', modelName: 'ApplicationOutcome', model: ApplicationOutcome, scope: 'owner_and_clerk' },
  { key: 'interviewEvaluations', modelName: 'InterviewEvaluation', model: InterviewEvaluation, scope: 'owner_and_clerk' },
  { key: 'interviewTurns', modelName: 'InterviewTurn', model: InterviewTurn, scope: 'owner_and_clerk' },
  { key: 'interviewSessions', modelName: 'InterviewSession', model: InterviewSession, scope: 'owner_and_clerk' },
  { key: 'assessmentAttempts', modelName: 'AssessmentAttempt', model: AssessmentAttempt, scope: 'owner_and_clerk' },
  { key: 'portfolioReadinessSnapshots', modelName: 'PortfolioReadinessSnapshot', model: PortfolioReadinessSnapshot, scope: 'owner_and_clerk' },
  { key: 'evidenceVerificationChecks', modelName: 'EvidenceVerificationCheck', model: EvidenceVerificationCheck, scope: 'owner_and_clerk' },
  { key: 'evidenceItems', modelName: 'EvidenceItem', model: EvidenceItem, scope: 'owner_and_clerk' },
  { key: 'nextBestActionHistoryEvents', modelName: 'NextBestActionHistoryEvent', model: NextBestActionHistoryEvent, scope: 'owner_and_clerk' },
  { key: 'nextBestActionSnapshots', modelName: 'NextBestActionSnapshot', model: NextBestActionSnapshot, scope: 'owner_and_clerk' },
  { key: 'skillGapSnapshots', modelName: 'SkillGapSnapshot', model: SkillGapSnapshot, scope: 'owner_and_clerk' },
  { key: 'companyPrepPlans', modelName: 'CompanyPrepPlan', model: CompanyPrepPlan, scope: 'owner_and_clerk' },
  { key: 'jobMatchHistories', modelName: 'JobMatchHistory', model: JobMatchHistory, scope: 'owner_and_clerk' },
  { key: 'resumeVersions', modelName: 'ResumeVersion', model: ResumeVersion, scope: 'owner_and_clerk' },
  { key: 'resumes', modelName: 'Resume', model: Resume, scope: 'owner_and_clerk' },
  { key: 'roadmapProgressEvents', modelName: 'RoadmapProgressEvent', model: RoadmapProgressEvent, scope: 'owner_and_clerk' },
  { key: 'roadmapTaskEvidences', modelName: 'RoadmapTaskEvidence', model: RoadmapTaskEvidence, scope: 'owner_and_clerk' },
  { key: 'roadmapNodeProgress', modelName: 'RoadmapNodeProgress', model: RoadmapNodeProgress, scope: 'owner_and_clerk' },
  { key: 'roadmapVersions', modelName: 'RoadmapVersion', model: RoadmapVersion, scope: 'owner_and_created_by_clerk' },
  { key: 'roadmaps', modelName: 'Roadmap', model: Roadmap, scope: 'owner_and_clerk' },
  { key: 'careerGoals', modelName: 'CareerGoal', model: CareerGoal, scope: 'owner_and_clerk' },
  { key: 'careerProfiles', modelName: 'CareerProfile', model: CareerProfile, scope: 'owner_and_clerk' },
  { key: 'users', modelName: 'User', model: User, scope: 'user_root' },
]);

function resolveModels(overrides = {}) {
  return USER_OWNED_COLLECTION_SPECS.map((spec) => ({
    ...spec,
    model: overrides[spec.modelName] || spec.model,
  }));
}

function buildStrictFilter(spec, { ownerUserId, clerkUserId }) {
  const hasOwner = ownerUserId !== null && ownerUserId !== undefined && String(ownerUserId).trim() !== '';
  const hasClerk = typeof clerkUserId === 'string' && clerkUserId.trim().length > 0;

  if (!hasOwner && !hasClerk) {
    throw new Error('Refusing to query or delete user data without an explicit ownerUserId or clerkUserId.');
  }

  if (spec.scope === 'user_root') {
    if (hasOwner && hasClerk) {
      return { _id: ownerUserId, clerkUserId };
    }
    return hasOwner ? { _id: ownerUserId } : { clerkUserId };
  }

  if (spec.scope === 'owner_and_created_by_clerk') {
    if (hasOwner && hasClerk) {
      return { ownerUserId, createdByClerkUserId: clerkUserId };
    }
    return hasOwner ? { ownerUserId } : { createdByClerkUserId: clerkUserId };
  }

  if (spec.scope === 'candidate_and_clerk') {
    if (hasOwner && hasClerk) {
      return { candidateUserId: ownerUserId, candidateClerkUserId: clerkUserId };
    }
    return hasOwner ? { candidateUserId: ownerUserId } : { candidateClerkUserId: clerkUserId };
  }

  // Default: 'owner_and_clerk'
  if (hasOwner && hasClerk) {
    return { ownerUserId, clerkUserId };
  }
  return hasOwner ? { ownerUserId } : { clerkUserId };
}

function sanitizeExportRecord(specKey, doc) {
  if (!doc || typeof doc !== 'object') {
    return doc;
  }

  // Never leak server-side grading keys for active/in-progress assessment attempts.
  if (specKey === 'assessmentAttempts' && doc.status !== 'graded') {
    const { gradingKey: _omitted, ...safeAttempt } = doc;
    return safeAttempt;
  }

  // Never leak expectedSignals or rubricFocusKeywords on unanswered interview turns.
  if (specKey === 'interviewTurns' && doc.status !== 'answered') {
    const {
      expectedSignals: _omittedSignals,
      rubricFocusKeywords: _omittedKeywords,
      ...safeTurn
    } = doc;
    return safeTurn;
  }

  return doc;
}

function isStandaloneTransactionError(error) {
  if (!error) return false;
  if (error.code === 20 || error.codeName === 'IllegalOperation') {
    return true;
  }
  const message = String(error.message || '');
  return /Transaction numbers are only allowed on a replica set|transactions are not supported|replica set member or mongos/i.test(message);
}

/**
 * DPDP Right of Access / Data Portability export (`GET /api/v1/account/export`).
 * Exports all records belonging strictly to the authenticated user across all 20 collections.
 */
export async function exportUserAccountData(user, { models: modelOverrides } = {}) {
  if (!user?._id || !user?.clerkUserId) {
    const err = new Error('Authenticated user context is required for account export.');
    err.statusCode = 401;
    err.code = 'UNAUTHENTICATED';
    throw err;
  }

  const specs = resolveModels(modelOverrides);
  const scope = { ownerUserId: user._id, clerkUserId: user.clerkUserId };

  const entries = await Promise.all(
    specs.map(async (spec) => {
      const filter = buildStrictFilter(spec, scope);
      const query = spec.model.find(filter);
      const docs = typeof query?.lean === 'function' ? await query.lean() : await query;
      const sanitized = (Array.isArray(docs) ? docs : []).map((doc) => sanitizeExportRecord(spec.key, doc));
      return [spec.key, sanitized];
    }),
  );

  const collections = {};
  const counts = {};
  let totalRecords = 0;

  for (const [key, docs] of entries) {
    collections[key] = docs;
    counts[key] = docs.length;
    totalRecords += docs.length;
  }

  return {
    schemaVersion: 'dpdp-export-v1',
    exportedAt: new Date().toISOString(),
    subject: {
      userId: String(user._id),
      accountStatus: user.accountStatus || 'active',
    },
    collectionCount: specs.length,
    totalRecords,
    counts,
    collections,
  };
}

/**
 * DPDP Right to Erasure cascading deletion (`DELETE /api/v1/account` and Clerk `user.deleted` webhook).
 * Deletes all user-owned records across all 20 collections inside a MongoDB transaction,
 * with a clean fallback when running on a standalone MongoDB topology without replica sets.
 */
export async function purgeUserAccountData({
  clerkUserId = '',
  ownerUserId = null,
  models: modelOverrides = {},
  startSession = () => mongoose.startSession(),
} = {}) {
  const normalizedClerkId = typeof clerkUserId === 'string' ? clerkUserId.trim() : '';
  let resolvedOwnerId = ownerUserId || null;

  if (!normalizedClerkId && !resolvedOwnerId) {
    const err = new Error('Either clerkUserId or ownerUserId is required to purge account data.');
    err.statusCode = 400;
    err.code = 'INVALID_PURGE_TARGET';
    throw err;
  }

  const specs = resolveModels(modelOverrides);
  const userSpec = specs.find((spec) => spec.modelName === 'User');

  // If called from webhook with only clerkUserId, resolve ownerUserId first so
  // every collection filter is tightened to both ownerUserId and clerkUserId.
  if (!resolvedOwnerId && normalizedClerkId && userSpec?.model?.findOne) {
    const userQuery = userSpec.model.findOne({ clerkUserId: normalizedClerkId });
    const existingUser = typeof userQuery?.lean === 'function' ? await userQuery.lean() : await userQuery;
    if (existingUser?._id) {
      resolvedOwnerId = existingUser._id;
    }
  }

  const scope = {
    ownerUserId: resolvedOwnerId,
    clerkUserId: normalizedClerkId,
  };

  async function executeDeletes(session) {
    const deletedCounts = {};
    let totalDeleted = 0;

    for (const spec of specs) {
      const filter = buildStrictFilter(spec, scope);
      const options = session ? { session } : undefined;
      const result = options
        ? await spec.model.deleteMany(filter, options)
        : await spec.model.deleteMany(filter);
      const count = Number(result?.deletedCount || 0);
      deletedCounts[spec.key] = count;
      totalDeleted += count;
    }

    return { deletedCounts, totalDeleted };
  }

  let transactionMode = 'transactional';
  let deletionResult;

  let session = null;
  try {
    session = await startSession();
    await session.withTransaction(async () => {
      deletionResult = await executeDeletes(session);
    });
  } catch (error) {
    if (isStandaloneTransactionError(error)) {
      transactionMode = 'sequential_fallback';
      deletionResult = await executeDeletes(null);
    } else {
      throw error;
    }
  } finally {
    if (session && typeof session.endSession === 'function') {
      await session.endSession().catch(() => undefined);
    }
  }

  // Append a PII-free immutable AuditEvent recording DPDP erasure completion.
  let auditLogged = false;
  if (deletionResult.totalDeleted > 0) {
    try {
      await recordAuditEvent(
        {
          actorUserId: null,
          actorRoles: ['system_dpdp'],
          action: 'dpdp_account_purged',
          targetType: 'account',
          targetId: resolvedOwnerId ? String(resolvedOwnerId) : 'erased_account',
          outcome: 'success',
          metadata: {
            collectionCount: specs.length,
            totalDeleted: deletionResult.totalDeleted,
            transactionMode,
          },
        },
        { models: modelOverrides },
      );
      auditLogged = true;
    } catch {
      auditLogged = false;
    }
  }

  return {
    purgedAt: new Date().toISOString(),
    collectionCount: specs.length,
    transactionMode,
    totalDeleted: deletionResult.totalDeleted,
    alreadyDeleted: deletionResult.totalDeleted === 0,
    auditLogged,
    deletedCounts: deletionResult.deletedCounts,
  };
}
