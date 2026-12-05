import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, RefreshCw, X } from 'lucide-react';
import { PROFILE_ENUM_LABELS } from '../../../utils/formatters.js';
import { WEEKLY_HOURS_OPTIONS } from './roadmap-tree-helpers.js';

const LEVEL_OPTIONS = Object.entries(PROFILE_ENUM_LABELS.experienceLevel);

export default function RegenerateRoadmapModal({
  open,
  onClose,
  roleTitle = '',
  initialLevel = 'mid',
  initialWeeklyHours = 8,
  initialKeepProofs = true,
  submitting = false,
  onConfirm,
}) {
  const [targetLevel, setTargetLevel] = useState(initialLevel);
  const [weeklyHours, setWeeklyHours] = useState(initialWeeklyHours);
  const [keepVerifiedProofs, setKeepVerifiedProofs] = useState(initialKeepProofs);

  useEffect(() => {
    if (!open) return undefined;
    setTargetLevel(initialLevel || 'mid');
    setWeeklyHours(initialWeeklyHours || 8);
    setKeepVerifiedProofs(initialKeepProofs !== false);

    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !submitting) {
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, initialLevel, initialWeeklyHours, initialKeepProofs, submitting, onClose]);

  if (!open) return null;

  function handleSubmit(event) {
    event.preventDefault();
    onConfirm?.({
      targetLevel,
      weeklyHours: Number(weeklyHours) || 8,
      keepVerifiedProofs,
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#151C17]/55 p-4 backdrop-blur-[2px]"
      onClick={() => {
        if (!submitting) onClose?.();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="regenerate-roadmap-title"
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-color)] px-5 py-4">
          <div className="min-w-0">
            <p className="mb-1 text-xs font-medium text-[var(--color-primary)]">
              Safe roadmap rebuild
            </p>
            <h2
              id="regenerate-roadmap-title"
              className="m-0 text-base font-bold tracking-tight text-[var(--text-primary)]"
            >
              Generate New Roadmap
            </h2>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-5 py-4">
          <div className="flex items-start gap-2.5 rounded-lg border border-[var(--warning)]/35 bg-[var(--warning)]/10 px-3.5 py-2.5 text-xs text-[var(--text-primary)]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]" aria-hidden="true" />
            <p className="mb-0 leading-relaxed">
              Regenerating syncs your roadmap to the latest published Role Tree and updates pacing. Your verified Evidence Ledger items stay protected.
            </p>
          </div>

          {/* Target Role */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                Target Role
              </span>
              <Link
                to="/roles"
                onClick={onClose}
                className="text-xs font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)]"
              >
                Switch role in Marketplace →
              </Link>
            </div>
            <div className="flex h-10 items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-sm font-medium text-[var(--text-primary)]">
              {roleTitle || 'Current target role'}
            </div>
          </div>

          {/* Level & Weekly Hours */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="regen-level"
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                Target Level
              </label>
              <select
                id="regen-level"
                value={targetLevel}
                onChange={(event) => setTargetLevel(event.target.value)}
                className="h-10 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
              >
                {LEVEL_OPTIONS.map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="regen-hours"
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                Weekly Commitment
              </label>
              <select
                id="regen-hours"
                value={weeklyHours}
                onChange={(event) => setWeeklyHours(Number(event.target.value))}
                className="h-10 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 font-mono text-xs font-medium tabular-nums text-[var(--text-primary)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
              >
                {WEEKLY_HOURS_OPTIONS.map((hrs) => (
                  <option key={hrs} value={hrs}>
                    {hrs} hrs/wk
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Keep Verified Proofs Checkbox */}
          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 text-xs">
            <input
              type="checkbox"
              checked={keepVerifiedProofs}
              onChange={(event) => setKeepVerifiedProofs(event.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-[var(--border-color)] bg-[var(--input-bg)] text-[var(--color-primary)] accent-[var(--color-primary)] focus:ring-2 focus:ring-[var(--focus-ring)]"
            />
            <span>
              <strong className="block font-semibold text-[var(--text-primary)]">
                Keep completed verified proofs
              </strong>
              <span className="mt-0.5 block text-[var(--text-secondary)]">
                Carry forward verified GitHub repos, assessments, and credited milestones into the updated plan.
              </span>
            </span>
          </label>

          {/* Footer: Neutral outline Cancel + single primary CTA */}
          <div className="flex items-center justify-end gap-2.5 border-t border-[var(--border-color)] pt-4">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="inline-flex h-10 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${submitting ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>{submitting ? 'Regenerating…' : 'Regenerate Roadmap'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
