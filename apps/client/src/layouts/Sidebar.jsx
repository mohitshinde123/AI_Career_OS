import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useUser } from '@clerk/react';
import {
  Award,
  BarChart3,
  Briefcase,
  Building2,
  Check,
  ChevronDown,
  ChevronsUpDown,
  ClipboardCheck,
  Compass,
  FileBadge2,
  FileText,
  GitBranch,
  GraduationCap,
  LayoutDashboard,
  MessageSquareText,
  ShieldCheck,
  ShieldUser,
  Sparkles,
  Target,
  User,
} from 'lucide-react';
import { TalentBridgeLogo } from '../components/ui/TalentBridgeLogo.jsx';
import UserAvatar from '../components/ui/UserAvatar.jsx';
import { useCareerState } from '../lib/career-state.jsx';
import { AnimatePresence, SPRING_SNAPPY, STEP_TRANSITION, m } from '../lib/motion.js';
import { WORKSPACE_NAV_GROUPS, normalizePortalWorkspaces } from './navigation-config.js';

const ICON_COMPONENTS = {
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
  employer: Building2,
  campus: GraduationCap,
  admin: ShieldUser,
  profile: User,
  candidate: Award,
};

function SidebarIcon({ name, className = 'h-4 w-4 shrink-0' }) {
  const IconComponent = ICON_COMPONENTS[name] || LayoutDashboard;
  return <IconComponent className={className} strokeWidth={1.75} aria-hidden="true" />;
}

function WorkspaceSwitcher({ portalWorkspaces, onNavigate }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();

  const normalizedPortals = useMemo(
    () => normalizePortalWorkspaces(portalWorkspaces),
    [portalWorkspaces],
  );

  const workspaces = useMemo(
    () => [
      {
        to: '/dashboard',
        label: 'Candidate OS',
        description: 'Roadmap, proofs & job readiness',
        icon: 'candidate',
      },
      ...normalizedPortals,
    ],
    [normalizedPortals],
  );

  const activeWorkspace = useMemo(() => {
    const matchedPortal = normalizedPortals.find((portal) =>
      location.pathname.startsWith(portal.to),
    );
    return matchedPortal || workspaces[0];
  }, [location.pathname, normalizedPortals, workspaces]);

  useEffect(() => {
    if (!open) return undefined;

    function handleOutsideClick(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    }

    function handleEscape(event) {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    }

    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  if (normalizedPortals.length === 0) {
    return null;
  }

  return (
    <div ref={containerRef} className="relative px-3 pt-2.5">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Switch workspace"
        className="flex min-h-[40px] w-full items-center justify-between gap-2 rounded-[8px] border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-2 text-left transition-colors hover:bg-[var(--bg-active-nav)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
      >
        <span className="flex min-w-0 items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--bg-surface)] text-[var(--color-primary)] ring-1 ring-[var(--border-color)]">
            <SidebarIcon name={activeWorkspace.icon} className="h-3.5 w-3.5" />
          </span>
          <span className="min-w-0">
            <span className="block text-[10px] font-medium leading-none text-[var(--text-secondary)]">
              Workspace
            </span>
            <span className="mt-0.5 block truncate text-xs font-semibold text-[var(--text-primary)]">
              {activeWorkspace.label}
            </span>
          </span>
        </span>
        <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
      </button>

      <AnimatePresence>
        {open ? (
          <m.div
            key="workspace-switcher-popover"
            role="menu"
            aria-label="Available workspaces"
            initial={{ opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: STEP_TRANSITION }}
            exit={{ opacity: 0, y: 4, scale: 0.98, transition: { duration: 0.12 } }}
            className="absolute right-3 bottom-full left-3 z-40 mb-2 overflow-hidden rounded-[12px] border border-[var(--border-color)] bg-[var(--bg-surface)] p-1.5 shadow-sm"
          >
            <div className="px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)]">
              Switch workspace
            </div>
            <div className="space-y-0.5">
              {workspaces.map((workspace) => {
                const isSelected = workspace.to === activeWorkspace.to;
                return (
                  <button
                    key={workspace.to}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isSelected}
                    onClick={() => {
                      setOpen(false);
                      navigate(workspace.to);
                      if (onNavigate) onNavigate();
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-[8px] px-2 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                      isSelected
                        ? 'bg-[var(--bg-active-nav)] text-[var(--color-primary)]'
                        : 'text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <SidebarIcon
                        name={workspace.icon}
                        className={`h-4 w-4 shrink-0 ${
                          isSelected ? 'text-[var(--color-primary)]' : 'text-[var(--text-secondary)]'
                        }`}
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-semibold">
                          {workspace.label}
                        </span>
                        <span className="block truncate text-[11px] text-[var(--text-secondary)]">
                          {workspace.description}
                        </span>
                      </span>
                    </span>
                    {isSelected ? (
                      <Check className="h-3.5 w-3.5 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </m.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export default function Sidebar({
  onNavigate,
  layoutId = 'active-nav-pill',
  portalWorkspaces = [],
}) {
  const { user } = useUser();
  const location = useLocation();
  const { account, controlCenter, loading } = useCareerState();
  const [collapsedGroups, setCollapsedGroups] = useState({});

  const profile = account?.profile || {};
  const displayName = profile.preferredName || user?.fullName || user?.firstName || 'Your account';
  const profileEmail = user?.primaryEmailAddress?.emailAddress || '';
  const hasCanonicalGoal = Boolean(controlCenter?.currentGoal?.hasCanonicalGoal);
  const goalTitle = controlCenter?.currentGoal?.roleTitle || 'Select a target role';
  const readinessPercent =
    controlCenter?.skillGaps?.status === 'ready'
      ? (controlCenter?.whereYouAre?.readinessScore ?? 0)
      : (controlCenter?.whereYouAre?.completionPercent ?? 0);
  const hasActiveRoadmap = controlCenter?.whereYouAre?.roadmapStatus === 'ready';

  function toggleGroup(groupId) {
    setCollapsedGroups((prev) => ({
      ...prev,
      [groupId]: !prev[groupId],
    }));
  }

  function isNavItemActive(item, routerIsActive) {
    if (item.hash) {
      return location.pathname === '/dashboard' && location.hash === item.hash;
    }
    if (item.to === '/dashboard') {
      return location.pathname === '/dashboard' && location.hash !== '#skill-gap-engine-heading';
    }
    return routerIsActive;
  }

  return (
    <div className="flex h-full flex-col bg-[var(--bg-sidebar)]">
      {/* Clean Brand Lockup */}
      <div className="flex h-14 items-center border-b border-[var(--border-color)] px-4">
        <TalentBridgeLogo size="md" onClick={onNavigate} />
      </div>

      {/* Active Target Role & Verified Score Strip */}
      <div className="border-b border-[var(--border-color)] px-3.5 py-2.5">
        <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[var(--text-secondary)]">
          <span>{hasCanonicalGoal ? 'Target role' : 'Role track'}</span>
          <Link
            to="/roles"
            onClick={onNavigate}
            className="whitespace-nowrap rounded font-semibold text-[var(--color-primary)] transition-colors hover:text-[var(--color-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            {hasCanonicalGoal ? 'Switch' : 'Select'}
          </Link>
        </div>
        <p className="mt-1 mb-0 truncate text-sm font-semibold text-[var(--text-primary)]">
          {loading ? 'Loading goal…' : goalTitle}
        </p>
        {hasActiveRoadmap ? (
          <div className="mt-2">
            <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
              <span>Verified skill score</span>
              <span className="font-mono font-medium tabular-nums text-[var(--text-primary)]">
                {readinessPercent}%
              </span>
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
              <div
                className="h-full origin-left rounded-full bg-[var(--color-primary)] transition-transform duration-300"
                style={{
                  transform: `scaleX(${Math.min(100, Math.max(0, readinessPercent)) / 100})`,
                }}
              />
            </div>
          </div>
        ) : null}
      </div>

      {/* 3 Grouped Candidate Navigation Sections */}
      <nav className="flex-1 space-y-3 overflow-y-auto px-2.5 py-2.5" aria-label="Workspace navigation">
        {WORKSPACE_NAV_GROUPS.map((group) => {
          const isCollapsed = Boolean(collapsedGroups[group.id]);
          return (
            <div key={group.id}>
              <button
                type="button"
                onClick={() => toggleGroup(group.id)}
                aria-expanded={!isCollapsed}
                className="flex w-full items-center justify-between rounded-md px-2.5 py-1 text-left text-[11px] font-semibold tracking-tight text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                <span>{group.label}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-150 ${
                    isCollapsed ? '-rotate-90' : 'rotate-0'
                  }`}
                  aria-hidden="true"
                />
              </button>

              {!isCollapsed ? (
                <div className="mt-1 space-y-0.5">
                  {group.items.map((item) => (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={Boolean(item.end)}
                      onClick={onNavigate}
                      className={({ isActive: routerIsActive }) => {
                        const active = isNavItemActive(item, routerIsActive);
                        return `relative flex min-h-[34px] items-center gap-2.5 rounded-[8px] px-2.5 py-1.5 text-[13.5px] font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                          active
                            ? 'text-[var(--color-primary)]'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                        }`;
                      }}
                    >
                      {({ isActive: routerIsActive }) => {
                        const active = isNavItemActive(item, routerIsActive);
                        return (
                          <>
                            {active && layoutId ? (
                              <m.span
                                layoutId={layoutId}
                                transition={SPRING_SNAPPY}
                                aria-hidden="true"
                                className="absolute inset-0 rounded-[8px] bg-[var(--bg-active-nav)] ring-1 ring-[var(--color-soft-green)]/45"
                              />
                            ) : active ? (
                              <span
                                aria-hidden="true"
                                className="absolute inset-0 rounded-[8px] bg-[var(--bg-active-nav)] ring-1 ring-[var(--color-soft-green)]/45"
                              />
                            ) : null}
                            <SidebarIcon
                              name={item.icon}
                              className={`relative z-10 h-4 w-4 shrink-0 ${
                                active ? 'text-[var(--color-primary)]' : 'text-[var(--text-muted)]'
                              }`}
                            />
                            <span className="relative z-10 truncate">{item.label}</span>
                          </>
                        );
                      }}
                    </NavLink>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
      </nav>

      {/* Compact Bottom Workspace Switcher + Profile Footer */}
      <div className="border-t border-[var(--border-color)]">
        <WorkspaceSwitcher portalWorkspaces={portalWorkspaces} onNavigate={onNavigate} />

        <div className="p-2.5">
          <NavLink
            to="/profile"
            onClick={onNavigate}
            aria-label="Open My Profile"
            className={({ isActive }) =>
              `flex items-center gap-2.5 rounded-[8px] px-2 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                isActive
                  ? 'bg-[var(--bg-active-nav)] ring-1 ring-[var(--color-soft-green)]/45'
                  : 'hover:bg-[var(--bg-elevated)]'
              }`
            }
          >
            <UserAvatar
              avatarUrl={profile.avatarUrl || ''}
              name={profile.preferredName || ''}
              fallbackName={user?.fullName || user?.firstName || ''}
              email={profileEmail}
              size="sm"
            />
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
                {displayName}
              </div>
              <div className="truncate text-[11px] text-[var(--text-secondary)]">
                My Profile
              </div>
            </div>
          </NavLink>
        </div>
      </div>
    </div>
  );
}
