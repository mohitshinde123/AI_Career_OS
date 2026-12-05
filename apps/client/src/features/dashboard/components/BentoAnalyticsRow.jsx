import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, CheckCircle2, ExternalLink } from 'lucide-react';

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

function SixWeekMomentumChart({ velocity }) {
  const [mode, setMode] = useState('weeks'); // 'weeks' | 'stages'
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const gradientId = useId();

  const isWeeks = mode === 'weeks';
  const points = isWeeks ? (velocity?.weeks?.points || []) : (velocity?.stages || []);
  const activeIdx = hoveredIdx !== null && hoveredIdx < points.length
    ? hoveredIdx
    : Math.max(0, points.length - 1);
  const activePoint = points[activeIdx] || null;

  const width = 580;
  const height = 210;
  const padX = 34;
  const padTop = 18;
  const padBottom = 30;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;

  const rawMax = Math.max(1, ...points.map((pt) => Number(pt.value) || 0));
  const yMax = isWeeks ? Math.max(4, Math.ceil(rawMax / 2) * 2) : 100;

  const coords = points.map((pt, idx) => {
    const x = points.length > 1
      ? padX + (idx / (points.length - 1)) * plotW
      : padX + plotW / 2;
    const ratio = Math.min(1, Math.max(0, (Number(pt.value) || 0) / yMax));
    const y = padTop + plotH - ratio * plotH;
    return { ...pt, idx, x, y };
  });

  const linePath = coords
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');
  const areaPath = coords.length > 0
    ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
    : '';

  const gridTicks = isWeeks ? [0, Math.round(yMax / 2), yMax] : [0, 50, 100];

  const totalWeeklyEvents = Number(velocity?.weeks?.totalEvents || 0);

  return (
    <section
      className="flex h-full flex-col justify-between rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]"
      aria-labelledby="six-week-momentum-heading"
    >
      <div className="flex flex-col gap-3 border-b border-[var(--border-color)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 id="six-week-momentum-heading" className="text-base font-bold tracking-tight text-[var(--text-primary)]">
            Six-week momentum
          </h2>
          <p className="mt-0.5 mb-0 text-xs text-[var(--text-secondary)]">
            {isWeeks
              ? 'Steps started, GitHub proofs added, and milestones completed over the last 6 weeks.'
              : 'Completion percentage across all 6 stages of your career roadmap.'}
          </p>
        </div>

        <div
          className="inline-flex shrink-0 items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-1"
          role="tablist"
          aria-label="Momentum chart mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={isWeeks}
            onClick={() => {
              setMode('weeks');
              setHoveredIdx(null);
            }}
            className={`min-h-[36px] rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
              isWeeks
                ? 'bg-[var(--bg-surface)] text-[var(--color-primary)] ring-1 ring-[var(--border-color)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            6 Weeks
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={!isWeeks}
            onClick={() => {
              setMode('stages');
              setHoveredIdx(null);
            }}
            className={`min-h-[36px] rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
              !isWeeks
                ? 'bg-[var(--bg-surface)] text-[var(--color-primary)] ring-1 ring-[var(--border-color)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            6 Stages
          </button>
        </div>
      </div>

      {/* Interactive Telemetry Readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] bg-[var(--bg-elevated)] px-5 py-2.5 text-xs">
        {activePoint ? (
          isWeeks ? (
            <>
              <span className="font-medium text-[var(--text-primary)]">
                Week of {activePoint.label}
                <span className="mx-1.5 text-[var(--text-muted)]" aria-hidden="true">·</span>
                <strong className="font-mono font-semibold tabular-nums text-[var(--color-primary)]">
                  {activePoint.value}
                </strong>{' '}
                events
              </span>
              <span className="font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                Started {activePoint.started} · Evidence {activePoint.evidence} · Completed {activePoint.completed}
              </span>
            </>
          ) : (
            <>
              <span className="font-medium text-[var(--text-primary)]">
                {activePoint.fullLabel}
              </span>
              <span className="font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                <strong className="text-[var(--color-primary)]">{activePoint.value}%</strong>
                {' · '}
                {activePoint.completed}/{activePoint.total} nodes · {activePoint.statusLabel}
              </span>
            </>
          )
        ) : (
          <span className="text-[var(--text-secondary)]">Hover or focus any point to inspect weekly telemetry.</span>
        )}
      </div>

      {/* SVG Line / Area / Grid Chart */}
      <div className="px-4 pt-4 pb-3 sm:px-5">
        {isWeeks && totalWeeklyEvents === 0 ? (
          <div className="flex h-[210px] flex-col items-center justify-center rounded-lg border border-dashed border-[var(--border-color)] bg-[var(--bg-elevated)] px-6 text-center">
            <p className="mb-3 max-w-md text-sm text-[var(--text-secondary)]">
              No activity logged yet. Start a roadmap step or link a GitHub project to see your weekly progress here.
            </p>
            <Link
              to="/roadmap"
              className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--color-primary)] transition-colors duration-150 hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-active-nav)]"
            >
              Open Roadmap →
            </Link>
          </div>
        ) : (
        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-[210px] w-full min-w-[320px] select-none"
            role="img"
            aria-label={isWeeks ? 'Six-week momentum SVG chart' : 'Six-stage mastery SVG chart'}
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="currentColor" stopOpacity="0.18" />
                <stop offset="100%" stopColor="currentColor" stopOpacity="0.0" />
              </linearGradient>
            </defs>

            {/* Horizontal Hairline Gridlines */}
            {gridTicks.map((tick) => {
              const ratio = tick / yMax;
              const y = padTop + plotH - ratio * plotH;
              return (
                <g key={tick}>
                  <line
                    x1={padX}
                    x2={width - padX}
                    y1={y}
                    y2={y}
                    strokeWidth="1"
                    strokeDasharray={tick === 0 ? undefined : '3 3'}
                    className="stroke-[var(--border-color)]"
                  />
                  <text
                    x={padX - 8}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-[var(--text-muted)] font-mono text-[10px] tabular-nums"
                  >
                    {isWeeks ? tick : `${tick}%`}
                  </text>
                </g>
              );
            })}

            {/* Vertical Hairline Guides */}
            {coords.map((pt) => (
              <line
                key={`v-${pt.id}`}
                x1={pt.x}
                x2={pt.x}
                y1={padTop}
                y2={padTop + plotH}
                strokeWidth="1"
                strokeDasharray={pt.idx === activeIdx ? '2 2' : '1 4'}
                className={
                  pt.idx === activeIdx
                    ? 'stroke-[var(--color-soft-green)]'
                    : 'stroke-[var(--border-color)]'
                }
              />
            ))}

            {/* Leaf Green Area Fill & Line */}
            {areaPath ? (
              <path
                d={areaPath}
                fill={`url(#${gradientId})`}
                className="text-[var(--color-primary)]"
              />
            ) : null}
            {linePath ? (
              <path
                d={linePath}
                fill="none"
                strokeWidth="2.25"
                strokeLinejoin="round"
                strokeLinecap="round"
                className="stroke-[var(--color-primary)]"
              />
            ) : null}

            {/* Interactive Nodes */}
            {coords.map((pt) => {
              const isSelected = pt.idx === activeIdx;
              return (
                <g
                  key={pt.id}
                  tabIndex={0}
                  role="button"
                  aria-label={isWeeks ? `${pt.label}: ${pt.value} events` : `${pt.fullLabel}: ${pt.value}%`}
                  onMouseEnter={() => setHoveredIdx(pt.idx)}
                  onFocus={() => setHoveredIdx(pt.idx)}
                  onClick={() => setHoveredIdx(pt.idx)}
                  className="cursor-pointer focus:outline-none"
                >
                  <rect
                    x={pt.x - 28}
                    y={padTop}
                    width={56}
                    height={plotH + padBottom}
                    fill="transparent"
                  />
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isSelected ? 5 : 3.5}
                    strokeWidth="2"
                    className={
                      isSelected
                        ? 'fill-[var(--color-primary)] stroke-[var(--bg-surface)]'
                        : 'fill-[var(--bg-surface)] stroke-[var(--color-primary)]'
                    }
                  />
                  <text
                    x={pt.x}
                    y={height - 8}
                    textAnchor="middle"
                    className={
                      isSelected
                        ? 'fill-[var(--text-primary)] font-mono text-[10px] font-semibold'
                        : 'fill-[var(--text-muted)] font-mono text-[10px]'
                    }
                  >
                    {pt.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
        )}
      </div>

      {/* Footer Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)] px-5 py-3 text-xs text-[var(--text-secondary)]">
        {isWeeks ? (
          <span>
            6-week total:{' '}
            <strong className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
              {totalWeeklyEvents}
            </strong>{' '}
            logged updates
          </span>
        ) : (
          <span>Calculated directly from your completed and verified roadmap steps.</span>
        )}
        <Link
          to="/roadmap"
          className="font-semibold text-[var(--color-primary)] transition-colors hover:text-[var(--color-primary-hover)] whitespace-nowrap"
        >
          Open Roadmap →
        </Link>
      </div>
    </section>
  );
}

function PortfolioReadinessCheckpointsCard({
  projects,
  milestones,
  evidenceState,
  dossierInbox,
}) {
  const projectItems = (projects?.items || []).slice(0, 3);
  const milestoneItems = (milestones?.items || []).slice(0, 2);
  const portfolio = evidenceState?.portfolioReadiness || null;
  const topMissing = portfolio?.missingRequirements?.slice(0, 2) || [];
  const checkpoints = [
    ...projectItems.map((item) => ({
      nodeId: item.nodeId,
      kind: item.isCapstone ? 'Capstone' : 'Project',
      title: item.title,
      state: item.state,
    })),
    ...milestoneItems.map((item) => ({
      nodeId: item.nodeId,
      kind: String(item.nodeType || 'milestone').replaceAll('_', ' '),
      title: item.title,
      state: item.state,
    })),
  ].slice(0, 4);

  return (
    <section
      className="flex h-full flex-col justify-between rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]"
      aria-labelledby="portfolio-checkpoints-heading"
    >
      <div className="flex items-start justify-between gap-3 border-b border-[var(--border-color)] px-5 py-4">
        <div className="min-w-0">
          <h2 id="portfolio-checkpoints-heading" className="text-base font-bold tracking-tight text-[var(--text-primary)]">
            Portfolio readiness &amp; checkpoints
          </h2>
          <p className="mt-0.5 mb-0 text-xs text-[var(--text-secondary)]">
            Verified projects, missing proof items, and upcoming milestones.
          </p>
        </div>
        <Link
          to="/evidence"
          className="shrink-0 text-xs font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)] whitespace-nowrap"
        >
          Evidence Ledger →
        </Link>
      </div>

      <div className="flex-1 divide-y divide-[var(--border-color)]">
        {/* Portfolio Readiness Score + Missing Proof */}
        {portfolio ? (
          <div className="space-y-3 bg-[var(--bg-elevated)] px-5 py-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-[var(--text-secondary)]">Portfolio score</div>
                <div className="mt-0.5 flex items-baseline gap-2">
                  <span className="font-mono text-2xl font-bold leading-none tabular-nums text-[var(--text-primary)]">
                    {portfolio.overallScore}%
                  </span>
                  <span className="text-xs font-semibold text-[var(--color-primary)]">
                    {portfolio.bandLabel}
                  </span>
                </div>
              </div>
              <Link
                to="/evidence?fastTrack=1"
                className="inline-flex min-h-[36px] items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-active-nav)] hover:text-[var(--color-primary)] whitespace-nowrap"
              >
                Fast-track GitHub
              </Link>
            </div>

            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-color)]">
              <div
                className="h-full rounded-full bg-[var(--color-primary)] transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(0, portfolio.overallScore))}%` }}
              />
            </div>

            {topMissing.length > 0 ? (
              <ul className="space-y-1.5 pt-0.5">
                {topMissing.map((item) => (
                  <li
                    key={item.code}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0 truncate">
                      <span className="font-medium text-[var(--text-primary)]">{item.title}</span>
                      <span className="ml-1.5 font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap text-[var(--success)]">
                        +{item.impactPoints}%
                      </span>
                    </div>
                    <Link
                      to={item.ctaTo || '/evidence'}
                      className="shrink-0 font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)] whitespace-nowrap"
                    >
                      {item.ctaLabel} →
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mb-0 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--success)]">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Core portfolio readiness criteria verified.</span>
              </p>
            )}
          </div>
        ) : null}

        {/* Roadmap Checkpoints */}
        {checkpoints.length > 0 ? (
          <div className="divide-y divide-[var(--border-color)]">
            {checkpoints.map((cp) => (
              <div key={cp.nodeId} className="flex items-center justify-between gap-3 px-5 py-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium capitalize text-[var(--text-secondary)]">
                    {cp.kind}
                  </div>
                  <Link
                    to={`/roadmap?node=${encodeURIComponent(cp.nodeId)}`}
                    className="block truncate text-sm font-semibold text-[var(--text-primary)] transition-colors hover:text-[var(--color-primary)]"
                  >
                    {cp.title}
                  </Link>
                </div>
                <span className={`shrink-0 text-xs font-medium whitespace-nowrap ${STATE_CLASS[cp.state] || 'text-[var(--text-secondary)]'}`}>
                  {STATE_LABEL[cp.state] || 'Not started'}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="px-5 py-6 text-center text-xs text-[var(--text-secondary)]">
            No project or milestone checkpoints configured for this track yet.
          </div>
        )}
      </div>

      {/* Footer: Proof Dossier & Founder Inbox quick telemetry */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)] px-5 py-3 text-xs text-[var(--text-secondary)]">
        {dossierInbox?.isPublished ? (
          <>
            <span className="font-mono text-[11px] tabular-nums">
              {dossierInbox.inquiriesCount} founder {dossierInbox.inquiriesCount === 1 ? 'inquiry' : 'inquiries'}
              {dossierInbox.fastTrackCount > 0 ? ` · ${dossierInbox.fastTrackCount} Fast-Track` : ''}
            </span>
            <Link
              to={`/p/${encodeURIComponent(dossierInbox.handle)}`}
              className="inline-flex items-center gap-1 font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)] whitespace-nowrap"
            >
              <span>/p/{dossierInbox.handle}</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </Link>
          </>
        ) : (
          <>
            <span>Turn verified proofs into a shareable founder dossier.</span>
            <Link
              to="/proof/create"
              className="inline-flex items-center gap-1 font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)] whitespace-nowrap"
            >
              <span>Publish Dossier</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </>
        )}
      </div>
    </section>
  );
}

export default function BentoAnalyticsRow({
  velocity,
  projects,
  milestones,
  evidenceState,
  dossierInbox,
}) {
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      <div className="xl:col-span-7">
        <SixWeekMomentumChart velocity={velocity} />
      </div>
      <div className="xl:col-span-5">
        <PortfolioReadinessCheckpointsCard
          projects={projects}
          milestones={milestones}
          evidenceState={evidenceState}
          dossierInbox={dossierInbox}
        />
      </div>
    </div>
  );
}
