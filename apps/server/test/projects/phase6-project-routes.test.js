import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import mongoose from 'mongoose';

import { errorHandler } from '../../src/middleware/error-handler.js';
import { createProjectSchema } from '../../src/modules/projects/project.schemas.js';
import { Project } from '../../src/models/Project.js';
import { Skill } from '../../src/models/Skill.js';
import { Role } from '../../src/models/Role.js';

if (typeof mock.module !== 'function') {
  throw new Error('Run this test with --experimental-test-module-mocks.');
}

const authState = { user: null };

const authModuleUrl = new URL(
  '../../src/middleware/require-auth.js',
  import.meta.url,
).href;

const requireAuthMock = async function requireAuth(req, res, next) {
  if (!authState.user) {
    return res.status(401).json({
      error: {
        code: 'UNAUTHENTICATED',
        message: 'Sign in to continue.',
        requestId: req.requestId,
      },
    });
  }

  req.talentBridgeUser = authState.user;
  return next();
};

// Node v24.14.1: use namedExports without combining it with exports.
mock.module(authModuleUrl, {
  namedExports: {
    requireAuth: requireAuthMock,
  },
});

const { apiRouter } = await import('../../src/routes/index.js');

function makeUser(clerkUserId) {
  return {
    _id: new mongoose.Types.ObjectId(),
    clerkUserId,
    accountStatus: 'active',
  };
}

function buildTestApp() {
  const app = express();

  app.use(express.json());
  app.use('/api/v1', apiRouter);
  app.use(errorHandler);

  return app;
}

async function startServer(app) {
  const server = http.createServer(app);

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  return server;
}

async function stopServer(server) {
  if (!server.listening) return;

  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

function sendHttpRequest(server, { method, path, body }) {
  return new Promise((resolve, reject) => {
    const address = server.address();

    if (!address || typeof address === 'string') {
      reject(new Error('Server is not listening on a TCP port.'));
      return;
    }

    const payload = body === undefined
      ? null
      : Buffer.from(JSON.stringify(body), 'utf8');

    const headers = {};

    if (payload !== null) {
      headers['content-type'] = 'application/json';
      headers['content-length'] = String(payload.length);
    }

    const request = http.request(
      {
        hostname: '127.0.0.1',
        port: address.port,
        path,
        method,
        headers,
      },
      (response) => {
        const chunks = [];

        response.on('data', (chunk) => chunks.push(chunk));

        response.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let parsed = null;

          try {
            parsed = raw ? JSON.parse(raw) : null;
          } catch {
            parsed = raw;
          }

          resolve({
            status: response.statusCode,
            body: parsed,
          });
        });
      },
    );

    request.on('error', reject);

    if (payload !== null) {
      request.write(payload);
    }

    request.end();
  });
}

function sameOwner(document, filter) {
  return (
    String(document.ownerUserId) === String(filter.ownerUserId)
    && document.clerkUserId === filter.clerkUserId
  );
}

function matchesSlug(documentSlug, slugFilter) {
  if (slugFilter === undefined) return true;

  if (slugFilter instanceof RegExp) {
    return slugFilter.test(documentSlug);
  }

  if (typeof slugFilter === 'string') {
    return documentSlug === slugFilter;
  }

  return true;
}

function findOwnedDocument(documents, filter) {
  return documents.find((document) => {
    if (!sameOwner(document, filter)) return false;

    if (filter._id !== undefined) {
      const idCondition = filter._id;

      if (
        idCondition
        && typeof idCondition === 'object'
        && '$ne' in idCondition
      ) {
        if (String(document._id) === String(idCondition.$ne)) {
          return false;
        }
      } else if (String(document._id) !== String(idCondition)) {
        return false;
      }
    }

    if (!matchesSlug(document.slug, filter.slug)) {
      return false;
    }

    return true;
  });
}

function installModelMocks(documents) {
  const originals = {
    find: Project.find,
    findOne: Project.findOne,
    create: Project.create,
    findOneAndUpdate: Project.findOneAndUpdate,
    skillFind: Skill.find,
    roleFind: Role.find,
  };

  Skill.find = () => ({
    select: () => ({
      lean: async () => [],
    }),
  });

  Role.find = () => ({
    select: () => ({
      lean: async () => [],
    }),
  });

  Project.find = (filter) => ({
    select() {
      return {
        lean: async () => {
          if (filter.slug === undefined) return [];

          return documents
            .filter((document) => {
              if (!sameOwner(document, filter)) return false;

              if (
                filter._id
                && typeof filter._id === 'object'
                && '$ne' in filter._id
                && String(document._id) === String(filter._id.$ne)
              ) {
                return false;
              }

              return matchesSlug(document.slug, filter.slug);
            })
            .map((document) => ({ slug: document.slug }));
        },
      };
    },

    sort() {
      return {
        lean: async () =>
          documents
            .filter((document) => {
              if (!sameOwner(document, filter)) return false;

              if (
                filter.status
                && filter.status !== 'all'
                && document.status !== filter.status
              ) {
                return false;
              }

              if (
                filter.visibility
                && document.visibility !== filter.visibility
              ) {
                return false;
              }

              if (
                filter.canonicalSkillIds
                && !document.canonicalSkillIds?.includes(filter.canonicalSkillIds)
              ) {
                return false;
              }

              if (
                filter.targetRoleIds
                && !document.targetRoleIds?.includes(filter.targetRoleIds)
              ) {
                return false;
              }

              return true;
            })
            .sort(
              (a, b) =>
                new Date(b.updatedAt || 0).getTime()
                - new Date(a.updatedAt || 0).getTime(),
            )
            .map((document) => ({ ...document })),
      };
    },
  });

  Project.findOne = (filter) => ({
    select() {
      return {
        lean: async () => {
          const document = findOwnedDocument(documents, filter);

          return document ? { _id: document._id } : null;
        },
      };
    },

    lean: async () => {
      const document = findOwnedDocument(documents, filter);

      return document ? { ...document } : null;
    },
  });

  Project.create = async (payload) => {
    const now = new Date();

    const document = {
      _id: new mongoose.Types.ObjectId(),
      ...payload,
      recordVersion: 0,
      createdAt: now,
      updatedAt: now,
    };

    documents.push(document);

    return {
      toObject: () => ({ ...document }),
    };
  };

  Project.findOneAndUpdate = (filter, update) => ({
    lean: async () => {
      const document = findOwnedDocument(documents, filter);

      if (!document) return null;

      if (
        filter.recordVersion !== undefined
        && filter.recordVersion !== document.recordVersion
      ) {
        return null;
      }

      Object.assign(document, update.$set || {});
      document.recordVersion += update.$inc?.recordVersion || 0;
      document.updatedAt = new Date();

      return { ...document };
    },
  });

  return () => {
    Project.find = originals.find;
    Project.findOne = originals.findOne;
    Project.create = originals.create;
    Project.findOneAndUpdate = originals.findOneAndUpdate;
    Skill.find = originals.skillFind;
    Role.find = originals.roleFind;
  };
}

test('GET /api/v1/projects rejects an unauthenticated request', async () => {
  authState.user = null;

  const app = buildTestApp();
  const server = await startServer(app);

  try {
    const response = await sendHttpRequest(server, {
      method: 'GET',
      path: '/api/v1/projects',
    });

    assert.equal(response.status, 401);
    assert.equal(response.body?.error?.code, 'UNAUTHENTICATED');
  } finally {
    await stopServer(server);
  }
});

test('Project HTTP routes validate requests, enforce owner scope and concurrency, and keep lifecycle transitions disabled', async () => {
  const ownerA = makeUser('clerk_p6_route_owner_a');
  const ownerB = makeUser('clerk_p6_route_owner_b');
  const documents = [];

  const restoreModels = installModelMocks(documents);
  const app = buildTestApp();
  const server = await startServer(app);

  try {
    authState.user = ownerA;

    assert.throws(() => {
      createProjectSchema.parse({
        title: 'Invalid URL Project',
        description: 'HTTP URLs are rejected.',
        repoUrl: 'http://github.com/example/repository',
      });
    });

    const invalidCreate = await sendHttpRequest(server, {
      method: 'POST',
      path: '/api/v1/projects',
      body: {
        title: 'Invalid URL Project',
        description: 'HTTP URLs are rejected.',
        repoUrl: 'http://github.com/example/repository',
      },
    });

    assert.equal(invalidCreate.status, 400);
    assert.equal(invalidCreate.body?.error?.code, 'VALIDATION_ERROR');

    const createResponse = await sendHttpRequest(server, {
      method: 'POST',
      path: '/api/v1/projects',
      body: {
        title: 'Routed Portfolio Project',
        description: 'Created through the HTTP project endpoint.',
        repoUrl: 'https://github.com/example/routed-portfolio',
      },
    });

    assert.equal(createResponse.status, 201);
    assert.ok(createResponse.body?.data?.project);

    const created = createResponse.body.data.project;
    const projectId = created.id;

    assert.ok(projectId);
    assert.equal(created.status, 'draft');
    assert.equal(created.recordVersion, 0);

    const listA = await sendHttpRequest(server, {
      method: 'GET',
      path: '/api/v1/projects',
    });

    assert.equal(listA.status, 200);
    assert.equal(listA.body?.data?.items?.length, 1);

    const invalidPatch = await sendHttpRequest(server, {
      method: 'PATCH',
      path: `/api/v1/projects/${projectId}`,
      body: { title: 'Missing expectedRecordVersion' },
    });

    assert.equal(invalidPatch.status, 400);
    assert.equal(invalidPatch.body?.error?.code, 'VALIDATION_ERROR');

    authState.user = ownerB;

    const listB = await sendHttpRequest(server, {
      method: 'GET',
      path: '/api/v1/projects',
    });

    assert.equal(listB.status, 200);
    assert.equal(listB.body?.data?.items?.length, 0);

    const crossOwnerGet = await sendHttpRequest(server, {
      method: 'GET',
      path: `/api/v1/projects/${projectId}`,
    });

    assert.equal(crossOwnerGet.status, 404);
    assert.equal(crossOwnerGet.body?.error?.code, 'PROJECT_NOT_FOUND');

    const crossOwnerPatch = await sendHttpRequest(server, {
      method: 'PATCH',
      path: `/api/v1/projects/${projectId}`,
      body: {
        expectedRecordVersion: 0,
        title: 'Unauthorized update',
      },
    });

    assert.equal(crossOwnerPatch.status, 404);
    assert.equal(crossOwnerPatch.body?.error?.code, 'PROJECT_NOT_FOUND');

    const missingId = String(new mongoose.Types.ObjectId());

    const missingGet = await sendHttpRequest(server, {
      method: 'GET',
      path: `/api/v1/projects/${missingId}`,
    });

    assert.equal(missingGet.status, 404);
    assert.equal(missingGet.body?.error?.code, 'PROJECT_NOT_FOUND');

    authState.user = ownerA;

    const getA = await sendHttpRequest(server, {
      method: 'GET',
      path: `/api/v1/projects/${projectId}`,
    });

    assert.equal(getA.status, 200);
    assert.equal(getA.body?.data?.project?.id, projectId);

    const updateResponse = await sendHttpRequest(server, {
      method: 'PATCH',
      path: `/api/v1/projects/${projectId}`,
      body: {
        expectedRecordVersion: 0,
        title: 'Updated Routed Portfolio Project',
      },
    });

    assert.equal(updateResponse.status, 200);
    assert.equal(updateResponse.body?.data?.project?.recordVersion, 1);
    assert.equal(
      updateResponse.body?.data?.project?.title,
      'Updated Routed Portfolio Project',
    );

    const staleUpdate = await sendHttpRequest(server, {
      method: 'PATCH',
      path: `/api/v1/projects/${projectId}`,
      body: {
        expectedRecordVersion: 0,
        title: 'Stale Version',
      },
    });

    assert.equal(staleUpdate.status, 409);
    assert.equal(staleUpdate.body?.error?.code, 'PROJECT_VERSION_CONFLICT');

    // Preserve the existing invalid-transition assertion using a draft -> draft no-op.
    const transitionResponse = await sendHttpRequest(server, {
      method: 'POST',
      path: `/api/v1/projects/${projectId}/status`,
      body: {
        expectedRecordVersion: 1,
        status: 'draft',
      },
    });

    assert.equal(transitionResponse.status, 400);
    assert.equal(
      transitionResponse.body?.error?.code,
      'PROJECT_INVALID_TRANSITION',
    );

    assert.equal(documents[0].status, 'draft');
    assert.equal(documents[0].recordVersion, 1);

    // A second draft without a project URL must fail publication readiness.
    const unreadyDraft = await sendHttpRequest(server, {
      method: 'POST',
      path: '/api/v1/projects',
      body: {
        title: 'Draft Without URL',
        description: 'This draft has no HTTPS project URL.',
      },
    });

    assert.equal(unreadyDraft.status, 201);

    const unreadyId = unreadyDraft.body?.data?.project?.id;

    assert.ok(unreadyId);

    const unreadyPublish = await sendHttpRequest(server, {
      method: 'POST',
      path: `/api/v1/projects/${unreadyId}/status`,
      body: {
        expectedRecordVersion: 0,
        status: 'published',
      },
    });

    assert.equal(unreadyPublish.status, 400);
    assert.equal(
      unreadyPublish.body?.error?.code,
      'PROJECT_NOT_READY_TO_PUBLISH',
    );
    assert.ok(
      unreadyPublish.body?.error?.details?.missingRequirements?.includes(
        'httpsProjectUrl',
      ),
    );

    // draft -> published
    const publishResponse = await sendHttpRequest(server, {
      method: 'POST',
      path: `/api/v1/projects/${projectId}/status`,
      body: {
        expectedRecordVersion: 1,
        status: 'published',
      },
    });

    assert.equal(publishResponse.status, 200);
    assert.equal(publishResponse.body?.data?.project?.status, 'published');
    assert.equal(publishResponse.body?.data?.project?.recordVersion, 2);
    assert.ok(publishResponse.body?.data?.project?.publishedAt);

    const firstPublishedAt = new Date(
      publishResponse.body.data.project.publishedAt,
    ).getTime();

    // published -> archived
    const archiveResponse = await sendHttpRequest(server, {
      method: 'POST',
      path: `/api/v1/projects/${projectId}/status`,
      body: {
        expectedRecordVersion: 2,
        status: 'archived',
      },
    });

    assert.equal(archiveResponse.status, 200);
    assert.equal(archiveResponse.body?.data?.project?.status, 'archived');
    assert.equal(archiveResponse.body?.data?.project?.recordVersion, 3);
    assert.ok(archiveResponse.body?.data?.project?.archivedAt);
    assert.equal(
      new Date(archiveResponse.body.data.project.publishedAt).getTime(),
      firstPublishedAt,
    );

    // A stale archived PATCH must return version conflict before archive lock.
    const staleArchivedPatch = await sendHttpRequest(server, {
      method: 'PATCH',
      path: `/api/v1/projects/${projectId}`,
      body: {
        expectedRecordVersion: 2,
        title: 'Stale Archived Update',
      },
    });

    assert.equal(staleArchivedPatch.status, 409);
    assert.equal(
      staleArchivedPatch.body?.error?.code,
      'PROJECT_VERSION_CONFLICT',
    );

    // A matching-version archived PATCH must return archived read-only.
    const archivedPatchResponse = await sendHttpRequest(server, {
      method: 'PATCH',
      path: `/api/v1/projects/${projectId}`,
      body: {
        expectedRecordVersion: 3,
        title: 'Should Fail While Archived',
      },
    });

    assert.equal(archivedPatchResponse.status, 409);
    assert.equal(
      archivedPatchResponse.body?.error?.code,
      'PROJECT_ARCHIVED_READ_ONLY',
    );

    // archived -> published is rejected.
    const invalidTransitionResponse = await sendHttpRequest(server, {
      method: 'POST',
      path: `/api/v1/projects/${projectId}/status`,
      body: {
        expectedRecordVersion: 3,
        status: 'published',
      },
    });

    assert.equal(invalidTransitionResponse.status, 400);
    assert.equal(
      invalidTransitionResponse.body?.error?.code,
      'PROJECT_INVALID_TRANSITION',
    );

    // archived -> draft
    const restoreResponse = await sendHttpRequest(server, {
      method: 'POST',
      path: `/api/v1/projects/${projectId}/status`,
      body: {
        expectedRecordVersion: 3,
        status: 'draft',
      },
    });

    assert.equal(restoreResponse.status, 200);
    assert.equal(restoreResponse.body?.data?.project?.status, 'draft');
    assert.equal(restoreResponse.body?.data?.project?.recordVersion, 4);
    assert.equal(restoreResponse.body?.data?.project?.archivedAt, null);
    assert.equal(
      new Date(restoreResponse.body.data.project.publishedAt).getTime(),
      firstPublishedAt,
    );
  } finally {
    authState.user = null;
    await stopServer(server);
    restoreModels();
  }
});
