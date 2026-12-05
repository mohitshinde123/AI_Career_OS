import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import { User, USER_ROLES } from '../../models/User.js';
import { InstitutionOrganization } from '../../models/InstitutionOrganization.js';
import { InstitutionMembership } from '../../models/InstitutionMembership.js';
import { EmployerOrganization } from '../../models/EmployerOrganization.js';
import { EmployerMembership } from '../../models/EmployerMembership.js';
import { EmployerJobPosting } from '../../models/EmployerJobPosting.js';
import { EmployerShortlist } from '../../models/EmployerShortlist.js';
import { InterviewSchedule } from '../../models/InterviewSchedule.js';
import { AuditEvent } from '../../models/AuditEvent.js';
import { requireRole } from '../../middleware/require-role.js';
import { sanitizeAuditMetadata } from '../audit/audit.service.js';
import { exportCampusCohortCsv, getCampusOverview } from '../campus/campus.service.js';
import {
  createEmployerJobPosting,
  createInterviewSchedule,
  createShortlistEntry,
  discoverVerifiedCandidates,
  listVerifiedJobs,
  updateInterviewSchedule,
  updateShortlistEntry,
} from '../employer/employer.service.js';
import {
  createEmployerOrg,
  createInstitutionOrg,
  moderateJobPosting,
  updateEmployerVerification,
  updateUserRoles,
} from '../admin/admin.service.js';

function oid() {
  return new mongoose.Types.ObjectId();
}

function makeQuery(result) {
  return {
    sort() { return this; },
    limit() { return this; },
    lean: async () => result,
    then(resolve, reject) {
      return Promise.resolve(result).then(resolve, reject);
    },
  };
}

test('Phase 12 models enforce strict: throw, recordVersion, and append-only AuditEvent', () => {
  const models = [
    InstitutionOrganization,
    InstitutionMembership,
    EmployerOrganization,
    EmployerMembership,
    EmployerJobPosting,
    EmployerShortlist,
    InterviewSchedule,
    AuditEvent,
  ];

  for (const Model of models) {
    assert.equal(Model.schema.options.strict, 'throw', `${Model.modelName} must enforce strict: throw`);
    assert.equal(Model.schema.options.versionKey, 'recordVersion', `${Model.modelName} must use recordVersion`);
  }

  // AuditEvent must be append-only (createdAt: true, updatedAt: false).
  assert.deepEqual(AuditEvent.schema.options.timestamps, { createdAt: true, updatedAt: false });

  // User.roles must include all 5 enterprise RBAC roles.
  assert.deepEqual(USER_ROLES, [
    'candidate',
    'tpo_admin',
    'employer_recruiter',
    'employer_admin',
    'platform_admin',
  ]);
  assert.ok(User.schema.path('roles'), 'User schema must define roles array');

  // Strict throw rejects unknown fields on instantiation.
  assert.throws(() => {
    // eslint-disable-next-line no-new
    new EmployerOrganization({
      name: 'Acme',
      slug: 'acme',
      unknownInjectedField: 'bad',
    });
  });
});

test('requireRole middleware rejects unauthenticated (401) and privilege-escalating candidates (403)', () => {
  const adminGuard = requireRole('platform_admin');
  const campusGuard = requireRole('tpo_admin', 'platform_admin');
  const employerGuard = requireRole('employer_recruiter', 'employer_admin', 'platform_admin');

  function runMiddleware(mw, req) {
    let statusCode = 200;
    let body = null;
    let nextCalled = false;
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(payload) {
        body = payload;
        return this;
      },
    };
    mw(req, res, () => {
      nextCalled = true;
    });
    return { statusCode, body, nextCalled };
  }

  // Unauthenticated
  const unauth = runMiddleware(adminGuard, { requestId: 'req-1' });
  assert.equal(unauth.statusCode, 401);
  assert.equal(unauth.body.error.code, 'UNAUTHENTICATED');
  assert.equal(unauth.nextCalled, false);

  // Candidate attempting Campus, Employer, Admin
  const candidateReq = {
    requestId: 'req-2',
    talentBridgeUser: { _id: oid(), clerkUserId: 'user_cand', roles: ['candidate'] },
  };
  for (const mw of [campusGuard, employerGuard, adminGuard]) {
    const res = runMiddleware(mw, candidateReq);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.error.code, 'FORBIDDEN_ROLE');
    assert.equal(res.nextCalled, false);
  }

  // TPO Admin allowed on campus, rejected on admin
  const tpoReq = {
    requestId: 'req-3',
    talentBridgeUser: { _id: oid(), clerkUserId: 'user_tpo', roles: ['candidate', 'tpo_admin'] },
  };
  assert.equal(runMiddleware(campusGuard, tpoReq).nextCalled, true);
  assert.equal(runMiddleware(adminGuard, tpoReq).statusCode, 403);

  // Platform Admin allowed everywhere
  const platformReq = {
    requestId: 'req-4',
    talentBridgeUser: { _id: oid(), clerkUserId: 'user_root', roles: ['platform_admin'] },
  };
  assert.equal(runMiddleware(adminGuard, platformReq).nextCalled, true);
  assert.equal(runMiddleware(campusGuard, platformReq).nextCalled, true);
  assert.equal(runMiddleware(employerGuard, platformReq).nextCalled, true);
});

test('Campus overview & CSV enforce DB-layer collegeShare consent boundary and neutralize CSV formula injection', async () => {
  const tpoUser = { _id: oid(), clerkUserId: 'clerk_tpo', roles: ['tpo_admin'] };
  const instId = oid();
  const consentedStudentId = oid();
  const unconsentedStudentId = oid();

  let capturedProfileFilter = null;

  const stubModels = {
    InstitutionMembership: {
      findOne: () => makeQuery({
        _id: oid(),
        institutionId: instId,
        ownerUserId: tpoUser._id,
        clerkUserId: tpoUser.clerkUserId,
        role: 'tpo_admin',
        status: 'active',
      }),
    },
    InstitutionOrganization: {
      findOne: () => makeQuery({
        _id: instId,
        name: 'IIT Test Campus',
        slug: 'iit-test',
        cohortCode: 'IIT-2026',
        city: 'Mumbai',
        status: 'active',
      }),
    },
    CareerProfile: {
      find(filter) {
        capturedProfileFilter = filter;
        // Return BOTH profiles to prove both DB filter AND defensive JS filter exclude unconsented!
        return makeQuery([
          {
            ownerUserId: consentedStudentId,
            preferredName: '=CMD|calc!A0',
            handle: 'consented-dev',
            isPublicProfileEnabled: true,
            cohortInviteCode: 'IIT-2026',
            targetRole: 'Backend Engineer',
            granularConsents: { collegeShare: true },
          },
          {
            ownerUserId: unconsentedStudentId,
            preferredName: 'Hidden Student',
            handle: 'hidden-dev',
            isPublicProfileEnabled: true,
            cohortInviteCode: 'IIT-2026',
            targetRole: 'Backend Engineer',
            granularConsents: { collegeShare: false },
          },
        ]);
      },
    },
    SkillGapSnapshot: {
      find: () => makeQuery([
        {
          ownerUserId: consentedStudentId,
          roleTitle: 'Backend Engineer',
          summary: { readinessScore: 82, verifiedReadinessScore: 76 },
          gaps: [{ skillId: 'redis', skillName: 'Redis Caching' }],
        },
      ]),
    },
    PortfolioReadinessSnapshot: {
      find: () => makeQuery([
        { ownerUserId: consentedStudentId, overallScore: 80, bandLabel: 'Interview Ready' },
      ]),
    },
    EvidenceItem: {
      find: () => makeQuery([
        { ownerUserId: consentedStudentId, status: 'active', verification: { tier: 'externally_validated' } },
        { ownerUserId: consentedStudentId, status: 'active', verification: { tier: 'self_reported' } },
      ]),
    },
  };

  const overview = await getCampusOverview(tpoUser, { models: stubModels });

  // Verify exact DB-layer consent query
  assert.deepEqual(capturedProfileFilter, {
    cohortInviteCode: 'IIT-2026',
    'granularConsents.collegeShare': true,
  });

  assert.equal(overview.metrics.consentedStudentCount, 1);
  assert.equal(overview.students.length, 1);
  assert.equal(overview.students[0].studentId, String(consentedStudentId));
  assert.equal(overview.students[0].verifiedProofCount, 1); // Tier 1 self_reported excluded
  assert.equal(overview.skillGapHeatmap[0].skillId, 'redis');

  // Verify CSV export excludes unconsented student AND neutralizes leading '='
  const csvResult = await exportCampusCohortCsv(tpoUser, { models: stubModels });
  assert.equal(csvResult.rowCount, 1);
  assert.ok(!csvResult.csv.includes('Hidden Student'), 'Unconsented student must never appear in CSV');
  assert.ok(csvResult.csv.includes("'=CMD|calc!A0"), 'Formula injection prefix must be neutralized');
});

test('Employer candidate discovery enforces DB-layer employerShare + public profile and exposes Tier 3/4 proof ONLY', async () => {
  const recruiterUser = { _id: oid(), clerkUserId: 'clerk_rec', roles: ['employer_recruiter'] };
  const empId = oid();
  const visibleId = oid();
  const noConsentId = oid();
  const privateProfileId = oid();

  let capturedProfileFilter = null;

  const stubModels = {
    EmployerMembership: {
      findOne: () => makeQuery({
        _id: oid(),
        employerId: empId,
        ownerUserId: recruiterUser._id,
        clerkUserId: recruiterUser.clerkUserId,
        role: 'employer_recruiter',
        status: 'active',
      }),
    },
    EmployerOrganization: {
      findOne: () => makeQuery({
        _id: empId,
        name: 'Verified Corp',
        slug: 'verified-corp',
        verificationStatus: 'verified',
      }),
    },
    CareerProfile: {
      find(filter) {
        capturedProfileFilter = filter;
        return makeQuery([
          {
            ownerUserId: visibleId,
            preferredName: 'Aarav',
            handle: 'aarav-dev',
            isPublicProfileEnabled: true,
            granularConsents: { employerShare: true },
            targetRole: 'Full Stack Developer',
          },
          {
            ownerUserId: noConsentId,
            preferredName: 'Priya Private',
            handle: 'priya-dev',
            isPublicProfileEnabled: true,
            granularConsents: { employerShare: false },
          },
          {
            ownerUserId: privateProfileId,
            preferredName: 'Rohan Hidden',
            handle: 'rohan-dev',
            isPublicProfileEnabled: false,
            granularConsents: { employerShare: true },
          },
        ]);
      },
    },
    PortfolioReadinessSnapshot: {
      find: () => makeQuery([
        { ownerUserId: visibleId, overallScore: 88, bandLabel: 'Strong Verified Portfolio' },
      ]),
    },
    SkillGapSnapshot: {
      find: () => makeQuery([
        {
          ownerUserId: visibleId,
          roleTitle: 'Full Stack Developer',
          gaps: [{ skillId: 'k8s', skillName: 'Kubernetes' }], // MUST NEVER LEAK!
          evidencedSkills: [
            { skillId: 'react', skillName: 'React', verificationTier: 'externally_validated' },
            { skillId: 'node', skillName: 'Node.js', verificationTier: 'system_verified' },
            { skillId: 'rust', skillName: 'Rust', verificationTier: 'self_reported' },
          ],
        },
      ]),
    },
    EvidenceItem: {
      find: () => makeQuery([
        {
          _id: oid(),
          ownerUserId: visibleId,
          title: 'Distributed Task Queue',
          evidenceType: 'project',
          status: 'active',
          verification: { tier: 'externally_validated', score: 94 },
        },
        {
          _id: oid(),
          ownerUserId: visibleId,
          title: 'Unverified Draft Note',
          evidenceType: 'project',
          status: 'active',
          verification: { tier: 'self_reported', score: 30 },
        },
      ]),
    },
  };

  const result = await discoverVerifiedCandidates(recruiterUser, {}, { models: stubModels });

  assert.deepEqual(capturedProfileFilter, {
    isPublicProfileEnabled: true,
    'granularConsents.employerShare': true,
  });

  assert.equal(result.totalCount, 1);
  assert.equal(result.items[0].handle, 'aarav-dev');
  assert.equal(result.items[0].verifiedProofCount, 1);
  assert.equal(result.items[0].verifiedSkills.length, 2); // Only Tier 3 + Tier 4
  const serialized = JSON.stringify(result);
  assert.ok(!serialized.includes('Priya Private'));
  assert.ok(!serialized.includes('Rohan Hidden'));
  assert.ok(!serialized.includes('Kubernetes'), 'Skill gaps must never leak to employer discovery');
  assert.ok(!serialized.includes('Unverified Draft Note'), 'Tier 1 evidence must never leak');
});

test('Unverified employer is blocked (403 EMPLOYER_VERIFICATION_REQUIRED) from posting, shortlisting, and scheduling', async () => {
  const recruiterUser = { _id: oid(), clerkUserId: 'clerk_pending_emp', roles: ['employer_admin'] };
  const empId = oid();

  const pendingStubs = {
    EmployerMembership: {
      findOne: () => makeQuery({
        _id: oid(),
        employerId: empId,
        ownerUserId: recruiterUser._id,
        clerkUserId: recruiterUser.clerkUserId,
        role: 'employer_admin',
        status: 'active',
      }),
    },
    EmployerOrganization: {
      findOne: () => makeQuery({
        _id: empId,
        name: 'Pending Startup',
        slug: 'pending-startup',
        verificationStatus: 'pending',
      }),
    },
  };

  await assert.rejects(
    () => createEmployerJobPosting(recruiterUser, { title: 'Backend Dev', description: 'Build APIs and services' }, { models: pendingStubs }),
    (err) => err.statusCode === 403 && err.code === 'EMPLOYER_VERIFICATION_REQUIRED',
  );

  await assert.rejects(
    () => createShortlistEntry(recruiterUser, { candidateHandle: 'aarav-dev' }, { models: pendingStubs }),
    (err) => err.statusCode === 403 && err.code === 'EMPLOYER_VERIFICATION_REQUIRED',
  );

  await assert.rejects(
    () => createInterviewSchedule(recruiterUser, { candidateHandle: 'aarav-dev', title: 'Tech Screen', scheduledFor: new Date() }, { models: pendingStubs }),
    (err) => err.statusCode === 403 && err.code === 'EMPLOYER_VERIFICATION_REQUIRED',
  );
});

test('Verified jobs feed only surfaces published jobs of verified employers & enforces 2-org isolation', async () => {
  const verifiedEmpId = oid();
  const pendingEmpId = oid();
  const orgBId = oid();
  const recruiterB = { _id: oid(), clerkUserId: 'clerk_org_b', roles: ['employer_admin'] };

  const jobsResult = await listVerifiedJobs({}, {
    models: {
      EmployerOrganization: {
        find: () => makeQuery([
          { _id: verifiedEmpId, name: 'Verified Inc', verificationStatus: 'verified' },
          { _id: pendingEmpId, name: 'Unverified LLC', verificationStatus: 'pending' },
        ]),
      },
      EmployerJobPosting: {
        find: () => makeQuery([
          { _id: oid(), employerId: verifiedEmpId, title: 'Live Verified Role', approvalStatus: 'published', workMode: 'remote', employmentType: 'full_time' },
          { _id: oid(), employerId: verifiedEmpId, title: 'Still Pending Role', approvalStatus: 'pending_review', workMode: 'remote', employmentType: 'full_time' },
          { _id: oid(), employerId: pendingEmpId, title: 'Leaked Unverified Org Role', approvalStatus: 'published', workMode: 'remote', employmentType: 'full_time' },
        ]),
      },
    },
  });

  assert.equal(jobsResult.totalCount, 1);
  assert.equal(jobsResult.items[0].title, 'Live Verified Role');

  // 2-org isolation: Org B cannot modify Org A's shortlist or interview schedule (returns 404).
  const orgBStubs = {
    EmployerMembership: {
      findOne: () => makeQuery({ _id: oid(), employerId: orgBId, ownerUserId: recruiterB._id, clerkUserId: recruiterB.clerkUserId, role: 'employer_admin', status: 'active' }),
    },
    EmployerOrganization: {
      findOne: () => makeQuery({ _id: orgBId, name: 'Org B', slug: 'org-b', verificationStatus: 'verified' }),
    },
    EmployerShortlist: {
      findOneAndUpdate: async (filter) => {
        assert.equal(String(filter.employerId), String(orgBId));
        return null; // Not owned by Org B
      },
    },
    InterviewSchedule: {
      findOneAndUpdate: async (filter) => {
        assert.equal(String(filter.employerId), String(orgBId));
        return null; // Not owned by Org B
      },
    },
  };

  await assert.rejects(
    () => updateShortlistEntry(recruiterB, String(oid()), { stage: 'offer' }, { models: orgBStubs }),
    (err) => err.statusCode === 404 && err.code === 'SHORTLIST_NOT_FOUND',
  );
  await assert.rejects(
    () => updateInterviewSchedule(recruiterB, String(oid()), { status: 'confirmed' }, { models: orgBStubs }),
    (err) => err.statusCode === 404 && err.code === 'SCHEDULE_NOT_FOUND',
  );
});

test('Admin mutations append immutable PII-free AuditEvents and block publishing jobs for unverified employers', async () => {
  const adminUser = { _id: oid(), clerkUserId: 'clerk_admin', roles: ['platform_admin'] };
  const targetUserId = oid();
  const empId = oid();
  const jobId = oid();
  const auditEvents = [];

  const auditModelStub = {
    create: async (doc) => {
      auditEvents.push(doc);
      return { _id: oid(), ...doc, createdAt: new Date() };
    },
  };

  // PII scrubber verification
  const scrubbed = sanitizeAuditMetadata({
    email: 'secret@example.com',
    phone: '+919999999999',
    previousStatus: 'pending',
    nextStatus: 'verified',
  });
  assert.deepEqual(scrubbed, { previousStatus: 'pending', nextStatus: 'verified' });

  // 1. Create Institution
  await createInstitutionOrg(
    adminUser,
    { name: 'NIT Test', slug: 'nit-test', cohortCode: 'NIT-2026', city: 'Surathkal' },
    {
      models: {
        InstitutionOrganization: { create: async (doc) => ({ _id: oid(), ...doc }) },
        AuditEvent: auditModelStub,
      },
    },
  );

  // 2. Create Employer
  await createEmployerOrg(
    adminUser,
    { name: 'Acme Labs', slug: 'acme-labs', industry: 'SaaS' },
    {
      models: {
        EmployerOrganization: { create: async (doc) => ({ _id: empId, ...doc }) },
        AuditEvent: auditModelStub,
      },
    },
  );

  // 3. Job moderation MUST block publishing when parent employer is still pending
  await assert.rejects(
    () => moderateJobPosting(
      adminUser,
      String(jobId),
      { approvalStatus: 'published', moderationNotes: '' },
      {
        models: {
          EmployerJobPosting: {
            findOne: () => makeQuery({ _id: jobId, employerId: empId, approvalStatus: 'pending_review' }),
          },
          EmployerOrganization: {
            findOne: () => makeQuery({ _id: empId, name: 'Acme Labs', verificationStatus: 'pending' }),
          },
          AuditEvent: auditModelStub,
        },
      },
    ),
    (err) => err.statusCode === 400 && err.code === 'EMPLOYER_NOT_VERIFIED',
  );

  // 4. Verify Employer -> logs AuditEvent
  await updateEmployerVerification(
    adminUser,
    String(empId),
    { verificationStatus: 'verified', verificationNotes: 'Domain & CIN checked' },
    {
      models: {
        EmployerOrganization: {
          findOne: () => makeQuery({ _id: empId, name: 'Acme Labs', slug: 'acme-labs', verificationStatus: 'pending' }),
          findOneAndUpdate: async (_f, u) => ({ _id: empId, name: 'Acme Labs', slug: 'acme-labs', ...u.$set }),
        },
        AuditEvent: auditModelStub,
      },
    },
  );

  // 5. Publish job once verified -> logs AuditEvent
  await moderateJobPosting(
    adminUser,
    String(jobId),
    { approvalStatus: 'published', moderationNotes: 'Approved' },
    {
      models: {
        EmployerJobPosting: {
          findOne: () => makeQuery({ _id: jobId, employerId: empId, approvalStatus: 'pending_review', title: 'SDE 1' }),
          findOneAndUpdate: async (_f, u) => ({ _id: jobId, employerId: empId, title: 'SDE 1', ...u.$set }),
        },
        EmployerOrganization: {
          findOne: () => makeQuery({ _id: empId, name: 'Acme Labs', verificationStatus: 'verified' }),
        },
        AuditEvent: auditModelStub,
      },
    },
  );

  // 6. Update user roles -> logs AuditEvent
  await updateUserRoles(
    adminUser,
    String(targetUserId),
    { roles: ['candidate', 'tpo_admin'] },
    {
      models: {
        User: {
          findOne: () => makeQuery({ _id: targetUserId, accountStatus: 'active', roles: ['candidate'] }),
          findOneAndUpdate: async (_f, u) => ({ _id: targetUserId, accountStatus: 'active', roles: u.$set.roles }),
        },
        AuditEvent: auditModelStub,
      },
    },
  );

  const actions = auditEvents.map((e) => e.action);
  assert.deepEqual(actions, [
    'institution_created',
    'employer_created',
    'employer_verification_updated',
    'job_posting_moderated',
    'user_roles_updated',
  ]);
});
