import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  Clock,
  Copy,
  ExternalLink,
  FileCode2,
  FileText,
  Flame,
  Globe,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { StatusBadge } from '../../../components/ui/StatusBadge.jsx';
import { isSafeExternalUrl } from '../../../lib/url-safety.js';
import {
  formatArtifactType,
  formatRelativeTime,
  getSemanticScoreTone,
} from '../../../utils/formatters.js';
import {
  countVerifiedProofs,
  deriveDossierCardState,
  deriveNextActionRoiPills,
  selectCompactRoadmapPhases,
  selectEvidencePreview,
  selectTopSkillGaps,
} from '../dashboard-helpers.js';

function GitHubMark({ className = 'h-4 w-4 shrink-0' }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
    </svg>
  );
}

function ArtifactIcon({ iconName }) {
  if (iconName === 'Github') {
    return <GitHubMark className="h-4 w-4 shrink-0 text-[var(--text-primary)]" />;
  }
  if (iconName === 'Globe') {
    return <Globe className="h-4 w-4 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />;
  }
  if (iconName === 'FileText') {
    return <FileText className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />;
  }
  return <FileCode2 className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />;
}

const ROI_PILL_STYLES = {
  emerald:
    'border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] text-[var(--success)]',
  cobalt:
    'border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] text-[var(--color-primary)]',
  neutral:
    'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-primary)]',
};

function RoiPillIcon({ id }) {
  if (id === 'impact') return <TrendingUp className="h-3 w-3 shrink-0" aria-hidden="true" />;
  if (id === 'effort') return <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />;
  return <Flame className="h-3 w-3 shrink-0" aria-hidden="true" />;
}

function PriorityNextActionCard({
  nextBestAction,
  onRefreshNextBestAction,
  onDismissNextBestAction,
}) {
  const [refreshingNba, setRefreshingNba] = useState(false);
  const [dismissingNba, setDismissingNba] = useState(false);
  const roiPills = deriveNextActionRoiPills(nextBestAction);

  async function handleRefresh() {
    if (!onRefreshNextBestAction || refreshingNba) return;
    setRefreshingNba(true);
    try {
      await onRefreshNextBestAction();
    } finally {
      setRefreshingNba(false);
    }
  }

  async function handleDismiss() {
    if (!onDismissNextBestAction || !nextBestAction?.actionId || dismissingNba) return;
    setDismissingNba(true);
    try {
      await onDismissNextBestAction(nextBestAction.actionId, 'not_now');
    } finally {
      setDismissingNba(false);
    }
  }

  return (
    <section
      aria-label="Priority next action"
      className="rounded-xl border border-[var(--color-soft-green)] bg-[var(--bg-surface)] p-4 sm:p-5"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-primary)]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Priority Next Action</span>
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {roiPills.map((pill) => (
                <span
                  key={pill.id}
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium whitespace-nowrap tabular-nums ${ROI_PILL_STYLES[pill.tone]}`}
                >
                  <RoiPillIcon id={pill.id} />
                  <span>{pill.label}</span>
                </span>
              ))}
            </div>
          </div>

          <h2 className="font-display text-base font-bold tracking-tight text-[var(--text-primary)]">
            {nextBestAction?.title}
          </h2>

          <p className="mb-0 text-sm leading-relaxed text-[var(--text-secondary)]">
            {nextBestAction?.reason}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:pt-1">
          {onRefreshNextBestAction ? (
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshingNba}
              title="Refresh priority action"
              aria-label="Refresh priority next action"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${refreshingNba ? 'animate-spin' : ''}`} aria-hidden="true" />
            </button>
          ) : null}

          {nextBestAction?.canDismiss && onDismissNextBestAction ? (
            <button
              type="button"
              onClick={handleDismiss}
              disabled={dismissingNba}
              title="Skip for now"
              aria-label="Dismiss priority next action"
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-50"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Skip</span>
            </button>
          ) : null}

          <Link
            to={nextBestAction?.ctaTo || '/roadmap'}
            className="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-1"
          >
            <span>{nextBestAction?.ctaLabel || 'Open next step'}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}

function EvidenceLedgerPreviewCard({ evidenceState }) {
  const { items, showGhostSlot } = selectEvidencePreview(evidenceState, 3);

  return (
    <section
      aria-labelledby="evidence-ledger-preview-title"
      className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border-color)] px-4 py-3.5 sm:px-5">
        <div className="min-w-0">
          <h2
            id="evidence-ledger-preview-title"
            className="font-display text-base font-bold tracking-tight text-[var(--text-primary)]"
          >
            Evidence Ledger
          </h2>
          <p className="mt-0.5 mb-0 text-xs text-[var(--text-secondary)]">
            Recent project audits, rubric scores, and live deployment links.
          </p>
        </div>
        <Link
          to="/evidence"
          className="shrink-0 rounded text-xs font-semibold whitespace-nowrap text-[var(--color-primary)] transition-colors hover:text-[var(--color-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
        >
          View all →
        </Link>
      </div>

      <div className="space-y-2.5 p-4 sm:p-5">
        {items.map((item) => {
          const artifactMeta = formatArtifactType(item.evidenceType);
          const safeRepo = isSafeExternalUrl(item.repoUrl) ? item.repoUrl : '';
          const safeLive = isSafeExternalUrl(item.liveUrl) ? item.liveUrl : '';
          const scoreTone = item.score !== null ? getSemanticScoreTone(item.score) : null;

          return (
            <div
              key={item.id}
              className="flex flex-col gap-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)]">
                  <ArtifactIcon iconName={artifactMeta.iconName} />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to="/evidence"
                      className="truncate text-sm font-semibold text-[var(--text-primary)] transition-colors hover:text-[var(--color-primary)]"
                    >
                      {item.title}
                    </Link>
                    <StatusBadge status={item.status} />
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[var(--text-secondary)]">
                    <span>{artifactMeta.label}</span>
                    {item.verifiedAt ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-[11px] tabular-nums">
                          {formatRelativeTime(item.verifiedAt)}
                        </span>
                      </>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                {item.score !== null && scoreTone ? (
                  <span
                    className={`rounded-md border px-2 py-1 font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${scoreTone.badgeClass}`}
                  >
                    {item.score}/100
                  </span>
                ) : null}

                {safeRepo ? (
                  <a
                    href={safeRepo}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open GitHub repository for ${item.title}`}
                    title="Open GitHub repository"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--color-soft-green)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                  >
                    <GitHubMark className="h-3.5 w-3.5" />
                  </a>
                ) : null}

                {safeLive ? (
                  <a
                    href={safeLive}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open live deployment for ${item.title}`}
                    title="Open live deployment"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--color-soft-green)] hover:text-[var(--color-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                ) : null}
              </div>
            </div>
          );
        })}

        {showGhostSlot ? (
          <Link
            to="/evidence?fastTrack=1"
            className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-[var(--border-color)] bg-[var(--bg-elevated)] px-4 py-3.5 transition-colors hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-active-nav)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--color-primary)]">
                <Plus className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="mb-0 text-xs font-semibold text-[var(--text-primary)]">
                  Add verified project proof
                </p>
                <p className="mt-0.5 mb-0 text-[11px] text-[var(--text-secondary)]">
                  Link a GitHub repo or live deployment to boost Career Readiness.
                </p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
          </Link>
        ) : null}
      </div>
    </section>
  );
}

function TopSkillGapsWidget({ skillGapState, onRefreshGaps, refreshing }) {
  const gaps = selectTopSkillGaps(skillGapState, 4);

  return (
    <section
      id="skill-gap-engine-heading"
      aria-labelledby="top-skill-gaps-title"
      className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border-color)] px-4 py-3.5 sm:px-5">
        <div className="min-w-0">
          <h2
            id="top-skill-gaps-title"
            className="font-display text-base font-bold tracking-tight text-[var(--text-primary)]"
          >
            Top Skill Gaps
          </h2>
          <p className="mt-0.5 mb-0 text-xs text-[var(--text-secondary)]">
            Highest-weight skills to verify next for your target role.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {onRefreshGaps ? (
            <button
              type="button"
              onClick={onRefreshGaps}
              disabled={refreshing}
              aria-label="Recalculate skill gaps"
              title="Recalculate skill gaps"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            </button>
          ) : null}
          <Link
            to="/roadmap"
            className="rounded text-xs font-semibold whitespace-nowrap text-[var(--color-primary)] transition-colors hover:text-[var(--color-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            Full roadmap →
          </Link>
        </div>
      </div>

      {gaps.length > 0 ? (
        <div className="divide-y divide-[var(--border-color)]">
          {gaps.map((gap) => (
            <div key={gap.id} className="space-y-2 px-4 py-3 sm:px-5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                    {gap.skillName}
                  </span>
                  <StatusBadge status={gap.badgeStatus} label={gap.badgeLabel} />
                </div>
                <span className="shrink-0 font-mono text-xs font-medium tabular-nums text-[var(--text-secondary)]">
                  {gap.progressPercent}%
                </span>
              </div>

              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                <div
                  className={`h-full rounded-full ${
                    gap.progressPercent >= 40
                      ? 'bg-[var(--color-accent)]'
                      : 'bg-[var(--color-primary)]'
                  }`}
                  style={{ width: `${Math.max(6, gap.progressPercent)}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                  {gap.requirementLabel}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {gap.actions.map((action) => (
                    <Link
                      key={action.label}
                      to={action.to}
                      className="inline-flex h-7 items-center rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-[11px] font-medium whitespace-nowrap text-[var(--text-primary)] transition-colors hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-active-nav)] hover:text-[var(--color-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                    >
                      {action.label}
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] text-[var(--success)]">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="mt-3 mb-1 text-sm font-semibold text-[var(--text-primary)]">
            No open skill gaps detected
          </p>
          <p className="mb-4 max-w-sm text-xs text-[var(--text-secondary)]">
            Select a published role track or audit a GitHub project to keep your verified skill coverage up to date.
          </p>
          <Link
            to="/roles"
            className="inline-flex h-9 items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            Browse Role Marketplace →
          </Link>
        </div>
      )}
    </section>
  );
}

function ActiveRoadmapCard({ stagesPipeline, roleTitle }) {
  const phases = selectCompactRoadmapPhases(stagesPipeline);

  return (
    <section
      aria-labelledby="active-roadmap-title"
      className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border-color)] px-4 py-3.5 sm:px-5">
        <div className="min-w-0">
          <h2
            id="active-roadmap-title"
            className="font-display text-base font-bold tracking-tight text-[var(--text-primary)]"
          >
            Active Roadmap
          </h2>
          <p className="mt-0.5 mb-0 truncate text-xs text-[var(--text-secondary)]">
            {roleTitle || '5-phase structured progression'}
          </p>
        </div>
        <Link
          to="/roadmap"
          className="shrink-0 rounded text-xs font-semibold whitespace-nowrap text-[var(--color-primary)] transition-colors hover:text-[var(--color-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
        >
          Open →
        </Link>
      </div>

      <div className="relative divide-y divide-[var(--border-color)]">
        {phases.map((phase) => (
          <Link
            key={phase.id}
            to={phase.to}
            className="block px-4 py-3 transition-colors hover:bg-[var(--bg-elevated)] focus-visible:bg-[var(--bg-elevated)] focus-visible:outline-none sm:px-5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="font-mono text-[11px] font-semibold tabular-nums text-[var(--text-secondary)]">
                  0{phase.phaseNumber}
                </span>
                <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                  {phase.title}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                  {phase.completedCount}/{phase.totalCount}
                </span>
                <StatusBadge status={phase.badgeStatus} />
              </div>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
              <div
                className={`h-full rounded-full ${
                  phase.badgeStatus === 'completed'
                    ? 'bg-[var(--success)]'
                    : 'bg-[var(--color-primary)]'
                }`}
                style={{ width: `${phase.percent}%` }}
              />
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

function PublicProofDossierCard({ readinessScore, verifiedProofCount, dossierInbox }) {
  const [copied, setCopied] = useState(false);
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://talentbridge.app';
  const dossier = deriveDossierCardState({
    readinessScore,
    verifiedProofCount,
    dossierInbox,
    origin,
  });

  async function handleCopyShareUrl() {
    if (!dossier.shareUrl || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(dossier.shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable in restricted context
    }
  }

  return (
    <section
      aria-labelledby="public-proof-dossier-title"
      className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2
            id="public-proof-dossier-title"
            className="font-display text-base font-bold tracking-tight text-[var(--text-primary)]"
          >
            Public Proof Dossier
          </h2>
          <p className="mt-1 mb-0 text-xs leading-relaxed text-[var(--text-secondary)]">
            {dossier.coachingCopy}
          </p>
        </div>
        <StatusBadge status={dossier.status} label={dossier.statusLabel} showDot />
      </div>

      {!dossier.isRecruiterReady ? (
        <div className="mt-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
              <Lock className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
              <span>Recruiter-Ready threshold</span>
            </span>
            <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
              {dossier.readinessScore}% / {dossier.threshold}%
            </span>
          </div>
          <div className="relative mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-color)]">
            <div
              className="h-full rounded-full bg-[var(--color-primary)]"
              style={{ width: `${Math.min(100, Math.round((dossier.readinessScore / dossier.threshold) * 100))}%` }}
            />
          </div>
        </div>
      ) : null}

      {/* Compact Copyable Dossier URL Bar */}
      <div className="mt-3.5 space-y-1.5">
        <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
          <span>{dossier.isRecruiterReady ? 'Public share URL' : 'Private draft URL'}</span>
          {!dossier.hasCustomHandle ? (
            <Link
              to="/proof/create"
              className="font-medium text-[var(--color-primary)] hover:text-[var(--color-primary-hover)]"
            >
              Claim handle
            </Link>
          ) : null}
        </div>
        <div className="flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-1.5">
          <code className="min-w-0 flex-1 truncate px-2 font-mono text-xs text-[var(--text-primary)]">
            {dossier.shareUrl}
          </code>
          <button
            type="button"
            onClick={handleCopyShareUrl}
            aria-label="Copy dossier URL"
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-active-nav)] hover:text-[var(--color-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-[var(--success)]" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <Link
          to={dossier.ctaTo}
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
        >
          <span>{dossier.ctaLabel}</span>
        </Link>

        {dossier.isRecruiterReady && dossier.isPublished ? (
          <Link
            to={dossier.sharePath}
            className="inline-flex items-center gap-1 rounded text-xs font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            <span>Open live link</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        ) : (
          <Link
            to="/evidence?fastTrack=1"
            className="rounded text-xs font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            Add verified proof →
          </Link>
        )}
      </div>
    </section>
  );
}

export default function DashboardBentoGrid({
  viewModel,
  skillGapState,
  evidenceState,
  onRefreshNextBestAction,
  onDismissNextBestAction,
  onRefreshGaps,
  refreshingGaps,
}) {
  const readinessScore = viewModel?.controlStrip?.whereYouAre?.score ?? 0;
  const roleTitle = viewModel?.controlStrip?.currentGoal?.roleTitle || '';
  const verifiedProofCount = countVerifiedProofs(evidenceState);

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12 lg:gap-5">
      {/* Left 8 Columns: Priority Next Action -> Evidence Ledger Preview -> Top Skill Gaps */}
      <div className="min-w-0 space-y-4 sm:space-y-5 lg:col-span-8">
        <PriorityNextActionCard
          nextBestAction={viewModel?.controlStrip?.nextBestAction}
          onRefreshNextBestAction={onRefreshNextBestAction}
          onDismissNextBestAction={onDismissNextBestAction}
        />
        <EvidenceLedgerPreviewCard evidenceState={evidenceState} />
        <TopSkillGapsWidget
          skillGapState={skillGapState}
          onRefreshGaps={onRefreshGaps}
          refreshing={refreshingGaps}
        />
      </div>

      {/* Right 4 Columns: Single Compact 5-Phase Active Roadmap -> Public Proof Dossier */}
      <div className="min-w-0 space-y-4 sm:space-y-5 lg:col-span-4">
        <ActiveRoadmapCard
          stagesPipeline={viewModel?.stagesPipeline}
          roleTitle={roleTitle}
        />
        <PublicProofDossierCard
          readinessScore={readinessScore}
          verifiedProofCount={verifiedProofCount}
          dossierInbox={viewModel?.dossierInbox}
        />
      </div>
    </div>
  );
}
