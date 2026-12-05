import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';

function VelocityAreaChart({ velocity }) {
  const [mode, setMode] = useState('weeks'); // 'weeks' | 'stages'
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const gradientId = useId();

  const isWeeks = mode === 'weeks';
  const points = isWeeks ? (velocity?.weeks?.points || []) : (velocity?.stages || []);
  const activeIdx = hoveredIdx !== null && hoveredIdx < points.length
    ? hoveredIdx
    : Math.max(0, points.length - 1);
  const activePoint = points[activeIdx] || null;

  const width = 560;
  const height = 188;
  const padX = 28;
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

  return (
    <section
      className="flex flex-col justify-between rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]"
      aria-labelledby="velocity-chart-heading"
    >
      <div className="flex flex-col gap-3 border-b border-[var(--border-color)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 id="velocity-chart-heading" className="text-base font-bold tracking-tight text-[var(--text-primary)]">
            Execution velocity
          </h2>
          <p className="mt-0.5 mb-0 text-xs text-[var(--text-secondary)]">
            {isWeeks
              ? 'Recorded roadmap starts, evidence proofs, and completions across the last 6 weeks.'
              : 'Completion percentage across all 6 stages of your active role track.'}
          </p>
        </div>

        {/* Segmented Control: 6 Weeks vs 6 Stages */}
        <div
          className="inline-flex shrink-0 items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-1"
          role="tablist"
          aria-label="Velocity chart view"
        >
          <button
            type="button"
            role="tab"
            aria-selected={isWeeks}
            onClick={() => {
              setMode('weeks');
              setHoveredIdx(null);
            }}
            className={`min-h-[44px] rounded-md px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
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
            className={`min-h-[44px] rounded-md px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              !isWeeks
                ? 'bg-[var(--bg-surface)] text-[var(--color-primary)] ring-1 ring-[var(--border-color)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            6 Stages
          </button>
        </div>
      </div>

      {/* Hover / Focus Telemetry Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] bg-[var(--bg-elevated)] px-5 py-2.5 text-xs">
        {activePoint ? (
          isWeeks ? (
            <>
              <span className="font-medium text-[var(--text-primary)]">
                Week of {activePoint.label}
                <span className="mx-1.5 text-[var(--text-muted)]" aria-hidden="true">·</span>
                <strong className="font-mono tabular-nums text-[var(--color-primary)]">{activePoint.value}</strong> events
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
                <strong className="text-[var(--color-primary)]">{activePoint.value}%</strong> · {activePoint.completed}/{activePoint.total} nodes · {activePoint.statusLabel}
              </span>
            </>
          )
        ) : (
          <span className="text-[var(--text-secondary)]">Hover or focus any point to inspect details</span>
        )}
      </div>

      {/* Interactive SVG Area Chart */}
      <div className="px-4 pt-4 pb-3 sm:px-5">
        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-[188px] w-full min-w-[300px] select-none"
            role="img"
            aria-label={isWeeks ? 'Six-week execution velocity chart' : 'Six-stage completion progress chart'}
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="currentColor" stopOpacity="0.16" />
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
                    x={padX - 6}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-[var(--text-muted)] font-mono text-[10px] tabular-nums"
                  >
                    {isWeeks ? tick : `${tick}%`}
                  </text>
                </g>
              );
            })}

            {/* Area Fill & Leaf Green Line */}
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

            {/* Active Vertical Guideline */}
            {coords[activeIdx] ? (
              <line
                x1={coords[activeIdx].x}
                x2={coords[activeIdx].x}
                y1={padTop}
                y2={padTop + plotH}
                strokeWidth="1"
                strokeDasharray="2 2"
                className="stroke-[var(--color-soft-green)]"
              />
            ) : null}

            {/* Interactive Points & Labels */}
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
                  {/* Generous invisible hit column */}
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
      </div>

      {/* Footer Note */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)] px-5 py-3 text-xs text-[var(--text-secondary)]">
        {isWeeks ? (
          <span>
            6-week total:{' '}
            <strong className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
              {velocity?.weeks?.totalEvents || 0}
            </strong>{' '}
            recorded events
          </span>
        ) : (
          <span>Stage progression calculated directly from completed &amp; verified roadmap nodes.</span>
        )}
        <Link
          to="/roadmap"
          className="font-semibold text-[var(--color-primary)] transition-colors hover:text-[var(--color-primary-hover)]"
        >
          Open Role Tree →
        </Link>
      </div>
    </section>
  );
}

function ClaimedVsEvidencedPanel({ skillComparison, onRecalculate, refreshing }) {
  return (
    <section
      className="flex flex-col justify-between rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]"
      aria-labelledby="claimed-evidenced-heading"
    >
      <div className="flex items-start justify-between gap-3 border-b border-[var(--border-color)] px-5 py-4">
        <div className="min-w-0">
          <h2 id="claimed-evidenced-heading" className="text-base font-bold tracking-tight text-[var(--text-primary)]">
            Claimed vs. Evidenced Skills
          </h2>
          <p className="mt-0.5 mb-0 text-xs text-[var(--text-secondary)]">
            Profile &amp; resume claims compared against verified roadmap proof.
          </p>
        </div>

        {skillComparison.ready && onRecalculate ? (
          <button
            type="button"
            onClick={onRecalculate}
            disabled={refreshing}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Recalculate</span>
          </button>
        ) : null}
      </div>

      {skillComparison.ready ? (
        <div className="flex-1 space-y-5 px-5 py-4">
          {/* Legend */}
          <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-[var(--color-soft-green)]" aria-hidden="true" />
              <span>Claimed (profile / resume)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-[var(--color-primary)]" aria-hidden="true" />
              <span>Evidenced (proven)</span>
            </span>
          </div>

          {/* Overall Paired Bars */}
          <div className="space-y-2 border-b border-[var(--border-color)] pb-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[var(--text-primary)]">Overall role coverage</span>
              <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                {skillComparison.overallClaimedPercent}% claimed ·{' '}
                <strong className="font-semibold text-[var(--text-primary)]">
                  {skillComparison.overallEvidencedPercent}% evidenced
                </strong>
              </span>
            </div>
            <div className="space-y-1.5">
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                <div
                  className="h-full rounded-full bg-[var(--color-soft-green)] transition-all duration-200"
                  style={{ width: `${skillComparison.overallClaimedPercent}%` }}
                />
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                <div
                  className="h-full rounded-full bg-[var(--color-primary)] transition-all duration-200"
                  style={{ width: `${skillComparison.overallEvidencedPercent}%` }}
                />
              </div>
            </div>
          </div>

          {/* Requirement-Tier Paired Comparison Bars */}
          <div className="space-y-3.5">
            {skillComparison.groups.map((group) => (
              <div key={group.key} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[var(--text-primary)]">
                    {group.label}{' '}
                    <span className="font-mono text-[var(--text-muted)] tabular-nums">({group.total})</span>
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                    {group.claimedPercent}% /{' '}
                    <strong className="text-[var(--text-primary)]">{group.evidencedPercent}%</strong>
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-1">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                    <div
                      className="h-full rounded-full bg-[var(--color-soft-green)]"
                      style={{ width: `${group.claimedPercent}%` }}
                    />
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                    <div
                      className="h-full rounded-full bg-[var(--color-primary)]"
                      style={{ width: `${group.evidencedPercent}%` }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-start justify-center gap-3 px-5 py-8">
          <p className="mb-0 text-sm font-medium text-[var(--text-primary)]">
            No role requirements compared yet
          </p>
          <p className="mb-0 text-xs leading-relaxed text-[var(--text-secondary)]">
            Choose a target role track to benchmark your claimed profile and resume skills against verified roadmap evidence.
          </p>
          <Link
            to="/career-selection"
            className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
          >
            Choose target role →
          </Link>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)] px-5 py-3 text-xs text-[var(--text-secondary)]">
        {skillComparison.ready ? (
          <span className="tabular-nums">
            <strong className="font-mono font-semibold text-[var(--color-accent)]">
              {skillComparison.claimedUnverifiedCount}
            </strong>{' '}
            claimed awaiting proof
          </span>
        ) : (
          <span>Deterministic proof verification</span>
        )}
        <Link
          to="/evidence?fastTrack=1"
          className="font-semibold text-[var(--color-primary)] transition-colors hover:text-[var(--color-primary-hover)]"
        >
          Fast-track via GitHub →
        </Link>
      </div>
    </section>
  );
}

export default function VelocityAndSkillsPanel({
  velocity,
  skillComparison,
  onRecalculateSkillGaps,
  refreshing,
}) {
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      <div className="xl:col-span-7">
        <VelocityAreaChart velocity={velocity} />
      </div>
      <div className="xl:col-span-5">
        <ClaimedVsEvidencedPanel
          skillComparison={skillComparison}
          onRecalculate={onRecalculateSkillGaps}
          refreshing={refreshing}
        />
      </div>
    </div>
  );
}
