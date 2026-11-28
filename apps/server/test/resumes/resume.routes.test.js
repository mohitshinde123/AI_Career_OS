import test from 'node:test';
import assert from 'node:assert/strict';
import { requireAuth } from '../../src/middleware/require-auth.js';

process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:27017/talentbridge_route_test';
process.env.CLERK_SECRET_KEY ||= 'sk_test_route_placeholder';
process.env.CLERK_PUBLISHABLE_KEY ||= 'pk_test_route_placeholder';
process.env.NODE_ENV ||= 'test';

const { apiRouter } = await import('../../src/routes/index.js');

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
  assert.ok(authIdx >= 0 && uploadIdx > authIdx, 'Import route must run requireAuth before upload middleware');

  for (const [method, path] of expected) {
    const route = routes.find((item) => item.path === path && item.methods[method]);
    assert.ok(route, `Missing ${method.toUpperCase()} ${path}`);
    assert.equal(route.stack[0].handle, requireAuth, `${method.toUpperCase()} ${path} must use requireAuth first`);
  }
  assert.equal(routes.length, expected.length, 'Unexpected or duplicate resume route registration');
});
