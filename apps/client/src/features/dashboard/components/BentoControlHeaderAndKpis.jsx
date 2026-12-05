import { Link } from 'react-router-dom';
import { FileBadge2 } from 'lucide-react';
import { StatusBadge } from '../../../components/ui/StatusBadge.jsx';
import { deriveDashboardKpis } from '../dashboard-helpers.js';

function KpiMetricCard({ metric }) {
  return (
    <article
      className={`flex h-full flex-col justify-between rounded-xl border bg-[var(--bg-surface)] p-3.5 sm:p-4 ${
        metric.isPrimary
          ? 'border-[var(--color-soft-green)] ring-1 ring-[var(--color-soft-green)]/30'
          : 'border-[var(--border-color)]'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--text-secondary)]">
          {metric.title}
        </span>
        <StatusBadge status={metric.badgeStatus} label={metric.badgeLabel} />
      </div>

      <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="font-mono text-2xl font-bold leading-none tabular-nums text-[var(--text-primary)]">
          {metric.value}
        </span>
        <span className="font-mono text-xs font-medium tabular-nums text-[var(--text-secondary)]">
          {metric.denominator}
        </span>
      </div>

      <p
        className="mt-2 mb-0 truncate text-xs text-[var(--text-secondary)]"
        title={metric.subtext}
      >
        {metric.subtext}
      </p>

      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            metric.isPrimary
              ? 'bg-[var(--color-primary)]'
              : metric.percent >= 80
                ? 'bg-[var(--success)]'
                : 'bg-[var(--color-secondary)]'
          }`}
          style={{ width: `${Math.min(100, Math.max(0, metric.percent))}%` }}
        />
      </div>
    </article>
  );
}

export default function BentoControlHeaderAndKpis({
  displayName,
  dateLabel,
  viewModel,
  evidenceState,
}) {
  const { currentGoal } = viewModel.controlStrip;
  const { dossierInbox } = viewModel;
  const kpis = deriveDashboardKpis({ viewModel, evidenceState });

  return (
    <div className="space-y-4">
      {/* Compact Header — Zero redundant eyebrow stack */}
      <header className="flex flex-col gap-3 border-b border-[var(--border-color)] pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-[26px]">
            Welcome back, {displayName}
          </h1>
          <p className="mt-1 mb-0 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-[var(--text-secondary)]">
            <span className="font-medium text-[var(--text-primary)]">
              {currentGoal.roleTitle}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-xs tabular-nums">{dateLabel}</span>
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Link
            to="/roles"
            className="inline-flex h-10 items-center justify-center whitespace-nowrap rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            {currentGoal.hasCanonicalGoal ? 'Switch Role' : 'Select Role'}
          </Link>
          <Link
            to="/proof/create"
            className="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            <FileBadge2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
            <span>{dossierInbox.isPublished ? 'Proof Dossier' : 'Preview Draft Dossier'}</span>
          </Link>
        </div>
      </header>

      {/* 4 Uniform-Height KPI Cards */}
      <section
        aria-label="Career readiness KPIs"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <KpiMetricCard metric={kpis.careerReadiness} />
        <KpiMetricCard metric={kpis.roadmapProgress} />
        <KpiMetricCard metric={kpis.verifiedProofs} />
        <KpiMetricCard metric={kpis.skillCoverage} />
      </section>
    </div>
  );
}
