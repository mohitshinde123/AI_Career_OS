/**
 * Pure, deterministic helpers for Role Marketplace -> Career Selection handoff,
 * single-industry auto-selection, and Onboarding published-role matching.
 */

export function resolveIndustryForRole(role, preferredIndustryId = '') {
  const industries = Array.isArray(role?.industries) ? role.industries : [];
  if (!industries.length) return '';

  const normalizedPref = String(preferredIndustryId || '').trim().toLowerCase();
  if (normalizedPref) {
    const matched = industries.find((item) => item.industryId === normalizedPref);
    if (matched) return matched.industryId;
  }

  // Eliminate an unnecessary manual dropdown click when a role belongs to exactly one industry.
  if (industries.length === 1) {
    return industries[0].industryId;
  }

  return '';
}

export function resolveInitialCareerSelection({
  availableRoles = [],
  activeGoal = null,
  requestedRoleId = '',
  requestedIndustryId = '',
} = {}) {
  const roles = Array.isArray(availableRoles) ? availableRoles : [];
  const normalizedRequestedRole = String(requestedRoleId || '').trim().toLowerCase();
  const normalizedRequestedIndustry = String(requestedIndustryId || '').trim().toLowerCase();

  // 1. Validated URL handoff from Role Marketplace (only if it matches a published catalog role)
  if (normalizedRequestedRole) {
    const handoffRole = roles.find((role) => role.roleId === normalizedRequestedRole);
    if (handoffRole) {
      return {
        roleId: handoffRole.roleId,
        industryId: resolveIndustryForRole(handoffRole, normalizedRequestedIndustry || activeGoal?.industryId),
        source: 'marketplace_handoff',
      };
    }
  }

  // 2. Existing active canonical CareerGoal
  if (activeGoal?.roleId) {
    const goalRole = roles.find((role) => role.roleId === activeGoal.roleId);
    if (goalRole) {
      return {
        roleId: goalRole.roleId,
        industryId: resolveIndustryForRole(goalRole, activeGoal.industryId),
        source: 'active_goal',
      };
    }
  }

  // 3. No active goal and no URL handoff: leave unselected unless user chooses
  return {
    roleId: '',
    industryId: '',
    source: 'none',
  };
}

export function matchPublishedRoleByTitleOrId(availableRoles = [], { selectedRoleId = '', targetRole = '' } = {}) {
  const roles = Array.isArray(availableRoles) ? availableRoles : [];
  if (!roles.length) return null;

  const normalizedId = String(selectedRoleId || '').trim().toLowerCase();
  if (normalizedId) {
    const byId = roles.find((role) => role.roleId === normalizedId);
    if (byId) return byId;
  }

  const normalizedTitle = String(targetRole || '').trim().toLowerCase();
  if (normalizedTitle) {
    const byTitle = roles.find((role) => role.title.trim().toLowerCase() === normalizedTitle);
    if (byTitle) return byTitle;
  }

  return null;
}
