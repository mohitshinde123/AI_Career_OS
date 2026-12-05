import { Link } from 'react-router-dom';

const STATE_LABEL = {
  locked: 'Locked',
  unlocked: 'Available',
  available: 'Available',
  in_progress: 'In progress',
  completed: 'Completed',
  verified: 'Verified',
};

const STATE_CLASS = {
  completed: 'text-[var(--success)]',
  verified: 'text-[var(--success)]',
  in_progress: 'text-[var(--color-primary)]',
  unlocked: 'text-[var(--color-accent)]',
  available: 'text-[var(--color-accent)]',
  locked: 'text-[var(--text-muted)]',
};

export function ActivityMomentumPanel({ history = [] }) {
  if (!Array.isArray(history)) return null;

  const maxEvents = Math.max(0, ...history.map((week) => week.totalEvents || 0));
  const totalEvents = history.reduce((sum, week) => sum + (week.totalEvents || 0), 0);
  const started = history.reduce((sum, week) => sum + (week.startedCount || 0), 0);
  const evidence = history.reduce((sum, week) => sum + (week.evidenceSubmittedCount || 0), 0);
  const completed = history.reduce((sum, week) => sum + (week.completedCount || 0), 0);

  return (
    <section className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]">
      <div className="flex items-start justify-between gap-4 border-b border-[var(--border-color)] px-6 py-4">
        <div>
          <h2 className="text-base font-bold text-[var(--text-primary)]">Six-week momentum</h2>
          <p className="mt-0.5 mb-0 text-xs text-[var(--text-secondary)]">
            Recorded roadmap starts, evidence submissions, and completions.
          </p>
        </div>
        <span className="font-mono text-xs font-medium tabular-nums text-[var(--text-primary)] whitespace-nowrap">
          {totalEvents} events
        </span>
      </div>

      <div className="px-6 py-5">
        {totalEvents > 0 ? (
          <>
            <div
              className="grid h-40 grid-cols-6 items-end gap-3"
              role="list"
              aria-label="Weekly roadmap activity"
            >
              {history.map((week) => {
                const count = week.totalEvents || 0;
                const height = maxEvents ? Math.max(8, Math.round((count / maxEvents) * 100)) : 4;
                return (
                  <div
                    key={week.weekStart}
                    role="listitem"
                    aria-label={`${week.label}: ${count} events`}
                    title={`${week.label}: ${count} events`}
                    className="flex h-full flex-col items-center justify-end gap-1.5"
                  >
                    <span className="font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                      {count || ''}
                    </span>
                    <div className="flex h-28 w-full max-w-[38px] items-end overflow-hidden rounded-md bg-[var(--bg-elevated)]">
                      <span
                        className={`w-full rounded-t-md transition-all duration-200 ${
                          count > 0 ? 'bg-[var(--color-primary)]' : 'bg-[var(--border-color)]'
                        }`}
                        style={{ height: `${count > 0 ? height : 4}%` }}
                      />
                    </div>
                    <span className="text-[11px] text-[var(--text-secondary)] whitespace-nowrap">{week.label}</span>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--border-color)] pt-3 text-xs text-[var(--text-secondary)]">
              <span>Started <strong className="font-mono tabular-nums text-[var(--text-primary)]">{started}</strong></span>
              <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
              <span>Evidence <strong className="font-mono tabular-nums text-[var(--text-primary)]">{evidence}</strong></span>
              <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
              <span>Completed <strong className="font-mono tabular-nums text-[var(--text-primary)]">{completed}</strong></span>
            </div>
          </>
        ) : (
          <div className="py-6 text-center text-sm text-[var(--text-secondary)]">
            No roadmap activity recorded in the last six weeks yet. Start an unlocked node or submit evidence to build momentum.
          </div>
        )}
      </div>
    </section>
  );
}

export function ProjectsAndMilestonesPanel({ projects, milestones, evidenceState = null }) {
  const projectItems = projects?.items || [];
  const milestoneItems = milestones?.items || [];
  const portfolio = evidenceState?.portfolioReadiness || null;
  const topMissing = portfolio?.missingRequirements?.slice(0, 2) || [];

  return (
    <section className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]">
      <div className="flex items-start justify-between gap-4 border-b border-[var(--border-color)] px-6 py-4">
        <div>
          <h2 className="text-base font-bold text-[var(--text-primary)]">Portfolio readiness &amp; checkpoints</h2>
          <p className="mt-0.5 mb-0 text-xs text-[var(--text-secondary)]">
            Verified project depth, missing proof requirements, and roadmap milestones.
          </p>
        </div>
        <Link
          to="/evidence"
          className="text-xs font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)] whitespace-nowrap"
        >
          Evidence Ledger →
        </Link>
      </div>

      {/* Phase 8 Portfolio Readiness + Explicit Missing Requirements */}
      {portfolio ? (
        <div className="border-b border-[var(--border-color)] bg-[var(--bg-elevated)] px-6 py-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-[var(--text-secondary)]">Portfolio readiness</div>
              <div className="mt-0.5 flex items-baseline gap-2">
                <span className="font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                  {portfolio.overallScore}%
                </span>
                <span className="text-xs font-semibold text-[var(--color-primary)]">
                  {portfolio.bandLabel}
                </span>
              </div>
            </div>
            <Link
              to="/evidence?fastTrack=1"
              className="inline-flex min-h-[34px] items-center justify-center rounded-lg border border-[var(--color-soft-green)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--color-primary)] transition-colors hover:bg-[var(--bg-active-nav)] whitespace-nowrap"
            >
              Fast-Track GitHub →
            </Link>
          </div>

          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-color)]">
            <div
              className="h-full rounded-full bg-[var(--color-primary)] transition-all duration-200"
              style={{ width: `${Math.min(100, Math.max(0, portfolio.overallScore))}%` }}
            />
          </div>

          {topMissing.length > 0 ? (
            <div className="space-y-1.5 pt-1">
              <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                What&apos;s missing
              </div>
              <ul className="space-y-1.5">
                {topMissing.map((item) => (
                  <li
                    key={item.code}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-[var(--text-primary)]">{item.title}</span>
                      <span className="ml-1.5 font-mono text-[11px] font-semibold text-[var(--success)]">
                        +{item.impactPoints}%
                      </span>
                    </div>
                    <Link
                      to={item.ctaTo || '/evidence'}
                      className="font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)] whitespace-nowrap shrink-0"
                    >
                      {item.ctaLabel} →
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="mb-0 text-xs font-medium text-[var(--success)]">
              All core portfolio readiness criteria are verified.
            </p>
          )}
        </div>
      ) : null}

      {projectItems.length || milestoneItems.length ? (
        <div className="divide-y divide-[var(--border-color)]">
          {projectItems.map((project) => (
            <div key={project.nodeId} className="flex items-start justify-between gap-4 px-6 py-3.5">
              <div className="min-w-0">
                <div className="text-xs text-[var(--text-secondary)]">
                  {project.isCapstone ? 'Capstone project' : 'Project'}
                </div>
                <Link
                  to={`/roadmap?node=${encodeURIComponent(project.nodeId)}`}
                  className="mt-0.5 block text-sm font-semibold text-[var(--text-primary)] hover:text-[var(--color-primary)]"
                >
                  {project.title}
                </Link>
                {project.description ? (
                  <p className="mt-0.5 mb-0 line-clamp-2 text-xs text-[var(--text-secondary)]">{project.description}</p>
                ) : null}
              </div>
              <span className={`text-xs font-medium whitespace-nowrap ${STATE_CLASS[project.state] || 'text-[var(--text-secondary)]'}`}>
                {STATE_LABEL[project.state] || 'Not started'}
              </span>
            </div>
          ))}

          {milestoneItems.map((milestone) => (
            <div key={milestone.nodeId} className="flex items-start justify-between gap-4 px-6 py-3.5">
              <div className="min-w-0">
                <div className="text-xs capitalize text-[var(--text-secondary)]">
                  {String(milestone.nodeType || 'milestone').replaceAll('_', ' ')}
                </div>
                <Link
                  to={`/roadmap?node=${encodeURIComponent(milestone.nodeId)}`}
                  className="mt-0.5 block text-sm font-semibold text-[var(--text-primary)] hover:text-[var(--color-primary)]"
                >
                  {milestone.title}
                </Link>
              </div>
              <span className={`text-xs font-medium whitespace-nowrap ${STATE_CLASS[milestone.state] || 'text-[var(--text-secondary)]'}`}>
                {STATE_LABEL[milestone.state] || 'Not started'}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="px-6 py-8 text-center text-sm text-[var(--text-secondary)]">
          No project or milestone nodes are currently configured for this roadmap.
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)] px-6 py-3 text-xs text-[var(--text-secondary)]">
        <span>Verified projects and completed proofs can be imported directly into Resume Studio.</span>
        <Link to="/resumes" className="font-medium text-[var(--color-primary)] hover:text-[var(--color-primary-hover)] whitespace-nowrap">
          Open Resume Studio →
        </Link>
      </div>
    </section>
  );
}
