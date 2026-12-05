import { Suspense, lazy } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { TalentBridgeLogo } from '../components/ui/TalentBridgeLogo.jsx';
import { useAuthStatus } from '../lib/auth-context.js';
import { ThemeToggle } from '../context/ThemeContext.jsx';
import { PublicFooter } from './PublicFooter.jsx';

const ClerkNavUserButton = lazy(() => import('../components/ClerkNavUserButton.jsx'));

export function PublicTopBar({ isLandingPage }) {
  const { isLoaded, isSignedIn, isConfigured } = useAuthStatus();
  const { pathname } = useLocation();
  const onSignIn = pathname.startsWith('/sign-in');
  const onSignUp = pathname.startsWith('/sign-up');

  const navLinkClass =
    'rounded text-sm font-medium whitespace-nowrap text-[var(--text-secondary)] transition-colors duration-150 hover:text-[var(--color-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]';

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-color)] bg-[var(--bg-surface)]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-4 sm:gap-4 sm:px-6 lg:px-8">
        <div className="flex shrink-0 items-center gap-6 sm:gap-8">
          <TalentBridgeLogo size="md" className="min-h-[44px]" />

          <nav className="hidden items-center gap-6 md:flex" aria-label="Main navigation">
            {isLandingPage ? (
              <>
                <a href="#features" className={navLinkClass}>
                  Features
                </a>
                <a href="#how-it-works" className={navLinkClass}>
                  How it works
                </a>
                <a href="#live-example" className={navLinkClass}>
                  Live Example
                </a>
                <a href="#faq" className={navLinkClass}>
                  FAQ
                </a>
              </>
            ) : (
              <>
                <Link to="/#features" className={navLinkClass}>
                  Features
                </Link>
                <Link to="/#how-it-works" className={navLinkClass}>
                  How it works
                </Link>
                <Link to="/#live-example" className={navLinkClass}>
                  Live Example
                </Link>
                <Link to="/#faq" className={navLinkClass}>
                  FAQ
                </Link>
              </>
            )}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
          <ThemeToggle variant="public" />
          {isConfigured && isLoaded && isSignedIn ? (
            <>
              <Link
                to="/dashboard"
                className="inline-flex min-h-[44px] items-center whitespace-nowrap rounded-[8px] border border-[var(--color-secondary)]/45 bg-[var(--bg-surface)] px-2.5 text-[13px] font-medium text-[var(--color-secondary)] transition-colors duration-150 hover:bg-[var(--color-secondary-soft)] active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] sm:min-h-[40px] sm:px-3.5 sm:text-sm"
              >
                <span className="sm:hidden">Dashboard</span>
                <span className="hidden sm:inline">Go to Dashboard</span>
              </Link>
              <Link
                to="/roadmap"
                className="inline-flex min-h-[44px] items-center gap-1 whitespace-nowrap rounded-[8px] bg-[var(--color-primary)] px-2.5 text-[13px] font-semibold text-[var(--color-primary-fg)] transition-colors duration-150 hover:bg-[var(--color-primary-hover)] active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-1 sm:min-h-[40px] sm:gap-1.5 sm:px-3.5 sm:text-sm"
              >
                <span className="sm:hidden">Workspace</span>
                <span className="hidden sm:inline">Open Workspace</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </Link>
              <Suspense fallback={<div className="h-8 w-8 rounded-full bg-[var(--bg-elevated)]" />}>
                <ClerkNavUserButton />
              </Suspense>
            </>
          ) : (
            <>
              {!onSignIn ? (
                <Link
                  to="/sign-in"
                  className="inline-flex min-h-[44px] items-center whitespace-nowrap rounded-[8px] border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-[13px] font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] sm:min-h-[40px] sm:px-3.5 sm:text-sm"
                >
                  Sign in
                </Link>
              ) : null}
              {!onSignUp ? (
                <Link
                  to="/sign-up"
                  className="inline-flex min-h-[44px] items-center gap-1 whitespace-nowrap rounded-[8px] bg-[var(--color-primary)] px-2.5 text-[13px] font-semibold text-[var(--color-primary-fg)] transition-colors duration-150 hover:bg-[var(--color-primary-hover)] active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-1 sm:min-h-[40px] sm:gap-1.5 sm:px-3.5 sm:text-sm"
                >
                  <span className="sm:hidden">{isLandingPage ? 'Start' : 'Sign up'}</span>
                  <span className="hidden sm:inline">{isLandingPage ? 'Get Started Free' : 'Create account'}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </Link>
              ) : null}
            </>
          )}
        </div>
      </div>
    </header>
  );
}

function CompactFooter() {
  return (
    <footer className="border-t border-[var(--border-color)] bg-[var(--bg-surface)]">
      <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-6 text-xs text-[var(--text-secondary)] sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <TalentBridgeLogo size="sm" />
        <span>Where you stand · What is missing · What to do next</span>
        <span>&copy; {new Date().getFullYear()} TalentBridge</span>
      </div>
    </footer>
  );
}

export default function PublicLayout() {
  const { pathname } = useLocation();
  const isLandingPage = pathname === '/';

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-main)] text-[var(--text-primary)]">
      <PublicTopBar isLandingPage={isLandingPage} />
      <div className="flex-1">
        <Outlet />
      </div>
      {isLandingPage ? <PublicFooter /> : <CompactFooter />}
    </div>
  );
}
