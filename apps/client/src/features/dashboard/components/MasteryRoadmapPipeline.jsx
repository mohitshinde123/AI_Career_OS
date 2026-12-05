import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

const STAGE_STATUS_STYLES = {
  completed: 'text-[var(--success)]',
  active: 'text-[var(--color-primary)]',
  unlocked: 'text-[var(--warning)]',
  locked: 'text-[var(--text-muted)]',
};

export default function MasteryRoadmapPipeline({
  stages = [],
  roleTitle = 'Target Role',
  isRoadmapReady = false,
}) {
  const completedStages = stages.filter((stage) => stage.status === 'completed').length;

  return (
    <section
      className="overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]"
      aria-labelledby="mastery-pipeline-heading"
    >
      <div className="flex flex-col gap-3 border-b border-[var(--border-color)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <h2
              id="mastery-pipeline-heading"
              className="text-base font-bold tracking-tight text-[var(--text-primary)]"
            >
              6-Stage Mastery Roadmap
            </h2>
            <span className="text-[var(--border-color)]" aria-hidden="true">·</span>
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              {roleTitle}
            </span>
          </div>
          <p className="mt-0.5 mb-0 text-xs text-[var(--text-secondary)]">
            Sequential progression from foundations through production proof and hiring readiness.
          </p>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <span className="font-mono text-xs font-medium tabular-nums text-[var(--text-secondary)]">
            {completedStages}/{stages.length || 6} stages done
          </span>
          <Link
            to="/roadmap"
            className="inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
          >
            <span>{isRoadmapReady ? 'Open Role Tree' : 'Initialize Tree'}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* 6-Stage Pipeline Grid */}
      <ol className="grid grid-cols-1 divide-y divide-[var(--border-color)] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-3 xl:grid-cols-6 xl:divide-x">
        {stages.map((stage) => {
          const to = stage.firstActiveNodeId
            ? `/roadmap?node=${encodeURIComponent(stage.firstActiveNodeId)}`
            : '/roadmap';
          const statusClass = STAGE_STATUS_STYLES[stage.status] || STAGE_STATUS_STYLES.locked;
          const isCurrent = stage.status === 'active';

          return (
            <li
              key={stage.id}
              className={`min-w-0 sm:border-b sm:border-r sm:border-[var(--border-color)] xl:border-b-0 xl:border-r-0 ${
                isCurrent ? 'bg-[var(--bg-elevated)]' : ''
              }`}
            >
              <Link
                to={to}
                className="flex h-full min-h-[116px] flex-col justify-between gap-3 p-4 transition-colors hover:bg-[var(--bg-elevated)]"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono font-semibold tabular-nums text-[var(--text-secondary)]">
                      Stage {stage.stageNumber}
                    </span>
                    <span className={`font-medium whitespace-nowrap ${statusClass}`}>
                      {stage.statusLabel}
                    </span>
                  </div>
                  <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-[var(--text-primary)]">
                    {stage.title}
                  </h3>
                </div>

                <div className="space-y-1.5">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                    <div
                      className={`h-full rounded-full transition-all duration-200 ${
                        stage.status === 'completed'
                          ? 'bg-[var(--success)]'
                          : 'bg-[var(--color-primary)]'
                      }`}
                      style={{ width: `${stage.percent}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                    <span>
                      {stage.totalCount > 0 ? `${stage.completedCount}/${stage.totalCount} nodes` : 'Pending'}
                    </span>
                    <span className="font-semibold text-[var(--text-primary)]">
                      {stage.percent}%
                    </span>
                  </div>
                </div>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
