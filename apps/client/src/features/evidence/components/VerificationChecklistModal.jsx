import { useEffect } from 'react';
import { CheckCircle2, Circle, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { ArtifactTypeIcon } from '../../../components/ui/ArtifactTypeIcon.jsx';
import { formatArtifactType } from '../../../utils/formatters.js';
import { isSafeHttpsUrl } from './evidence-helpers.js';

export default function VerificationChecklistModal({
  open,
  item = null,
  running = false,
  onClose,
  onConfirmRun,
}) {
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !running) {
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, running, onClose]);

  if (!open || !item) return null;

  const github = item.artifacts?.github || null;
  const hasRepo = isSafeHttpsUrl(github?.repoUrl);
  const hasLiveUrl = isSafeHttpsUrl(item.artifacts?.liveUrl);
  const hasRefUrl = isSafeHttpsUrl(item.artifacts?.referenceUrl);
  const artifactMeta = formatArtifactType(item.evidenceType);

  const checklist = [
    {
      id: 'reachability',
      label: 'Public Artifact Reachability',
      detail: hasRepo
        ? `Verify ${github.owner && github.repo ? `${github.owner}/${github.repo}` : 'GitHub repository'} returns HTTP 200 and is public.`
        : hasLiveUrl || hasRefUrl
          ? 'Verify submitted HTTPS link resolves cleanly without auth wall.'
          : 'Requires a public HTTPS link or repository URL.',
      ready: hasRepo || hasLiveUrl || hasRefUrl,
    },
    {
      id: 'commits',
      label: 'Commit History & Authorship Signal',
      detail: hasRepo
        ? 'Inspect recent commits, timestamps, and contributor authorship alignment.'
        : 'Skipped for non-repository artifacts.',
      ready: hasRepo,
    },
    {
      id: 'readme',
      label: 'README & Architecture Documentation',
      detail: 'Check for structured README, setup instructions, and technical clarity.',
      ready: Boolean(github?.readmePresent || hasRepo),
    },
    {
      id: 'live',
      label: 'Stack Alignment & Live Demo Check',
      detail: hasLiveUrl
        ? 'Verify live deployment URL reachability alongside detected languages.'
        : 'Match detected repository languages against active Career Roadmap skills.',
      ready: hasLiveUrl || hasRepo,
    },
  ];

  const isAlreadyVerified =
    item.verification?.tier === 'system_verified' ||
    item.verification?.tier === 'externally_validated';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#151C17]/55 p-4 backdrop-blur-[2px]"
      onClick={() => {
        if (!running) onClose?.();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="verification-checklist-title"
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-color)] px-5 py-4">
          <div className="min-w-0">
            <p className="mb-1 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-primary)]">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Automated Verification Check</span>
            </p>
            <h2
              id="verification-checklist-title"
              className="m-0 truncate text-base font-bold tracking-tight text-[var(--text-primary)]"
            >
              {item.title}
            </h2>
            <p className="mb-0 mt-1 inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
              <ArtifactTypeIcon iconName={artifactMeta.iconName} className="h-3.5 w-3.5" />
              <span>{artifactMeta.label}</span>
              {item.verification?.score > 0 ? (
                <span className="font-mono tabular-nums">· Current score: {item.verification.score}/100</span>
              ) : null}
            </p>
          </div>

          <button
            type="button"
            disabled={running}
            onClick={onClose}
            aria-label="Close verification checklist"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-4 px-5 py-4">
          <p className="mb-0 text-xs leading-relaxed text-[var(--text-secondary)]">
            {isAlreadyVerified
              ? 'Re-running verification refreshes your deterministic rubric score and syncs any new commits or live demo updates.'
              : 'TalentBridge runs four deterministic checks to verify your proof artifact and credit matched roadmap skills.'}
          </p>

          <ul className="divide-y divide-[var(--border-color)] rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)]">
            {checklist.map((check) => (
              <li key={check.id} className="flex items-start gap-2.5 px-3.5 py-2.5 text-xs">
                {check.ready ? (
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]"
                    aria-hidden="true"
                  />
                ) : (
                  <Circle
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0">
                  <div className="font-semibold text-[var(--text-primary)]">
                    {check.label}
                  </div>
                  <div className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    {check.detail}
                  </div>
                </div>
              </li>
            ))}
          </ul>

          <div className="flex items-center justify-end gap-2.5 border-t border-[var(--border-color)] pt-4">
            <button
              type="button"
              disabled={running}
              onClick={onClose}
              className="inline-flex h-10 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={running}
              onClick={() => onConfirmRun?.(item.id)}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${running ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>{running ? 'Running check…' : isAlreadyVerified ? 'Run Re-check' : 'Run Verification Check'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
