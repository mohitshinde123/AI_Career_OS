import test from 'node:test';
import assert from 'node:assert/strict';
import { ApplicationOutcome } from '../../models/ApplicationOutcome.js';
import {
  computeOutcomeCalibrationMetrics,
  createOutcome,
  deleteOutcome,
  listOutcomes,
  updateOutcome,
} from './outcome.service.js';

function createOutcomesFixture() {
  const userA = { _id: 'user_a', clerkUserId: 'clerk_a' };
  const userB = { _id: 'user_b', clerkUserId: 'clerk_b' };
  let seq = 1;

  const outcomes = [];
  const resumeVersions = [
    {
      _id: '507f1f77bcf86cd799439011',
      ownerUserId: userA._id,
      clerkUserId: userA.clerkUserId,
      resumeId: '507f1f77bcf86cd799439099',
      versionNumber: 3,
      targetRole: 'Full-Stack Developer',
      note: 'Backend focus v3',
      createdAt: new Date('2026-12-01T10:00:00Z'),
    },
    {
      _id: '507f1f77bcf86cd799439022',
      ownerUserId: userB._id,
      clerkUserId: userB.clerkUserId,
      resumeId: '507f1f77bcf86cd799439088',
      versionNumber: 1,
      targetRole: 'Data Analyst',
      createdAt: new Date('2026-12-01T10:00:00Z'),
    },
  ];

  const matches = (doc, filter) => Object.entries(filter || {}).every(([k, v]) => String(doc[k]) === String(v));
  const wrapList = (arr) => {
    const q = Promise.resolve(arr);
    q.sort = () => q;
    q.limit = (n) => wrapList(arr.slice(0, n));
    q.lean = () => Promise.resolve(arr);
    return q;
  };
  const wrapOne = (item) => {
    const q = Promise.resolve(item || null);
    q.lean = () => Promise.resolve(item || null);
    return q;
  };

  const models = {
    CareerProfile: { findOne: () => wrapOne({ targetRole: 'Full-Stack Developer' }) },
    CareerGoal: { findOne: () => wrapOne({ roleId: 'fullstack-dev', roleTitle: 'Full-Stack Developer' }) },
    SkillGapSnapshot: { findOne: () => wrapOne({ summary: { readinessScore: 76, verifiedReadinessScore: 64 } }) },
    PortfolioReadinessSnapshot: { findOne: () => wrapOne({ overallScore: 81, bandLabel: 'Strong Foundation' }) },
    InterviewEvaluation: { find: () => wrapList([{ overallScore: 79 }]) },
    ResumeVersion: {
      findOne: (f) => wrapOne(resumeVersions.find((v) => matches(v, f))),
      find: (f) => wrapList(resumeVersions.filter((v) => matches(v, f))),
    },
    ApplicationOutcome: {
      find: (f) => wrapList(outcomes.filter((o) => matches(o, f))),
      findOne: (f) => wrapOne(outcomes.find((o) => matches(o, f))),
      async create(doc) {
        const created = {
          _id: `out_${seq++}`,
          ...doc,
          statusHistory: [...(doc.statusHistory || [])],
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        outcomes.push(created);
        return created;
      },
      async findOneAndUpdate(filter, update) {
        const item = outcomes.find((o) => matches(o, filter));
        if (!item) return null;
        if (update.$set) Object.assign(item, update.$set);
        if (update.$push?.statusHistory) {
          item.statusHistory = [...item.statusHistory, update.$push.statusHistory];
        }
        item.updatedAt = new Date();
        return item;
      },
      async findOneAndDelete(filter) {
        const idx = outcomes.findIndex((o) => matches(o, filter));
        if (idx === -1) return null;
        const [removed] = outcomes.splice(idx, 1);
        return removed;
      },
    },
  };

  return { userA, userB, models, outcomes };
}

test('ApplicationOutcome model enforces strict schema and versionKey', () => {
  assert.equal(ApplicationOutcome.schema.get('strict'), 'throw');
  assert.equal(ApplicationOutcome.schema.get('versionKey'), 'recordVersion');
});

test('Outcome creation snapshots readiness scores, verifies resumeVersion ownership, appends immutable statusHistory, and enforces 2-user isolation', async () => {
  const { userA, userB, models } = createOutcomesFixture();

  // User A cannot link User B's ResumeVersion.
  await assert.rejects(
    () => createOutcome(
      userA,
      {
        companyName: 'Acme Corp',
        roleTitle: 'Software Engineer',
        resumeVersionId: '507f1f77bcf86cd799439022',
      },
      { models },
    ),
    (err) => err.statusCode === 404 && err.code === 'RESUME_VERSION_NOT_FOUND',
  );

  // User A creates an outcome linked to their own ResumeVersion.
  const { item: created } = await createOutcome(
    userA,
    {
      companyName: 'Linear',
      roleTitle: 'Full-Stack Engineer',
      status: 'applied',
      statusNote: 'Submitted with verified GitHub proof',
      resumeVersionId: '507f1f77bcf86cd799439011',
    },
    { models },
  );

  assert.equal(created.companyName, 'Linear');
  assert.equal(created.resumeVersionNumber, 3);
  assert.equal(created.statusHistory.length, 1);
  assert.equal(created.statusHistory[0].status, 'applied');
  assert.equal(created.readinessSnapshotAtLog.roleTitle, 'Full-Stack Developer');
  assert.equal(created.readinessSnapshotAtLog.skillReadinessScore, 76);
  assert.equal(created.readinessSnapshotAtLog.verifiedReadinessScore, 64);
  assert.equal(created.readinessSnapshotAtLog.portfolioReadinessScore, 81);
  assert.equal(created.readinessSnapshotAtLog.latestInterviewScore, 79);

  // Status transition appends to statusHistory without altering the initial entry.
  const { item: transitioned } = await updateOutcome(
    userA,
    created.id,
    { status: 'interview', statusNote: 'Passed technical screen' },
    { models },
  );
  assert.equal(transitioned.status, 'interview');
  assert.equal(transitioned.statusHistory.length, 2);
  assert.equal(transitioned.statusHistory[0].status, 'applied');
  assert.equal(transitioned.statusHistory[0].note, 'Submitted with verified GitHub proof');
  assert.equal(transitioned.statusHistory[1].status, 'interview');
  assert.equal(transitioned.statusHistory[1].note, 'Passed technical screen');

  // User B cannot see, edit, or delete User A's outcome.
  const listB = await listOutcomes(userB, {}, { models });
  assert.equal(listB.items.length, 0);

  await assert.rejects(
    () => updateOutcome(userB, created.id, { status: 'rejected' }, { models }),
    (err) => err.statusCode === 404 && err.code === 'OUTCOME_NOT_FOUND',
  );
  await assert.rejects(
    () => deleteOutcome(userB, created.id, { models }),
    (err) => err.statusCode === 404 && err.code === 'OUTCOME_NOT_FOUND',
  );

  // User A can list with calibration metrics and delete cleanly.
  const listA = await listOutcomes(userA, {}, { models });
  assert.equal(listA.items.length, 1);
  assert.equal(listA.calibration.interviewCount, 1);
  assert.equal(listA.availableResumeVersions.length, 1);

  const deleted = await deleteOutcome(userA, created.id, { models });
  assert.equal(deleted.deleted, true);
});

test('computeOutcomeCalibrationMetrics calculates funnel rates and readiness band advancement accurately', () => {
  const metrics = computeOutcomeCalibrationMetrics([
    { status: 'interested', readinessSnapshotAtLog: { verifiedReadinessScore: 50 } },
    { status: 'applied', readinessSnapshotAtLog: { verifiedReadinessScore: 35 } },
    { status: 'rejected', readinessSnapshotAtLog: { verifiedReadinessScore: 45 } },
    { status: 'assessment', readinessSnapshotAtLog: { verifiedReadinessScore: 72 } },
    { status: 'interview', readinessSnapshotAtLog: { verifiedReadinessScore: 80 } },
    { status: 'offer', readinessSnapshotAtLog: { verifiedReadinessScore: 88 } },
  ]);

  assert.equal(metrics.totalApplications, 6);
  assert.equal(metrics.submittedCount, 5);
  assert.equal(metrics.respondedCount, 4);
  assert.equal(metrics.advancingCount, 3);
  assert.equal(metrics.interviewCount, 2);
  assert.equal(metrics.offerCount, 1);
  assert.equal(metrics.responseRate, 80); // 4/5
  assert.equal(metrics.interviewConversionRate, 40); // 2/5
  assert.equal(metrics.averageReadinessAdvancing, 80); // (72+80+88)/3
  assert.equal(metrics.averageReadinessNonAdvancing, 40); // (35+45)/2

  const strongBand = metrics.readinessBands.find((b) => b.key === 'strong');
  assert.equal(strongBand.applications, 3);
  assert.equal(strongBand.advancing, 3);
  assert.equal(strongBand.advancementRate, 100);
});

test('Outcome creation persists salaryRange, readinessAtApply, and realistic funnel stages (saved, phone_screen, technical)', async () => {
  const { userA, models } = createOutcomesFixture();

  const { item } = await createOutcome(
    userA,
    {
      companyName: 'Stripe',
      roleTitle: 'Full-Stack Developer',
      source: 'Referral',
      salaryRange: '$130k–$160k',
      readinessAtApply: 72,
      status: 'phone_screen',
    },
    { models },
  );

  assert.equal(item.status, 'phone_screen');
  assert.equal(item.salaryRange, '$130k–$160k');
  assert.equal(item.readinessAtApply, 72);

  const metrics = computeOutcomeCalibrationMetrics([
    { status: 'saved', readinessAtApply: 20 },
    { status: 'applied', readinessAtApply: 40 },
    { status: 'phone_screen', readinessAtApply: 72 },
    { status: 'technical', readinessAtApply: 80 },
  ]);
  assert.equal(metrics.submittedCount, 3);
  assert.equal(metrics.interviewCount, 2);
  assert.equal(metrics.averageReadinessAdvancing, 76);
});
