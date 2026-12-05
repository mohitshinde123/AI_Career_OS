import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, before, describe, test, mock } from 'node:test';
import express from 'express';

import { clerkMiddleware } from '@clerk/express';
import mongoose from 'mongoose';

import { Project } from '../../src/models/Project.js';
import { Role } from '../../src/models/Role.js';
import { Roadmap } from '../../src/models/Roadmap.js';
import { RoadmapVersion } from '../../src/models/RoadmapVersion.js';
import { RoleRoadmapDefinition } from '../../src/models/RoleRoadmapDefinition.js';
import { RoleRoadmapNode } from '../../src/models/RoleRoadmapNode.js';
import { Skill } from '../../src/models/Skill.js';
import { errorHandler } from '../../src/middleware/error-handler.js';
import { requestContext } from '../../src/middleware/request-context.js';
import { apiRouter } from '../../src/routes/index.js';
import {
  createProject,
  getProjectById,
  listProjects,
  transitionProjectStatus,
  updateProject,
} from '../../src/modules/projects/project.service.js';
import { createProjectSchema } from '../../src/modules/projects/project.schemas.js';

function validateProjectTestEnvironment() {
  if (process.env.NODE_ENV !== 'development') {
    throw new Error('Project integration test requires NODE_ENV=development.');
  }

  if (
    process.env.TB_ALLOW_DEV_DB_PROJECT_TESTS !==
    'YES_I_ACCEPT_SCOPED_WRITES'
  ) {
    throw new Error(
      'Project DB write guard not approved (TB_ALLOW_DEV_DB_PROJECT_TESTS).',
    );
  }

  if (process.env.TB_EXPECTED_DB_NAME?.trim() !== 'test') {
    throw new Error('Expected database must be test (TB_EXPECTED_DB_NAME=test).');
  }

  const uri = process.env.TB_TEST_MONGODB_URI?.trim();
  if (!uri) {
    throw new Error('Test MongoDB URI is required (TB_TEST_MONGODB_URI).');
  }

  return uri;
}

function attachTestAuthToRouterStack(router, currentUserGetter) {
  if (!router?.stack) return;
  for (const layer of router.stack) {
    if (layer?.handle?.name === 'requireAuth') {
      layer.handle = async (req, res, next) => {
        try {
          const user = currentUserGetter();
          if (!user?.clerkUserId) {
            return res.status(401).json({
              error: {
                code: 'UNAUTHENTICATED',
                message: 'Sign in to continue.',
                requestId: req.requestId,
              },
            });
          }
          const existingUser = await mongoose.connection.collection('users').findOne({
            clerkUserId: user.clerkUserId,
          });
          if (!existingUser) {
            await mongoose.connection.collection('users').insertOne({
              _id: user._id,
              clerkUserId: user.clerkUserId,
              accountStatus: 'active',
              createdAt: new Date(),
              updatedAt: new Date(),
            });
          }
          req.talentBridgeUser = user;
          next();
        } catch (err) {
          next(err);
        }
      };
    } else if (layer?.handle?.stack) {
      attachTestAuthToRouterStack(layer.handle, currentUserGetter);
    }
  }
}

function buildTestApp(currentUserGetter) {
  const app = express();
  app.use(requestContext);
  app.use(express.json());
  app.post('/api/projects', async (req, res, next) => {
    try {
      const user = currentUserGetter();
      if (!user?.clerkUserId) {
        return res.status(401).json({
          error: { code: 'UNAUTHENTICATED', message: 'Sign in to continue.', requestId: req.requestId },
        });
      }
      const existingUser = await mongoose.connection.collection('users').findOne({
        clerkUserId: user.clerkUserId,
      });
      if (!existingUser) {
        await mongoose.connection.collection('users').insertOne({
          _id: user._id,
          clerkUserId: user.clerkUserId,
          accountStatus: 'active',
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      }
      req.talentBridgeUser = user;
      const input = createProjectSchema.parse(req.body);
      const result = await createProject(req.talentBridgeUser, input);
      return res.status(201).json({ data: result });
    } catch (err) {
      return next(err);
    }
  });
  app.use('/api', apiRouter);
  app.use(errorHandler);
  return app;
}

async function httpRequest(app, method, path, body = null) {
  const server = app.listen(0);
  try {
    const address = server.address();
    const url = `http://127.0.0.1:${address.port}${path}`;
    const headers = {};
    if (body !== null) {
      headers['Content-Type'] = 'application/json';
    }

    const res = await fetch(url, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
    });

    const payload = await res.json().catch(() => null);
    return { status: res.status, body: payload };
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const runId = crypto.randomBytes(4).toString('hex');
const runMarker = `tb-project-integration-${runId}`;

const ownerA = {
  _id: new mongoose.Types.ObjectId(),
  clerkUserId: runMarker,
};

const ownerB = {
  _id: new mongoose.Types.ObjectId(),
  clerkUserId: `${runMarker}-owner-b`,
};

const trackedProjectIds = [];
const trackedSlugs = [];
const trackedTitles = [];
const seededCatalog = {
  skillIds: [],
  roleIds: [],
  roadmapIds: [],
  roadmapVersionIds: [],
  definitionIds: [],
  nodeDocIds: [],
};

let activeUser = ownerA;
const app = buildTestApp(() => activeUser);
let testConnection = null;

function trackDoc(doc, owner) {
  const idStr = String(doc._id ?? doc.id);
  if (!trackedProjectIds.includes(idStr)) {
    trackedProjectIds.push(idStr);
  }
  if (doc.slug && !trackedSlugs.includes(doc.slug)) {
    trackedSlugs.push(doc.slug);
  }
  if (doc.title && !trackedTitles.includes(doc.title)) {
    trackedTitles.push(doc.title);
  }
  return { id: idStr, owner };
}

function makeSlug(suffix) {
  return `${runMarker}-${suffix}`.toLowerCase().replace(/[^a-z0-9-]/g, '-');
}

function makeTitle(suffix) {
  return `${runMarker} ${suffix}`;
}

function makeDraftPayload(suffix, overrides = {}) {
  return {
    title: makeTitle(suffix),
    slug: makeSlug(suffix),
    tagline: `Tagline ${suffix}`,
    description: `Detailed description for ${runMarker} fixture ${suffix} with enough length.`,
    problemStatement: 'Problem statement for integration test fixture.',
    architectureNotes: 'Architecture notes for integration test fixture.',
    roleInProject: 'Full-Stack Developer',
    contributions: ['Implemented core module'],
    techStack: ['Node.js', 'MongoDB'],
    visibility: 'private',
    ...overrides,
  };
}

async function createTrackedProjectViaService(owner, suffix, overrides = {}) {
  const payload = makeDraftPayload(suffix, overrides);
  const { project } = await createProject(owner, payload);
  trackDoc({ _id: project.id, slug: project.slug, title: project.title }, owner);
  return project;
}

async function mutateFixtureRaw(projectId, owner, setDoc, unsetDoc = null) {
  const filter = {
    _id: new mongoose.Types.ObjectId(String(projectId)),
    ownerUserId: owner._id,
    clerkUserId: owner.clerkUserId,
  };

  const update = {};
  if (setDoc && Object.keys(setDoc).length > 0) {
    update.$set = setDoc;
  }
  if (unsetDoc && Object.keys(unsetDoc).length > 0) {
    update.$unset = unsetDoc;
  }

  const res = await Project.collection.updateOne(filter, update);
  assert.equal(res.matchedCount, 1, 'Expected scoped fixture document to match');
}

async function createSchemaSafeDoc(Model, candidate) {
  const allowedKeys = new Set(Object.keys(Model.schema.paths));
  const payload = {};

  for (const [key, value] of Object.entries(candidate)) {
    if (allowedKeys.has(key) && value !== undefined) {
      payload[key] = value;
    }
  }

  for (const [pathName, schemaPath] of Object.entries(Model.schema.paths)) {
    if (payload[pathName] !== undefined) continue;
    const enumValues = schemaPath?.enumValues;
    if (Array.isArray(enumValues) && enumValues.length > 0 && schemaPath.isRequired) {
      payload[pathName] = enumValues[0];
    }
  }

  return Model.create(payload);
}

async function seedValidReadinessCatalogForOwnerA() {
  const skillId = `${runId}-skill-node`;
  const roleId = `${runId}-role-fullstack`;
  const now = new Date();
  const sampleRef = [
    {
      title: 'Integration Test Reference',
      publisher: 'TalentBridge Test Suite',
      url: 'https://example.com/reference',
      checkedAt: now,
    },
  ];

  await Skill.create({
    skillId,
    normalizedName: `${runId} skill node`,
    name: `Skill ${runId}`,
    category: 'backend',
    lifecycle: 'published',
    sourceReferences: sampleRef,
  });
  seededCatalog.skillIds.push(skillId);

  await Role.create({
    roleId,
    slug: `${runId}-role-fullstack`,
    title: `Role ${runId}`,
    industryIds: [`${runId}-industry`],
    summary: `Published test role summary for ${runMarker}.`,
    lifecycle: 'published',
    publishedPathVersion: 1,
    reviewedAt: now,
    sourceReferences: sampleRef,
  });
  seededCatalog.roleIds.push(roleId);

  const careerGoalId = new mongoose.Types.ObjectId();
  const rolePathVersionId = new mongoose.Types.ObjectId();
  const definitionId = new mongoose.Types.ObjectId();
  const roadmapId = new mongoose.Types.ObjectId();
  const roadmapVersionId = new mongoose.Types.ObjectId();

  await createSchemaSafeDoc(RoleRoadmapDefinition, {
    _id: definitionId,
    roleId,
    rolePathVersionId,
    graphVersion: 1,
    version: 1,
    slug: `${runId}-def-slug`,
    title: `Definition ${runMarker}`,
    createdByClerkUserId: ownerA.clerkUserId,
    ownerUserId: ownerA._id,
    clerkUserId: ownerA.clerkUserId,
  });
  seededCatalog.definitionIds.push(definitionId);

  const nodeId = `TB_${runId.toUpperCase()}_NODE_1`;
  const nodeDoc = await createSchemaSafeDoc(RoleRoadmapNode, {
    definitionId,
    nodeId,
    rolePathVersionId,
    graphVersion: 1,
    version: 1,
    nodeType: 'skill',
    title: 'Integration Node',
    name: 'Integration Node',
    label: 'Integration Node',
    description: 'Integration test roadmap node fixture description.',
    summary: 'Integration test roadmap node fixture description.',
  });
  seededCatalog.nodeDocIds.push(nodeDoc._id);

  await createSchemaSafeDoc(Roadmap, {
    _id: roadmapId,
    ownerUserId: ownerA._id,
    clerkUserId: ownerA.clerkUserId,
    createdByClerkUserId: ownerA.clerkUserId,
    careerGoalId,
    roleId,
    rolePathVersionId,
    definitionId,
    graphVersion: 1,
    version: 1,
    slug: `${runId}-roadmap`,
    title: `Roadmap ${runMarker}`,
    name: `Roadmap ${runMarker}`,
  });
  seededCatalog.roadmapIds.push(roadmapId);

  await createSchemaSafeDoc(RoadmapVersion, {
    _id: roadmapVersionId,
    roadmapId,
    ownerUserId: ownerA._id,
    clerkUserId: ownerA.clerkUserId,
    createdByClerkUserId: ownerA.clerkUserId,
    careerGoalId,
    roleId,
    rolePathVersionId,
    definitionId,
    graphVersion: 1,
    version: 1,
    versionNumber: 1,
    slug: `${runId}-roadmap-v1`,
  });
  seededCatalog.roadmapVersionIds.push(roadmapVersionId);

  return {
    skillId,
    roleId,
    linkedRoadmapNode: {
      roadmapId: String(roadmapId),
      roadmapVersionId: String(roadmapVersionId),
      nodeId,
    },
  };
}

describe('Phase 6 — Project DB Integration Test (Scoped to test DB)', () => {
  let readinessRefs = null;

  before(async () => {
    const uri = validateProjectTestEnvironment();

    testConnection = await mongoose.connect(uri, {
      dbName: 'test',
      autoIndex: false,
    });

    const actualDbName = mongoose.connection.db?.databaseName;
    if (actualDbName !== 'test') {
      throw new Error(
        `Refusing to run: actual connected DB is "${actualDbName}", expected "test".`,
      );
    }

    await Project.init();
    await Project.syncIndexes();
    readinessRefs = await seedValidReadinessCatalogForOwnerA();
  });

  after(async () => {
    let deletedCount = 0;
    let remainingCount = -1;

    try {
      if (mongoose.connection.readyState === 1) {
        const scopedFilter = {
          _id: {
            $in: trackedProjectIds.map((id) => new mongoose.Types.ObjectId(id)),
          },
          ownerUserId: { $in: [ownerA._id, ownerB._id] },
          clerkUserId: { $in: [ownerA.clerkUserId, ownerB.clerkUserId] },
          slug: { $in: trackedSlugs },
          title: { $in: trackedTitles },
        };

        if (trackedProjectIds.length > 0) {
          const delResult = await Project.deleteMany(scopedFilter);
          deletedCount = delResult.deletedCount ?? 0;
          remainingCount = await Project.countDocuments(scopedFilter);
        } else {
          remainingCount = 0;
        }

        if (seededCatalog.nodeDocIds.length > 0) {
          await RoleRoadmapNode.deleteMany({ _id: { $in: seededCatalog.nodeDocIds } });
        }
        if (seededCatalog.definitionIds.length > 0) {
          await RoleRoadmapDefinition.deleteMany({ _id: { $in: seededCatalog.definitionIds } });
        }
        if (seededCatalog.roadmapVersionIds.length > 0) {
          await RoadmapVersion.deleteMany({ _id: { $in: seededCatalog.roadmapVersionIds } });
        }
        if (seededCatalog.roadmapIds.length > 0) {
          await Roadmap.deleteMany({ _id: { $in: seededCatalog.roadmapIds } });
        }
        if (seededCatalog.skillIds.length > 0) {
          await Skill.deleteMany({ skillId: { $in: seededCatalog.skillIds } });
        }
        if (seededCatalog.roleIds.length > 0) {
          await Role.deleteMany({ roleId: { $in: seededCatalog.roleIds } });
        }
        await mongoose.connection.collection('users').deleteMany({ clerkUserId: { $in: [ownerA.clerkUserId, ownerB.clerkUserId] } });
      }
    } finally {
      if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
      }
      console.info(
        JSON.stringify({
          evidence: 'cleanup',
          runMarker,
          deletedCount,
          remainingCount,
          disconnected: mongoose.connection.readyState === 0,
        }),
      );
    }
  });

  // Group A — CRUD and slug conflict
  test('PDB-01: Create a valid draft Project and verify persisted DB record', async () => {
    activeUser = ownerA;
    const suffix = 'pdb-01-create';
    const payload = makeDraftPayload(suffix);

    const res = await httpRequest(app, 'POST', '/api/projects', payload);
    assert.equal(res.status, 201);
    const created = res.body?.data?.project;
    assert.ok(created?.id);
    trackDoc({ _id: created.id, slug: created.slug, title: created.title }, ownerA);

    const raw = await Project.findById(created.id).lean();
    assert.ok(raw);
    assert.equal(String(raw.ownerUserId), String(ownerA._id));
    assert.equal(raw.clerkUserId, ownerA.clerkUserId);
    assert.equal(raw.title, payload.title);
    assert.equal(raw.slug, payload.slug);
    assert.equal(raw.status, 'draft');
    assert.equal(raw.recordVersion, 0);
  });

  test('PDB-02: Read created Project by ID for owner', async () => {
    const proj = await createTrackedProjectViaService(ownerA, 'pdb-02-read');
    const fetched = await getProjectById(ownerA, proj.id);
    assert.equal(fetched.project.id, proj.id);
    assert.equal(fetched.project.slug, proj.slug);
  });

  test('PDB-03: List Projects for owner returns only that owner records', async () => {
    const pA = await createTrackedProjectViaService(ownerA, 'pdb-03-list-a');
    await createTrackedProjectViaService(ownerB, 'pdb-03-list-b');

    const listed = await listProjects(ownerA, {});
    const ids = listed.items.map((item) => item.id);
    assert.ok(ids.includes(pA.id));
    assert.ok(listed.items.every((item) => item.slug.startsWith(runMarker)));

    const rawOwnerA = await Project.find({
      ownerUserId: ownerA._id,
      clerkUserId: ownerA.clerkUserId,
    }).lean();
    assert.ok(rawOwnerA.length >= 1);
  });

  test('PDB-04: Update title/description/URL persists and increments recordVersion once', async () => {
    const proj = await createTrackedProjectViaService(ownerA, 'pdb-04-update');
    const nextTitle = makeTitle('pdb-04-updated-title');
    const nextDesc = 'Updated description with sufficient length for validation checks.';
    const nextRepoUrl = 'https://github.com/example/talentbridge-p6-test';

    const { project: updated } = await updateProject(ownerA, proj.id, {
      expectedRecordVersion: proj.recordVersion,
      title: nextTitle,
      description: nextDesc,
      repoUrl: nextRepoUrl,
    });

    assert.equal(updated.recordVersion, proj.recordVersion + 1);
    const raw = await Project.findById(proj.id).lean();
    assert.equal(raw.title, nextTitle);
    assert.equal(raw.description, nextDesc);
    assert.equal(raw.repoUrl, nextRepoUrl);
    assert.equal(raw.recordVersion, proj.recordVersion + 1);
  });

  test('PDB-05: Duplicate explicit slug for same owner returns 409 PROJECT_SLUG_CONFLICT', async () => {
    const proj = await createTrackedProjectViaService(ownerA, 'pdb-05-dup-slug');
    await assert.rejects(
      () =>
        createProject(
          ownerA,
          makeDraftPayload('pdb-05-dup-slug-other', { slug: proj.slug }),
        ),
      (err) => {
        assert.equal(err.statusCode, 409);
        assert.equal(err.code, 'PROJECT_SLUG_CONFLICT');
        return true;
      },
    );
  });

  test('PDB-06: Same slug for different owner is allowed', async () => {
    const sharedSlug = makeSlug('pdb-06-shared-slug');
    const pA = await createTrackedProjectViaService(ownerA, 'pdb-06-a', {
      slug: sharedSlug,
    });
    const pB = await createTrackedProjectViaService(ownerB, 'pdb-06-b', {
      slug: sharedSlug,
    });

    assert.equal(pA.slug, sharedSlug);
    assert.equal(pB.slug, sharedSlug);
  });

  // Group B — Owner isolation
  test('PDB-07: Owner B requesting Owner A project is denied/not found', async () => {
    const pA = await createTrackedProjectViaService(ownerA, 'pdb-07-iso-get');
    await assert.rejects(
      () => getProjectById(ownerB, pA.id),
      (err) => {
        assert.equal(err.statusCode, 404);
        assert.equal(err.code, 'PROJECT_NOT_FOUND');
        return true;
      },
    );
  });

  test('PDB-08: Owner B PATCH on Owner A project performs no mutation', async () => {
    const pA = await createTrackedProjectViaService(ownerA, 'pdb-08-iso-patch');
    const beforeRaw = await Project.findById(pA.id).lean();

    await assert.rejects(
      () =>
        updateProject(ownerB, pA.id, {
          expectedRecordVersion: beforeRaw.recordVersion,
          title: makeTitle('pdb-08-hijack'),
        }),
      (err) => {
        assert.equal(err.statusCode, 404);
        assert.equal(err.code, 'PROJECT_NOT_FOUND');
        return true;
      },
    );

    const afterRaw = await Project.findById(pA.id).lean();
    assert.equal(afterRaw.title, beforeRaw.title);
    assert.equal(afterRaw.recordVersion, beforeRaw.recordVersion);
  });

  test('PDB-09: Owner B listing projects does not include Owner A project', async () => {
    const pA = await createTrackedProjectViaService(ownerA, 'pdb-09-iso-list');
    const listedB = await listProjects(ownerB, {});
    assert.equal(
      listedB.items.some((item) => item.id === pA.id),
      false,
    );
  });

  // Group C — Full lifecycle matrix (isolated fixtures per case)
  test('PDB-10: draft -> published succeeds when ready', async () => {
    const proj = await createTrackedProjectViaService(ownerA, 'pdb-10-d-pub', {
      repoUrl: 'https://github.com/example/ready-repo',
      visibility: 'portfolio',
    });

    const { project } = await transitionProjectStatus(ownerA, proj.id, {
      expectedRecordVersion: proj.recordVersion,
      status: 'published',
    });

    const raw = await Project.findById(proj.id).lean();
    assert.equal(project.status, 'published');
    assert.equal(raw.status, 'published');
    assert.equal(raw.recordVersion, proj.recordVersion + 1);
    assert.ok(raw.publishedAt instanceof Date);
    assert.equal(raw.archivedAt, null);
    assert.equal(raw.visibility, 'portfolio');
  });

  test('PDB-11: draft -> archived succeeds', async () => {
    const proj = await createTrackedProjectViaService(ownerA, 'pdb-11-d-arc', {
      visibility: 'workspace',
    });

    const { project } = await transitionProjectStatus(ownerA, proj.id, {
      expectedRecordVersion: proj.recordVersion,
      status: 'archived',
    });

    const raw = await Project.findById(proj.id).lean();
    assert.equal(project.status, 'archived');
    assert.equal(raw.status, 'archived');
    assert.equal(raw.recordVersion, proj.recordVersion + 1);
    assert.ok(raw.archivedAt instanceof Date);
    assert.equal(raw.visibility, 'workspace');
  });

  test('PDB-12: published -> draft succeeds', async () => {
    const proj = await createTrackedProjectViaService(ownerA, 'pdb-12-p-d', {
      repoUrl: 'https://github.com/example/pub-to-draft',
    });
    const pub = await transitionProjectStatus(ownerA, proj.id, {
      expectedRecordVersion: proj.recordVersion,
      status: 'published',
    });

    const draftRes = await transitionProjectStatus(ownerA, proj.id, {
      expectedRecordVersion: pub.project.recordVersion,
      status: 'draft',
    });

    const raw = await Project.findById(proj.id).lean();
    assert.equal(draftRes.project.status, 'draft');
    assert.equal(raw.status, 'draft');
    assert.equal(raw.recordVersion, pub.project.recordVersion + 1);
    assert.equal(raw.archivedAt, null);
  });

  test('PDB-13: published -> archived succeeds', async () => {
    const proj = await createTrackedProjectViaService(ownerA, 'pdb-13-p-arc', {
      repoUrl: 'https://github.com/example/pub-to-arc',
    });
    const pub = await transitionProjectStatus(ownerA, proj.id, {
      expectedRecordVersion: proj.recordVersion,
      status: 'published',
    });

    const arcRes = await transitionProjectStatus(ownerA, proj.id, {
      expectedRecordVersion: pub.project.recordVersion,
      status: 'archived',
    });

    const raw = await Project.findById(proj.id).lean();
    assert.equal(arcRes.project.status, 'archived');
    assert.equal(raw.status, 'archived');
    assert.equal(raw.recordVersion, pub.project.recordVersion + 1);
    assert.ok(raw.archivedAt instanceof Date);
  });

  test('PDB-14: archived -> draft succeeds', async () => {
    const proj = await createTrackedProjectViaService(ownerA, 'pdb-14-arc-d');
    const arc = await transitionProjectStatus(ownerA, proj.id, {
      expectedRecordVersion: proj.recordVersion,
      status: 'archived',
    });

    const draftRes = await transitionProjectStatus(ownerA, proj.id, {
      expectedRecordVersion: arc.project.recordVersion,
      status: 'draft',
    });

    const raw = await Project.findById(proj.id).lean();
    assert.equal(draftRes.project.status, 'draft');
    assert.equal(raw.status, 'draft');
    assert.equal(raw.recordVersion, arc.project.recordVersion + 1);
    assert.equal(raw.archivedAt, null);
  });

  for (const [id, fromStatus, toStatus, suffix] of [
    ['PDB-15', 'draft', 'draft', 'pdb-15-d-d'],
    ['PDB-16', 'published', 'published', 'pdb-16-p-p'],
    ['PDB-17', 'archived', 'published', 'pdb-17-a-p'],
    ['PDB-18', 'archived', 'archived', 'pdb-18-a-a'],
  ]) {
    test(`${id}: ${fromStatus} -> ${toStatus} yields 400 PROJECT_INVALID_TRANSITION`, async () => {
      const proj = await createTrackedProjectViaService(ownerA, suffix, {
        repoUrl: 'https://github.com/example/lifecycle-matrix',
      });
      let currentVer = proj.recordVersion;

      if (fromStatus === 'published') {
        const res = await transitionProjectStatus(ownerA, proj.id, {
          expectedRecordVersion: currentVer,
          status: 'published',
        });
        currentVer = res.project.recordVersion;
      } else if (fromStatus === 'archived') {
        const res = await transitionProjectStatus(ownerA, proj.id, {
          expectedRecordVersion: currentVer,
          status: 'archived',
        });
        currentVer = res.project.recordVersion;
      }

      const beforeRaw = await Project.findById(proj.id).lean();

      await assert.rejects(
        () =>
          transitionProjectStatus(ownerA, proj.id, {
            expectedRecordVersion: currentVer,
            status: toStatus,
          }),
        (err) => {
          assert.equal(err.statusCode, 400);
          assert.equal(err.code, 'PROJECT_INVALID_TRANSITION');
          return true;
        },
      );

      const afterRaw = await Project.findById(proj.id).lean();
      assert.equal(afterRaw.status, beforeRaw.status);
      assert.equal(afterRaw.recordVersion, beforeRaw.recordVersion);
    });
  }

  // Group D — Publication readiness
  test('PDB-19: Blank persisted title reports missing requirement title', async () => {
    const proj = await createTrackedProjectViaService(ownerA, 'pdb-19-blank-title', {
      repoUrl: 'https://github.com/example/ready',
    });
    await mutateFixtureRaw(proj.id, ownerA, { title: '   ' });

    await assert.rejects(
      () =>
        transitionProjectStatus(ownerA, proj.id, {
          expectedRecordVersion: proj.recordVersion,
          status: 'published',
        }),
      (err) => {
        assert.equal(err.statusCode, 400);
        assert.equal(err.code, 'PROJECT_NOT_READY_TO_PUBLISH');
        assert.ok(err.details?.missingRequirements?.includes('title'));
        return true;
      },
    );
  });

  test('PDB-20: Blank persisted description reports missing requirement description', async () => {
    const proj = await createTrackedProjectViaService(ownerA, 'pdb-20-blank-desc', {
      repoUrl: 'https://github.com/example/ready',
    });
    await mutateFixtureRaw(proj.id, ownerA, { description: '   ' });

    await assert.rejects(
      () =>
        transitionProjectStatus(ownerA, proj.id, {
          expectedRecordVersion: proj.recordVersion,
          status: 'published',
        }),
      (err) => {
        assert.equal(err.statusCode, 400);
        assert.equal(err.code, 'PROJECT_NOT_READY_TO_PUBLISH');
        assert.ok(err.details?.missingRequirements?.includes('description'));
        return true;
      },
    );
  });

  test('PDB-21: Missing HTTPS URL reports httpsProjectUrl', async () => {
    const proj = await createTrackedProjectViaService(ownerA, 'pdb-21-no-https');
    await assert.rejects(
      () =>
        transitionProjectStatus(ownerA, proj.id, {
          expectedRecordVersion: proj.recordVersion,
          status: 'published',
        }),
      (err) => {
        assert.equal(err.statusCode, 400);
        assert.equal(err.code, 'PROJECT_NOT_READY_TO_PUBLISH');
        assert.ok(err.details?.missingRequirements?.includes('httpsProjectUrl'));
        return true;
      },
    );
  });

  test('PDB-22: Invalid persisted canonicalSkillIds reports canonicalSkillIds', async () => {
    const proj = await createTrackedProjectViaService(ownerA, 'pdb-22-bad-skill', {
      repoUrl: 'https://github.com/example/ready',
    });
    await mutateFixtureRaw(proj.id, ownerA, {
      canonicalSkillIds: [`nonexistent-skill-${runId}`],
    });

    await assert.rejects(
      () =>
        transitionProjectStatus(ownerA, proj.id, {
          expectedRecordVersion: proj.recordVersion,
          status: 'published',
        }),
      (err) => {
        assert.equal(err.statusCode, 400);
        assert.equal(err.code, 'PROJECT_NOT_READY_TO_PUBLISH');
        assert.ok(err.details?.missingRequirements?.includes('canonicalSkillIds'));
        return true;
      },
    );
  });

  test('PDB-23: Invalid persisted targetRoleIds reports targetRoleIds', async () => {
    const proj = await createTrackedProjectViaService(ownerA, 'pdb-23-bad-role', {
      repoUrl: 'https://github.com/example/ready',
    });
    await mutateFixtureRaw(proj.id, ownerA, {
      targetRoleIds: [`nonexistent-role-${runId}`],
    });

    await assert.rejects(
      () =>
        transitionProjectStatus(ownerA, proj.id, {
          expectedRecordVersion: proj.recordVersion,
          status: 'published',
        }),
      (err) => {
        assert.equal(err.statusCode, 400);
        assert.equal(err.code, 'PROJECT_NOT_READY_TO_PUBLISH');
        assert.ok(err.details?.missingRequirements?.includes('targetRoleIds'));
        return true;
      },
    );
  });

  test('PDB-24: Invalid persisted linkedRoadmapNodes reports linkedRoadmapNodes', async () => {
    const proj = await createTrackedProjectViaService(ownerA, 'pdb-24-bad-node', {
      repoUrl: 'https://github.com/example/ready',
    });
    await mutateFixtureRaw(proj.id, ownerA, {
      linkedRoadmapNodes: [
        {
          roadmapId: new mongoose.Types.ObjectId(),
          roadmapVersionId: new mongoose.Types.ObjectId(),
          nodeId: 'MISSING_NODE_01',
        },
      ],
    });

    await assert.rejects(
      () =>
        transitionProjectStatus(ownerA, proj.id, {
          expectedRecordVersion: proj.recordVersion,
          status: 'published',
        }),
      (err) => {
        assert.equal(err.statusCode, 400);
        assert.equal(err.code, 'PROJECT_NOT_READY_TO_PUBLISH');
        assert.ok(err.details?.missingRequirements?.includes('linkedRoadmapNodes'));
        return true;
      },
    );
  });

  test('PDB-25: All readiness requirements satisfied allows publication', async () => {
    const proj = await createTrackedProjectViaService(ownerA, 'pdb-25-all-ready', {
      repoUrl: 'https://github.com/example/ready-full',
      canonicalSkillIds: [readinessRefs.skillId],
      targetRoleIds: [readinessRefs.roleId],
      linkedRoadmapNodes: [readinessRefs.linkedRoadmapNode],
    });

    const { project } = await transitionProjectStatus(ownerA, proj.id, {
      expectedRecordVersion: proj.recordVersion,
      status: 'published',
    });
    assert.equal(project.status, 'published');
  });

  // Group E — Archived PATCH lock and version precedence
  test('PDB-26: PATCH archived Project with current version returns 409 PROJECT_ARCHIVED_READ_ONLY', async () => {
    const proj = await createTrackedProjectViaService(ownerA, 'pdb-26-arc-patch');
    const arc = await transitionProjectStatus(ownerA, proj.id, {
      expectedRecordVersion: proj.recordVersion,
      status: 'archived',
    });
    const beforeRaw = await Project.findById(proj.id).lean();

    await assert.rejects(
      () =>
        updateProject(ownerA, proj.id, {
          expectedRecordVersion: arc.project.recordVersion,
          title: makeTitle('pdb-26-should-fail'),
        }),
      (err) => {
        assert.equal(err.statusCode, 409);
        assert.equal(err.code, 'PROJECT_ARCHIVED_READ_ONLY');
        return true;
      },
    );

    const afterRaw = await Project.findById(proj.id).lean();
    assert.equal(afterRaw.title, beforeRaw.title);
    assert.equal(afterRaw.recordVersion, beforeRaw.recordVersion);
  });

  test('PDB-27: PATCH archived Project with stale version returns 409 PROJECT_VERSION_CONFLICT', async () => {
    const proj = await createTrackedProjectViaService(ownerA, 'pdb-27-arc-stale');
    const staleVersion = proj.recordVersion;
    await transitionProjectStatus(ownerA, proj.id, {
      expectedRecordVersion: staleVersion,
      status: 'archived',
    });
    const beforeRaw = await Project.findById(proj.id).lean();

    await assert.rejects(
      () =>
        updateProject(ownerA, proj.id, {
          expectedRecordVersion: staleVersion,
          title: makeTitle('pdb-27-stale-fail'),
        }),
      (err) => {
        assert.equal(err.statusCode, 409);
        assert.equal(err.code, 'PROJECT_VERSION_CONFLICT');
        return true;
      },
    );

    const afterRaw = await Project.findById(proj.id).lean();
    assert.equal(afterRaw.title, beforeRaw.title);
    assert.equal(afterRaw.recordVersion, beforeRaw.recordVersion);
  });

  test('PDB-28: PATCH active Project with stale version returns 409 PROJECT_VERSION_CONFLICT', async () => {
    const proj = await createTrackedProjectViaService(ownerA, 'pdb-28-act-stale');
    const staleVersion = proj.recordVersion;
    await updateProject(ownerA, proj.id, {
      expectedRecordVersion: staleVersion,
      title: makeTitle('pdb-28-first-ok'),
    });
    const beforeRaw = await Project.findById(proj.id).lean();

    await assert.rejects(
      () =>
        updateProject(ownerA, proj.id, {
          expectedRecordVersion: staleVersion,
          title: makeTitle('pdb-28-second-stale'),
        }),
      (err) => {
        assert.equal(err.statusCode, 409);
        assert.equal(err.code, 'PROJECT_VERSION_CONFLICT');
        return true;
      },
    );

    const afterRaw = await Project.findById(proj.id).lean();
    assert.equal(afterRaw.title, beforeRaw.title);
    assert.equal(afterRaw.recordVersion, beforeRaw.recordVersion);
  });

  test('PDB-29: PATCH active Project with current version succeeds and increments once', async () => {
    const proj = await createTrackedProjectViaService(ownerA, 'pdb-29-act-ok');
    const { project } = await updateProject(ownerA, proj.id, {
      expectedRecordVersion: proj.recordVersion,
      title: makeTitle('pdb-29-updated'),
    });
    assert.equal(project.recordVersion, proj.recordVersion + 1);
  });

  // Group F — recordVersion concurrency (PDB-30, PDB-31, PDB-32)
  test('PDB-30..PDB-32: Concurrent updates with same initial version yield exactly 1 success and 1 conflict', async () => {
    const proj = await createTrackedProjectViaService(ownerA, 'pdb-30-32-conc');
    const initialVersion = proj.recordVersion;

    const results = await Promise.allSettled([
      updateProject(ownerA, proj.id, {
        expectedRecordVersion: initialVersion,
        tagline: `Branch A ${runId}`,
      }),
      updateProject(ownerA, proj.id, {
        expectedRecordVersion: initialVersion,
        tagline: `Branch B ${runId}`,
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    assert.equal(fulfilled.length, 1, 'Expected exactly one concurrent update to succeed');
    assert.equal(rejected.length, 1, 'Expected exactly one concurrent update to conflict');
    assert.equal(rejected[0].reason?.statusCode, 409);
    assert.equal(rejected[0].reason?.code, 'PROJECT_VERSION_CONFLICT');

    const finalDoc = await Project.findById(proj.id).lean();
    assert.equal(finalDoc.recordVersion, initialVersion + 1);
  });

  // Group G — Timestamp and visibility preservation (PDB-33..PDB-37)
  for (const vis of ['private', 'workspace', 'portfolio']) {
    test(`PDB-33..PDB-37: Timestamp & visibility (${vis}) preservation across lifecycle transitions`, async () => {
      const proj = await createTrackedProjectViaService(
        ownerA,
        `pdb-33-37-${vis}`,
        {
          repoUrl: 'https://github.com/example/ts-vis',
          visibility: vis,
        },
      );

      // PDB-33: draft -> published sets publishedAt, archivedAt null
      const pub1 = await transitionProjectStatus(ownerA, proj.id, {
        expectedRecordVersion: proj.recordVersion,
        status: 'published',
      });
      const rawPub1 = await Project.findById(proj.id).lean();
      assert.ok(rawPub1.publishedAt instanceof Date);
      assert.equal(rawPub1.archivedAt, null);
      assert.equal(rawPub1.visibility, vis);
      const firstPublishedAtMs = rawPub1.publishedAt.getTime();

      // PDB-34: published -> archived preserves publishedAt, sets archivedAt
      const arc1 = await transitionProjectStatus(ownerA, proj.id, {
        expectedRecordVersion: pub1.project.recordVersion,
        status: 'archived',
      });
      const rawArc1 = await Project.findById(proj.id).lean();
      assert.equal(rawArc1.publishedAt?.getTime(), firstPublishedAtMs);
      assert.ok(rawArc1.archivedAt instanceof Date);
      assert.equal(rawArc1.visibility, vis);

      // PDB-35: archived -> draft preserves publishedAt, clears archivedAt
      const draft2 = await transitionProjectStatus(ownerA, proj.id, {
        expectedRecordVersion: arc1.project.recordVersion,
        status: 'draft',
      });
      const rawDraft2 = await Project.findById(proj.id).lean();
      assert.equal(rawDraft2.publishedAt?.getTime(), firstPublishedAtMs);
      assert.equal(rawDraft2.archivedAt, null);
      assert.equal(rawDraft2.visibility, vis);

      // PDB-36: draft -> published again preserves original publishedAt
      await transitionProjectStatus(ownerA, proj.id, {
        expectedRecordVersion: draft2.project.recordVersion,
        status: 'published',
      });
      const rawPub2 = await Project.findById(proj.id).lean();
      assert.equal(rawPub2.publishedAt?.getTime(), firstPublishedAtMs);
      assert.equal(rawPub2.archivedAt, null);
      assert.equal(rawPub2.visibility, vis);
    });
  }
});