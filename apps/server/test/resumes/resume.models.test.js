import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { Resume } from '../../src/models/Resume.js';
import { ResumeVersion } from '../../src/models/ResumeVersion.js';

test('Resume model declares owner-scoped indexes and optimistic concurrency recordVersion', () => {
  assert.equal(Resume.schema.options.versionKey, 'recordVersion');
  assert.equal(Resume.schema.options.optimisticConcurrency, true);
  const indexes = Resume.schema.indexes().map(([keys]) => keys);
  assert.ok(indexes.some((keys) => keys.ownerUserId === 1 && keys.clerkUserId === 1 && keys.status === 1));
});

test('ResumeVersion model has immutable snapshot fields and a unique per-resume version index', () => {
  assert.equal(ResumeVersion.schema.options.versionKey, false);
  assert.equal(ResumeVersion.schema.path('content').options.immutable, true);
  assert.equal(ResumeVersion.schema.path('resumeId').options.immutable, true);
  assert.equal(ResumeVersion.schema.path('profileSource.fields').options.immutable, true);
  assert.equal(ResumeVersion.schema.path('profileSource.refreshedAt').options.immutable, true);
  const index = ResumeVersion.schema.indexes().find(([keys, options]) => keys.resumeId === 1 && keys.versionNumber === 1 && options.unique);
  assert.ok(index);
});

test('ResumeVersion document save guard rejects updates to historical snapshots', async () => {
  const doc = new ResumeVersion({
    resumeId: new mongoose.Types.ObjectId(),
    ownerUserId: new mongoose.Types.ObjectId(),
    clerkUserId: 'user_test',
    versionNumber: 1,
    targetRole: { roleId: 'test-role', rolePathVersionId: new mongoose.Types.ObjectId(), rolePathVersion: 1, roleTitle: 'Test role' },
    content: { personalInfo: {}, summary: '', experience: [], education: [], skills: [], projects: [], achievements: [] },
    templateId: 'classic-ats',
    layout: { fontScale: 'standard', accent: 'navy', pageSize: 'A4' },
    changeType: 'initial',
    contentHash: 'a'.repeat(64),
    createdByClerkUserId: 'user_test',
  });
  doc.$isNew = false;
  await assert.rejects(() => doc.save(), /snapshots are immutable/);
});

test('Resume model validation rejects unknown schema fields', () => {
  assert.throws(() => new Resume({ ownerUserId: new mongoose.Types.ObjectId(), clerkUserId: 'user_x', title: 'Test', status: 'active', targetRole: { roleId: 'test-role', rolePathVersionId: new mongoose.Types.ObjectId(), rolePathVersion: 1, roleTitle: 'Test role' }, unknownField: true }), /unknownField/);
});

test('ResumeVersion query middleware rejects historical snapshot updates and deletes', async () => {
  await assert.rejects(() => ResumeVersion.updateOne({ _id: new mongoose.Types.ObjectId() }, { $set: { contentHash: 'b'.repeat(64) } }).exec(), /snapshots are immutable/);
  await assert.rejects(() => ResumeVersion.deleteMany({ resumeId: new mongoose.Types.ObjectId() }).exec(), /snapshots are immutable/);
});
