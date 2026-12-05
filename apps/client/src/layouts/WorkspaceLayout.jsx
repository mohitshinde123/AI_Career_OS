import { useEffect, useMemo, useState } from 'react';
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Briefcase,
  Building2,
  ClipboardCheck,
  Compass,
  FileBadge2,
  FileText,
  GitBranch,
  GraduationCap,
  LayoutDashboard,
  MessageSquareText,
  Search,
  ShieldCheck,
  ShieldUser,
  Sparkles,
  Target,
  User,
  X,
} from 'lucide-react';
import { WorkspaceShellSkeleton } from '../components/Skeletons.jsx';
import { useCareerState } from '../lib/career-state.jsx';
import { AnimatePresence, OVERLAY_FADE_TRANSITION, SPRING_SNAPPY, STEP_TRANSITION, m } from '../lib/motion.js';
import { getAvailableWorkspaces } from '../features/expansion/expansion-helpers.js';
import Sidebar from './Sidebar.jsx';
import TopBar from './TopBar.jsx';
import {
  WORKSPACE_FOCUS_MODE_EVENT,
  WORKSPACE_NAV_GROUPS,
  normalizePortalWorkspaces,
} from './navigation-config.js';

const COMMAND_ICONS = {
  dashboard: LayoutDashboard,
  roadmap: GitBranch,
  skillGap: Target,
  evidence: ShieldCheck,
  assessments: ClipboardCheck,
  interviews: MessageSquareText,
  coach: Sparkles,
  resumes: FileText,
  roles: Compass,
  jobs: Briefcase,
  companies: Building2,
  outcomes: BarChart3,
  dossier: FileBadge2,
  profile: User,
  employer: Building2,
  campus: GraduationCap,
  admin: ShieldUser,
};

function CommandIcon({ name, className = 'h-4 w-4 shrink-0' }) {
  const Icon = COMMAND_ICONS[name] || LayoutDashboard;
  return <Icon className={className} strokeWidth={1.75} aria-hidden="true" />;
}

const ALL_COMMANDS = [
  ...WORKSPACE_NAV_GROUPS.flatMap((group) =>
    group.items.map((item) => ({
      ...item,
      section: group.label,
    })),
  ),
  {
    to: '/profile',
    label: 'My Profile',
    icon: 'profile',
    section: 'Account',
    keywords: 'profile onboarding availability preferences strengths handle public share',
  },
  {
    to: '/industries',
    label: 'Industry Library',
    icon: 'roles',
    section: 'Showcase & Jobs',
    keywords: 'industries trends market sectors upcoming tracks',
  },
  {
    to: '/career-selection',
    label: 'Career Selection',
    icon: 'skillGap',
    section: 'Core',
    keywords: 'target role goal switch direction timeline',
  },
  {
    to: '/evidence?fastTrack=1',
    label: 'Log Proof (Fast-Track GitHub Project)',
    icon: 'evidence',
    section: 'Quick Actions',
    keywords: 'log proof fast track github project verify evidence credit skills',
  },
  {
    to: '/resumes/new',
    label: 'Create new resume',
    icon: 'resumes',
    section: 'Quick Actions',
    keywords: 'new resume draft studio create',
  },
];

function CommandPalette({ open, onClose, portalWorkspaces = [] }) {
  const [query, setQuery] = useState('');
  const navigate = useNavigate();

  const commands = useMemo(() => {
    const portalCommands = normalizePortalWorkspaces(portalWorkspaces).map((portal) => ({
      ...portal,
      section: 'Workspaces',
    }));
    return [...ALL_COMMANDS, ...portalCommands];
  }, [portalWorkspaces]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (item) =>
        item.label.toLowerCase().includes(q)
        || item.section.toLowerCase().includes(q)
        || String(item.keywords || '').toLowerCase().includes(q),
    );
  }, [commands, query]);

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open ? (
        <m.div
          key="cmd-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: OVERLAY_FADE_TRANSITION }}
          exit={{ opacity: 0, transition: { duration: 0.14 } }}
          className="fixed inset-0 z-50 flex items-start justify-center bg-[#151C17]/55 px-4 pt-20 backdrop-blur-[2px]"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onClose();
          }}
        >
          <m.section
            key="cmd-panel"
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: STEP_TRANSITION }}
            exit={{ opacity: 0, y: -6, scale: 0.98, transition: { duration: 0.14 } }}
            className="w-full max-w-lg overflow-hidden rounded-[12px] border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-xl"
            role="dialog"
            aria-modal="true"
            aria-label="Quick navigation"
          >
            <div className="flex items-center gap-3 border-b border-[var(--border-color)] px-4 py-3">
              <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              <input
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Jump to a workspace view or action…"
                aria-label="Search workspace views"
                autoFocus
                className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
              <button
                type="button"
                onClick={onClose}
                className="rounded-md px-2 py-1 font-mono text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              >
                Esc
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto py-2">
              {matches.length ? (
                matches.map((item) => (
                  <button
                    key={item.to}
                    type="button"
                    onClick={() => {
                      navigate(item.to);
                      onClose();
                    }}
                    className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] focus-visible:bg-[var(--bg-elevated)] focus-visible:outline-none"
                  >
                    <span className="flex items-center gap-3 font-medium">
                      <CommandIcon name={item.icon} className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                      <span>{item.label}</span>
                    </span>
                    <span className="text-xs text-[var(--text-secondary)]">{item.section}</span>
                  </button>
                ))
              ) : (
                <p className="px-4 py-6 text-center text-sm text-[var(--text-secondary)]">
                  No matching workspace views for &ldquo;{query}&rdquo;.
                </p>
              )}
            </div>
          </m.section>
        </m.div>
      ) : null}
    </AnimatePresence>
  );
}

const MOBILE_NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: 'dashboard', end: true },
  { to: '/roadmap', label: 'Roadmap', icon: 'roadmap' },
  { to: '/evidence', label: 'Evidence', icon: 'evidence' },
  { to: '/resumes', label: 'Resumes', icon: 'resumes' },
  { to: '/profile', label: 'Profile', icon: 'profile' },
];

function WorkspaceShell() {
  const location = useLocation();
  const { account, loading } = useCareerState();
  const [commandOpen, setCommandOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(null);

  const portalWorkspaces = useMemo(
    () => getAvailableWorkspaces(account?.user?.roles),
    [account?.user?.roles],
  );

  useEffect(() => {
    function handleShortcut(event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandOpen((open) => !open);
      }
    }
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  useEffect(() => {
    function handleFocusModeEvent(event) {
      setFocusMode(event?.detail?.mode ?? null);
    }
    window.addEventListener(WORKSPACE_FOCUS_MODE_EVENT, handleFocusModeEvent);
    return () => window.removeEventListener(WORKSPACE_FOCUS_MODE_EVENT, handleFocusModeEvent);
  }, []);

  useEffect(() => {
    setMobileMenuOpen(false);
    setFocusMode(null);
  }, [location.pathname]);

  useEffect(() => {
    if (!location.hash) return;
    const targetId = location.hash.replace(/^#/, '');
    if (!targetId) return;
    const rafId = window.requestAnimationFrame(() => {
      const targetEl = document.getElementById(targetId);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [location.pathname, location.hash]);

  if (loading && !account) {
    return <WorkspaceShellSkeleton label="Loading your career workspace" />;
  }

  if (account && !account.onboardingCompleted) {
    return <Navigate to="/onboarding" replace />;
  }

  return (
    <div className="min-h-screen bg-[var(--bg-main)] text-[var(--text-primary)] lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:sticky lg:top-0 lg:block lg:h-screen lg:border-r lg:border-[var(--border-color)]">
        <Sidebar layoutId="active-nav-pill" portalWorkspaces={portalWorkspaces} />
      </aside>

      {/* Mobile Slide-Over Drawer */}
      <AnimatePresence>
        {mobileMenuOpen ? (
          <m.div
            key="mobile-nav-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: OVERLAY_FADE_TRANSITION }}
            exit={{ opacity: 0, transition: { duration: 0.16 } }}
            className="fixed inset-0 z-40 flex bg-[#151C17]/55 backdrop-blur-[2px] lg:hidden"
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setMobileMenuOpen(false);
            }}
          >
            <m.aside
              key="mobile-nav-drawer"
              initial={{ x: '-100%' }}
              animate={{ x: 0, transition: SPRING_SNAPPY }}
              exit={{ x: '-100%', transition: { duration: 0.18 } }}
              className="relative h-full w-72 max-w-[85vw] border-r border-[var(--border-color)] bg-[var(--bg-sidebar)] shadow-xl"
            >
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="absolute top-2 right-2 z-10 flex h-10 w-10 items-center justify-center rounded-[8px] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
              <Sidebar
                onNavigate={() => setMobileMenuOpen(false)}
                layoutId=""
                portalWorkspaces={portalWorkspaces}
              />
            </m.aside>
          </m.div>
        ) : null}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-col">
        <TopBar
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenCommandPalette={() => setCommandOpen(true)}
          focusMode={focusMode}
        />

        <main className="min-w-0 flex-1 px-4 py-4 pb-20 sm:px-6 sm:py-5 lg:pb-6">
          <Outlet />
        </main>

        {/* Compact Mobile Bottom Navigation */}
        <nav
          className="fixed inset-x-0 bottom-0 z-30 grid h-[60px] grid-cols-5 border-t border-[var(--border-color)] bg-[var(--bg-surface)]/95 backdrop-blur-sm lg:hidden"
          aria-label="Mobile workspace navigation"
        >
          {MOBILE_NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={Boolean(item.end)}
              className={({ isActive }) =>
                `flex min-h-[44px] flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                  isActive
                    ? 'text-[var(--color-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`
              }
            >
              <CommandIcon name={item.icon} className="h-4 w-4" />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
      </div>

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        portalWorkspaces={portalWorkspaces}
      />
    </div>
  );
}

export default function WorkspaceLayout() {
  return <WorkspaceShell />;
}
