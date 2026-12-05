/**
 * Phase 12 Expansion — Pure DOM-free Client Helpers (Node --test compatible).
 *
 * Centralizes cohort invite code sanitization/validation, role-gated workspace
 * switcher derivation, and status badge metadata for Campus, Employer, Verified Jobs,
 * and Platform Admin surfaces.
 */

export const COHORT_CODE_REGEX = /^[A-Z0-9][A-Z0-9-]{2,22}[A-Z0-9]$/;

export const ALL_USER_ROLES = [
  'candidate',
  'tpo_admin',
  'employer_recruiter',
  'employer_admin',
  'platform_admin',
];

export const ROLE_LABELS = {
  candidate: 'Candidate',
  tpo_admin: 'Institution TPO',
  employer_recruiter: 'Employer Recruiter',
  employer_admin: 'Employer Admin',
  platform_admin: 'Platform Admin',
};

export const EMPLOYER_VERIFICATION_META = {
  pending: {
    label: 'Pending Verification',
    tone: 'bg-[var(--warning)]/10 text-[var(--warning)] border-[var(--warning)]/35',
  },
  verified: {
    label: 'Verified Employer',
    tone: 'bg-[var(--success)]/10 text-[var(--success)] border-[var(--success)]/35',
  },
  rejected: {
    label: 'Verification Rejected',
    tone: 'bg-[var(--danger)]/10 text-[var(--danger)] border-[var(--danger)]/35',
  },
  suspended: {
    label: 'Suspended',
    tone: 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-color)]',
  },
};

export const JOB_APPROVAL_META = {
  pending_review: {
    label: 'Pending Admin Review',
    tone: 'bg-[var(--warning)]/10 text-[var(--warning)] border-[var(--warning)]/35',
  },
  published: {
    label: 'Published',
    tone: 'bg-[var(--success)]/10 text-[var(--success)] border-[var(--success)]/35',
  },
  rejected: {
    label: 'Rejected',
    tone: 'bg-[var(--danger)]/10 text-[var(--danger)] border-[var(--danger)]/35',
  },
  closed: {
    label: 'Closed',
    tone: 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-color)]',
  },
};

export const SHORTLIST_STAGE_META = {
  shortlisted: {
    label: 'Shortlisted',
    tone: 'bg-[var(--bg-active-nav)] text-[var(--color-primary)] border-[var(--color-soft-green)]',
  },
  screening: {
    label: 'Screening',
    tone: 'bg-[var(--info)]/10 text-[var(--info)] border-[var(--info)]/35',
  },
  interview_scheduled: {
    label: 'Interview Scheduled',
    tone: 'bg-[var(--bg-active-nav)] text-[var(--color-primary)] border-[var(--color-soft-green)]',
  },
  offer: {
    label: 'Offer Extended',
    tone: 'bg-[var(--success)]/10 text-[var(--success)] border-[var(--success)]/35',
  },
  archived: {
    label: 'Archived',
    tone: 'bg-[var(--bg-elevated)] text-[var(--text-muted)] border-[var(--border-color)]',
  },
};

export const INTERVIEW_SCHEDULE_META = {
  proposed: {
    label: 'Proposed',
    tone: 'bg-[var(--warning)]/10 text-[var(--warning)] border-[var(--warning)]/35',
  },
  confirmed: {
    label: 'Confirmed',
    tone: 'bg-[var(--bg-active-nav)] text-[var(--color-primary)] border-[var(--color-soft-green)]',
  },
  completed: {
    label: 'Completed',
    tone: 'bg-[var(--success)]/10 text-[var(--success)] border-[var(--success)]/35',
  },
  cancelled: {
    label: 'Cancelled',
    tone: 'bg-[var(--danger)]/10 text-[var(--danger)] border-[var(--danger)]/35',
  },
};

export const AUDIT_ACTION_LABELS = {
  institution_created: 'Institution Created',
  employer_created: 'Employer Created',
  employer_verification_updated: 'Employer Verification Updated',
  job_posting_moderated: 'Job Posting Moderated',
  user_roles_updated: 'User Roles Updated',
  dpdp_account_purged: 'DPDP Account Purged',
};

export const WORK_MODE_LABELS = {
  remote: 'Remote',
  hybrid: 'Hybrid',
  onsite: 'On-site',
};

export const EMPLOYMENT_TYPE_LABELS = {
  full_time: 'Full-time',
  internship: 'Internship',
  contract: 'Contract',
};

export function sanitizeCohortInviteCode(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 24);
}

export function validateCohortInviteCode(raw) {
  const cleaned = sanitizeCohortInviteCode(raw);
  if (!cleaned) {
    return { valid: true, value: '', message: '' };
  }
  if (!COHORT_CODE_REGEX.test(cleaned)) {
    return {
      valid: false,
      value: cleaned,
      message: 'Cohort invite codes must be 4–24 uppercase letters, numbers, or hyphens (e.g., IITB-2026).',
    };
  }
  return { valid: true, value: cleaned, message: '' };
}

export function normalizeClientRoles(roles) {
  if (!Array.isArray(roles) || roles.length === 0) return ['candidate'];
  return [...new Set(roles.map((r) => String(r).trim()).filter(Boolean))];
}

export function hasRequiredRole(roles, allowedRoles = []) {
  const normalized = normalizeClientRoles(roles);
  return allowedRoles.some((role) => normalized.includes(role));
}

/**
 * Returns role-gated enterprise portal workspaces to display in the sidebar
 * Workspace Switcher and Command Palette (`⌘K`).
 */
export function getAvailableWorkspaces(roles) {
  const normalized = normalizeClientRoles(roles);
  const portals = [];

  if (normalized.includes('tpo_admin') || normalized.includes('platform_admin')) {
    portals.push({
      to: '/campus',
      label: 'Campus TPO',
      description: 'Consented cohort readiness & skill gaps',
      icon: 'campus',
      keywords: 'campus institution tpo college cohort csv placement',
    });
  }

  if (
    normalized.includes('employer_recruiter')
    || normalized.includes('employer_admin')
    || normalized.includes('platform_admin')
  ) {
    portals.push({
      to: '/employer',
      label: 'Employer Portal',
      description: 'Verified talent search, jobs & shortlists',
      icon: 'employer',
      keywords: 'employer recruiter talent shortlist jobs interview schedule',
    });
  }

  if (normalized.includes('platform_admin')) {
    portals.push({
      to: '/admin',
      label: 'Platform Admin',
      description: 'Org verification, job moderation & audit logs',
      icon: 'admin',
      keywords: 'admin moderation verification roles audit logs governance',
    });
  }

  return portals;
}

export function formatShortDateTime(value) {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parsed);
}
