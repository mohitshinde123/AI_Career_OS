import { Router } from 'express';
import { requireAuth } from '../middleware/require-auth.js';
import { CareerProfile } from '../models/CareerProfile.js';
import { onboardingSchema, profileUpdateSchema, toPublicProfile } from '../modules/profiles/profile.schemas.js';
import { getProfileForUser, upsertOnboardingForUser, updateProfileForUser } from '../modules/profiles/profile.service.js';
import { databaseIsReady } from '../config/database.js';
import { industryIdSchema, industryListQuerySchema, industryTrendQuerySchema } from '../modules/industries/industry.schemas.js';
import { getPublishedIndustry, listPublishedIndustries, listReviewedIndustryTrends } from '../modules/industries/industry.service.js';
import { roleIdSchema, roleListQuerySchema } from '../modules/roles/role.schemas.js';
import { getPublishedRole, getPublishedRolePath, listPublishedRoles } from '../modules/roles/role.service.js';
import { careerGoalSelectionSchema } from '../modules/career-goals/career-goal.schemas.js';
import { getCurrentCareerGoal, saveCareerGoal } from '../modules/career-goals/career-goal.service.js';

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
  createResumeSchema,
  renameResumeSchema,
  updateResumeSchema,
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
import { optimizeResumeContent } from '../modules/resumes/resume-content-optimizer.service.js';
import { Resume } from '../models/Resume.js';
import { generateResumeCoverLetter } from '../modules/resumes/resume-cover-letter.service.js';

export const apiRouter = Router();
const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
const ok = (data) => ({ data });

apiRouter.get('/health/live', (_req, res) => res.status(200).json(ok({ status: 'ok' })));
apiRouter.get('/health/ready', (_req, res) => {
  const ready = databaseIsReady();
  return res.status(ready ? 200 : 503).json(ok({ status: ready ? 'ready' : 'not_ready', dependencies: { database: ready ? 'connected' : 'unavailable' } }));
});

// Phase 1 account and profile endpoints.
apiRouter.get('/me', requireAuth, asyncRoute(async (req, res) => {
  const profileDoc = await CareerProfile.findOne({ ownerUserId: req.talentBridgeUser._id, clerkUserId: req.talentBridgeUser.clerkUserId }).lean();
  res.json(ok({
    user: { id: String(req.talentBridgeUser._id), status: req.talentBridgeUser.accountStatus, createdAt: req.talentBridgeUser.createdAt },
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
  res.json(ok({ profile, onboardingCompleted: Boolean(profile?.onboardingCompletedAt) }));
}));

apiRouter.put('/onboarding', requireAuth, asyncRoute(async (req, res) => {
  const validated = onboardingSchema.parse(req.body);
  const profile = await upsertOnboardingForUser(req.talentBridgeUser, validated);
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
  res.status(result.alreadyProcessed ? 200 : 202).json(ok(result));
}));

apiRouter.post('/roadmaps/:roadmapId/nodes/:nodeId/evidence', requireAuth, asyncRoute(async (req, res) => {
  const roadmapId = roadmapIdSchema.parse(req.params.roadmapId);
  const nodeId = roadmapNodeIdSchema.parse(req.params.nodeId);
  const input = roadmapEvidenceSchema.parse(req.body);
  const result = await submitRoadmapNodeEvidence(req.talentBridgeUser, roadmapId, nodeId, input);
  res.status(result.alreadyProcessed ? 200 : 201).json(ok(result));
}));

apiRouter.post('/roadmaps/:roadmapId/nodes/:nodeId/complete', requireAuth, asyncRoute(async (req, res) => {
  const roadmapId = roadmapIdSchema.parse(req.params.roadmapId);
  const nodeId = roadmapNodeIdSchema.parse(req.params.nodeId);
  const input = roadmapCompleteSchema.parse(req.body);
  const result = await completeRoadmapNode(req.talentBridgeUser, roadmapId, nodeId, input);
  res.status(result.alreadyProcessed ? 200 : 202).json(ok(result));
}));

// Phase 4 & 5: Resume Studio & AI endpoints.
apiRouter.get('/resumes', requireAuth, asyncRoute(async (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : 'active';
  const result = await listResumes(req.talentBridgeUser, status);
  res.json(ok(result));
}));

apiRouter.post('/resumes', requireAuth, asyncRoute(async (req, res) => {
  const { content, layout, ...contractBody } = req.body || {};
  const parsed = createResumeSchema.parse(contractBody);
  const result = await createResume(req.talentBridgeUser, {
    ...parsed,
    ...(content !== undefined ? { content } : {}),
    ...(layout !== undefined ? { layout } : {}),
  });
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
  res.json(ok(result));
}));

apiRouter.put('/resumes/:resumeId/target-role', requireAuth, asyncRoute(async (req, res) => {
  const result = await updateResumeTargetRole(req.talentBridgeUser, req.params.resumeId, req.body);
  res.json(ok(result));
}));

apiRouter.post('/resumes/:resumeId/duplicate', requireAuth, asyncRoute(async (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title : null;
  const result = await duplicateResume(req.talentBridgeUser, req.params.resumeId, title);
  res.status(201).json(ok(result));
}));

apiRouter.post('/resumes/:resumeId/archive', requireAuth, asyncRoute(async (req, res) => {
  const archived = typeof req.body?.archived === 'boolean' ? req.body.archived : true;
  const result = await archiveResume(req.talentBridgeUser, req.params.resumeId, archived);
  res.json(ok(result));
}));

apiRouter.delete('/resumes/:resumeId', requireAuth, asyncRoute(async (req, res) => {
  const result = await deleteResume(req.talentBridgeUser, req.params.resumeId);
  res.json(ok(result));
}));

apiRouter.get('/resumes/:resumeId/profile-prefill', requireAuth, asyncRoute(async (req, res) => {
  const result = await getProfilePrefill(req.talentBridgeUser, req.params.resumeId);
  res.json(ok(result));
}));

apiRouter.post('/resumes/:resumeId/profile-refresh', requireAuth, asyncRoute(async (req, res) => {
  const result = await refreshResumeFromProfile(req.talentBridgeUser, req.params.resumeId, req.body);
  res.json(ok(result));
}));

apiRouter.get('/resumes/:resumeId/roadmap-import-options', requireAuth, asyncRoute(async (req, res) => {
  const section = typeof req.query.section === 'string' ? req.query.section : undefined;
  const result = await listRoadmapImportOptions(req.talentBridgeUser, req.params.resumeId, section);
  res.json(ok(result));
}));

apiRouter.post('/resumes/:resumeId/roadmap-import', requireAuth, asyncRoute(async (req, res) => {
  const result = await importRoadmapItem(req.talentBridgeUser, req.params.resumeId, req.body);
  res.json(ok(result));
}));

apiRouter.get('/resumes/:resumeId/validation', requireAuth, asyncRoute(async (req, res) => {
  const result = await getResumeValidation(req.talentBridgeUser, req.params.resumeId);
  res.json(ok(result));
}));

apiRouter.post('/resumes/:resumeId/versions', requireAuth, asyncRoute(async (req, res) => {
  const result = await saveResumeVersion(req.talentBridgeUser, req.params.resumeId, req.body);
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
    res.setHeader('Content-Disposition', `attachment; filename="${pdf.filename}"`);
  }
  res.setHeader('Content-Type', 'application/pdf');
  res.end(pdfBuffer);
}));

apiRouter.get('/resumes/:resumeId/export.pdf', requireAuth, asyncRoute(async (req, res) => {
  const pdfDoc = await getResumeDraftForPdf(req.talentBridgeUser, req.params.resumeId);
  const pdf = await renderResumePdf(pdfDoc);
  const pdfBuffer = Buffer.isBuffer(pdf?.buffer) ? pdf.buffer : pdf;
  if (pdf?.filename) {
    res.setHeader('Content-Disposition', `attachment; filename="${pdf.filename}"`);
  }
  res.setHeader('Content-Type', 'application/pdf');
  res.end(pdfBuffer);
}));

apiRouter.get('/resumes/:resumeId/versions/:versionId', requireAuth, asyncRoute(async (req, res) => {
  const result = await getResumeVersion(req.talentBridgeUser, req.params.resumeId, req.params.versionId);
  res.json(ok(result));
}));

apiRouter.post('/resumes/:resumeId/versions/:versionId/restore', requireAuth, asyncRoute(async (req, res) => {
  const result = await restoreResumeVersion(req.talentBridgeUser, req.params.resumeId, req.params.versionId, req.body);
  res.json(ok(result));
}));

apiRouter.post('/resumes/:resumeId/import-file', requireAuth, uploadResumeFile, asyncRoute(async (req, res) => {
  const result = await importResumeFile(req.talentBridgeUser, req.params.resumeId, req.file, req.body);
  res.json(ok(result));
}));

apiRouter.post('/resumes/:resumeId/analyze-jd', requireAuth, asyncRoute(async (req, res) => {
  const result = await analyzeResumeAgainstJd(req.talentBridgeUser, req.params.resumeId, req.body);
  res.json(ok(result));
}));

apiRouter.post('/resumes/:resumeId/optimize', requireAuth, asyncRoute(async (req, res) => {
  const result = await optimizeResumeContent(req.talentBridgeUser, req.params.resumeId, req.body);
  res.json(ok(result));
}));

apiRouter.post('/resumes/:resumeId/cover-letter', requireAuth, asyncRoute(async (req, res) => {
  const result = await generateResumeCoverLetter(req.talentBridgeUser, req.params.resumeId, req.body);
  res.json(ok(result));
}));

apiRouter.post('/resumes/:resumeId/cover-letter/export.pdf', requireAuth, asyncRoute(async (req, res) => {
  const user = req.talentBridgeUser;
  const resume = await Resume.findOne({
    _id: req.params.resumeId,
    ownerUserId: user._id,
    clerkUserId: user.clerkUserId,
  }).lean();
  if (!resume) {
    res.status(404).json({ error: { code: 'RESUME_NOT_FOUND', message: 'The resume could not be found.' } });
    return;
  }
  const bodyObj = req.body && typeof req.body === 'object' ? req.body : {};
  const applicantName =
    bodyObj.applicantName ||
    resume.draftContent?.personalInfo?.fullName ||
    user?.fullName ||
    user?.name ||
    '';
  const pdf = await renderCoverLetterPdf(
    {
      ...bodyObj,
      applicantName,
      roleTitle: bodyObj.roleTitle || resume.targetRole?.roleTitle || '',
    },
    { templateId: resume.draftTemplateId || 'cover-letter' },
  );
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${pdf.filename}"`);
  res.send(pdf.buffer);
}));