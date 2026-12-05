import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { UserButton, useUser } from '@clerk/react';
import { Menu, Plus, RefreshCw, Search } from 'lucide-react';
import { TalentBridgeLogo } from '../components/ui/TalentBridgeLogo.jsx';
import UserAvatar from '../components/ui/UserAvatar.jsx';
import { ThemeToggle } from '../context/ThemeContext.jsx';
import { useCareerState } from '../lib/career-state.jsx';
import { clerkUserButtonAppearance } from '../lib/clerk-appearance.js';
import { formatRelativeTime } from '../utils/formatters.js';
import {
  resolveWorkspacePageTitle,
  shouldShowLogProofCta,
} from './navigation-config.js';

export default function TopBar({
  onOpenMobileMenu,
  onOpenCommandPalette,
  focusMode = null,
}) {
  const location = useLocation();
  const { user } = useUser();
  const { account, loading, lastSyncedAt, refreshCareerState } = useCareerState();
  const [syncing, setSyncing] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const profile = account?.profile || {};
  const profileAvatarUrl = profile.avatarUrl || '';
  const profileDisplayName = profile.preferredName || user?.fullName || user?.firstName || '';
  const profileEmail = user?.primaryEmailAddress?.emailAddress || '';

  const pageTitle = resolveWorkspacePageTitle(location.pathname, location.hash);
  const showLogProof = shouldShowLogProofCta({
    pathname: location.pathname,
    search: location.search,
    focusMode,
  });

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowTick(Date.now());
    }, 30_000);
    return () => window.clearInterval(interval);
  }, []);

  const syncLabel = `Last synced ${formatRelativeTime(lastSyncedAt, nowTick)}`;

  async function handleSyncClick() {
    if (syncing || loading) return;
    setSyncing(true);
    try {
      await refreshCareerState();
    } finally {
      setSyncing(false);
      setNowTick(Date.now());
    }
  }

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[var(--border-color)] bg-[var(--bg-surface)]/95 px-4 backdrop-blur-sm sm:px-6">
      {/* Left: Mobile Drawer Trigger + Mobile Brand Logo + Breadcrumb Title */}
      <div className="flex min-w-0 items-center gap-2.5">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] lg:hidden"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>

        <TalentBridgeLogo size="sm" className="lg:hidden" />

        <div className="hidden min-w-0 items-center gap-2 whitespace-nowrap text-sm text-[var(--text-secondary)] sm:flex">
          <span className="hidden lg:inline">Workspace</span>
          <span className="text-[var(--text-muted)]" aria-hidden="true">
            /
          </span>
          <strong className="truncate font-semibold tracking-tight text-[var(--text-primary)]">
            {pageTitle}
          </strong>
        </div>
      </div>

      {/* Right: Subtle Sync Icon + Quick Jump + Conditional Log Proof CTA + Theme + Account */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <div className="group relative">
          <button
            type="button"
            onClick={handleSyncClick}
            disabled={syncing || loading}
            aria-label={syncLabel}
            title={syncLabel}
            className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:cursor-wait disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 ${syncing || loading ? 'animate-spin text-[var(--color-primary)]' : ''}`}
              aria-hidden="true"
            />
          </button>
          <span
            role="tooltip"
            className="pointer-events-none absolute top-full right-0 z-40 mt-1.5 hidden whitespace-nowrap rounded-md border border-[var(--border-color)] bg-[var(--text-primary)] px-2.5 py-1 font-mono text-[11px] font-medium tabular-nums text-[var(--bg-surface)] shadow-sm group-hover:block group-focus-within:block"
          >
            {syncLabel}
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenCommandPalette}
          aria-label="Open quick navigation"
          className="flex h-9 min-w-9 shrink-0 items-center justify-center gap-2 rounded-[8px] border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium whitespace-nowrap text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
        >
          <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
          <span className="hidden md:inline">Quick jump…</span>
          <kbd className="hidden rounded border border-[var(--border-color)] bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)] md:inline">
            ⌘K
          </kbd>
        </button>

        {showLogProof ? (
          <Link
            to="/evidence?fastTrack=1"
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[8px] bg-[var(--color-primary)] px-3 text-xs font-semibold whitespace-nowrap text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-1"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Log Proof</span>
          </Link>
        ) : null}

        <ThemeToggle />
        <Link
          to="/profile"
          data-testid="topbar-profile-avatar"
          aria-label="Open My Profile"
          title={profileDisplayName ? `${profileDisplayName} · My Profile` : 'My Profile'}
          className="group inline-flex h-9 items-center gap-2 rounded-full border border-[var(--border-color)] bg-[var(--bg-surface)] p-0.5 pr-0.5 xl:pr-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
        >
          <UserAvatar
            avatarUrl={profileAvatarUrl}
            name={profile.preferredName || ''}
            fallbackName={user?.fullName || user?.firstName || ''}
            email={profileEmail}
            size="sm"
            className="border-0"
          />
          <span className="hidden max-w-[100px] truncate xl:inline">
            {profileDisplayName || 'Profile'}
          </span>
        </Link>
        <UserButton appearance={clerkUserButtonAppearance} />
      </div>
    </header>
  );
}
