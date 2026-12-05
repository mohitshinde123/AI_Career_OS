/**
 * Phase 12 Expansion — Strict Server-Side RBAC & Multi-Tenant Org Membership Middleware.
 *
 * Security invariants:
 * - Never trusts client-supplied role headers or frontend checks.
 * - Enforces User.roles from MongoDB on every `/campus/*`, `/employer/*`, and `/admin/*` route.
 * - Enforces active org membership & EmployerOrganization.verificationStatus === 'verified' gates.
 */

import { InstitutionMembership } from '../models/InstitutionMembership.js';
import { InstitutionOrganization } from '../models/InstitutionOrganization.js';
import { EmployerMembership } from '../models/EmployerMembership.js';
import { EmployerOrganization } from '../models/EmployerOrganization.js';

export class AuthorizationError extends Error {
  constructor(message, statusCode = 403, code = 'FORBIDDEN_ROLE') {
    super(message);
    this.name = 'AuthorizationError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function normalizeUserRoles(user) {
  const raw = Array.isArray(user?.roles) && user.roles.length > 0 ? user.roles : ['candidate'];
  return [...new Set(raw.map((role) => String(role).trim()).filter(Boolean))];
}

export function userHasAnyRole(user, allowedRoles = []) {
  const roles = normalizeUserRoles(user);
  return allowedRoles.some((allowed) => roles.includes(allowed));
}

export function requireRole(...allowedRoles) {
  const allowedList = allowedRoles.flat().filter(Boolean);
  return function requireRoleMiddleware(req, res, next) {
    const user = req.talentBridgeUser;
    if (!user?._id || !user?.clerkUserId) {
      return res.status(401).json({
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Sign in to continue.',
          requestId: req.requestId,
        },
      });
    }

    if (!userHasAnyRole(user, allowedList)) {
      return res.status(403).json({
        error: {
          code: 'FORBIDDEN_ROLE',
          message: 'Your account does not have permission to access this workspace.',
          requestId: req.requestId,
        },
      });
    }

    return next();
  };
}

function runQuery(query) {
  if (!query) return Promise.resolve(null);
  return typeof query.lean === 'function' ? query.lean() : Promise.resolve(query);
}

/**
 * Resolves the authenticated TPO admin's active InstitutionOrganization membership.
 */
export async function resolveActiveInstitutionContext(
  user,
  { models: overrides = {} } = {},
) {
  if (!user?._id || !user?.clerkUserId) {
    throw new AuthorizationError('Sign in to continue.', 401, 'UNAUTHENTICATED');
  }
  if (!userHasAnyRole(user, ['tpo_admin', 'platform_admin'])) {
    throw new AuthorizationError('Institution TPO permissions are required.', 403, 'FORBIDDEN_ROLE');
  }

  const MembershipModel = overrides.InstitutionMembership || InstitutionMembership;
  const OrgModel = overrides.InstitutionOrganization || InstitutionOrganization;

  const membership = await runQuery(
    MembershipModel.findOne({
      ownerUserId: user._id,
      clerkUserId: user.clerkUserId,
      status: 'active',
    }),
  );

  if (!membership) {
    throw new AuthorizationError(
      'No active institution membership is linked to this account.',
      403,
      'INSTITUTION_ACCESS_REQUIRED',
    );
  }

  const organization = await runQuery(
    OrgModel.findOne({ _id: membership.institutionId }),
  );

  if (!organization || organization.status !== 'active') {
    throw new AuthorizationError(
      'This institution workspace is currently inactive or suspended.',
      403,
      'INSTITUTION_INACTIVE',
    );
  }

  return { membership, organization };
}

/**
 * Resolves the authenticated employer user's active EmployerOrganization membership,
 * optionally enforcing `verificationStatus === 'verified'` (`403 EMPLOYER_VERIFICATION_REQUIRED`).
 */
export async function resolveActiveEmployerContext(
  user,
  { requireVerified = false, models: overrides = {} } = {},
) {
  if (!user?._id || !user?.clerkUserId) {
    throw new AuthorizationError('Sign in to continue.', 401, 'UNAUTHENTICATED');
  }
  if (!userHasAnyRole(user, ['employer_recruiter', 'employer_admin', 'platform_admin'])) {
    throw new AuthorizationError('Employer portal permissions are required.', 403, 'FORBIDDEN_ROLE');
  }

  const MembershipModel = overrides.EmployerMembership || EmployerMembership;
  const OrgModel = overrides.EmployerOrganization || EmployerOrganization;

  const membership = await runQuery(
    MembershipModel.findOne({
      ownerUserId: user._id,
      clerkUserId: user.clerkUserId,
      status: 'active',
    }),
  );

  if (!membership) {
    throw new AuthorizationError(
      'No active employer organization membership is linked to this account.',
      403,
      'EMPLOYER_ACCESS_REQUIRED',
    );
  }

  const organization = await runQuery(
    OrgModel.findOne({ _id: membership.employerId }),
  );

  if (!organization) {
    throw new AuthorizationError(
      'Employer organization was not found.',
      403,
      'EMPLOYER_ACCESS_REQUIRED',
    );
  }

  if (requireVerified && organization.verificationStatus !== 'verified') {
    throw new AuthorizationError(
      'Your employer organization must be verified by a TalentBridge platform administrator before posting jobs, shortlisting candidates, or scheduling interviews.',
      403,
      'EMPLOYER_VERIFICATION_REQUIRED',
    );
  }

  return { membership, organization };
}
