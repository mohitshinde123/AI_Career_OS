import { Link } from 'react-router-dom';
import { TalentBridgeLogo } from './TalentBridgeLogo.jsx';

export function PageLoader({ label = 'Loading' }) {
  return (
    <div className="full-page-state" role="status">
      <span className="spinner" />
      <p>{label}…</p>
    </div>
  );
}

export function InlineError({ message, onRetry }) {
  if (!message) return null;

  return (
    <div
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-4 py-3 text-sm text-[var(--danger)]"
      role="alert"
    >
      <span>{message}</span>
      {onRetry ? (
        <button
          className="inline-flex min-h-[36px] items-center rounded-lg border border-[var(--danger)]/35 bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--danger)] transition-colors duration-150 hover:bg-[var(--bg-elevated)] active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
          type="button"
          onClick={onRetry}
        >
          Try again
        </button>
      ) : null}
    </div>
  );
}

export function EmptyPanel({ eyebrow, title, description, actionLabel, actionTo }) {
  return (
    <section className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-8 text-center">
      {eyebrow ? (
        <p className="mb-2 text-xs font-medium text-[var(--color-primary)]">{eyebrow}</p>
      ) : null}
      <h2 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">{title}</h2>
      <p className="mx-auto mt-2 mb-0 max-w-md text-sm text-[var(--text-secondary)]">{description}</p>
      {actionLabel && actionTo ? (
        <div className="mt-5">
          <Link
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 text-sm font-semibold text-[var(--color-primary-fg)] transition-colors duration-150 hover:bg-[var(--color-primary-hover)] active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] sm:min-h-[40px]"
            to={actionTo}
          >
            {actionLabel} <span aria-hidden="true">→</span>
          </Link>
        </div>
      ) : null}
    </section>
  );
}

export function ConfigurationPage({ message }) {
  return (
    <main className="min-h-screen bg-[var(--bg-main)] text-[var(--text-primary)]">
      <div className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-4 py-8 sm:py-12">
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 sm:p-6">
          <TalentBridgeLogo />
          <p className="mt-6 mb-1 text-xs font-medium text-[var(--color-primary)]">Setup required</p>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Connect your TalentBridge environment
          </h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">
            TalentBridge connects directly to live auth and database services. Configure the environment keys below to continue.
          </p>
          <pre className="mt-4 overflow-x-auto rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 font-mono text-xs text-[var(--text-primary)]">
            {message}
          </pre>
          <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-sm text-[var(--text-secondary)]">
            <li>Copy <code className="font-mono text-xs">.env.example</code> to <code className="font-mono text-xs">.env</code>.</li>
            <li>Add your Clerk publishable key and secret key.</li>
            <li>Configure MongoDB, install dependencies, and restart the app.</li>
          </ol>
          <p className="mt-5 mb-0">
            <Link
              className="text-sm font-semibold text-[var(--color-primary)] transition-colors hover:text-[var(--color-primary-hover)]"
              to="/"
            >
              ← Back to home
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
