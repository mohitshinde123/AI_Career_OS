import { Router } from 'express';
import { requireAuth } from '../middleware/require-auth.js';
import { CareerProfile } from '../models/CareerProfile.js';
import {
  onboardingSchema,
  profileUpdateSchema,
  toPublicProfile,
} from '../modules/profiles/profile.schemas.js';
import {
  getProfileForUser,
  upsertOnboardingForUser,
  updateProfileForUser,
} from '../modules/profiles/profile.service.js';
import { databaseIsReady } from '../config/database.js';
import {
  industryIdSchema,
  industryListQuerySchema,
  industryTrendQuerySchema,
} from '../modules/industries/industry.schemas.js';
import {
  getPublishedIndustry,
  listPublishedIndustries,
  listReviewedIndustryTrends,
} from '../modules/industries/industry.service.js';
import {
  roleIdSchema,
  roleListQuerySchema,
} from '../modules/roles/role.schemas.js';
import {
  getPublishedRole,
  getPublishedRolePath,
  listPublishedRoles,
} from '../modules/roles/role.service.js';
import { careerGoalSelectionSchema } from '../modules/career-goals/career-goal.schemas.js';
import {
  getCurrentCareerGoal,
  saveCareerGoal,
} from '../modules/career-goals/career-goal.service.js';
import { z } from 'zod';
import {
  renderResumePdf,
  renderCoverLetterPdf,
} from '../modules/resumes/resume-pdf.service.js';
import { uploadResumeFile } from '../modules/resumes/resume-upload.middleware.js';
import {
  ImportResumeFileFieldsSchema,
  AnalyzeJdRequestSchema,
  OptimizeContentRequestSchema,
  GenerateCoverLetterRequestSchema,
  ExportCoverLetterPdfRequestSchema,
} from '../modules/resumes/resume-ai.schemas.js';
import { importResumeFile } from '../modules/resumes/resume-import.service.js';
import { analyzeResumeAgainstJd } from '../modules/resumes/resume-jd-analysis.service.js';
import { generateResumeCoverLetter } from '../modules/resumes/resume-cover-letter.service.js';
import { optimizeResumeContent } from '../modules/resumes/resume-content-optimizer.service.js';
import {
  resumeIdSchema,
  resumeVersionIdSchema,
  resumeListQuerySchema,
  createResumeSchema,
  updateResumeDraftSchema,
  updateResumeTargetRoleSchema,
  profileRefreshSchema,
  roadmapImportOptionsQuerySchema,
  roadmapImportSchema,
  createResumeVersionSchema,
  restoreResumeVersionSchema,
} from '../modules/resumes/resume.schemas.js';
import {
  listResumes,
  createResume,
  getResume,
  renameResume,
  updateResumeDraft,
  updateResumeTargetRole,
  getProfilePrefill,
  refreshResumeFromProfile,
  listRoadmapImportOptions,
  importRoadmapItem,
  saveResumeVersion,
  listResumeVersions,
  getResumeVersion,
  restoreResumeVersion,
  duplicateResume,
  archiveResume,
  deleteResume,
  getResumeValidation,
  getResumeDraftForPdf,
  getResumeVersionForPdf,
} from '../modules/resumes/resume.service.js';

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

export const apiRouter = Router();

const asyncRoute = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);

const ok = (data) => ({ data });

const renameResumeInputSchema = z.object({
  title: z.string().trim().min(1).max(120),
}).strict();

apiRouter.get('/health/live', (_req, res) =>
  res.status(200).json(ok({ status: 'ok' })),
);

apiRouter.get('/health/ready', (_req, res) => {
  const ready = databaseIsReady();

  return res
    .status(ready ? 200 : 503)
    .json(ok({
      status: ready ? 'ready' : 'not_ready',
      dependencies: {
        database: ready ? 'connected' : 'unavailable',
      },
    }));
});

// Phase 4: owner-scoped Resume Studio. Roadmap imports are read-only against Phase 3.
apiRouter.get('/resumes', requireAuth, asyncRoute(async (req, res) => {
  const query = resumeListQuerySchema.parse(req.query);

  res.json(ok(
    await listResumes(req.talentBridgeUser, query.status),
  ));
}));

apiRouter.post('/resumes', requireAuth, asyncRoute(async (req, res) => {
  const input = createResumeSchema.parse(req.body);

  res.status(201).json(ok(
    await createResume(req.talentBridgeUser, input),
  ));
}));

apiRouter.get('/resumes/:resumeId', requireAuth, asyncRoute(async (req, res) => {
  const resumeId = resumeIdSchema.parse(req.params.resumeId);

  res.json(ok(
    await getResume(req.talentBridgeUser, resumeId),
  ));
}));

// Rename metadata for both active and archived resumes.
// The title is trimmed and validated before the service is called.
const renameResumeHandler = asyncRoute(async (req, res) => {
  const resumeId = resumeIdSchema.parse(req.params.resumeId);
  const input = renameResumeInputSchema.parse(req.body);

  res.json(ok(
    await renameResume(req.talentBridgeUser, resumeId, input),
  ));
});

apiRouter.patch(
  '/resumes/:resumeId',
  requireAuth,
  renameResumeHandler,
);

// Retain PUT compatibility for clients using the earlier metadata method.
apiRouter.put(
  '/resumes/:resumeId',
  requireAuth,
  renameResumeHandler,
);

apiRouter.put('/resumes/:resumeId/draft', requireAuth, asyncRoute(async (req, res) => {
  const resumeId = resumeIdSchema.parse(req.params.resumeId);
  const input = updateResumeDraftSchema.parse(req.body);

  res.json(ok(
    await updateResumeDraft(req.talentBridgeUser, resumeId, input),
  ));
}));

apiRouter.put('/resumes/:resumeId/target-role', requireAuth, asyncRoute(async (req, res) => {
  const resumeId = resumeIdSchema.parse(req.params.resumeId);
  const input = updateResumeTargetRoleSchema.parse(req.body);

  res.json(ok(
    await updateResumeTargetRole(req.talentBridgeUser, resumeId, input),
  ));
}));

apiRouter.post('/resumes/:resumeId/duplicate', requireAuth, asyncRoute(async (req, res) => {
  const resumeId = resumeIdSchema.parse(req.params.resumeId);

  const input = z.object({
    title: z.string().trim().min(1).max(120).optional(),
  }).strict().parse(req.body || {});

  res.status(201).json(ok(
    await duplicateResume(
      req.talentBridgeUser,
      resumeId,
      input.title || null,
    ),
  ));
}));

apiRouter.post('/resumes/:resumeId/archive', requireAuth, asyncRoute(async (req, res) => {
  const resumeId = resumeIdSchema.parse(req.params.resumeId);

  const input = z.object({
    expectedRecordVersion: z.number().int().nonnegative(),
  }).strict().parse(req.body);

  res.json(ok(
    await archiveResume(
      req.talentBridgeUser,
      resumeId,
      input.expectedRecordVersion,
    ),
  ));
}));

apiRouter.delete('/resumes/:resumeId', requireAuth, asyncRoute(async (req, res) => {
  const resumeId = resumeIdSchema.parse(req.params.resumeId);

  res.json(ok(
    await deleteResume(req.talentBridgeUser, resumeId),
  ));
}));

apiRouter.get('/resumes/:resumeId/profile-prefill', requireAuth, asyncRoute(async (req, res) => {
  const resumeId = resumeIdSchema.parse(req.params.resumeId);

  res.json(ok(
    await getProfilePrefill(req.talentBridgeUser, resumeId),
  ));
}));

apiRouter.post('/resumes/:resumeId/profile-refresh', requireAuth, asyncRoute(async (req, res) => {
  const resumeId = resumeIdSchema.parse(req.params.resumeId);
  const input = profileRefreshSchema.parse(req.body);

  res.json(ok(
    await refreshResumeFromProfile(
      req.talentBridgeUser,
      resumeId,
      input,
    ),
  ));
}));

apiRouter.get('/resumes/:resumeId/roadmap-import-options', requireAuth, asyncRoute(async (req, res) => {
  const resumeId = resumeIdSchema.parse(req.params.resumeId);
  const query = roadmapImportOptionsQuerySchema.parse(req.query);

  res.json(ok(
    await listRoadmapImportOptions(
      req.talentBridgeUser,
      resumeId,
      query.section,
    ),
  ));
}));

apiRouter.post('/resumes/:resumeId/roadmap-import', requireAuth, asyncRoute(async (req, res) => {
  const resumeId = resumeIdSchema.parse(req.params.resumeId);
  const input = roadmapImportSchema.parse(req.body);

  res.json(ok(
    await importRoadmapItem(
      req.talentBridgeUser,
      resumeId,
      input,
    ),
  ));
}));

apiRouter.get('/resumes/:resumeId/validation', requireAuth, asyncRoute(async (req, res) => {
  const resumeId = resumeIdSchema.parse(req.params.resumeId);

  res.json(ok(
    await getResumeValidation(req.talentBridgeUser, resumeId),
  ));
}));

apiRouter.post('/resumes/:resumeId/versions', requireAuth, asyncRoute(async (req, res) => {
  const resumeId = resumeIdSchema.parse(req.params.resumeId);
  const input = createResumeVersionSchema.parse(req.body);

  res.status(201).json(ok(
    await saveResumeVersion(
      req.talentBridgeUser,
      resumeId,
      input,
    ),
  ));
}));

apiRouter.get('/resumes/:resumeId/versions', requireAuth, asyncRoute(async (req, res) => {
  const resumeId = resumeIdSchema.parse(req.params.resumeId);

  res.json(ok(
    await listResumeVersions(req.talentBridgeUser, resumeId),
  ));
}));

apiRouter.get('/resumes/:resumeId/export.pdf', requireAuth, asyncRoute(async (req, res) => {
  const resumeId = resumeIdSchema.parse(req.params.resumeId);
  const draftSnapshot = await getResumeDraftForPdf(req.talentBridgeUser, resumeId);

  let rendered;
  try {
    rendered = await renderResumePdf(draftSnapshot);
  } catch (error) {
    if (
      Number.isInteger(error?.statusCode)
      && error.statusCode >= 500
      && String(error.code || '').startsWith('PDF_')
    ) {
      return res.status(error.statusCode).json({
        error: {
          code: error.code,
          message: error.message || 'PDF export failed. Try again.',
          requestId: req.requestId,
        },
      });
    }
    throw error;
  }

  const { buffer, filename } = rendered;
  res.status(200).set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Cache-Control': 'no-store',
    'Content-Length': String(buffer.length),
  }).send(buffer);
}));

apiRouter.get('/resumes/:resumeId/versions/:versionId/export.pdf', requireAuth, asyncRoute(async (req, res) => {
  const resumeId = resumeIdSchema.parse(req.params.resumeId);
  const versionId = resumeVersionIdSchema.parse(req.params.versionId);

  const version = await getResumeVersionForPdf(
    req.talentBridgeUser,
    resumeId,
    versionId,
  );

  let rendered;

  try {
    rendered = await renderResumePdf(version);
  } catch (error) {
    if (
      Number.isInteger(error?.statusCode)
      && error.statusCode >= 500
      && String(error.code || '').startsWith('PDF_')
    ) {
      return res.status(error.statusCode).json({
        error: {
          code: error.code,
          message: error.message || 'PDF export failed. Try again.',
          requestId: req.requestId,
        },
      });
    }

    throw error;
  }

  const { buffer, filename } = rendered;

  res.status(200).set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Cache-Control': 'no-store',
    'Content-Length': String(buffer.length),
  }).send(buffer);
}));

apiRouter.get('/resumes/:resumeId/versions/:versionId', requireAuth, asyncRoute(async (req, res) => {
  const resumeId = resumeIdSchema.parse(req.params.resumeId);
  const versionId = resumeVersionIdSchema.parse(req.params.versionId);

  res.json(ok(
    await getResumeVersion(
      req.talentBridgeUser,
      resumeId,
      versionId,
    ),
  ));
}));

apiRouter.post('/resumes/:resumeId/versions/:versionId/restore', requireAuth, asyncRoute(async (req, res) => {
  const resumeId = resumeIdSchema.parse(req.params.resumeId);
  const versionId = resumeVersionIdSchema.parse(req.params.versionId);
  const input = restoreResumeVersionSchema.parse(req.body);

  res.status(201).json(ok(
    await restoreResumeVersion(
      req.talentBridgeUser,
      resumeId,
      versionId,
      input,
    ),
  ));
}));

// Phase 5: AI resume import, JD matcher, content optimizer, and cover letter endpoints.
apiRouter.post('/resumes/:resumeId/import-file', requireAuth, uploadResumeFile, asyncRoute(async (req, res) => {
  const resumeId = resumeIdSchema.parse(req.params.resumeId);
  const input = ImportResumeFileFieldsSchema.parse(req.body || {});

  res.json(ok(
    await importResumeFile(
      req.talentBridgeUser,
      resumeId,
      req.file,
      input,
    ),
  ));
}));

apiRouter.post('/resumes/:resumeId/analyze-jd', requireAuth, asyncRoute(async (req, res) => {
  const resumeId = resumeIdSchema.parse(req.params.resumeId);
  const input = AnalyzeJdRequestSchema.parse(req.body);

  res.json(ok(
    await analyzeResumeAgainstJd(
      req.talentBridgeUser,
      resumeId,
      input,
    ),
  ));
}));

apiRouter.post('/resumes/:resumeId/optimize', requireAuth, asyncRoute(async (req, res) => {
  const resumeId = resumeIdSchema.parse(req.params.resumeId);
  const input = OptimizeContentRequestSchema.parse(req.body);

  res.json(ok(
    await optimizeResumeContent(
      req.talentBridgeUser,
      resumeId,
      input,
    ),
  ));
}));

apiRouter.post('/resumes/:resumeId/cover-letter', requireAuth, asyncRoute(async (req, res) => {
  const resumeId = resumeIdSchema.parse(req.params.resumeId);
  const input = GenerateCoverLetterRequestSchema.parse(req.body);

  res.json(ok(
    await generateResumeCoverLetter(
      req.talentBridgeUser,
      resumeId,
      input,
    ),
  ));
}));

apiRouter.post('/resumes/:resumeId/cover-letter/export.pdf', requireAuth, asyncRoute(async (req, res) => {
  const resumeId = resumeIdSchema.parse(req.params.resumeId);
  const input = ExportCoverLetterPdfRequestSchema.parse(req.body);

  await getResume(req.talentBridgeUser, resumeId);
  const rendered = await renderCoverLetterPdf(input);
  const buffer = Buffer.isBuffer(rendered) ? rendered : rendered.buffer;
  const filename = rendered?.filename || 'cover-letter.pdf';

  res.status(200).set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Cache-Control': 'no-store',
    'Content-Length': String(buffer.length),
  }).send(buffer);
}));

// Phase 1 account and profile endpoints.
apiRouter.get('/me', requireAuth, asyncRoute(async (req, res) => {
  const profileDoc = await CareerProfile.findOne({
    ownerUserId: req.talentBridgeUser._id,
    clerkUserId: req.talentBridgeUser.clerkUserId,
  }).lean();

  res.json(ok({
    user: {
      id: String(req.talentBridgeUser._id),
      status: req.talentBridgeUser.accountStatus,
      createdAt: req.talentBridgeUser.createdAt,
    },
    profile: toPublicProfile(profileDoc),
    onboardingCompleted: Boolean(profileDoc?.onboardingCompletedAt),
  }));
}));

apiRouter.get('/profile', requireAuth, asyncRoute(async (req, res) => {
  const profile = await getProfileForUser(req.talentBridgeUser);

  res.json(ok({
    profile,
    onboardingCompleted: Boolean(profile?.onboardingCompletedAt),
  }));
}));

apiRouter.put('/profile', requireAuth, asyncRoute(async (req, res) => {
  const validated = profileUpdateSchema.parse(req.body);
  const profile = await updateProfileForUser(
    req.talentBridgeUser,
    validated,
  );

  res.json(ok({
    profile,
    onboardingCompleted: Boolean(profile?.onboardingCompletedAt),
  }));
}));

apiRouter.put('/onboarding', requireAuth, asyncRoute(async (req, res) => {
  const validated = onboardingSchema.parse(req.body);
  const profile = await upsertOnboardingForUser(
    req.talentBridgeUser,
    validated,
  );

  res.json(ok({
    profile,
    onboardingCompleted: Boolean(profile?.onboardingCompletedAt),
  }));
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

  if (!industry) {
    return res.status(404).json({
      error: {
        code: 'INDUSTRY_NOT_FOUND',
        message: 'This industry is not currently available.',
        requestId: req.requestId,
      },
    });
  }

  res.json(ok({ industry }));
}));

apiRouter.get('/industries/:industryId/roles', requireAuth, asyncRoute(async (req, res) => {
  const industryId = industryIdSchema.parse(req.params.industryId);
  const query = roleListQuerySchema.parse({
    ...req.query,
    industryId,
  });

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

  if (!role) {
    return res.status(404).json({
      error: {
        code: 'ROLE_NOT_FOUND',
        message: 'This role is not currently available.',
        requestId: req.requestId,
      },
    });
  }

  res.json(ok({ role }));
}));

apiRouter.get('/roles/:roleId/path', requireAuth, asyncRoute(async (req, res) => {
  const roleId = roleIdSchema.parse(req.params.roleId);
  const path = await getPublishedRolePath(roleId);

  if (!path) {
    return res.status(404).json({
      error: {
        code: 'ROLE_PATH_NOT_FOUND',
        message: 'A reviewed career path is not available for this role yet.',
        requestId: req.requestId,
      },
    });
  }

  res.json(ok({ path }));
}));

// Phase 2: persisted canonical career selection, with history retained.
apiRouter.get('/career-goals/current', requireAuth, asyncRoute(async (req, res) => {
  const result = await getCurrentCareerGoal(req.talentBridgeUser);

  res.json(ok(result));
}));

apiRouter.put('/career-goals/current', requireAuth, asyncRoute(async (req, res) => {
  const validated = careerGoalSelectionSchema.parse(req.body);
  const goal = await saveCareerGoal(
    req.talentBridgeUser,
    validated,
  );

  res.json(ok({ goal }));
}));

// Phase 3: owner-scoped, version-pinned roadmap tree and node lifecycle.
apiRouter.get('/roadmaps/current', requireAuth, asyncRoute(async (req, res) => {
  const result = await getCurrentRoadmap(req.talentBridgeUser);

  res.json(ok(result));
}));

apiRouter.post('/roadmaps/current', requireAuth, asyncRoute(async (req, res) => {
  const result = await createCurrentRoadmap(req.talentBridgeUser);

  res.status(result.created ? 201 : 200).json(ok(result));
}));

apiRouter.get('/roadmaps/:roadmapId/tree', requireAuth, asyncRoute(async (req, res) => {
  const roadmapId = roadmapIdSchema.parse(req.params.roadmapId);
  const result = await getRoadmapTree(
    req.talentBridgeUser,
    roadmapId,
  );

  res.json(ok(result));
}));

apiRouter.get('/roadmaps/:roadmapId/versions', requireAuth, asyncRoute(async (req, res) => {
  const roadmapId = roadmapIdSchema.parse(req.params.roadmapId);
  const result = await listRoadmapVersions(
    req.talentBridgeUser,
    roadmapId,
  );

  res.json(ok(result));
}));

apiRouter.post('/roadmaps/:roadmapId/nodes/:nodeId/start', requireAuth, asyncRoute(async (req, res) => {
  const roadmapId = roadmapIdSchema.parse(req.params.roadmapId);
  const nodeId = roadmapNodeIdSchema.parse(req.params.nodeId);
  const input = roadmapStartSchema.parse(req.body);

  const result = await startRoadmapNode(
    req.talentBridgeUser,
    roadmapId,
    nodeId,
    input,
  );

  res.status(result.alreadyProcessed ? 200 : 202).json(ok(result));
}));

apiRouter.post('/roadmaps/:roadmapId/nodes/:nodeId/evidence', requireAuth, asyncRoute(async (req, res) => {
  const roadmapId = roadmapIdSchema.parse(req.params.roadmapId);
  const nodeId = roadmapNodeIdSchema.parse(req.params.nodeId);
  const input = roadmapEvidenceSchema.parse(req.body);

  const result = await submitRoadmapNodeEvidence(
    req.talentBridgeUser,
    roadmapId,
    nodeId,
    input,
  );

  res.status(result.alreadyProcessed ? 200 : 201).json(ok(result));
}));

apiRouter.post('/roadmaps/:roadmapId/nodes/:nodeId/complete', requireAuth, asyncRoute(async (req, res) => {
  const roadmapId = roadmapIdSchema.parse(req.params.roadmapId);
  const nodeId = roadmapNodeIdSchema.parse(req.params.nodeId);
  const input = roadmapCompleteSchema.parse(req.body);

  const result = await completeRoadmapNode(
    req.talentBridgeUser,
    roadmapId,
    nodeId,
    input,
  );

  res.status(result.alreadyProcessed ? 200 : 202).json(ok(result));
}));