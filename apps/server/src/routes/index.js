import { Router } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { requireAuth } from '../middleware/require-auth.js';
import { CareerProfile } from '../models/CareerProfile.js';
import { onboardingSchema, profileAvatarSchema, profileUpdateSchema, toPublicProfile } from '../modules/profiles/profile.schemas.js';
import { getProfileForUser, upsertOnboardingForUser, updateProfileForUser, updateProfileAvatarForUser } from '../modules/profiles/profile.service.js';
import { databaseIsReady } from '../config/database.js';
import { Industry } from '../models/Industry.js';
import { IndustryTrendSnapshot } from '../models/IndustryTrendSnapshot.js';
import { Role } from '../models/Role.js';
import { ensureCatalogReady, getCatalogSyncStatus } from '../scripts/publish-all-industries-catalog.js';
import { industryIdSchema, industryListQuerySchema, industryTrendQuerySchema } from '../modules/industries/industry.schemas.js';
import { getPublishedIndustry, listPublishedIndustries, listReviewedIndustryTrends } from '../modules/industries/industry.service.js';
import { roleIdSchema, roleListQuerySchema } from '../modules/roles/role.schemas.js';
import { getPublishedRole, getPublishedRolePath, listPublishedRoles } from '../modules/roles/role.service.js';
import { careerGoalSelectionSchema } from '../modules/career-goals/career-goal.schemas.js';
import { getCurrentCareerGoal, saveCareerGoal } from '../modules/career-goals/career-goal.service.js';
import {
  clearChatHistory,
  getChatState,
  sendChatMessage,
} from '../modules/chat/chat.service.js';
import { chatSendRateLimiter } from '../modules/chat/chat.routes.js';

import {
  getCurrentRoadmap,
  createCurrentRoadmap,
  getRoadmapTree,
  listRoadmapVersions,
  startRoadmapNode,
  submitRoadmapNodeEvidence,
  completeRoadmapNode,
} from '../modules/roadmaps/roadmap.service.js';
import {
  roadmapIdSchema,
  roadmapNodeIdSchema,
  roadmapStartSchema,
  roadmapEvidenceSchema,
  roadmapCompleteSchema,
} from '../modules/roadmaps/roadmap.schemas.js';

import {
  resumeListQuerySchema,
  createResumeSchema,
  renameResumeSchema,
  updateResumeSchema,
  updateResumeTargetRoleSchema,
  duplicateResumeSchema,
  archiveResumeSchema,
  profileRefreshSchema,
  roadmapImportOptionsQuerySchema,
  roadmapImportSchema,
  createResumeVersionSchema,
  restoreResumeVersionSchema,
} from '../modules/resumes/resume.schemas.js';
import {
  listResumes,
  getResume,
  createResume,
  renameResume,
  updateResumeDraft,
  updateResumeTargetRole,
  duplicateResume,
  archiveResume,
  deleteResume,
  getProfilePrefill,
  refreshResumeFromProfile,
  listRoadmapImportOptions,
  importRoadmapItem,
  getResumeValidation,
  saveResumeVersion,
  listResumeVersions,
  getResumeVersion,
  restoreResumeVersion,
  getResumeDraftForPdf,
  getResumeVersionForPdf,
} from '../modules/resumes/resume.service.js';
import {
  renderResumePdf,
  renderCoverLetterPdf,
} from '../modules/resumes/resume-pdf.service.js';
import { uploadResumeFile } from '../modules/resumes/resume-upload.middleware.js';
import { importResumeFile } from '../modules/resumes/resume-import.service.js';
import { analyzeResumeAgainstJd } from '../modules/resumes/resume-jd-analysis.service.js';
import { analyzeResumeDeeply } from '../modules/resumes/resume-analysis.service.js';
import {
  analyzeJobDescriptionMatch,
  getJobMatcherContext,
  matchVerifiedOpportunities,
} from '../modules/resumes/job-matcher.service.js';
import { optimizeResumeContent } from '../modules/resumes/resume-content-optimizer.service.js';
import {
  generateResumeCoverLetter,
  prepareCoverLetterPdfExport,
} from '../modules/resumes/resume-cover-letter.service.js';
import {
  skillGapQuerySchema,
  skillGapRefreshBodySchema,
} from '../modules/skill-gaps/skill-gap.schemas.js';
import {
  computeAndPersistSkillGapAnalysis,
} from '../modules/skill-gaps/skill-gap.service.js';
import {
  nextBestActionDismissBodySchema,
  nextBestActionHistoryQuerySchema,
  nextBestActionQuerySchema,
  nextBestActionRefreshBodySchema,
} from '../modules/next-best-action/next-best-action.schemas.js';
import {
  computeAndPersistNextBestAction,
  dismissCurrentNextBestAction,
  listNextBestActionHistory,
  syncCareerStateDecisionSnapshotsSafely,
} from '../modules/next-best-action/next-best-action.service.js';
import {
  createEvidenceSchema,
  evidenceIdParamSchema,
  fastTrackPreviewSchema,
  listEvidenceQuerySchema,
  updateEvidenceSchema,
} from '../modules/evidence/evidence.schemas.js';
import {
  archiveEvidenceItem,
  createEvidenceItem,
  getEvidenceItemDetail,
  getEvidenceSummary,
  listEvidenceItems,
  listNodeEvidenceHistory,
  previewFastTrackProject,
  updateEvidenceItem,
  verifyEvidenceItem,
} from '../modules/evidence/evidence.service.js';
import {
  attemptIdParamSchema,
  createAttemptSchema,
  listAttemptsQuerySchema,
  submitAttemptSchema,
} from '../modules/assessments/assessment.schemas.js';
import {
  getAssessmentAttemptDetail,
  listAssessmentAttempts,
  listAvailableAssessments,
  startAssessmentAttempt,
  submitAssessmentAttempt,
} from '../modules/assessments/assessment.service.js';
import { createDistributedRateLimitStore } from '../lib/distributed-store.js';
import { setRetryAfterHeader } from '../middleware/rate-limit-response.js';
import {
  exportUserAccountData,
  purgeUserAccountData,
} from '../modules/account/account.service.js';
import {
  completeInterviewSessionSchema,
  createInterviewSessionSchema,
  listInterviewSessionsQuerySchema,
  sessionIdParamSchema,
  submitTurnAnswerSchema,
} from '../modules/interviews/interview.schemas.js';
import {
  abandonInterviewSession,
  completeInterviewSession,
  createInterviewSession,
  getInterviewSessionDetail,
  getInterviewStudioOverview,
  listInterviewSessions,
  submitInterviewTurnAnswer,
} from '../modules/interviews/interview.service.js';
import { publicHandleParamSchema } from '../modules/public-profile/public-profile.schemas.js';
import { getPublicProfileByHandle } from '../modules/public-profile/public-profile.service.js';
import {
  askCoachSchema,
  createCoachMemorySchema,
  listCoachMessagesQuerySchema,
  memoryIdParamSchema,
  updateCoachMemorySchema,
} from '../modules/coach/coach.schemas.js';
import {
  askCareerCoach,
  clearCoachMessages,
  createCoachMemory,
  deleteCoachMemory,
  getCoachOverview,
  listCoachMemory,
  listCoachMessages,
  updateCoachMemory,
} from '../modules/coach/coach.service.js';
import {
  createOutcomeSchema,
  listOutcomesQuerySchema,
  outcomeIdParamSchema,
  updateOutcomeSchema,
} from '../modules/outcomes/outcome.schemas.js';
import {
  createOutcome,
  deleteOutcome,
  listOutcomes,
  updateOutcome,
} from '../modules/outcomes/outcome.service.js';
import {
  normalizeUserRoles,
  requireRole,
} from '../middleware/require-role.js';
import {
  exportCampusCohortCsv,
  getCampusOverview,
} from '../modules/campus/campus.service.js';
import {
  createInterviewScheduleSchema,
  createJobPostingSchema,
  createShortlistSchema,
  employerCandidateQuerySchema,
  scheduleIdParamSchema,
  shortlistIdParamSchema,
  employerApplicationsQuerySchema,
  updateInterviewScheduleSchema,
  updateShortlistSchema,
  verifiedJobsQuerySchema,
} from '../modules/employer/employer.schemas.js';
import {
  createEmployerJobPosting,
  createInterviewSchedule,
  createShortlistEntry,
  discoverVerifiedCandidates,
  getEmployerWorkspaceOverview,
  listVerifiedJobs,
  updateInterviewSchedule,
  updateShortlistEntry,
} from '../modules/employer/employer.service.js';
import {
  adminJobIdParamSchema,
  adminUserIdParamSchema,
  auditLogQuerySchema,
  createEmployerOrgSchema,
  createInstitutionOrgSchema,
  employerIdParamSchema,
  moderateJobSchema,
  updateUserRolesSchema,
  verifyEmployerSchema,
} from '../modules/admin/admin.schemas.js';
import {
  createEmployerOrg,
  createInstitutionOrg,
  getAdminAuditLogs,
  getAdminOverview,
  moderateJobPosting,
  updateEmployerVerification,
  updateUserRoles,
} from '../modules/admin/admin.service.js';
import {
  applicationIdParamSchema,
  applyWithProofBodySchema,
  dossierHandleParamSchema,
  founderInquirySchema,
  updateApplicationStatusSchema,
  upsertProofDossierSchema,
  verifiedJobIdParamSchema,
  verifyRepoSchema,
} from '../modules/proof-dossiers/proof-dossier.schemas.js';
import {
  applyToVerifiedJobWithProof,
  getMyProofDossier,
  getPublicDossierByHandle,
  listCandidateProofApplications,
  listEmployerJobApplications,
  submitFounderInquiry,
  updateEmployerJobApplication,
  upsertProofDossierForUser,
  verifyGitHubRepoReceipt,
} from '../modules/proof-dossiers/proof-dossier.service.js';
import {
  createProjectSchema,
  projectIdSchema,
  projectListQuerySchema,
  transitionProjectStatusSchema,
  updateProjectSchema,
} from '../modules/projects/project.schemas.js';
import {
  createProject,
  getProjectById,
  listProjects,
  transitionProjectStatus,
  updateProject,
} from '../modules/projects/project.service.js';
import { companiesRouter } from '../modules/companies/companies.routes.js';

export const apiRouter = Router();
const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
const ok = (data) => ({ data });

const assessmentAttemptRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  store: createDistributedRateLimitStore({
    prefix: 'assessment-attempt',
    windowMs: 60 * 60 * 1000,
    failureMode: 'fail-closed',
  }),
  keyGenerator: (req) => (
    req.talentBridgeUser?._id
      ? `assessment-user:${String(req.talentBridgeUser._id)}`
      : `assessment-ip:${ipKeyGenerator(req.ip || '127.0.0.1')}`
  ),
  handler: (req, res) => {
    setRetryAfterHeader(req, res, 60 * 60 * 1000);
    res.status(429).json({
      error: {
        code: 'ASSESSMENT_RATE_LIMITED',
        message: 'Too many assessment requests in the last hour. Please pause and try again shortly.',
        requestId: req.requestId,
      },
    });
  },
});

const interviewSessionRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  store: createDistributedRateLimitStore({
    prefix: 'interview-session-http',
    windowMs: 60 * 60 * 1000,
    failureMode: 'fail-closed',
  }),
  keyGenerator: (req) => (
    req.talentBridgeUser?._id
      ? `interview-user:${String(req.talentBridgeUser._id)}`
      : `interview-ip:${ipKeyGenerator(req.ip || '127.0.0.1')}`
  ),
  handler: (req, res) => {
    setRetryAfterHeader(req, res, 60 * 60 * 1000);
    res.status(429).json({
      error: {
        code: 'INTERVIEW_RATE_LIMITED',
        message: 'Too many mock interview sessions created in the last hour (limit: 10/hour). Please resume an active session or try again shortly.',
        requestId: req.requestId,
      },
    });
  },
});

export const resumeAiRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  store: createDistributedRateLimitStore({
    prefix: 'resume-ai-http',
    windowMs: 60 * 60 * 1000,
    failureMode: 'fail-closed',
  }),
  keyGenerator: (req) => (
    req.talentBridgeUser?._id
      ? `resume-ai-user:${String(req.talentBridgeUser._id)}`
      : `resume-ai-ip:${ipKeyGenerator(req.ip || '127.0.0.1')}`
  ),
  handler: (req, res) => {
    setRetryAfterHeader(req, res, 60 * 60 * 1000);
    res.status(429).json({
      error: {
        code: 'RESUME_AI_RATE_LIMITED',
        message: 'Too many resume AI requests in the last hour (limit: 20/hour). Please wait and try again shortly.',
        requestId: req.requestId,
      },
    });
  },
});

const publicProfileRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  store: createDistributedRateLimitStore({ prefix: 'public-profile-ip', windowMs: 60 * 1000 }),
  keyGenerator: (req) => `public-profile-ip:${ipKeyGenerator(req.ip || '127.0.0.1')}`,
  handler: (req, res) => {
    res.status(429).json({
      error: {
        code: 'PUBLIC_PROFILE_RATE_LIMITED',
        message: 'Too many profile lookups from this network. Please wait a minute and try again.',
        requestId: req.requestId,
      },
    });
  },
});

const coachAskRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  store: createDistributedRateLimitStore({
    prefix: 'coach-ask-http',
    windowMs: 60 * 60 * 1000,
    failureMode: 'fail-closed',
  }),
  keyGenerator: (req) => (
    req.talentBridgeUser?._id
      ? `coach-user:${String(req.talentBridgeUser._id)}`
      : `coach-ip:${ipKeyGenerator(req.ip || '127.0.0.1')}`
  ),
  handler: (req, res) => {
    setRetryAfterHeader(req, res, 60 * 60 * 1000);
    res.status(429).json({
      error: {
        code: 'COACH_RATE_LIMITED',
        message: 'Too many Career Coach questions in the last hour (limit: 20/hour). Please try again shortly.',
        requestId: req.requestId,
      },
    });
  },
});

const proofPublicRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  store: createDistributedRateLimitStore({ prefix: 'proof-public-ip', windowMs: 60 * 1000 }),
  keyGenerator: (req) => `proof-public-ip:${ipKeyGenerator(req.ip || '127.0.0.1')}`,
  handler: (req, res) => {
    res.status(429).json({
      error: {
        code: 'PROOF_PUBLIC_RATE_LIMITED',
        message: 'Too many dossier lookups from this network. Please wait a minute and try again.',
        requestId: req.requestId,
      },
    });
  },
});

const proofInquiryRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 15,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  store: createDistributedRateLimitStore({ prefix: 'proof-inquiry-ip', windowMs: 60 * 60 * 1000 }),
  keyGenerator: (req) => `proof-inquiry-ip:${ipKeyGenerator(req.ip || '127.0.0.1')}`,
  handler: (req, res) => {
    res.status(429).json({
      error: {
        code: 'FOUNDER_INQUIRY_RATE_LIMITED',
        message: 'Too many interview requests from this network in the last hour. Please try again later.',
        requestId: req.requestId,
      },
    });
  },
});

const proofVerifyRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  store: createDistributedRateLimitStore({ prefix: 'proof-verify-user', windowMs: 60 * 60 * 1000 }),
  keyGenerator: (req) => (
    req.talentBridgeUser?._id
      ? `proof-verify-user:${String(req.talentBridgeUser._id)}`
      : `proof-verify-ip:${ipKeyGenerator(req.ip || '127.0.0.1')}`
  ),
  handler: (req, res) => {
    res.status(429).json({
      error: {
        code: 'REPO_VERIFY_RATE_LIMITED',
        message: 'Too many repository verification requests in the last hour. Please pause and try again shortly.',
        requestId: req.requestId,
      },
    });
  },
});

apiRouter.get('/health/live', (_req, res) => res.status(200).json(ok({ status: 'ok' })));
apiRouter.get('/health/ready', asyncRoute(async (_req, res) => {
  const ready = databaseIsReady();
  let catalog = null;
  if (ready) {
    try {
      await ensureCatalogReady({ logger: console });
      const [publishedIndustries, publishedRoles, liveIndustryIds, trendSnapshots] = await Promise.all([
        Industry.countDocuments({ lifecycle: 'published' }),
        Role.countDocuments({ lifecycle: 'published', publishedPathVersion: { $ne: null } }),
        Role.distinct('industryIds', { lifecycle: 'published', publishedPathVersion: { $ne: null } }),
        IndustryTrendSnapshot.countDocuments({
          lifecycle: 'published',
          reviewedAt: { $ne: null },
          expiresAt: { $gt: new Date() },
        }),
      ]);
      const syncStatus = getCatalogSyncStatus();
      catalog = {
        publishedIndustries,
        publishedRoles,
        industriesWithLiveRoles: liveIndustryIds.length,
        trendSnapshots,
        syncComplete: syncStatus.complete,
      };
    } catch {
      catalog = { syncComplete: false };
    }
  }
  return res.status(ready ? 200 : 503).json(ok({
    status: ready ? 'ready' : 'not_ready',
    dependencies: { database: ready ? 'connected' : 'unavailable' },
    ...(catalog ? { catalog } : {}),
  }));
}));

apiRouter.get('/projects', requireAuth, asyncRoute(async (req, res) => {
  const query = projectListQuerySchema.parse(req.query);
  const result = await listProjects(req.talentBridgeUser, query);
  res.json(ok(result));
}));

apiRouter.post('/projects', requireAuth, asyncRoute(async (req, res) => {
  const input = createProjectSchema.parse(req.body);
  const result = await createProject(req.talentBridgeUser, input);
  res.status(201).json(ok(result));
}));

apiRouter.get('/projects/:projectId', requireAuth, asyncRoute(async (req, res) => {
  const projectId = projectIdSchema.parse(req.params.projectId);
  const result = await getProjectById(req.talentBridgeUser, projectId);
  res.json(ok(result));
}));

apiRouter.patch('/projects/:projectId', requireAuth, asyncRoute(async (req, res) => {
  const projectId = projectIdSchema.parse(req.params.projectId);
  const input = updateProjectSchema.parse(req.body);
  const result = await updateProject(req.talentBridgeUser, projectId, input);
  res.json(ok(result));
}));

apiRouter.post('/projects/:projectId/status', requireAuth, asyncRoute(async (req, res) => {
  const projectId = projectIdSchema.parse(req.params.projectId);
  const input = transitionProjectStatusSchema.parse(req.body);
  const result = await transitionProjectStatus(req.talentBridgeUser, projectId, input);
  res.json(ok(result));
}));

// Phase 1 account and profile endpoints.
apiRouter.get('/me', requireAuth, asyncRoute(async (req, res) => {
  const profileDoc = await CareerProfile.findOne({ ownerUserId: req.talentBridgeUser._id, clerkUserId: req.talentBridgeUser.clerkUserId }).lean();
  res.json(ok({
    user: {
      id: String(req.talentBridgeUser._id),
      status: req.talentBridgeUser.accountStatus,
      roles: normalizeUserRoles(req.talentBridgeUser),
      createdAt: req.talentBridgeUser.createdAt,
    },
    profile: toPublicProfile(profileDoc),
    onboardingCompleted: Boolean(profileDoc?.onboardingCompletedAt),
  }));
}));

apiRouter.get('/profile', requireAuth, asyncRoute(async (req, res) => {
  const profile = await getProfileForUser(req.talentBridgeUser);
  res.json(ok({ profile, onboardingCompleted: Boolean(profile?.onboardingCompletedAt) }));
}));

apiRouter.put('/profile', requireAuth, asyncRoute(async (req, res) => {
  const validated = profileUpdateSchema.parse(req.body);
  const profile = await updateProfileForUser(req.talentBridgeUser, validated);
  await syncCareerStateDecisionSnapshotsSafely(req.talentBridgeUser, 'profile_update');
  res.json(ok({ profile, onboardingCompleted: Boolean(profile?.onboardingCompletedAt) }));
}));

apiRouter.patch('/profile/avatar', requireAuth, asyncRoute(async (req, res) => {
  const validated = profileAvatarSchema.parse(req.body);
  const profile = await updateProfileAvatarForUser(req.talentBridgeUser, validated);
  res.json(ok({ profile, onboardingCompleted: Boolean(profile?.onboardingCompletedAt) }));
}));

apiRouter.put('/onboarding', requireAuth, asyncRoute(async (req, res) => {
  const validated = onboardingSchema.parse(req.body);
  const profile = await upsertOnboardingForUser(req.talentBridgeUser, validated);
  await syncCareerStateDecisionSnapshotsSafely(req.talentBridgeUser, 'onboarding_update');
  res.json(ok({ profile, onboardingCompleted: Boolean(profile?.onboardingCompletedAt) }));
}));

// Phase 2: published industry catalogue.
apiRouter.get('/industries', requireAuth, asyncRoute(async (req, res) => {
  const query = industryListQuerySchema.parse(req.query);
  const result = await listPublishedIndustries(query);
  res.json(ok(result));
}));

apiRouter.get('/industry-trends', requireAuth, asyncRoute(async (req, res) => {
  const query = industryTrendQuerySchema.parse(req.query);
  const items = await listReviewedIndustryTrends(query);
  res.json(ok({ items }));
}));

apiRouter.get('/industries/:industryId', requireAuth, asyncRoute(async (req, res) => {
  const industryId = industryIdSchema.parse(req.params.industryId);
  const industry = await getPublishedIndustry(industryId);
  if (!industry) return res.status(404).json({ error: { code: 'INDUSTRY_NOT_FOUND', message: 'This industry is not currently available.', requestId: req.requestId } });
  res.json(ok({ industry }));
}));

apiRouter.get('/industries/:industryId/roles', requireAuth, asyncRoute(async (req, res) => {
  const industryId = industryIdSchema.parse(req.params.industryId);
  const query = roleListQuerySchema.parse({ ...req.query, industryId });
  const result = await listPublishedRoles(query);
  res.json(ok(result));
}));

// Phase 2: published role marketplace. Draft and unreviewed records are never returned.
apiRouter.get('/roles', requireAuth, asyncRoute(async (req, res) => {
  const query = roleListQuerySchema.parse(req.query);
  const result = await listPublishedRoles(query);
  res.json(ok(result));
}));

apiRouter.get('/roles/:roleId', requireAuth, asyncRoute(async (req, res) => {
  const roleId = roleIdSchema.parse(req.params.roleId);
  const role = await getPublishedRole(roleId);
  if (!role) return res.status(404).json({ error: { code: 'ROLE_NOT_FOUND', message: 'This role is not currently available.', requestId: req.requestId } });
  res.json(ok({ role }));
}));

apiRouter.get('/roles/:roleId/path', requireAuth, asyncRoute(async (req, res) => {
  const roleId = roleIdSchema.parse(req.params.roleId);
  const path = await getPublishedRolePath(roleId);
  if (!path) return res.status(404).json({ error: { code: 'ROLE_PATH_NOT_FOUND', message: 'A reviewed career path is not available for this role yet.', requestId: req.requestId } });
  res.json(ok({ path }));
}));

// Phase 2: persisted canonical career selection, with history retained.
apiRouter.get('/career-goals/current', requireAuth, asyncRoute(async (req, res) => {
  const result = await getCurrentCareerGoal(req.talentBridgeUser);
  res.json(ok(result));
}));

apiRouter.put('/career-goals/current', requireAuth, asyncRoute(async (req, res) => {
  const validated = careerGoalSelectionSchema.parse(req.body);
  const goal = await saveCareerGoal(req.talentBridgeUser, validated);
  await syncCareerStateDecisionSnapshotsSafely(req.talentBridgeUser, 'career_goal_update');
  res.json(ok({ goal }));
}));

// Phase 3: owner-scoped, version-pinned roadmap tree and node lifecycle.
apiRouter.get('/roadmaps/current', requireAuth, asyncRoute(async (req, res) => {
  const result = await getCurrentRoadmap(req.talentBridgeUser);
  res.json(ok(result));
}));

apiRouter.post('/roadmaps/current', requireAuth, asyncRoute(async (req, res) => {
  const result = await createCurrentRoadmap(req.talentBridgeUser);
  await syncCareerStateDecisionSnapshotsSafely(req.talentBridgeUser, 'roadmap_created');
  res.status(result.created ? 201 : 200).json(ok(result));
}));

apiRouter.get('/roadmaps/:roadmapId/tree', requireAuth, asyncRoute(async (req, res) => {
  const roadmapId = roadmapIdSchema.parse(req.params.roadmapId);
  const result = await getRoadmapTree(req.talentBridgeUser, roadmapId);
  res.json(ok(result));
}));

apiRouter.get('/roadmaps/:roadmapId/versions', requireAuth, asyncRoute(async (req, res) => {
  const roadmapId = roadmapIdSchema.parse(req.params.roadmapId);
  const result = await listRoadmapVersions(req.talentBridgeUser, roadmapId);
  res.json(ok(result));
}));

apiRouter.post('/roadmaps/:roadmapId/nodes/:nodeId/start', requireAuth, asyncRoute(async (req, res) => {
  const roadmapId = roadmapIdSchema.parse(req.params.roadmapId);
  const nodeId = roadmapNodeIdSchema.parse(req.params.nodeId);
  const input = roadmapStartSchema.parse(req.body);
  const result = await startRoadmapNode(req.talentBridgeUser, roadmapId, nodeId, input);
  await syncCareerStateDecisionSnapshotsSafely(req.talentBridgeUser, 'roadmap_node_started');
  res.status(result.alreadyProcessed ? 200 : 202).json(ok(result));
}));

apiRouter.get('/roadmaps/:roadmapId/nodes/:nodeId/evidence', requireAuth, asyncRoute(async (req, res) => {
  const roadmapId = roadmapIdSchema.parse(req.params.roadmapId);
  const nodeId = roadmapNodeIdSchema.parse(req.params.nodeId);
  const result = await listNodeEvidenceHistory(req.talentBridgeUser, roadmapId, nodeId);
  res.json(ok(result));
}));

apiRouter.post('/roadmaps/:roadmapId/nodes/:nodeId/evidence', requireAuth, asyncRoute(async (req, res) => {
  const roadmapId = roadmapIdSchema.parse(req.params.roadmapId);
  const nodeId = roadmapNodeIdSchema.parse(req.params.nodeId);
  const input = roadmapEvidenceSchema.parse(req.body);
  const result = await submitRoadmapNodeEvidence(req.talentBridgeUser, roadmapId, nodeId, input);
  await syncCareerStateDecisionSnapshotsSafely(req.talentBridgeUser, 'roadmap_evidence_submitted');
  res.status(result.alreadyProcessed ? 200 : 201).json(ok(result));
}));

apiRouter.post('/roadmaps/:roadmapId/nodes/:nodeId/complete', requireAuth, asyncRoute(async (req, res) => {
  const roadmapId = roadmapIdSchema.parse(req.params.roadmapId);
  const nodeId = roadmapNodeIdSchema.parse(req.params.nodeId);
  const input = roadmapCompleteSchema.parse(req.body);
  const result = await completeRoadmapNode(req.talentBridgeUser, roadmapId, nodeId, input);
  await syncCareerStateDecisionSnapshotsSafely(req.talentBridgeUser, 'roadmap_node_completed');
  res.status(result.alreadyProcessed ? 200 : 202).json(ok(result));
}));

// Phase 4 & 5: Resume Studio & AI endpoints.
apiRouter.get('/resumes', requireAuth, asyncRoute(async (req, res) => {
  const { status } = resumeListQuerySchema.parse(req.query);
  const result = await listResumes(req.talentBridgeUser, status);
  res.json(ok(result));
}));

apiRouter.post('/resumes', requireAuth, asyncRoute(async (req, res) => {
  const parsed = createResumeSchema.parse(req.body || {});
  const result = await createResume(req.talentBridgeUser, parsed);
  await syncCareerStateDecisionSnapshotsSafely(req.talentBridgeUser, 'resume_created');
  res.status(201).json(ok(result));
}));

apiRouter.get('/resumes/:resumeId', requireAuth, asyncRoute(async (req, res) => {
  const result = await getResume(req.talentBridgeUser, req.params.resumeId);
  res.json(ok(result));
}));

apiRouter.put('/resumes/:resumeId', requireAuth, asyncRoute(async (req, res) => {
  const input = renameResumeSchema.parse(req.body);
  const result = await renameResume(req.talentBridgeUser, req.params.resumeId, input);
  res.json(ok(result));
}));

apiRouter.patch('/resumes/:resumeId', requireAuth, asyncRoute(async (req, res) => {
  const input = renameResumeSchema.parse(req.body);
  const result = await renameResume(req.talentBridgeUser, req.params.resumeId, input);
  res.json(ok(result));
}));

apiRouter.put('/resumes/:resumeId/draft', requireAuth, asyncRoute(async (req, res) => {
  const input = updateResumeSchema.parse(req.body);
  const result = await updateResumeDraft(req.talentBridgeUser, req.params.resumeId, input);
  await syncCareerStateDecisionSnapshotsSafely(req.talentBridgeUser, 'resume_draft_updated');
  res.json(ok(result));
}));

apiRouter.put('/resumes/:resumeId/target-role', requireAuth, asyncRoute(async (req, res) => {
  const input = updateResumeTargetRoleSchema.parse(req.body);
  const result = await updateResumeTargetRole(req.talentBridgeUser, req.params.resumeId, input);
  res.json(ok(result));
}));

apiRouter.post('/resumes/:resumeId/duplicate', requireAuth, asyncRoute(async (req, res) => {
  const input = duplicateResumeSchema.parse(req.body || {});
  const result = await duplicateResume(req.talentBridgeUser, req.params.resumeId, input.title ?? null);
  res.status(201).json(ok(result));
}));

apiRouter.post('/resumes/:resumeId/archive', requireAuth, asyncRoute(async (req, res) => {
  const input = archiveResumeSchema.parse(req.body);
  const result = await archiveResume(req.talentBridgeUser, req.params.resumeId, input.expectedRecordVersion);
  await syncCareerStateDecisionSnapshotsSafely(req.talentBridgeUser, 'resume_archived');
  res.json(ok(result));
}));

apiRouter.delete('/resumes/:resumeId', requireAuth, asyncRoute(async (req, res) => {
  const result = await deleteResume(req.talentBridgeUser, req.params.resumeId);
  await syncCareerStateDecisionSnapshotsSafely(req.talentBridgeUser, 'resume_deleted');
  res.json(ok(result));
}));

apiRouter.get('/resumes/:resumeId/profile-prefill', requireAuth, asyncRoute(async (req, res) => {
  const result = await getProfilePrefill(req.talentBridgeUser, req.params.resumeId);
  res.json(ok(result));
}));

apiRouter.post('/resumes/:resumeId/profile-refresh', requireAuth, asyncRoute(async (req, res) => {
  const input = profileRefreshSchema.parse(req.body);
  const result = await refreshResumeFromProfile(req.talentBridgeUser, req.params.resumeId, input);
  res.json(ok(result));
}));

apiRouter.get('/resumes/:resumeId/roadmap-import-options', requireAuth, asyncRoute(async (req, res) => {
  const { section } = roadmapImportOptionsQuerySchema.parse(req.query);
  const result = await listRoadmapImportOptions(req.talentBridgeUser, req.params.resumeId, section);
  res.json(ok(result));
}));

apiRouter.post('/resumes/:resumeId/roadmap-import', requireAuth, asyncRoute(async (req, res) => {
  const input = roadmapImportSchema.parse(req.body);
  const result = await importRoadmapItem(req.talentBridgeUser, req.params.resumeId, input);
  res.json(ok(result));
}));

apiRouter.get('/resumes/:resumeId/validation', requireAuth, asyncRoute(async (req, res) => {
  const result = await getResumeValidation(req.talentBridgeUser, req.params.resumeId);
  res.json(ok(result));
}));

apiRouter.post('/resumes/:resumeId/versions', requireAuth, asyncRoute(async (req, res) => {
  const input = createResumeVersionSchema.parse(req.body);
  const result = await saveResumeVersion(req.talentBridgeUser, req.params.resumeId, input);
  res.status(201).json(ok(result));
}));

apiRouter.get('/resumes/:resumeId/versions', requireAuth, asyncRoute(async (req, res) => {
  const result = await listResumeVersions(req.talentBridgeUser, req.params.resumeId);
  res.json(ok(result));
}));

apiRouter.get('/resumes/:resumeId/versions/:versionId/export.pdf', requireAuth, asyncRoute(async (req, res) => {
  const pdfDoc = await getResumeVersionForPdf(req.talentBridgeUser, req.params.resumeId, req.params.versionId);
  const pdf = await renderResumePdf(pdfDoc);
  const pdfBuffer = Buffer.isBuffer(pdf?.buffer) ? pdf.buffer : pdf;
  if (pdf?.filename) {
    const safeFilename = String(pdf.filename).replace(/[^a-zA-Z0-9._-]/g, '-');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
  }
  res.setHeader('Content-Type', 'application/pdf');
  res.end(pdfBuffer);
}));

apiRouter.get('/resumes/:resumeId/export.pdf', requireAuth, asyncRoute(async (req, res) => {
  const pdfDoc = await getResumeDraftForPdf(req.talentBridgeUser, req.params.resumeId);
  const pdf = await renderResumePdf(pdfDoc);
  const pdfBuffer = Buffer.isBuffer(pdf?.buffer) ? pdf.buffer : pdf;
  if (pdf?.filename) {
    const safeFilename = String(pdf.filename).replace(/[^a-zA-Z0-9._-]/g, '-');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
  }
  res.setHeader('Content-Type', 'application/pdf');
  res.end(pdfBuffer);
}));

apiRouter.get('/resumes/:resumeId/versions/:versionId', requireAuth, asyncRoute(async (req, res) => {
  const result = await getResumeVersion(req.talentBridgeUser, req.params.resumeId, req.params.versionId);
  res.json(ok(result));
}));

apiRouter.post('/resumes/:resumeId/versions/:versionId/restore', requireAuth, asyncRoute(async (req, res) => {
  const input = restoreResumeVersionSchema.parse(req.body);
  const result = await restoreResumeVersion(req.talentBridgeUser, req.params.resumeId, req.params.versionId, input);
  res.json(ok(result));
}));

apiRouter.post('/resumes/:resumeId/import-file', requireAuth, uploadResumeFile, resumeAiRateLimiter, asyncRoute(async (req, res) => {
  const result = await importResumeFile(req.talentBridgeUser, req.params.resumeId, req.file, req.body);
  await syncCareerStateDecisionSnapshotsSafely(req.talentBridgeUser, 'resume_file_imported');
  res.json(ok(result));
}));

apiRouter.post('/resumes/:resumeId/analyze-jd', requireAuth, resumeAiRateLimiter, asyncRoute(async (req, res) => {
  const result = await analyzeResumeAgainstJd(req.talentBridgeUser, req.params.resumeId, req.body);
  res.json(ok(result));
}));

apiRouter.post('/resumes/:resumeId/analyze', requireAuth, resumeAiRateLimiter, asyncRoute(async (req, res) => {
  const result = await analyzeResumeDeeply(req.talentBridgeUser, req.params.resumeId, req.body);
  res.json(ok(result));
}));

apiRouter.post('/resumes/:resumeId/optimize', requireAuth, resumeAiRateLimiter, asyncRoute(async (req, res) => {
  const result = await optimizeResumeContent(req.talentBridgeUser, req.params.resumeId, req.body);
  res.json(ok(result));
}));

apiRouter.post('/resumes/:resumeId/cover-letter', requireAuth, resumeAiRateLimiter, asyncRoute(async (req, res) => {
  const result = await generateResumeCoverLetter(req.talentBridgeUser, req.params.resumeId, req.body);
  res.json(ok(result));
}));

apiRouter.post('/resumes/:resumeId/cover-letter/export.pdf', requireAuth, asyncRoute(async (req, res) => {
  const prepared = await prepareCoverLetterPdfExport(
    req.talentBridgeUser,
    req.params.resumeId,
    req.body,
  );
  const pdf = await renderCoverLetterPdf(prepared.payload, prepared.options);
  const safeFilename = String(pdf.filename || 'cover-letter.pdf').replace(/[^a-zA-Z0-9._-]/g, '-');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
  res.send(pdf.buffer);
}));

// Phase 6: Skill Gap Engine (Claimed vs Evidenced against RoleSkillRequirements).
apiRouter.get('/skill-gaps/current', requireAuth, asyncRoute(async (req, res) => {
  const filters = skillGapQuerySchema.parse(req.query);
  const result = await computeAndPersistSkillGapAnalysis(req.talentBridgeUser, {
    triggerSource: 'api_read',
    filters,
  });
  res.json(ok(result));
}));

apiRouter.post('/skill-gaps/refresh', requireAuth, asyncRoute(async (req, res) => {
  const input = skillGapRefreshBodySchema.parse(req.body || {});
  const result = await computeAndPersistSkillGapAnalysis(req.talentBridgeUser, {
    triggerSource: input.triggerSource || 'manual_refresh',
  });
  await computeAndPersistNextBestAction(req.talentBridgeUser, {
    triggerSource: 'skill_gap_refresh',
    reuseSkillGapAnalysis: result?.status === 'ready' ? result : null,
  });
  res.json(ok(result));
}));

// Phase 7: Deterministic Next Best Action Engine (single primary recommendation + stability rule).
apiRouter.get('/next-best-action/current', requireAuth, asyncRoute(async (req, res) => {
  nextBestActionQuerySchema.parse(req.query);
  const result = await computeAndPersistNextBestAction(req.talentBridgeUser, {
    triggerSource: 'api_read',
  });
  res.json(ok(result));
}));

apiRouter.post('/next-best-action/refresh', requireAuth, asyncRoute(async (req, res) => {
  const input = nextBestActionRefreshBodySchema.parse(req.body || {});
  const result = await computeAndPersistNextBestAction(req.talentBridgeUser, {
    triggerSource: input.triggerSource || 'manual_refresh',
  });
  res.json(ok(result));
}));

apiRouter.post('/next-best-action/dismiss', requireAuth, asyncRoute(async (req, res) => {
  const input = nextBestActionDismissBodySchema.parse(req.body || {});
  const result = await dismissCurrentNextBestAction(req.talentBridgeUser, {
    actionId: input.actionId,
  });
  res.json(ok(result));
}));

apiRouter.get('/next-best-action/history', requireAuth, asyncRoute(async (req, res) => {
  const query = nextBestActionHistoryQuerySchema.parse(req.query);
  const result = await listNextBestActionHistory(req.talentBridgeUser, query);
  res.json(ok(result));
}));

// Phase 8: Evidence Layer — Portfolio Readiness, Verification Ladder, Fast-Track Proof, & Chronological Ledger.
apiRouter.get('/evidence/summary', requireAuth, asyncRoute(async (req, res) => {
  const result = await getEvidenceSummary(req.talentBridgeUser);
  res.json(ok(result));
}));

apiRouter.post('/evidence/fast-track/preview', requireAuth, asyncRoute(async (req, res) => {
  const input = fastTrackPreviewSchema.parse(req.body);
  const result = await previewFastTrackProject(req.talentBridgeUser, input);
  res.json(ok(result));
}));

apiRouter.get('/evidence', requireAuth, asyncRoute(async (req, res) => {
  const filters = listEvidenceQuerySchema.parse(req.query);
  const result = await listEvidenceItems(req.talentBridgeUser, filters);
  res.json(ok(result));
}));

apiRouter.post('/evidence', requireAuth, asyncRoute(async (req, res) => {
  const input = createEvidenceSchema.parse(req.body);
  const result = await createEvidenceItem(req.talentBridgeUser, input);
  await syncCareerStateDecisionSnapshotsSafely(req.talentBridgeUser, 'evidence_created');
  res.status(result.alreadyProcessed ? 200 : 201).json(ok(result));
}));

apiRouter.get('/evidence/:evidenceId', requireAuth, asyncRoute(async (req, res) => {
  const { evidenceId } = evidenceIdParamSchema.parse(req.params);
  const result = await getEvidenceItemDetail(req.talentBridgeUser, evidenceId);
  res.json(ok(result));
}));

apiRouter.post('/evidence/:evidenceId/verify', requireAuth, asyncRoute(async (req, res) => {
  const { evidenceId } = evidenceIdParamSchema.parse(req.params);
  const result = await verifyEvidenceItem(req.talentBridgeUser, evidenceId);
  await syncCareerStateDecisionSnapshotsSafely(req.talentBridgeUser, 'evidence_reverified');
  res.json(ok(result));
}));

apiRouter.patch('/evidence/:evidenceId', requireAuth, asyncRoute(async (req, res) => {
  const { evidenceId } = evidenceIdParamSchema.parse(req.params);
  const input = updateEvidenceSchema.parse(req.body);
  const result = await updateEvidenceItem(req.talentBridgeUser, evidenceId, input);
  await syncCareerStateDecisionSnapshotsSafely(req.talentBridgeUser, 'evidence_updated');
  res.json(ok(result));
}));

apiRouter.delete('/evidence/:evidenceId', requireAuth, asyncRoute(async (req, res) => {
  const { evidenceId } = evidenceIdParamSchema.parse(req.params);
  const result = await archiveEvidenceItem(req.talentBridgeUser, evidenceId);
  await syncCareerStateDecisionSnapshotsSafely(req.talentBridgeUser, 'evidence_archived');
  res.json(ok(result));
}));

// Phase 9: Deterministic Assessments — Skill Self-Checks & Project-Explanation Checks.
apiRouter.get('/assessments/available', requireAuth, asyncRoute(async (req, res) => {
  const result = await listAvailableAssessments(req.talentBridgeUser);
  res.json(ok(result));
}));

apiRouter.post('/assessments/attempts', requireAuth, assessmentAttemptRateLimiter, asyncRoute(async (req, res) => {
  const input = createAttemptSchema.parse(req.body);
  const result = await startAssessmentAttempt(req.talentBridgeUser, input);
  res.status(result.resumed ? 200 : 201).json(ok(result));
}));

apiRouter.post('/assessments/attempts/:attemptId/submit', requireAuth, assessmentAttemptRateLimiter, asyncRoute(async (req, res) => {
  const { attemptId } = attemptIdParamSchema.parse(req.params);
  const input = submitAttemptSchema.parse(req.body);
  const result = await submitAssessmentAttempt(req.talentBridgeUser, attemptId, input);
  if (result.attempt?.passed) {
    await syncCareerStateDecisionSnapshotsSafely(req.talentBridgeUser, 'assessment_submitted');
  }
  res.json(ok(result));
}));

apiRouter.get('/assessments/attempts', requireAuth, asyncRoute(async (req, res) => {
  const filters = listAttemptsQuerySchema.parse(req.query);
  const result = await listAssessmentAttempts(req.talentBridgeUser, filters);
  res.json(ok(result));
}));

apiRouter.get('/assessments/attempts/:attemptId', requireAuth, asyncRoute(async (req, res) => {
  const { attemptId } = attemptIdParamSchema.parse(req.params);
  const result = await getAssessmentAttemptDetail(req.talentBridgeUser, attemptId);
  res.json(ok(result));
}));

// Track A1: DPDP Data Rights — Self-Serve Data Export (DSAR) & Cascading Account Erasure.
apiRouter.get('/account/export', requireAuth, asyncRoute(async (req, res) => {
  const bundle = await exportUserAccountData(req.talentBridgeUser);
  res.setHeader('Cache-Control', 'no-store');
  res.json(ok(bundle));
}));

apiRouter.delete('/account', requireAuth, asyncRoute(async (req, res) => {
  const result = await purgeUserAccountData({
    ownerUserId: req.talentBridgeUser._id,
    clerkUserId: req.talentBridgeUser.clerkUserId,
  });
  res.json(ok(result));
}));

// Phase 10: AI Interview Studio — Interrupt-Safe Mock Interviews, 4-Criterion Rubric, & Career OS Integration.
apiRouter.get('/interviews/overview', requireAuth, asyncRoute(async (req, res) => {
  const result = await getInterviewStudioOverview(req.talentBridgeUser);
  res.json(ok(result));
}));

apiRouter.get('/interviews/sessions', requireAuth, asyncRoute(async (req, res) => {
  const filters = listInterviewSessionsQuerySchema.parse(req.query);
  const result = await listInterviewSessions(req.talentBridgeUser, filters);
  res.json(ok(result));
}));

apiRouter.post('/interviews/sessions', requireAuth, interviewSessionRateLimiter, asyncRoute(async (req, res) => {
  const input = createInterviewSessionSchema.parse(req.body || {});
  const result = await createInterviewSession(req.talentBridgeUser, input);
  res.status(result.alreadyProcessed ? 200 : 201).json(ok(result));
}));

apiRouter.get('/interviews/sessions/:sessionId', requireAuth, asyncRoute(async (req, res) => {
  const { sessionId } = sessionIdParamSchema.parse(req.params);
  const result = await getInterviewSessionDetail(req.talentBridgeUser, sessionId);
  res.json(ok(result));
}));

apiRouter.post('/interviews/sessions/:sessionId/turns', requireAuth, asyncRoute(async (req, res) => {
  const { sessionId } = sessionIdParamSchema.parse(req.params);
  const input = submitTurnAnswerSchema.parse(req.body);
  const result = await submitInterviewTurnAnswer(req.talentBridgeUser, sessionId, input);
  if (result.autoCompleted) {
    await syncCareerStateDecisionSnapshotsSafely(req.talentBridgeUser, 'interview_completed');
  }
  res.json(ok(result));
}));

apiRouter.post('/interviews/sessions/:sessionId/complete', requireAuth, asyncRoute(async (req, res) => {
  const { sessionId } = sessionIdParamSchema.parse(req.params);
  const input = completeInterviewSessionSchema.parse(req.body || {});
  const result = await completeInterviewSession(req.talentBridgeUser, sessionId, input);
  if (!result.alreadyCompleted) {
    await syncCareerStateDecisionSnapshotsSafely(req.talentBridgeUser, 'interview_completed');
  }
  res.json(ok(result));
}));

apiRouter.post('/interviews/sessions/:sessionId/abandon', requireAuth, asyncRoute(async (req, res) => {
  const { sessionId } = sessionIdParamSchema.parse(req.params);
  const result = await abandonInterviewSession(req.talentBridgeUser, sessionId);
  res.json(ok(result));
}));

// Phase 11: Growth Layer — Shareable Verified Profiles (Unauthenticated, Zero-Leakage, 60/min/IP).
apiRouter.get('/public/profiles/:handle', publicProfileRateLimiter, asyncRoute(async (req, res) => {
  const { handle } = publicHandleParamSchema.parse(req.params);
  const result = await getPublicProfileByHandle(handle);
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.json(ok(result));
}));

// Phase 11: Growth Layer — Grounded Career Coach & User-Controlled Memory.
apiRouter.get('/coach/overview', requireAuth, asyncRoute(async (req, res) => {
  const result = await getCoachOverview(req.talentBridgeUser);
  res.json(ok(result));
}));

apiRouter.get('/coach/memory', requireAuth, asyncRoute(async (req, res) => {
  const result = await listCoachMemory(req.talentBridgeUser);
  res.json(ok(result));
}));

apiRouter.post('/coach/memory', requireAuth, asyncRoute(async (req, res) => {
  const input = createCoachMemorySchema.parse(req.body);
  const result = await createCoachMemory(req.talentBridgeUser, input);
  res.status(201).json(ok(result));
}));

apiRouter.patch('/coach/memory/:memoryId', requireAuth, asyncRoute(async (req, res) => {
  const { memoryId } = memoryIdParamSchema.parse(req.params);
  const input = updateCoachMemorySchema.parse(req.body);
  const result = await updateCoachMemory(req.talentBridgeUser, memoryId, input);
  res.json(ok(result));
}));

apiRouter.delete('/coach/memory/:memoryId', requireAuth, asyncRoute(async (req, res) => {
  const { memoryId } = memoryIdParamSchema.parse(req.params);
  const result = await deleteCoachMemory(req.talentBridgeUser, memoryId);
  res.json(ok(result));
}));

apiRouter.get('/coach/messages', requireAuth, asyncRoute(async (req, res) => {
  const query = listCoachMessagesQuerySchema.parse(req.query);
  const result = await listCoachMessages(req.talentBridgeUser, query);
  res.json(ok(result));
}));

apiRouter.delete('/coach/messages', requireAuth, asyncRoute(async (req, res) => {
  const result = await clearCoachMessages(req.talentBridgeUser);
  res.json(ok(result));
}));

apiRouter.post('/coach/ask', requireAuth, coachAskRateLimiter, asyncRoute(async (req, res) => {
  const input = askCoachSchema.parse(req.body);
  const result = await askCareerCoach(req.talentBridgeUser, input);
  res.status(201).json(ok(result));
}));

// AI Career Guide — Conversational Chat History & Live Context Endpoints (/api/v1/chat).
apiRouter.get('/chat', requireAuth, asyncRoute(async (req, res) => {
  const result = await getChatState(req.talentBridgeUser);
  res.json(ok(result));
}));

apiRouter.post('/chat', requireAuth, chatSendRateLimiter, asyncRoute(async (req, res) => {
  const result = await sendChatMessage(req.talentBridgeUser, req.body);
  res.status(201).json(ok(result));
}));

apiRouter.delete('/chat', requireAuth, asyncRoute(async (req, res) => {
  const result = await clearChatHistory(req.talentBridgeUser);
  res.json(ok(result));
}));

// Phase 11: Growth Layer — Application Outcomes & Readiness Calibration Loop.
apiRouter.get('/outcomes', requireAuth, asyncRoute(async (req, res) => {
  const filters = listOutcomesQuerySchema.parse(req.query);
  const result = await listOutcomes(req.talentBridgeUser, filters);
  res.json(ok(result));
}));

apiRouter.post('/outcomes', requireAuth, asyncRoute(async (req, res) => {
  const input = createOutcomeSchema.parse(req.body);
  const result = await createOutcome(req.talentBridgeUser, input);
  res.status(201).json(ok(result));
}));

apiRouter.patch('/outcomes/:outcomeId', requireAuth, asyncRoute(async (req, res) => {
  const { outcomeId } = outcomeIdParamSchema.parse(req.params);
  const input = updateOutcomeSchema.parse(req.body);
  const result = await updateOutcome(req.talentBridgeUser, outcomeId, input);
  res.json(ok(result));
}));

apiRouter.delete('/outcomes/:outcomeId', requireAuth, asyncRoute(async (req, res) => {
  const { outcomeId } = outcomeIdParamSchema.parse(req.params);
  const result = await deleteOutcome(req.talentBridgeUser, outcomeId);
  res.json(ok(result));
}));

// Phase 12: Expansion — Institution / Campus TPO Dashboard (Strict DPDP collegeShare consent + RBAC).
apiRouter.get('/campus/overview', requireAuth, requireRole('tpo_admin', 'platform_admin'), asyncRoute(async (req, res) => {
  const result = await getCampusOverview(req.talentBridgeUser);
  res.json(ok(result));
}));

apiRouter.get('/campus/export.csv', requireAuth, requireRole('tpo_admin', 'platform_admin'), asyncRoute(async (req, res) => {
  const result = await exportCampusCohortCsv(req.talentBridgeUser);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).send(result.csv);
}));

// Phase 12: Expansion — Employer Portal & Verified Talent Network (RBAC + Verification Gate + employerShare consent).
apiRouter.get('/employer/overview', requireAuth, requireRole('employer_recruiter', 'employer_admin', 'platform_admin'), asyncRoute(async (req, res) => {
  const result = await getEmployerWorkspaceOverview(req.talentBridgeUser);
  res.json(ok(result));
}));

apiRouter.get('/employer/candidates', requireAuth, requireRole('employer_recruiter', 'employer_admin', 'platform_admin'), asyncRoute(async (req, res) => {
  const filters = employerCandidateQuerySchema.parse(req.query);
  const result = await discoverVerifiedCandidates(req.talentBridgeUser, filters);
  res.json(ok(result));
}));

apiRouter.post('/employer/jobs', requireAuth, requireRole('employer_recruiter', 'employer_admin', 'platform_admin'), asyncRoute(async (req, res) => {
  const input = createJobPostingSchema.parse(req.body);
  const result = await createEmployerJobPosting(req.talentBridgeUser, input);
  res.status(201).json(ok(result));
}));

apiRouter.post('/employer/shortlists', requireAuth, requireRole('employer_recruiter', 'employer_admin', 'platform_admin'), asyncRoute(async (req, res) => {
  const input = createShortlistSchema.parse(req.body);
  const result = await createShortlistEntry(req.talentBridgeUser, input);
  res.status(201).json(ok(result));
}));

apiRouter.patch('/employer/shortlists/:shortlistId', requireAuth, requireRole('employer_recruiter', 'employer_admin', 'platform_admin'), asyncRoute(async (req, res) => {
  const { shortlistId } = shortlistIdParamSchema.parse(req.params);
  const input = updateShortlistSchema.parse(req.body);
  const result = await updateShortlistEntry(req.talentBridgeUser, shortlistId, input);
  res.json(ok(result));
}));

apiRouter.post('/employer/interviews', requireAuth, requireRole('employer_recruiter', 'employer_admin', 'platform_admin'), asyncRoute(async (req, res) => {
  const input = createInterviewScheduleSchema.parse(req.body);
  const result = await createInterviewSchedule(req.talentBridgeUser, input);
  res.status(201).json(ok(result));
}));

apiRouter.patch('/employer/interviews/:scheduleId', requireAuth, requireRole('employer_recruiter', 'employer_admin', 'platform_admin'), asyncRoute(async (req, res) => {
  const { scheduleId } = scheduleIdParamSchema.parse(req.params);
  const input = updateInterviewScheduleSchema.parse(req.body);
  const result = await updateInterviewSchedule(req.talentBridgeUser, scheduleId, input);
  res.json(ok(result));
}));

// Phase 12: Expansion — Candidate-Facing Verified Jobs Feed (Published jobs of verified employers ONLY).
apiRouter.get('/jobs/verified', requireAuth, asyncRoute(async (req, res) => {
  const filters = verifiedJobsQuerySchema.parse(req.query);
  const result = await listVerifiedJobs(filters);
  res.json(ok(result));
}));

// AI Job Matcher — Resume-grounded JD Match, Opportunity Scoring, & Saved Match History.
apiRouter.get('/job-matcher/context', requireAuth, asyncRoute(async (req, res) => {
  const resumeId = typeof req.query?.resumeId === 'string' ? req.query.resumeId : 'active';
  const result = await getJobMatcherContext(req.talentBridgeUser, resumeId);
  res.json(ok(result));
}));

apiRouter.post('/job-matcher/analyze-jd', requireAuth, resumeAiRateLimiter, asyncRoute(async (req, res) => {
  const result = await analyzeJobDescriptionMatch(req.talentBridgeUser, req.body);
  res.json(ok(result));
}));

apiRouter.get('/job-matcher/opportunities', requireAuth, asyncRoute(async (req, res) => {
  const resumeId = typeof req.query?.resumeId === 'string' ? req.query.resumeId : 'active';
  const search = typeof req.query?.search === 'string' ? req.query.search : '';
  const workMode = typeof req.query?.workMode === 'string' ? req.query.workMode : '';
  const result = await matchVerifiedOpportunities(req.talentBridgeUser, { resumeId, search, workMode });
  res.json(ok(result));
}));

// Phase 12: Expansion — Platform Admin Governance & Immutable Read-Only Audit Trail.
apiRouter.get('/admin/overview', requireAuth, requireRole('platform_admin'), asyncRoute(async (_req, res) => {
  const result = await getAdminOverview();
  res.json(ok(result));
}));

apiRouter.post('/admin/institutions', requireAuth, requireRole('platform_admin'), asyncRoute(async (req, res) => {
  const input = createInstitutionOrgSchema.parse(req.body);
  const result = await createInstitutionOrg(req.talentBridgeUser, input);
  res.status(201).json(ok(result));
}));

apiRouter.post('/admin/employers', requireAuth, requireRole('platform_admin'), asyncRoute(async (req, res) => {
  const input = createEmployerOrgSchema.parse(req.body);
  const result = await createEmployerOrg(req.talentBridgeUser, input);
  res.status(201).json(ok(result));
}));

apiRouter.patch('/admin/employers/:employerId/verification', requireAuth, requireRole('platform_admin'), asyncRoute(async (req, res) => {
  const { employerId } = employerIdParamSchema.parse(req.params);
  const input = verifyEmployerSchema.parse(req.body);
  const result = await updateEmployerVerification(req.talentBridgeUser, employerId, input);
  res.json(ok(result));
}));

apiRouter.patch('/admin/jobs/:jobId/moderation', requireAuth, requireRole('platform_admin'), asyncRoute(async (req, res) => {
  const { jobId } = adminJobIdParamSchema.parse(req.params);
  const input = moderateJobSchema.parse(req.body);
  const result = await moderateJobPosting(req.talentBridgeUser, jobId, input);
  res.json(ok(result));
}));

apiRouter.patch('/admin/users/:userId/roles', requireAuth, requireRole('platform_admin'), asyncRoute(async (req, res) => {
  const { userId } = adminUserIdParamSchema.parse(req.params);
  const input = updateUserRolesSchema.parse(req.body);
  const result = await updateUserRoles(req.talentBridgeUser, userId, input);
  res.json(ok(result));
}));

apiRouter.get('/admin/audit-logs', requireAuth, requireRole('platform_admin'), asyncRoute(async (req, res) => {
  const query = auditLogQuerySchema.parse(req.query);
  const result = await getAdminAuditLogs(query);
  res.json(ok(result));
}));

// Verified Proof Dossier — Unauthenticated Public View & Zero-Login Founder Outreach (/p/:handle).
apiRouter.get('/proof-dossiers/public/:handle', proofPublicRateLimiter, asyncRoute(async (req, res) => {
  const { handle } = dossierHandleParamSchema.parse(req.params);
  const result = await getPublicDossierByHandle(handle);
  res.setHeader('Cache-Control', 'public, max-age=30');
  res.json(ok(result));
}));

apiRouter.post('/proof-dossiers/public/:handle/inquiries', proofInquiryRateLimiter, asyncRoute(async (req, res) => {
  const { handle } = dossierHandleParamSchema.parse(req.params);
  const input = founderInquirySchema.parse(req.body);
  const result = await submitFounderInquiry(handle, input);
  res.status(201).json(ok(result));
}));

// Verified Proof Dossier — Authenticated Candidate Creator & Live Repo Receipt Verifier.
apiRouter.get('/proof-dossiers/me', requireAuth, asyncRoute(async (req, res) => {
  const result = await getMyProofDossier(req.talentBridgeUser);
  res.json(ok(result));
}));

apiRouter.post('/proof-dossiers/verify-repo', requireAuth, proofVerifyRateLimiter, asyncRoute(async (req, res) => {
  const input = verifyRepoSchema.parse(req.body);
  const receipt = await verifyGitHubRepoReceipt(input);
  res.json(ok({ receipt }));
}));

apiRouter.post('/proof-dossiers', requireAuth, asyncRoute(async (req, res) => {
  const input = upsertProofDossierSchema.parse(req.body);
  const result = await upsertProofDossierForUser(req.talentBridgeUser, input);
  res.status(201).json(ok(result));
}));

apiRouter.put('/proof-dossiers/me', requireAuth, asyncRoute(async (req, res) => {
  const input = upsertProofDossierSchema.parse(req.body);
  const result = await upsertProofDossierForUser(req.talentBridgeUser, input);
  res.json(ok(result));
}));

// Verified Jobs — Candidate "Apply with Verified Proof" & Applications List (backward-compatible extension).
apiRouter.get('/verified-jobs/my-applications', requireAuth, asyncRoute(async (req, res) => {
  const result = await listCandidateProofApplications(req.talentBridgeUser);
  res.json(ok(result));
}));

apiRouter.post('/verified-jobs/:jobId/apply-with-proof', requireAuth, asyncRoute(async (req, res) => {
  const { jobId } = verifiedJobIdParamSchema.parse(req.params);
  const input = applyWithProofBodySchema.parse(req.body || {});
  const result = await applyToVerifiedJobWithProof(req.talentBridgeUser, jobId, input);
  res.status(result.alreadyApplied ? 200 : 201).json(ok(result));
}));

// Employer Portal — Verified Job Proof Applicant Review (Org-scoped RBAC).
apiRouter.get('/employer/applications', requireAuth, requireRole('employer_recruiter', 'employer_admin', 'platform_admin'), asyncRoute(async (req, res) => {
  const { jobId } = employerApplicationsQuerySchema.parse(req.query || {});
  const result = await listEmployerJobApplications(req.talentBridgeUser, { jobId });
  res.json(ok(result));
}));

apiRouter.get('/employer/jobs/:jobId/applications', requireAuth, requireRole('employer_recruiter', 'employer_admin', 'platform_admin'), asyncRoute(async (req, res) => {
  const { jobId } = verifiedJobIdParamSchema.parse(req.params);
  const result = await listEmployerJobApplications(req.talentBridgeUser, { jobId });
  res.json(ok(result));
}));

apiRouter.patch('/employer/applications/:applicationId', requireAuth, requireRole('employer_recruiter', 'employer_admin', 'platform_admin'), asyncRoute(async (req, res) => {
  const { applicationId } = applicationIdParamSchema.parse(req.params);
  const input = updateApplicationStatusSchema.parse(req.body);
  const result = await updateEmployerJobApplication(req.talentBridgeUser, applicationId, input);
  res.json(ok(result));
}));

// Company Directory — Single-page directory + company profile endpoints.
apiRouter.use('/companies', requireAuth, companiesRouter);