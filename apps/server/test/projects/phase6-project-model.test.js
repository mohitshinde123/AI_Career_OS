import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { Project } from '../../src/models/Project.js';
import {
  createProjectSchema,
  updateProjectSchema,
  transitionProjectStatusSchema,
  projectListQuerySchema,
} from '../../src/modules/projects/project.schemas.js';

test('Project model enforces immutable ownership, concurrency options, visibility/status separation, and no duplicated evidence fields', () => {
  assert.equal(Project.schema.options.versionKey, 'recordVersion');
  assert.equal(Project.schema.options.optimisticConcurrency, true);
  const paths = Project.schema.paths;
  assert.ok(paths.ownerUserId);
  assert.equal(paths.ownerUserId.options.immutable, true);
  assert.ok(paths.clerkUserId);
  assert.equal(paths.clerkUserId.options.immutable, true);
  assert.deepEqual(paths.visibility.enumValues, ['private', 'workspace', 'portfolio']);
  assert.equal(paths.visibility.defaultValue, 'private');
  assert.deepEqual(paths.status.enumValues, ['draft', 'published', 'archived']);
  assert.equal(paths.status.defaultValue, 'draft');
  assert.ok(paths.linkedRoadmapNodes);
  assert.equal(paths.evidenceIds, undefined);
  assert.equal(paths.evidenceStatus, undefined);
  assert.equal(paths.reviewStatus, undefined);
});

test('Project model validates HTTPS URLs, rejects credentials in URLs, and runs async pre-validate hooks', async () => {
  const ownerId = new mongoose.Types.ObjectId();
  const roadmapId = new mongoose.Types.ObjectId();
  const roadmapVersionId = new mongoose.Types.ObjectId();

  const validDoc = new Project({
    ownerUserId: ownerId,
    clerkUserId: 'user_clerk_owner_1',
    title: 'TalentBridge Career OS',
    slug: 'talentbridge-career-os',
    tagline: 'Structured career progression and portfolio engine',
    description: 'Built canonical project records linked to roadmap nodes without duplicating evidence tables.',
    roleInProject: 'Full Stack Developer',
    contributions: ['Designed Mongoose schema and strict Zod validation'],
    techStack: ['Node.js', 'Express', 'MongoDB'],
    canonicalSkillIds: ['node-js', 'mongodb'],
    targetRoleIds: ['full-stack-developer'],
    repoUrl: 'https://github.com/example/talentbridge',
    liveUrl: '',
    linkedRoadmapNodes: [
      { roadmapId, roadmapVersionId, nodeId: 'fs-01-node' },
    ],
    visibility: 'workspace',
    status: 'published',
  });

  await validDoc.validate();
  assert.equal(validDoc.linkedRoadmapNodes.length, 1);
  assert.equal(validDoc.linkedRoadmapNodes[0].nodeId, 'FS-01-NODE');
  assert.equal(String(validDoc.linkedRoadmapNodes[0].roadmapId), String(roadmapId));
  assert.equal(String(validDoc.linkedRoadmapNodes[0].roadmapVersionId), String(roadmapVersionId));
  assert.equal(validDoc.repoUrl, 'https://github.com/example/talentbridge');
  assert.equal(validDoc.liveUrl, null);
  assert.equal(validDoc.visibility, 'workspace');
  assert.ok(validDoc.publishedAt instanceof Date);

  const credentialUrlDoc = new Project({
    ownerUserId: ownerId,
    clerkUserId: 'user_clerk_owner_1',
    title: 'Credential URL Rejection Test',
    slug: 'credential-url-rejection-test',
    description: 'Should reject embedded username and password in repository URL.',
    repoUrl: 'https://user:pass@github.com/example/repo',
  });

  await assert.rejects(
    async () => {
      await credentialUrlDoc.validate();
    },
    (err) => Boolean(err?.errors?.repoUrl),
  );
});

test('Project Zod schemas validate visibility and embedded linkedRoadmapNodes and reject status or protected fields', () => {
  const roadmapId = '507f1f77bcf86cd799439011';
  const roadmapVersionId = '507f1f77bcf86cd799439012';

  const created = createProjectSchema.parse({
    title: 'API Gateway Service',
    description: 'Implemented strict validation and idempotent workflows.',
    linkedRoadmapNodes: [
      { roadmapId, roadmapVersionId, nodeId: 'be-01-gateway' },
    ],
    repoUrl: 'https://github.com/example/api-gateway',
  });

  assert.equal(created.status, undefined);
  assert.equal(created.visibility, 'private');
  assert.deepEqual(created.linkedRoadmapNodes, [
    { roadmapId, roadmapVersionId, nodeId: 'BE-01-GATEWAY' },
  ]);

  assert.throws(() => {
    createProjectSchema.parse({
      title: 'Published During Creation',
      description: 'A client cannot directly create a published project.',
      status: 'published',
    });
  });

  assert.throws(() => {
    createProjectSchema.parse({
      title: 'Duplicate Roadmap Tuple',
      description: 'Rejects duplicate roadmapId + roadmapVersionId + nodeId entries.',
      linkedRoadmapNodes: [
        { roadmapId, roadmapVersionId, nodeId: 'be-01-gateway' },
        { roadmapId, roadmapVersionId, nodeId: 'BE-01-GATEWAY' },
      ],
    });
  });

  assert.throws(() => {
    createProjectSchema.parse({
      title: 'Missing Roadmap Version Context',
      description: 'Rejects incomplete roadmap node reference.',
      linkedRoadmapNodes: [{ roadmapId, nodeId: 'BE-01-GATEWAY' }],
    });
  });

  assert.throws(() => {
    createProjectSchema.parse({
      title: 'Protected Field Attempt',
      description: 'Client must not set ownerUserId, clerkUserId, or recordVersion.',
      ownerUserId: '507f1f77bcf86cd799439013',
    });
  });

  assert.throws(() => {
    updateProjectSchema.parse({ status: 'published' });
  });

  assert.throws(() => {
    updateProjectSchema.parse({});
  });

  assert.equal(transitionProjectStatusSchema.parse({ status: 'archived', expectedRecordVersion: 0 }).status, 'archived');

  const query = projectListQuerySchema.parse({
    status: 'published',
    visibility: 'portfolio',
    roadmapId,
    roadmapVersionId,
    roadmapNodeId: 'fs-01-node',
    skillId: 'Node-JS',
  });
  assert.equal(query.visibility, 'portfolio');
  assert.equal(query.roadmapId, roadmapId);
  assert.equal(query.roadmapVersionId, roadmapVersionId);
  assert.equal(query.roadmapNodeId, 'FS-01-NODE');
  assert.equal(query.skillId, 'node-js');
});

// Stage 1 concurrency schema assertions
test('Project update and transition schemas enforce expectedRecordVersion rules', () => {
  assert.throws(() => {
    updateProjectSchema.parse({ title: 'Missing Version' });
  });

  assert.throws(() => {
    updateProjectSchema.parse({ expectedRecordVersion: -1, title: 'Negative Version' });
  });

  assert.throws(() => {
    updateProjectSchema.parse({ expectedRecordVersion: 1.5, title: 'Fractional Version' });
  });

  assert.throws(() => {
    updateProjectSchema.parse({ expectedRecordVersion: 0 });
  });

  const validUpdate = updateProjectSchema.parse({
    expectedRecordVersion: 0,
    title: 'Valid Versioned Update',
  });
  assert.equal(validUpdate.expectedRecordVersion, 0);
  assert.equal(validUpdate.title, 'Valid Versioned Update');

  assert.throws(() => {
    transitionProjectStatusSchema.parse({ status: 'archived' });
  });
});
