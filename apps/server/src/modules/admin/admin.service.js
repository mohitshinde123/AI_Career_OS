/**
 * Phase 12 Expansion — Platform Admin Governance & Immutable Audit Trail Service.
 *
 * Security invariants:
 * - Every mutation (employer verification, job moderation, role update, org provisioning)
 *   appends an immutable `AuditEvent` record.
 * - Publishing a job requires the parent `EmployerOrganization.verificationStatus === 'verified'`.
 * - Zero update or delete functions exist for `AuditEvent` (strictly read-only query).
 */

import { User } from '../../models/User.js';
import { InstitutionOrganization } from '../../models/InstitutionOrganization.js';
import { InstitutionMembership } from '../../models/InstitutionMembership.js';
import { EmployerOrganization } from '../../models/EmployerOrganization.js';
import { EmployerMembership } from '../../models/EmployerMembership.js';
import { EmployerJobPosting } from '../../models/EmployerJobPosting.js';
import { normalizeUserRoles } from '../../middleware/require-role.js';
import { listAuditEvents, recordAuditEvent } from '../audit/audit.service.js';
import { toPublicJobPosting } from '../employer/employer.service.js';

export class AdminError extends Error {
  constructor(message, statusCode = 400, code = 'ADMIN_INVALID') {
    super(message);
    this.name = 'AdminError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function runQuery(query) {
  if (!query) return Promise.resolve([]);
  return typeof query.lean === 'function' ? query.lean() : Promise.resolve(query);
}

function toPublicEmployerOrg(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    name: doc.name,
    slug: doc.slug,
    websiteUrl: doc.websiteUrl || '',
    industry: doc.industry || '',
    companySize: doc.companySize || '',
    verificationStatus: doc.verificationStatus || 'pending',
    verificationNotes: doc.verificationNotes || '',
    verifiedAt: doc.verifiedAt || null,
    createdAt: doc.createdAt || null,
    updatedAt: doc.updatedAt || null,
  };
}

function toPublicInstitutionOrg(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    name: doc.name,
    slug: doc.slug,
    cohortCode: doc.cohortCode,
    domain: doc.domain || '',
    city: doc.city || '',
    status: doc.status || 'active',
    createdAt: doc.createdAt || null,
    updatedAt: doc.updatedAt || null,
  };
}

function toPublicAdminUser(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    accountStatus: doc.accountStatus || 'active',
    roles: normalizeUserRoles(doc),
    createdAt: doc.createdAt || null,
    updatedAt: doc.updatedAt || null,
  };
}

export async function getAdminOverview({ models: overrides = {} } = {}) {
  const EmployerModel = overrides.EmployerOrganization || EmployerOrganization;
  const InstitutionModel = overrides.InstitutionOrganization || InstitutionOrganization;
  const JobModel = overrides.EmployerJobPosting || EmployerJobPosting;
  const UserModel = overrides.User || User;

  const [employers, institutions, jobs, users] = await Promise.all([
    runQuery(EmployerModel.find({}).sort?.({ updatedAt: -1 }) || EmployerModel.find({})),
    runQuery(InstitutionModel.find({}).sort?.({ updatedAt: -1 }) || InstitutionModel.find({})),
    runQuery(JobModel.find({}).sort?.({ updatedAt: -1 }) || JobModel.find({})),
    runQuery(UserModel.find({}).sort?.({ createdAt: -1 }).limit?.(100) || UserModel.find({})),
  ]);

  const employerList = Array.isArray(employers) ? employers : [];
  const institutionList = Array.isArray(institutions) ? institutions : [];
  const jobList = Array.isArray(jobs) ? jobs : [];
  const userList = Array.isArray(users) ? users : [];

  const employerMap = new Map(employerList.map((e) => [String(e._id), e]));

  return {
    metrics: {
      totalEmployers: employerList.length,
      pendingEmployers: employerList.filter((e) => e.verificationStatus === 'pending').length,
      verifiedEmployers: employerList.filter((e) => e.verificationStatus === 'verified').length,
      totalInstitutions: institutionList.length,
      pendingJobs: jobList.filter((j) => j.approvalStatus === 'pending_review').length,
      publishedJobs: jobList.filter((j) => j.approvalStatus === 'published').length,
      totalUsers: userList.length,
    },
    employers: employerList.map(toPublicEmployerOrg),
    institutions: institutionList.map(toPublicInstitutionOrg),
    jobs: jobList.map((job) => toPublicJobPosting(job, employerMap.get(String(job.employerId)))),
    users: userList.map(toPublicAdminUser),
  };
}

export async function createInstitutionOrg(actorUser, input, { models: overrides = {} } = {}) {
  const InstitutionModel = overrides.InstitutionOrganization || InstitutionOrganization;
  const MembershipModel = overrides.InstitutionMembership || InstitutionMembership;
  const UserModel = overrides.User || User;

  let org;
  try {
    org = await InstitutionModel.create({
      name: input.name,
      slug: input.slug,
      cohortCode: input.cohortCode,
      domain: input.domain || '',
      city: input.city || '',
      status: 'active',
      createdByUserId: actorUser._id,
    });
  } catch (error) {
    if (error?.code === 11000) {
      throw new AdminError('An institution with that slug or cohort code already exists.', 409, 'INSTITUTION_DUPLICATE');
    }
    throw error;
  }

  if (input.adminUserId) {
    const targetUser = await runQuery(UserModel.findOne({ _id: input.adminUserId }));
    if (targetUser) {
      await MembershipModel.create({
        institutionId: org._id,
        ownerUserId: targetUser._id,
        clerkUserId: targetUser.clerkUserId,
        role: 'tpo_admin',
        status: 'active',
      });
      const nextRoles = [...new Set([...normalizeUserRoles(targetUser), 'tpo_admin'])];
      await UserModel.findOneAndUpdate(
        { _id: targetUser._id },
        { $set: { roles: nextRoles } },
        { returnDocument: 'after', runValidators: true },
      );
    }
  }

  await recordAuditEvent(
    {
      actorUserId: actorUser._id,
      actorRoles: normalizeUserRoles(actorUser),
      action: 'institution_created',
      targetType: 'institution_org',
      targetId: String(org._id),
      outcome: 'success',
      metadata: { slug: org.slug, cohortCode: org.cohortCode },
    },
    { models: overrides },
  );

  return { item: toPublicInstitutionOrg(org) };
}

export async function createEmployerOrg(actorUser, input, { models: overrides = {} } = {}) {
  const EmployerModel = overrides.EmployerOrganization || EmployerOrganization;
  const MembershipModel = overrides.EmployerMembership || EmployerMembership;
  const UserModel = overrides.User || User;

  let org;
  try {
    org = await EmployerModel.create({
      name: input.name,
      slug: input.slug,
      websiteUrl: input.websiteUrl || '',
      industry: input.industry || '',
      companySize: input.companySize || '',
      verificationStatus: 'pending',
      createdByUserId: actorUser._id,
    });
  } catch (error) {
    if (error?.code === 11000) {
      throw new AdminError('An employer organization with that slug already exists.', 409, 'EMPLOYER_DUPLICATE');
    }
    throw error;
  }

  if (input.adminUserId) {
    const targetUser = await runQuery(UserModel.findOne({ _id: input.adminUserId }));
    if (targetUser) {
      await MembershipModel.create({
        employerId: org._id,
        ownerUserId: targetUser._id,
        clerkUserId: targetUser.clerkUserId,
        role: 'employer_admin',
        status: 'active',
      });
      const nextRoles = [...new Set([...normalizeUserRoles(targetUser), 'employer_admin'])];
      await UserModel.findOneAndUpdate(
        { _id: targetUser._id },
        { $set: { roles: nextRoles } },
        { returnDocument: 'after', runValidators: true },
      );
    }
  }

  await recordAuditEvent(
    {
      actorUserId: actorUser._id,
      actorRoles: normalizeUserRoles(actorUser),
      action: 'employer_created',
      targetType: 'employer_org',
      targetId: String(org._id),
      outcome: 'success',
      metadata: { slug: org.slug, verificationStatus: org.verificationStatus },
    },
    { models: overrides },
  );

  return { item: toPublicEmployerOrg(org) };
}

export async function updateEmployerVerification(
  actorUser,
  employerId,
  input,
  { models: overrides = {} } = {},
) {
  const EmployerModel = overrides.EmployerOrganization || EmployerOrganization;
  const existing = await runQuery(EmployerModel.findOne({ _id: employerId }));
  if (!existing) {
    throw new AdminError('Employer organization was not found.', 404, 'EMPLOYER_NOT_FOUND');
  }

  const now = new Date();
  const updated = await EmployerModel.findOneAndUpdate(
    { _id: employerId },
    {
      $set: {
        verificationStatus: input.verificationStatus,
        verificationNotes: input.verificationNotes || '',
        verifiedByUserId: actorUser._id,
        verifiedAt: input.verificationStatus === 'verified' ? now : existing.verifiedAt || null,
      },
    },
    { returnDocument: 'after', runValidators: true },
  );

  await recordAuditEvent(
    {
      actorUserId: actorUser._id,
      actorRoles: normalizeUserRoles(actorUser),
      action: 'employer_verification_updated',
      targetType: 'employer_org',
      targetId: String(employerId),
      outcome: 'success',
      metadata: {
        previousStatus: existing.verificationStatus,
        nextStatus: input.verificationStatus,
        hasNotes: Boolean(input.verificationNotes),
      },
    },
    { models: overrides },
  );

  return { item: toPublicEmployerOrg(updated) };
}

export async function moderateJobPosting(
  actorUser,
  jobId,
  input,
  { models: overrides = {} } = {},
) {
  const JobModel = overrides.EmployerJobPosting || EmployerJobPosting;
  const EmployerModel = overrides.EmployerOrganization || EmployerOrganization;

  const existing = await runQuery(JobModel.findOne({ _id: jobId }));
  if (!existing) {
    throw new AdminError('Job posting was not found.', 404, 'JOB_NOT_FOUND');
  }

  const employer = await runQuery(EmployerModel.findOne({ _id: existing.employerId }));
  if (input.approvalStatus === 'published' && employer?.verificationStatus !== 'verified') {
    throw new AdminError(
      'Cannot publish a job posting until the parent employer organization is verified.',
      400,
      'EMPLOYER_NOT_VERIFIED',
    );
  }

  const now = new Date();
  const updated = await JobModel.findOneAndUpdate(
    { _id: jobId },
    {
      $set: {
        approvalStatus: input.approvalStatus,
        moderationNotes: input.moderationNotes || '',
        reviewedByUserId: actorUser._id,
        reviewedAt: now,
        publishedAt: input.approvalStatus === 'published' ? now : existing.publishedAt || null,
      },
    },
    { returnDocument: 'after', runValidators: true },
  );

  await recordAuditEvent(
    {
      actorUserId: actorUser._id,
      actorRoles: normalizeUserRoles(actorUser),
      action: 'job_posting_moderated',
      targetType: 'job_posting',
      targetId: String(jobId),
      outcome: 'success',
      metadata: {
        employerId: String(existing.employerId),
        previousStatus: existing.approvalStatus,
        nextStatus: input.approvalStatus,
      },
    },
    { models: overrides },
  );

  return { item: toPublicJobPosting(updated, employer) };
}

export async function updateUserRoles(
  actorUser,
  targetUserId,
  input,
  { models: overrides = {} } = {},
) {
  const UserModel = overrides.User || User;
  const existing = await runQuery(UserModel.findOne({ _id: targetUserId }));
  if (!existing) {
    throw new AdminError('User account was not found.', 404, 'USER_NOT_FOUND');
  }

  const previousRoles = normalizeUserRoles(existing);
  const updated = await UserModel.findOneAndUpdate(
    { _id: targetUserId },
    { $set: { roles: input.roles } },
    { returnDocument: 'after', runValidators: true },
  );

  await recordAuditEvent(
    {
      actorUserId: actorUser._id,
      actorRoles: normalizeUserRoles(actorUser),
      action: 'user_roles_updated',
      targetType: 'user',
      targetId: String(targetUserId),
      outcome: 'success',
      metadata: {
        previousRoles,
        nextRoles: input.roles,
      },
    },
    { models: overrides },
  );

  return { item: toPublicAdminUser(updated) };
}

export async function getAdminAuditLogs(query, { models: overrides = {} } = {}) {
  return listAuditEvents(query, { models: overrides });
}
