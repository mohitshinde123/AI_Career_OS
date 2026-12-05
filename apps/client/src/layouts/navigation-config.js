/**
 * Shared pure-JavaScript navigation metadata and TopBar rules for WorkspaceLayout,
 * Sidebar, TopBar, and CommandPalette.
 *
 * Ensures 1:1 naming consistency across Sidebar links, TopBar breadcrumbs, and Page H1s,
 * and prevents competing primary CTAs on Evidence, active Assessment, and live Interview views.
 */

export const WORKSPACE_NAV_GROUPS = Object.freeze([
  Object.freeze({
    id: 'core',
    label: 'Core',
    items: Object.freeze([
      Object.freeze({
        to: '/dashboard',
        label: 'Dashboard',
        icon: 'dashboard',
        end: true,
        keywords: 'dashboard home overview readiness summary',
      }),
      Object.freeze({
        to: '/roadmap',
        label: 'Career Roadmap',
        icon: 'roadmap',
        keywords: 'career roadmap skill tree graph journey milestones progress',
      }),
      Object.freeze({
        to: '/dashboard#skill-gap-engine-heading',
        label: 'Skill Gap',
        icon: 'skillGap',
        hash: '#skill-gap-engine-heading',
        keywords: 'skill gap missing skills readiness gaps requirements',
      }),
      Object.freeze({
        to: '/evidence',
        label: 'Evidence Ledger',
        icon: 'evidence',
        keywords: 'evidence proof portfolio github verify fast track ledger timeline',
      }),
    ]),
  }),
  Object.freeze({
    id: 'practice',
    label: 'Practice & Prep',
    items: Object.freeze([
      Object.freeze({
        to: '/assessments',
        label: 'Assessments',
        icon: 'assessments',
        keywords: 'assessments diagnostics self check quiz verify skills',
      }),
      Object.freeze({
        to: '/interviews',
        label: 'Interview Studio',
        icon: 'interviews',
        keywords: 'interview studio mock rubric defense technical behavioral coaching',
      }),
      Object.freeze({
        to: '/coach',
        label: 'Career Coach',
        icon: 'coach',
        keywords: 'coach memory advisor strategy guidance grounded ai',
      }),
    ]),
  }),
  Object.freeze({
    id: 'showcase',
    label: 'Showcase & Jobs',
    items: Object.freeze([
      Object.freeze({
        to: '/resumes',
        label: 'Resume Studio',
        icon: 'resumes',
        keywords: 'resume studio cv pdf ats jd matcher cover letter',
      }),
      Object.freeze({
        to: '/roles',
        label: 'Role Marketplace',
        icon: 'roles',
        keywords: 'role marketplace tracks catalog requirements switch direction',
      }),
      Object.freeze({
        to: '/jobs',
        label: 'Verified Jobs',
        icon: 'jobs',
        keywords: 'verified jobs network hiring opportunities employers apply',
      }),
      Object.freeze({
        to: '/companies',
        label: 'Company Directory',
        icon: 'companies',
        keywords: 'company directory employers culture salaries reviews tech stack open roles',
      }),
      Object.freeze({
        to: '/outcomes',
        label: 'Outcomes',
        icon: 'outcomes',
        keywords: 'outcomes applications funnel offers calibration tracker',
      }),
      Object.freeze({
        to: '/proof/create',
        label: 'Proof Dossier',
        icon: 'dossier',
        keywords: 'proof dossier public handle repo receipts defense qa verified share',
      }),
    ]),
  }),
]);

export const WORKSPACE_PORTAL_META = Object.freeze({
  '/employer': Object.freeze({
    label: 'Employer Portal',
    shortDesc: 'Verified talent & hiring pipelines',
    icon: 'employer',
  }),
  '/campus': Object.freeze({
    label: 'Campus Portal',
    shortDesc: 'Cohort readiness & placement analytics',
    icon: 'campus',
  }),
  '/admin': Object.freeze({
    label: 'Admin Ops',
    shortDesc: 'Org verification, moderation & audit trail',
    icon: 'admin',
  }),
});

export const WORKSPACE_ROUTE_TITLES = Object.freeze({
  '/dashboard': 'Dashboard',
  '/roadmap': 'Career Roadmap',
  '/evidence': 'Evidence Ledger',
  '/assessments': 'Assessments',
  '/interviews': 'Interview Studio',
  '/coach': 'Career Coach',
  '/resumes': 'Resume Studio',
  '/resumes/new': 'Resume Studio',
  '/roles': 'Role Marketplace',
  '/jobs': 'Verified Jobs',
  '/companies': 'Company Directory',
  '/outcomes': 'Outcomes',
  '/proof/create': 'Proof Dossier',
  '/profile': 'My Profile',
  '/industries': 'Industry Library',
  '/career-selection': 'Career Selection',
  '/employer': 'Employer Portal',
  '/campus': 'Campus Portal',
  '/admin': 'Admin Ops',
});

export function normalizePortalWorkspaces(portals = []) {
  if (!Array.isArray(portals)) return [];
  return portals.map((portal) => {
    const override = WORKSPACE_PORTAL_META[portal.to];
    if (!override) return portal;
    return {
      ...portal,
      label: override.label,
      description: override.shortDesc,
      icon: override.icon,
    };
  });
}

/**
 * Resolves the canonical TopBar title matching Sidebar & Page H1 naming.
 */
export function resolveWorkspacePageTitle(pathname = '', hash = '') {
  if (pathname === '/dashboard' && hash === '#skill-gap-engine-heading') {
    return 'Skill Gap';
  }
  if (pathname.startsWith('/resumes/')) {
    return 'Resume Studio';
  }
  if (pathname.startsWith('/interviews/')) {
    return 'Interview Studio';
  }
  if (pathname.startsWith('/assessments/')) {
    return 'Assessments';
  }
  return WORKSPACE_ROUTE_TITLES[pathname] || 'Dashboard';
}

/**
 * Determines whether the global TopBar `Log Proof` primary CTA should render.
 * Hidden on `/evidence`, `/assessments` (during active test), `/interviews` (during live interview),
 * `/proof/create`, and enterprise portal views to strictly uphold the Single Primary CTA Rule.
 */
export function shouldShowLogProofCta({ pathname = '', search = '', focusMode = null } = {}) {
  if (!pathname) return false;
  if (focusMode === 'assessment' || focusMode === 'interview') {
    return false;
  }
  if (pathname === '/evidence' || pathname.startsWith('/evidence/')) {
    return false;
  }
  if (pathname === '/proof/create' || pathname.startsWith('/proof/')) {
    return false;
  }
  if (
    pathname.startsWith('/employer')
    || pathname.startsWith('/campus')
    || pathname.startsWith('/admin')
  ) {
    return false;
  }

  const query = String(search || '').toLowerCase();

  // Hide during active assessment attempt
  if (pathname.startsWith('/assessments')) {
    if (
      pathname !== '/assessments'
      || query.includes('attempt=')
      || query.includes('active=1')
      || query.includes('mode=running')
    ) {
      return false;
    }
  }

  // Hide during live interview session
  if (pathname.startsWith('/interviews')) {
    if (
      pathname !== '/interviews'
      || query.includes('session=')
      || query.includes('live=1')
    ) {
      return false;
    }
  }

  return true;
}

export const WORKSPACE_FOCUS_MODE_EVENT = 'tb:workspace-focus-mode';

/**
 * Notifies WorkspaceLayout & TopBar when a Focus Mode (e.g. 'assessment' or 'interview')
 * starts or finishes so distracting global primary CTAs hide automatically.
 */
export function dispatchWorkspaceFocusMode(mode = null) {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') {
    return;
  }
  window.dispatchEvent(
    new CustomEvent(WORKSPACE_FOCUS_MODE_EVENT, {
      detail: { mode: mode || null },
    }),
  );
}
