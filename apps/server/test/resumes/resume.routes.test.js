import test from 'node:test';
import assert from 'node:assert/strict';
import { requireAuth } from '../../src/middleware/require-auth.js';

process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:27017/talentbridge_route_test';
process.env.CLERK_SECRET_KEY ||= 'sk_test_route_placeholder';
process.env.CLERK_PUBLISHABLE_KEY ||= 'pk_test_route_placeholder';
process.env.NODE_ENV ||= 'test';

const { apiRouter, resumeAiRateLimiter } = await import('../../src/routes/index.js');

test('Resume API routes are registered under the authenticated API router', () => {
  const routes = apiRouter.stack
    .filter((layer) => layer.route?.path?.startsWith('/resumes'))
    .map((layer) => layer.route);

  const expected = [
    ['get', '/resumes'],
    ['post', '/resumes'],
    ['get', '/resumes/:resumeId'],
    ['put', '/resumes/:resumeId'],
    ['patch', '/resumes/:resumeId'],
    ['put', '/resumes/:resumeId/draft'],
    ['put', '/resumes/:resumeId/target-role'],
    ['post', '/resumes/:resumeId/duplicate'],
    ['post', '/resumes/:resumeId/archive'],
    ['delete', '/resumes/:resumeId'],
    ['get', '/resumes/:resumeId/profile-prefill'],
    ['post', '/resumes/:resumeId/profile-refresh'],
    ['get', '/resumes/:resumeId/roadmap-import-options'],
    ['post', '/resumes/:resumeId/roadmap-import'],
    ['get', '/resumes/:resumeId/validation'],
    ['post', '/resumes/:resumeId/versions'],
    ['get', '/resumes/:resumeId/versions'],
    ['get', '/resumes/:resumeId/versions/:versionId/export.pdf'],
    ['get', '/resumes/:resumeId/export.pdf'],
    ['get', '/resumes/:resumeId/versions/:versionId'],
    ['post', '/resumes/:resumeId/versions/:versionId/restore'],
    ['post', '/resumes/:resumeId/import-file'],
    ['post', '/resumes/:resumeId/analyze'],
    ['post', '/resumes/:resumeId/analyze-jd'],
    ['post', '/resumes/:resumeId/optimize'],
    ['post', '/resumes/:resumeId/cover-letter'],
    ['post', '/resumes/:resumeId/cover-letter/export.pdf'],
  ];
  const importRoute = routes.find(
    (item) => item.path === '/resumes/:resumeId/import-file' && item.methods.post,
  );
  assert.ok(importRoute, 'Missing POST /resumes/:resumeId/import-file');
  const middlewareNames = importRoute.stack.map((layer) => layer.handle?.name || '');
  const authIdx = middlewareNames.indexOf('requireAuth');
  const uploadIdx = middlewareNames.findIndex((name) => /upload/i.test(name));
  const limiterIdx = importRoute.stack.findIndex((layer) => layer.handle === resumeAiRateLimiter);
  assert.ok(authIdx >= 0 && uploadIdx > authIdx, 'Import route must run requireAuth before upload middleware');
  assert.ok(
    limiterIdx > uploadIdx && limiterIdx < importRoute.stack.length - 1,
    'Import route must validate the upload before consuming AI quota and limit before import handling',
  );

  for (const [method, path] of expected) {
    const route = routes.find((item) => item.path === path && item.methods[method]);
    assert.ok(route, `Missing ${method.toUpperCase()} ${path}`);
    assert.equal(route.stack[0].handle, requireAuth, `${method.toUpperCase()} ${path} must use requireAuth first`);
  }
  assert.equal(routes.length, expected.length, 'Unexpected or duplicate resume route registration');
});

test('archiveResumeSchema requires integer expectedRecordVersion and rejects legacy boolean payloads', async () => {
  const { archiveResumeSchema } = await import('../../src/modules/resumes/resume.schemas.js');

  assert.deepEqual(archiveResumeSchema.parse({ expectedRecordVersion: 3 }), { expectedRecordVersion: 3 });
  assert.throws(() => archiveResumeSchema.parse({ archived: true }));
  assert.throws(() => archiveResumeSchema.parse({ expectedRecordVersion: -1 }));
  assert.throws(() => archiveResumeSchema.parse({}));
});

test('updateResumeTargetRoleSchema and profileRefreshSchema reject operator objects and malformed payloads', async () => {
  const {
    updateResumeTargetRoleSchema,
    profileRefreshSchema,
  } = await import('../../src/modules/resumes/resume.schemas.js');

  assert.throws(() => updateResumeTargetRoleSchema.parse({
    roleId: { $ne: '' },
    rolePathVersionId: '507f1f77bcf86cd799439011',
    expectedRecordVersion: 0,
  }));
  assert.throws(() => profileRefreshSchema.parse({}));
  assert.throws(() => profileRefreshSchema.parse({ applyFields: 'contact', expectedRecordVersion: 0 }));
});

test('resume services return 404 RESUME_NOT_FOUND for invalid ObjectIds without triggering Mongoose CastError', async () => {
  const {
    archiveResume,
    updateResumeTargetRole,
    saveResumeVersion,
    restoreResumeVersion,
  } = await import('../../src/modules/resumes/resume.service.js');
  const { analyzeResumeAgainstJd } = await import('../../src/modules/resumes/resume-jd-analysis.service.js');
  const { optimizeResumeContent } = await import('../../src/modules/resumes/resume-content-optimizer.service.js');
  const { importResumeFile } = await import('../../src/modules/resumes/resume-import.service.js');

  const fakeUser = { _id: '507f1f77bcf86cd799439011', clerkUserId: 'user_test' };
  const expect404 = (err) => err?.statusCode === 404 && err?.code === 'RESUME_NOT_FOUND';

  await assert.rejects(() => archiveResume(fakeUser, 'not-an-object-id', 0), expect404);
  await assert.rejects(() => updateResumeTargetRole(fakeUser, 'not-an-object-id', {
    roleId: 'frontend-developer',
    rolePathVersionId: '507f1f77bcf86cd799439012',
    expectedRecordVersion: 0,
  }), expect404);
  await assert.rejects(() => saveResumeVersion(fakeUser, 'not-an-object-id', { expectedRecordVersion: 0 }), expect404);
  await assert.rejects(() => restoreResumeVersion(fakeUser, 'not-an-object-id', '507f1f77bcf86cd799439012', { expectedRecordVersion: 0 }), expect404);
  await assert.rejects(() => analyzeResumeAgainstJd(fakeUser, 'not-an-object-id', {
    jobDescription: 'Senior Frontend Developer with React, TypeScript, CSS, accessibility, performance testing, and design systems experience across production web applications.',
    expectedRecordVersion: 0,
    aiProcessingConsent: true,
  }), expect404);
  await assert.rejects(() => optimizeResumeContent(fakeUser, 'not-an-object-id', {
    operation: 'generate_summary',
    expectedRecordVersion: 0,
    aiProcessingConsent: true,
  }), expect404);
  await assert.rejects(() => importResumeFile(fakeUser, 'not-an-object-id', null, {
    importMode: 'merge',
    expectedRecordVersion: 0,
    aiProcessingConsent: true,
  }), expect404);
});

test('errorHandler maps 413 PayloadTooLargeError to structured 413 PAYLOAD_TOO_LARGE JSON', async () => {
  const { errorHandler } = await import('../../src/middleware/error-handler.js');

  let capturedStatus = null;
  let capturedBody = null;
  const res = {
    headersSent: false,
    status(code) {
      capturedStatus = code;
      return this;
    },
    json(body) {
      capturedBody = body;
      return this;
    },
  };

  errorHandler(
    { type: 'entity.too.large', status: 413, message: 'request entity too large' },
    { requestId: 'req_test_413' },
    res,
    () => {},
  );

  assert.equal(capturedStatus, 413);
  assert.equal(capturedBody?.error?.code, 'PAYLOAD_TOO_LARGE');
});

test('errorHandler maps fail-closed limiter errors to standard 503 envelope', async () => {
  const { errorHandler } = await import('../../src/middleware/error-handler.js');
  let capturedStatus = null;
  let capturedBody = null;
  const res = {
    headersSent: false,
    status(code) {
      capturedStatus = code;
      return this;
    },
    json(body) {
      capturedBody = body;
      return this;
    },
  };

  errorHandler(
    {
      statusCode: 503,
      code: 'RATE_LIMIT_STORE_UNAVAILABLE',
      message: 'Rate limiting is temporarily unavailable.',
    },
    { requestId: 'req_test_limiter_503' },
    res,
    () => {},
  );

  assert.equal(capturedStatus, 503);
  assert.equal(capturedBody?.error?.code, 'RATE_LIMIT_STORE_UNAVAILABLE');
  assert.equal(capturedBody?.error?.requestId, 'req_test_limiter_503');
});

test('GEMINI_MODEL_CANDIDATES defaults to valid Gemini 2.5 models', async () => {
  const { GEMINI_MODEL_CANDIDATES } = await import('../../src/modules/resumes/resume-gemini.service.js');

  assert.ok(GEMINI_MODEL_CANDIDATES.includes('gemini-2.5-flash'));
  assert.ok(GEMINI_MODEL_CANDIDATES.includes('gemini-2.5-flash-lite'));
  assert.ok(!GEMINI_MODEL_CANDIDATES.includes('gemini-3.8-flash'));
});

