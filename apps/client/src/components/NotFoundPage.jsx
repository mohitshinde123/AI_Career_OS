import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { TalentBridgeLogo } from './TalentBridgeLogo.jsx';
import { useAuthStatus } from '../lib/auth-context.js';

export default function NotFoundPage() {
  const { isLoaded, isSignedIn, isConfigured } = useAuthStatus();
  const returnTo = isConfigured && isLoaded && isSignedIn ? '/dashboard' : '/';
  const returnLabel = isConfigured && isLoaded && isSignedIn ? 'Back to overview' : 'Back to home';

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--bg-main)] px-4 py-10 text-[var(--text-primary)]">
      <section className="w-full max-w-md rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 sm:p-7">
        <TalentBridgeLogo size="md" />
        <p className="mt-6 mb-2 font-mono text-xs font-medium tabular-nums text-[var(--text-secondary)]">
          404 · Page not found
        </p>
        <h1 className="mb-2 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          We couldn&apos;t find this page
        </h1>
        <p className="mb-6 text-sm leading-relaxed text-[var(--text-secondary)]">
          The link may be outdated or mistyped. Head back to your workspace or the home page to pick up where you left off.
        </p>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to={returnTo}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--color-primary-fg)] transition-colors duration-150 hover:bg-[var(--color-primary-hover)] active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] sm:min-h-[40px]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {returnLabel}
          </Link>
          {returnTo !== '/' ? (
            <Link
              to="/"
              className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-elevated)] active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] sm:min-h-[40px]"
            >
              Go to home
            </Link>
          ) : null}
        </div>
      </section>
    </main>
  );
}
