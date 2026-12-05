import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { TalentBridgeLogo } from '../../components/TalentBridgeLogo.jsx';
import { publicApiRequest } from '../../lib/api.js';
import { ThemeToggle } from '../../lib/theme.jsx';
import FounderActionBar from './FounderActionBar.jsx';
import {
  formatCtcLpa,
  formatNoticeDays,
  formatShortDate,
  isSafeExternalUrl,
} from './proof-dossier-helpers.js';

function formatRepoSlug(receipt) {
  const owner = String(receipt?.owner || '').trim();
  const repoName = String(receipt?.repoName || '').trim();
  if (owner && repoName) return `${owner}/${repoName}`;
  if (owner) return owner;
  if (repoName) return repoName;
  return 'Verified Repository';
}

/**
 * Unauthenticated Public Proof Dossier page mounted at `/p/:handle` OUTSIDE
 * `AuthenticatedAppBoundary`. External founders never hit a login or signup wall,
 * and private candidate emails are never received or rendered.
 */
export default function PublicDossierPage() {
  const { handle = '' } = useParams();
  const [status, setStatus] = useState('loading');
  const [dossier, setDossier] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function load() {
      setStatus('loading');
      setErrorMessage('');
      try {
        const data = await publicApiRequest(
          `/proof-dossiers/public/${encodeURIComponent(String(handle || '').trim().toLowerCase())}`,
          { signal: controller.signal },
        );
        if (!active) return;
        setDossier(data?.dossier || null);
        setStatus(data?.dossier ? 'ready' : 'not_found');
      } catch (error) {
        if (!active || error?.name === 'AbortError') return;
        if (error?.status === 404 || error?.status === 400) {
          setStatus('not_found');
        } else {
          setErrorMessage(error?.message || 'Unable to load this verified dossier right now.');
          setStatus('error');
        }
      }
    }

    load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [handle]);

  const safeLinks = dossier
    ? [
        { label: 'GitHub', url: dossier.githubUrl },
        { label: 'LinkedIn', url: dossier.linkedinUrl },
        { label: 'Portfolio', url: dossier.portfolioUrl },
      ].filter((item) => isSafeExternalUrl(item.url))
    : [];

  return (
    <div className="min-h-screen bg-[var(--bg-main)] text-[var(--text-primary)]">
      <header className="sticky top-0 z-20 border-b border-[var(--border-color)] bg-[var(--bg-surface)]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <TalentBridgeLogo size="sm" className="min-h-[44px]" />
            <span className="text-[var(--border-color)]">/</span>
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Verified Proof Dossier
            </span>
          </div>
          <ThemeToggle variant="public" />
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 pb-28 pt-6 sm:px-6 sm:pt-8">
        {status === 'loading' ? (
          <div className="space-y-5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 sm:p-6" aria-busy="true" aria-label="Loading dossier">
            <div className="h-8 w-64 animate-pulse rounded bg-[var(--bg-elevated)]" />
            <div className="h-4 w-96 max-w-full animate-pulse rounded bg-[var(--bg-elevated)]" />
            <div className="grid grid-cols-2 gap-4 border-y border-[var(--border-color)] py-5 sm:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-10 animate-pulse rounded bg-[var(--bg-elevated)]" />
              ))}
            </div>
            <div className="h-44 animate-pulse rounded-lg bg-[var(--bg-elevated)]" />
          </div>
        ) : null}

        {status === 'not_found' ? (
          <section className="mx-auto max-w-lg rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-8 text-center">
            <p className="font-mono text-xs font-medium text-[var(--text-secondary)]">
              404 · Dossier not found
            </p>
            <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              No published proof dossier at @{handle}
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
              This handle may still be in draft or does not exist. Verify the link with the candidate directly.
            </p>
            <div className="mt-6">
              <Link
                to="/"
                className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-elevated)]"
              >
                Return to TalentBridge
              </Link>
            </div>
          </section>
        ) : null}

        {status === 'error' ? (
          <section className="mx-auto max-w-lg rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-8 text-center">
            <h1 className="text-xl font-semibold text-[var(--text-primary)]">
              Could not load proof dossier
            </h1>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">
              {errorMessage}
            </p>
          </section>
        ) : null}

        {status === 'ready' && dossier ? (
          <article className="space-y-5">
            {/* Identity Header */}
            <header className="space-y-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 sm:p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-mono text-xs font-medium text-[var(--success)]">
                  Verified Proof Dossier · @{dossier.handle}
                </p>
                {dossier.publishedAt ? (
                  <p className="whitespace-nowrap font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                    Updated {formatShortDate(dossier.updatedAt || dossier.publishedAt)}
                  </p>
                ) : null}
              </div>

              <div>
                <h1 className="font-display text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-4xl">
                  {dossier.displayName}
                </h1>
                <p className="mt-2 text-base font-medium text-[var(--text-primary)] sm:text-lg">
                  {dossier.headline}
                </p>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">
                  Target role: <span className="font-medium text-[var(--text-primary)]">{dossier.targetRole}</span>
                </p>
              </div>

              {dossier.summary ? (
                <p className="max-w-3xl text-sm leading-relaxed text-[var(--text-secondary)]">
                  {dossier.summary}
                </p>
              ) : null}

              {safeLinks.length > 0 ? (
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
                  {safeLinks.map((link) => (
                    <a
                      key={link.label}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] items-center py-2 font-medium text-[var(--color-primary)] transition-colors hover:text-[var(--color-primary-hover)]"
                    >
                      {link.label} ↗
                    </a>
                  ))}
                </div>
              ) : null}

              {Array.isArray(dossier.verifiedSkills) && dossier.verifiedSkills.length > 0 ? (
                <div className="border-t border-[var(--border-color)] pt-4">
                  <p className="text-xs font-medium text-[var(--text-secondary)]">
                    Verified stack
                  </p>
                  <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
                    {dossier.verifiedSkills.join(' · ')}
                  </p>
                </div>
              ) : null}
            </header>

            {/* Salary & Notice Period */}
            <section
              aria-labelledby="commercial-readiness-heading"
              className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 sm:p-6"
            >
              <h2
                id="commercial-readiness-heading"
                className="text-sm font-semibold tracking-tight text-[var(--text-primary)]"
              >
                Salary &amp; Notice Period
              </h2>
              <dl className="mt-3.5 grid grid-cols-2 gap-4 border-t border-[var(--border-color)] pt-4 sm:grid-cols-4 sm:gap-5">
                <div>
                  <dt className="text-xs text-[var(--text-secondary)]">Expected CTC</dt>
                  <dd className="mt-1 whitespace-nowrap font-mono text-base font-semibold text-[var(--text-primary)] tabular-nums">
                    {formatCtcLpa(dossier.commercialProfile?.expectedCtcLpa)}
                  </dd>
                  {dossier.commercialProfile?.minCtcLpa !== null && dossier.commercialProfile?.minCtcLpa !== undefined ? (
                    <p className="mt-0.5 whitespace-nowrap font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                      Floor: {formatCtcLpa(dossier.commercialProfile.minCtcLpa)}
                    </p>
                  ) : null}
                </div>
                <div>
                  <dt className="text-xs text-[var(--text-secondary)]">Notice period</dt>
                  <dd className="mt-1 whitespace-nowrap font-mono text-base font-semibold text-[var(--text-primary)] tabular-nums">
                    {formatNoticeDays(dossier.commercialProfile?.noticePeriodDays)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--text-secondary)]">Location</dt>
                  <dd className="mt-1 text-base font-semibold text-[var(--text-primary)]">
                    {dossier.commercialProfile?.location || 'Flexible'}
                  </dd>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                    {dossier.commercialProfile?.openToRelocation ? 'Open to relocation' : 'Preferred region'}
                  </p>
                </div>
                <div>
                  <dt className="text-xs text-[var(--text-secondary)]">Work modes</dt>
                  <dd className="mt-1 text-base font-semibold capitalize text-[var(--text-primary)]">
                    {(dossier.commercialProfile?.preferredWorkModes || ['remote', 'hybrid']).join(', ')}
                  </dd>
                </div>
              </dl>
            </section>

            {/* Live Repository Receipts */}
            <section
              aria-labelledby="repo-receipts-heading"
              className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 sm:p-6"
            >
              <div className="flex items-baseline justify-between">
                <h2
                  id="repo-receipts-heading"
                  className="text-sm font-semibold tracking-tight text-[var(--text-primary)] tabular-nums"
                >
                  Live Repository Receipts ({dossier.repoReceipts?.length || 0})
                </h2>
              </div>

              <div className="mt-4 divide-y divide-[var(--border-color)] border-t border-[var(--border-color)]">
                {(dossier.repoReceipts || []).map((receipt, idx) => {
                  const safeRepo = isSafeExternalUrl(receipt.repoUrl) ? receipt.repoUrl : '';
                  const safeDemo = isSafeExternalUrl(receipt.liveDemoUrl) ? receipt.liveDemoUrl : '';
                  const repoSlug = formatRepoSlug(receipt);
                  const metrics = [
                    receipt.primaryLanguage || null,
                    `${receipt.stars || 0} stars`,
                    `${receipt.forks || 0} forks`,
                    receipt.recentCommitCount ? `${receipt.recentCommitCount} recent commits` : null,
                    receipt.hasReadme ? 'README verified' : null,
                    receipt.hasTests ? 'Tests present' : null,
                  ].filter(Boolean);

                  return (
                    <div key={`${receipt.repoUrl}-${idx}`} className="py-6 first:pt-5 last:pb-0">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="text-base font-semibold text-[var(--text-primary)]">
                            {receipt.title || repoSlug}
                          </h3>
                          <p className="mt-0.5 text-xs text-[var(--text-secondary)] tabular-nums">
                            {repoSlug} ·{' '}
                            <span className="font-medium text-[var(--success)]">
                              {receipt.verificationMode === 'github_live' ? 'Live GitHub verified' : 'Verified repository link'}
                            </span>
                            {receipt.verifiedAt ? ` · ${formatShortDate(receipt.verifiedAt)}` : ''}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium">
                          {safeRepo ? (
                            <a
                              href={safeRepo}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[44px] items-center py-2 text-[var(--color-primary)] transition-colors hover:text-[var(--color-primary-hover)]"
                            >
                              Inspect repo ↗
                            </a>
                          ) : null}
                          {safeDemo ? (
                            <a
                              href={safeDemo}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[44px] items-center py-2 text-[var(--success)] transition-opacity hover:opacity-80"
                            >
                              Live demo{receipt.liveDemoStatus ? ` (HTTP ${receipt.liveDemoStatus})` : ''} ↗
                            </a>
                          ) : null}
                        </div>
                      </div>

                      {receipt.summary ? (
                        <p className="mt-2.5 text-sm leading-relaxed text-[var(--text-secondary)]">
                          {receipt.summary}
                        </p>
                      ) : null}

                      {receipt.architectureHighlight ? (
                        <p className="mt-2.5 text-sm leading-relaxed text-[var(--text-primary)]">
                          <span className="font-medium text-[var(--text-primary)]">Architecture note: </span>
                          {receipt.architectureHighlight}
                        </p>
                      ) : null}

                      {metrics.length > 0 ? (
                        <p className="mt-3 font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                          {metrics.join(' · ')}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 3 Engineering Defense Q&As */}
            <section
              aria-labelledby="defense-qa-heading"
              className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 sm:p-6"
            >
              <h2
                id="defense-qa-heading"
                className="text-sm font-semibold tracking-tight text-[var(--text-primary)] tabular-nums"
              >
                Engineering Defense Q&amp;A (3)
              </h2>

              <ol className="mt-4 divide-y divide-[var(--border-color)] border-t border-[var(--border-color)]">
                {(dossier.defenseQAs || []).map((qa, index) => (
                  <li key={qa.questionId || index} className="py-6 first:pt-5 last:pb-0">
                    <div className="flex items-baseline gap-3">
                      <span className="font-mono text-xs font-semibold text-[var(--color-primary)] tabular-nums">
                        0{index + 1}
                      </span>
                      <div className="min-w-0 flex-1 space-y-2">
                        <p className="font-mono text-xs font-medium capitalize text-[var(--text-secondary)]">
                          {qa.category || 'Engineering defense'}
                        </p>
                        <h3 className="text-base font-medium text-[var(--text-primary)]">
                          {qa.question}
                        </h3>
                        <p className="whitespace-pre-line text-sm leading-relaxed text-[var(--text-secondary)]">
                          {qa.answer}
                        </p>
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          </article>
        ) : null}
      </main>

      {status === 'ready' && dossier ? <FounderActionBar dossier={dossier} /> : null}
    </div>
  );
}
