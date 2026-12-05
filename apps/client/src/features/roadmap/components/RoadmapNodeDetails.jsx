import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Drawer } from 'vaul';
import { X } from 'lucide-react';
import { apiRequest } from '../../../lib/api.js';
import { ArtifactTypeIcon } from '../../../components/ui/ArtifactTypeIcon.jsx';
import StatusBadge from '../../../components/ui/StatusBadge.jsx';
import { formatArtifactType } from '../../../utils/formatters.js';
import VerificationLadder from '../../evidence/components/VerificationLadder.jsx';
import {
  formatShortDate,
  getTierMeta,
  isSafeHttpsUrl,
} from '../../evidence/components/evidence-helpers.js';
import {
  STATE_LABELS,
  TYPE_LABELS,
  formatEffort,
  makeIdempotencyKey,
} from './roadmap-constants.js';
import { buildCoachDeepLink, buildEvidencePrefillState } from './roadmap-tree-helpers.js';

const STATE_DOT_ICON = {
  verified: { icon: '★', tone: 'text-[var(--success)]' },
  completed: { icon: '✓', tone: 'text-[var(--success)]' },
  in_progress: { icon: '●', tone: 'text-[var(--warning)]' },
  unlocked: { icon: '○', tone: 'text-[var(--color-primary)]' },
  locked: { icon: '🔒', tone: 'text-[var(--text-muted)]' },
};

export function MobileNodeDrawer({ open, title, onClose, children }) {
  return (
    <Drawer.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose?.();
      }}
      shouldScaleBackground={false}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-[#151C17]/55 backdrop-blur-[2px] lg:hidden" />
        <Drawer.Content className="fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] flex-col rounded-t-2xl border-t border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xl outline-none lg:hidden">
          <div className="mx-auto mt-3 mb-1.5 h-1.5 w-12 shrink-0 rounded-full bg-[var(--border-color)]" />
          <div className="flex items-center justify-between gap-3 border-b border-[var(--border-color)] px-4 pb-3 pt-1">
            <div className="min-w-0">
              <Drawer.Title className="m-0 truncate text-xs font-semibold text-[var(--text-secondary)]">
                {title ? `Activity: ${title}` : 'Activity Inspector'}
              </Drawer.Title>
              <Drawer.Description className="sr-only">
                Inspect node status, prerequisites, and submit verification evidence.
              </Drawer.Description>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close activity inspector"
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-4 pb-6">{children}</div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

export default function RoadmapNodeDetails({
  node,
  roadmapId,
  roleTitle = '',
  getToken,
  onChanged,
  onError,
  dependencyInfo = null,
  onSelectNode,
  onSubmitProof,
  isNextBestAction = false,
  nextBestAction = null,
  previousNodeTitle = '',
  onNavigateBack,
  embedded = false,
}) {
  const [evidenceText, setEvidenceText] = useState('');
  const [composerMode, setComposerMode] = useState('self_report');
  const [referenceUrl, setReferenceUrl] = useState('');
  const [githubRepoUrl, setGithubRepoUrl] = useState('');
  const [liveUrl, setLiveUrl] = useState('');
  const [showUpgradeForm, setShowUpgradeForm] = useState(false);

  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyItems, setHistoryItems] = useState([]);
  const [historyHighestTier, setHistoryHighestTier] = useState('none');
  const [reverifyingId, setReverifyingId] = useState('');

  const [saving, setSaving] = useState(false);
  const [localError, setLocalError] = useState('');

  const loadNodeHistory = useCallback(
    async (signal) => {
      if (!roadmapId || !node?.nodeId) {
        setHistoryItems([]);
        setHistoryHighestTier('none');
        return;
      }
      setHistoryLoading(true);
      try {
        const token = await getToken();
        const result = await apiRequest(
          `/roadmaps/${roadmapId}/nodes/${encodeURIComponent(node.nodeId)}/evidence`,
          { token, signal },
        );
        setHistoryItems(result?.items || []);
        setHistoryHighestTier(result?.highestTier || node?.highestEvidenceTier || 'none');
      } catch (err) {
        if (err?.name !== 'AbortError') {
          setHistoryItems([]);
          setHistoryHighestTier(node?.highestEvidenceTier || 'none');
        }
      } finally {
        setHistoryLoading(false);
      }
    },
    [roadmapId, node?.nodeId, node?.highestEvidenceTier, getToken],
  );

  useEffect(() => {
    const requiredTypes = (node?.requiredEvidence || [])
      .filter((item) => item.required !== false)
      .map((item) => item.evidenceType);

    setEvidenceText('');
    if (node?.nodeType === 'project') {
      setComposerMode('github_repo');
    } else if (requiredTypes.includes('artifact_reference') && !requiredTypes.includes('self_report')) {
      setComposerMode('artifact_reference');
    } else {
      setComposerMode('self_report');
    }
    setReferenceUrl('');
    setGithubRepoUrl('');
    setLiveUrl('');
    setShowUpgradeForm(false);
    setLocalError('');
  }, [node?.nodeId, node?.nodeType]);

  useEffect(() => {
    const controller = new AbortController();
    loadNodeHistory(controller.signal);
    return () => controller.abort();
  }, [loadNodeHistory, node?.evidenceCount, node?.state]);

  const wrapperClass = embedded
    ? 'space-y-4'
    : 'space-y-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5';

  if (!node) {
    return (
      <aside className={wrapperClass} aria-label="Activity details">
        <span className="block text-xs font-semibold text-[var(--text-secondary)]">
          Activity Inspector
        </span>
        <h2 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
          Select a roadmap activity
        </h2>
        <p className="mb-0 text-sm text-[var(--text-secondary)]">
          Choose any node in your Progression Tree to see what it requires, what it unlocks next, and how to submit evidence.
        </p>
      </aside>
    );
  }

  const requiresList = dependencyInfo?.requires || [];
  const blockingRequires = dependencyInfo?.blockingRequires || [];
  const unlocksNext = dependencyInfo?.unlocksNext || [];
  const unlocksStage = dependencyInfo?.unlocksStage || null;
  const stageMeta = dependencyInfo?.stageMeta || null;

  const isAvailable = node.availability === 'available';
  const canStart = isAvailable && node.state === 'unlocked';
  const canSubmitEvidence = isAvailable && node.state === 'in_progress';
  const canUpgradeEvidence = isAvailable && ['completed', 'verified'].includes(node.state);
  const canTakeSkillSelfCheck =
    isAvailable && ['skill', 'technology', 'assessment'].includes(node.nodeType);

  const validatorReady =
    node.completionValidator?.status === 'configured' &&
    node.completionValidator?.validatorKey === 'evidence_submission' &&
    (node.requiredEvidence || [])
      .filter((item) => item.required !== false)
      .every((item) =>
        ['self_report', 'artifact_reference'].includes(item.evidenceType),
      );

  const resolvedHighestTier =
    historyHighestTier && historyHighestTier !== 'none'
      ? historyHighestTier
      : node.highestEvidenceTier && node.highestEvidenceTier !== 'none'
        ? node.highestEvidenceTier
        : node.state === 'verified'
          ? 'system_verified'
          : node.state === 'completed'
            ? 'self_reported'
            : 'none';

  const nbaRec = nextBestAction?.recommendation || null;

  async function runAction(path, body, successMessage) {
    setSaving(true);
    setLocalError('');

    try {
      const token = await getToken();

      await apiRequest(path, {
        token,
        method: 'POST',
        body,
      });

      setEvidenceText('');
      setReferenceUrl('');
      setGithubRepoUrl('');
      setLiveUrl('');
      setShowUpgradeForm(false);

      await onChanged(successMessage);
      await loadNodeHistory();
    } catch (error) {
      setLocalError(error.message);
      onError(error.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleReverifyItem(evidenceId) {
    setReverifyingId(evidenceId);
    setLocalError('');
    try {
      const token = await getToken();
      await apiRequest(`/evidence/${encodeURIComponent(evidenceId)}/verify`, {
        token,
        method: 'POST',
      });
      await onChanged('Evidence re-verified and synced.');
      await loadNodeHistory();
    } catch (error) {
      setLocalError(error.message);
      onError(error.message);
    } finally {
      setReverifyingId('');
    }
  }

  return (
    <aside className={wrapperClass} aria-label="Activity details">
      {/* Optional Breadcrumb when traversing dependencies */}
      {previousNodeTitle && onNavigateBack ? (
        <button
          type="button"
          onClick={onNavigateBack}
          className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
        >
          <span aria-hidden="true">←</span>
          <span className="truncate">Back to {previousNodeTitle}</span>
        </button>
      ) : null}

      {/* Phase 7 Next Best Action Banner */}
      {isNextBestAction && nbaRec ? (
        <div className="rounded-lg border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] p-3.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold text-[var(--color-primary)]">
            <span>Next Best Action</span>
            {nbaRec.readinessImpact?.label ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-[var(--success)]">
                  {nbaRec.readinessImpact.label} readiness
                </span>
              </>
            ) : null}
          </div>
          <p className="mb-0 mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
            {nbaRec.reason}
          </p>
        </div>
      ) : null}

      {/* Node Header */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-secondary)]">
          <span className="font-medium text-[var(--text-primary)]">
            {TYPE_LABELS[node.nodeType] || 'Roadmap Activity'}
          </span>
          {stageMeta ? (
            <>
              <span aria-hidden="true">·</span>
              <span>
                Stage {stageMeta.stageNumber}: {stageMeta.stageTitle}
              </span>
            </>
          ) : null}
        </div>

        <h2 className="text-lg font-bold leading-snug tracking-tight text-[var(--text-primary)]">
          {node.title}
        </h2>

        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs">
          <StatusBadge
            status={
              node.state === 'verified'
                ? 'verified'
                : node.state === 'completed'
                  ? 'completed'
                  : node.state === 'in_progress' || node.state === 'unlocked'
                    ? 'active'
                    : 'upcoming'
            }
            label={STATE_LABELS[node.state] || node.state}
            showDot
          />
          <span className="text-[var(--border-color)]" aria-hidden="true">
            ·
          </span>
          <span className="font-mono tabular-nums text-[var(--text-secondary)]">
            {formatEffort(node.effortEstimate)}
          </span>
          <span className="text-[var(--border-color)]" aria-hidden="true">
            ·
          </span>
          <span className="text-[var(--text-secondary)]">
            <strong className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
              {Math.max(node.evidenceCount || 0, historyItems.length)}
            </strong>{' '}
            proof item{Math.max(node.evidenceCount || 0, historyItems.length) === 1 ? '' : 's'}
          </span>
        </div>

        {/* Quick Deep-Links: Ask Coach & Submit Proof in Evidence Ledger */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Link
            to={buildCoachDeepLink(node.title, stageMeta?.stageTitle || '', roleTitle)}
            className="inline-flex h-8 items-center justify-center rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            Ask Coach
          </Link>
          {onSubmitProof ? (
            <button
              type="button"
              onClick={() =>
                onSubmitProof(
                  buildEvidencePrefillState(
                    node,
                    stageMeta ? { id: stageMeta.stageId, title: stageMeta.stageTitle } : null,
                  ),
                )
              }
              className="inline-flex h-8 items-center justify-center rounded-md border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-2.5 text-xs font-semibold text-[var(--color-primary)] transition-colors hover:border-[var(--color-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              Submit Proof →
            </button>
          ) : null}
        </div>
      </div>

      {/* Phase 8: Compact 4-Step Verification Ladder */}
      <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3">
        <VerificationLadder currentTier={resolvedHighestTier} compact />
      </div>

      {node.description ? (
        <p className="mb-0 text-sm leading-relaxed text-[var(--text-secondary)]">{node.description}</p>
      ) : null}

      {node.specialization === 'optional-extension' ? (
        <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 text-xs text-[var(--text-secondary)]">
          <strong className="block font-semibold text-[var(--text-primary)]">Optional extension</strong>
          <p className="mb-0 mt-0.5">
            Marked as an optional specialization in the published curriculum.
          </p>
        </div>
      ) : null}

      {/* Human-Readable Interactive Dependencies: REQUIRES & UNLOCKS NEXT */}
      <div className="space-y-3 border-t border-[var(--border-color)] pt-4">
        {/* REQUIRES (Upstream Prerequisites) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-[var(--text-secondary)]">
              Requires
            </h3>
            {blockingRequires.length > 0 ? (
              <span className="text-xs font-semibold text-[var(--warning)]">
                {blockingRequires.length} blocking
              </span>
            ) : null}
          </div>

          {requiresList.length > 0 ? (
            <ul className="space-y-1.5">
              {requiresList.map((item) => {
                const iconMeta = STATE_DOT_ICON[item.state] || STATE_DOT_ICON.locked;
                return (
                  <li key={item.nodeId}>
                    <button
                      type="button"
                      onClick={() => onSelectNode?.(item.nodeId, { fromDependency: true })}
                      className={`flex min-h-[44px] w-full items-center justify-between gap-2.5 rounded-lg border px-3 py-2 text-left text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
                        item.isBlocking
                          ? 'border-[var(--warning)]/40 bg-[var(--warning)]/10 hover:border-[var(--warning)]'
                          : 'border-[var(--border-color)] bg-[var(--bg-elevated)] hover:border-[var(--color-soft-green)]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className={iconMeta.tone} aria-hidden="true">
                          {iconMeta.icon}
                        </span>
                        <span className="truncate font-semibold text-[var(--text-primary)]">
                          {item.title}
                        </span>
                      </span>
                      <span className="shrink-0 text-[11px] font-medium text-[var(--text-secondary)]">
                        {STATE_LABELS[item.state] || item.state} ›
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mb-0 text-xs text-[var(--text-secondary)]">
              No prerequisite activities required — ready whenever its stage is unlocked.
            </p>
          )}
        </div>

        {/* UNLOCKS NEXT (Downstream Activities + Next Stage) */}
        <div className="space-y-2">
          <h3 className="text-xs font-bold text-[var(--text-secondary)]">
            Unlocks next
          </h3>

          {unlocksNext.length > 0 || unlocksStage ? (
            <ul className="space-y-1.5">
              {unlocksNext.map((item) => {
                const iconMeta = STATE_DOT_ICON[item.state] || STATE_DOT_ICON.locked;
                return (
                  <li key={item.nodeId}>
                    <button
                      type="button"
                      onClick={() => onSelectNode?.(item.nodeId, { fromDependency: true })}
                      className="flex min-h-[44px] w-full items-center justify-between gap-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-2 text-left text-xs transition-colors hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-active-nav)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className={iconMeta.tone} aria-hidden="true">
                          {iconMeta.icon}
                        </span>
                        <span className="truncate font-semibold text-[var(--text-primary)]">
                          {item.title}
                        </span>
                      </span>
                      <span className="shrink-0 text-[11px] font-medium text-[var(--color-primary)]">
                        {item.isRequired ? 'Required for' : 'Leads to'} ›
                      </span>
                    </button>
                  </li>
                );
              })}

              {unlocksStage ? (
                <li className="rounded-lg border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-3 py-2.5 text-xs text-[var(--color-primary)]">
                  <strong className="font-semibold">
                    Unlocks Stage {unlocksStage.stageNumber}: {unlocksStage.title}
                  </strong>{' '}
                  once completed.
                </li>
              ) : null}
            </ul>
          ) : (
            <p className="mb-0 text-xs text-[var(--text-secondary)]">
              Final checkpoint in this branch of the Role Tree.
            </p>
          )}
        </div>
      </div>

      {/* Stage / Availability / Completion Status Callouts */}
      {node.stageUnlocked === false &&
      !['in_progress', 'completed', 'verified'].includes(node.state) ? (
        <div className="rounded-lg border border-[var(--warning)]/40 bg-[var(--warning)]/10 p-3 text-xs text-[var(--text-primary)]">
          <strong className="block font-semibold text-[var(--warning)]">Stage locked</strong>
          <p className="mb-0 mt-0.5 leading-relaxed text-[var(--text-secondary)]">
            Complete every activity in Stage {Math.max(1, (node.stageNumber || 2) - 1)}{' '}
            before starting this activity. Any activity already in progress remains accessible.
          </p>
        </div>
      ) : null}

      {node.availability === 'later_phase' ? (
        <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 text-xs text-[var(--text-secondary)]">
          <strong className="block font-semibold text-[var(--text-primary)]">
            Planned for a later phase
          </strong>
          <p className="mb-0 mt-0.5">
            The supporting TalentBridge capability is not available yet. This activity cannot be started or submitted.
          </p>
        </div>
      ) : null}

      {node.availability === 'unavailable' ? (
        <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 text-xs text-[var(--text-secondary)]">
          <strong className="block font-semibold text-[var(--text-primary)]">
            Not currently available
          </strong>
          <p className="mb-0 mt-0.5">
            This roadmap activity is not available in the current published product scope.
          </p>
        </div>
      ) : null}

      {node.state === 'completed' ? (
        <div className="space-y-2 rounded-lg border border-[var(--success)]/35 bg-[var(--success)]/10 p-3 text-xs text-[var(--text-primary)]">
          <div>
            <strong className="block font-semibold text-[var(--success)]">Activity completed</strong>
            <p className="mb-0 mt-0.5 text-[var(--text-secondary)]">
              Counted in Verified Skill Score. Attach a public GitHub project below to upgrade this node to{' '}
              <strong className="text-[var(--text-primary)]">System Verified</strong>.
            </p>
          </div>
          {canUpgradeEvidence && !showUpgradeForm ? (
            <button
              type="button"
              onClick={() => {
                setComposerMode('github_repo');
                setShowUpgradeForm(true);
              }}
              className="inline-flex min-h-[34px] items-center justify-center rounded-md border border-[var(--success)]/45 bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--success)] hover:bg-[var(--bg-elevated)]"
            >
              Upgrade to System Verified →
            </button>
          ) : null}
        </div>
      ) : null}

      {node.state === 'verified' ? (
        <div className="rounded-lg border border-[var(--success)]/45 bg-[var(--success)]/12 p-3 text-xs text-[var(--text-primary)]">
          <strong className="block font-semibold text-[var(--success)]">
            {resolvedHighestTier === 'externally_validated' || node.verificationSource === 'assessment'
              ? 'Assessment Verified · Tier 4'
              : `System Verified${node.verificationSource === 'fast_track_project' ? ' · Fast-Tracked' : ''}`}
          </strong>
          <p className="mb-0 mt-0.5 text-[var(--text-secondary)]">
            {resolvedHighestTier === 'externally_validated' || node.verificationSource === 'assessment'
              ? 'Validated via deterministic assessment check in your Evidence Ledger and counted in Verified Readiness.'
              : 'Backed by verified engineering proof in your Evidence Ledger and counted in Verified Readiness.'}
          </p>
        </div>
      ) : null}

      {/* Phase 9: Deterministic Skill Self-Check Action */}
      {canTakeSkillSelfCheck ? (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs">
          <div className="min-w-0">
            <div className="font-semibold text-[var(--text-primary)]">
              {resolvedHighestTier === 'externally_validated'
                ? 'Skill Self-Check Passed'
                : 'Validate via Skill Self-Check'}
            </div>
            <div className="text-[11px] text-[var(--text-secondary)]">
              {resolvedHighestTier === 'externally_validated'
                ? 'Reached Tier 4 (Assessment Verified).'
                : '5-question deterministic check to earn Tier 4 proof.'}
            </div>
          </div>
          <Link
            to={`/assessments?node=${encodeURIComponent(node.nodeId)}`}
            className="inline-flex min-h-[36px] items-center justify-center rounded-md border border-[var(--color-soft-green)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--color-primary)] hover:bg-[var(--bg-active-nav)] whitespace-nowrap shrink-0"
          >
            {resolvedHighestTier === 'externally_validated' ? 'Practice →' : 'Take Self-Check →'}
          </Link>
        </div>
      ) : null}

      {/* Evidence Requirements */}
      <div className="border-t border-[var(--border-color)] pt-4">
        <h3 className="text-xs font-bold text-[var(--text-secondary)]">
          Evidence requirements
        </h3>

        {Array.isArray(node.requiredEvidence) && node.requiredEvidence.length ? (
          <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-[var(--text-secondary)]">
            {node.requiredEvidence.map((item, index) => (
              <li key={`${item.evidenceType}-${index}`}>{item.description}</li>
            ))}
          </ul>
        ) : (
          <p className="mb-0 mt-1.5 text-xs text-[var(--text-secondary)]">
            Node-specific evidence criteria are not available in this response.
          </p>
        )}
      </div>

      {/* Primary Action: Start Activity */}
      {canStart ? (
        <button
          type="button"
          disabled={saving}
          onClick={() =>
            runAction(
              `/roadmaps/${roadmapId}/nodes/${encodeURIComponent(node.nodeId)}/start`,
              { idempotencyKey: makeIdempotencyKey() },
              'Activity started.',
            )
          }
          className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[var(--color-primary)] px-4 text-sm font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
        >
          {saving ? 'Starting…' : 'Start this activity'}
        </button>
      ) : null}

      {/* Phase 8: Visible Evidence History */}
      <div className="space-y-2.5 border-t border-[var(--border-color)] pt-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-[var(--text-secondary)]">
            Submitted evidence history
          </h3>
          <Link
            to="/evidence"
            className="text-[11px] font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)] whitespace-nowrap"
          >
            Full ledger →
          </Link>
        </div>

        {historyLoading && !historyItems.length ? (
          <p className="mb-0 text-xs text-[var(--text-secondary)]">Loading evidence history…</p>
        ) : historyItems.length > 0 ? (
          <ul className="space-y-2">
            {historyItems.map((item) => {
              const tierMeta = getTierMeta(item.verification?.tier);
              const repoUrl = item.artifacts?.github?.repoUrl || '';
              const refUrl = item.artifacts?.referenceUrl || '';
              const itemLiveUrl = item.artifacts?.liveUrl || '';
              const canReverify = !item.isLegacy && Boolean(repoUrl || refUrl || itemLiveUrl);
              return (
                <li
                  key={item.id}
                  className="space-y-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`inline-flex items-center gap-1.5 font-semibold ${tierMeta.textClass}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${tierMeta.dotClass}`} aria-hidden="true" />
                      <span>{item.verification?.tierLabel || tierMeta.label}</span>
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {formatShortDate(item.submittedAt)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                    <ArtifactTypeIcon type={item.evidenceType} className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
                    <span>{formatArtifactType(item.evidenceType).label}</span>
                    {item.verification?.score > 0 ? (
                      <span className="ml-1 font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                        ({item.verification.score}/100)
                      </span>
                    ) : null}
                  </div>
                  <p className="mb-0 leading-relaxed text-[var(--text-secondary)]">
                    {item.description}
                  </p>

                  {item.verification?.passedSignals?.length > 0 ? (
                    <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[11px] text-[var(--success)]">
                      {item.verification.passedSignals.slice(0, 3).map((sig, idx) => (
                        <span key={idx}>✓ {sig}</span>
                      ))}
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-3">
                      {isSafeHttpsUrl(repoUrl) ? (
                        <a
                          href={repoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)]"
                        >
                          GitHub repo ↗
                        </a>
                      ) : null}
                      {isSafeHttpsUrl(itemLiveUrl) ? (
                        <a
                          href={itemLiveUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)]"
                        >
                          Live demo ↗
                        </a>
                      ) : null}
                      {isSafeHttpsUrl(refUrl) && refUrl !== repoUrl ? (
                        <a
                          href={refUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)]"
                        >
                          Artifact link ↗
                        </a>
                      ) : null}
                    </div>
                    {canReverify ? (
                      <button
                        type="button"
                        disabled={reverifyingId === item.id}
                        onClick={() => handleReverifyItem(item.id)}
                        className="text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50"
                      >
                        {reverifyingId === item.id ? 'Checking…' : 'Re-verify'}
                      </button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mb-0 text-xs text-[var(--text-secondary)]">
            No evidence recorded for this activity yet. Start the activity and submit a learning note, artifact link, or public GitHub repo.
          </p>
        )}
      </div>

      {/* Evidence Submission / Upgrade Composer (3-Tab Selector) */}
      {(canSubmitEvidence || (canUpgradeEvidence && showUpgradeForm)) ? (
        <form
          className="space-y-3 border-t border-[var(--border-color)] pt-4"
          onSubmit={(event) => {
            event.preventDefault();

            if (evidenceText.trim().length < 12) {
              setLocalError(
                'Add a little more detail (at least 12 characters) so your evidence can be understood.',
              );
              return;
            }

            if (composerMode === 'artifact_reference' && !isSafeHttpsUrl(referenceUrl)) {
              setLocalError('Add a valid public HTTPS URL for the artifact you are referencing.');
              return;
            }

            if (composerMode === 'github_repo' && !isSafeHttpsUrl(githubRepoUrl)) {
              setLocalError('Add a valid public HTTPS GitHub repository URL (https://github.com/owner/repo).');
              return;
            }

            if (liveUrl.trim() && !isSafeHttpsUrl(liveUrl)) {
              setLocalError('Live deployment URL must start with https://.');
              return;
            }

            const payload = {
              idempotencyKey: makeIdempotencyKey(),
              evidenceType:
                composerMode === 'github_repo'
                  ? (node.nodeType === 'project' ? 'project_proof' : 'github_repo')
                  : composerMode,
              description: evidenceText.trim(),
            };

            if (composerMode === 'artifact_reference') {
              payload.referenceUrl = referenceUrl.trim();
            } else if (composerMode === 'github_repo') {
              payload.githubRepoUrl = githubRepoUrl.trim();
              if (liveUrl.trim()) payload.liveUrl = liveUrl.trim();
            }

            const successMsg =
              composerMode === 'github_repo'
                ? 'GitHub project proof inspected and saved to your Evidence Ledger.'
                : composerMode === 'artifact_reference'
                  ? 'Artifact link recorded in your Evidence Ledger.'
                  : 'Learning note submitted as evidence.';

            runAction(
              `/roadmaps/${roadmapId}/nodes/${encodeURIComponent(node.nodeId)}/evidence`,
              payload,
              successMsg,
            );
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              {showUpgradeForm ? 'Upgrade proof tier' : 'Add evidence'}
            </span>
            {showUpgradeForm ? (
              <button
                type="button"
                onClick={() => setShowUpgradeForm(false)}
                className="inline-flex h-7 items-center justify-center rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                Cancel
              </button>
            ) : null}
          </div>

          {/* 3-Tab Proof Format Selector */}
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-[var(--bg-elevated)] p-1" role="tablist" aria-label="Evidence proof format">
            {[
              { id: 'self_report', label: 'Learning Note' },
              { id: 'artifact_reference', label: 'Artifact Link' },
              { id: 'github_repo', label: 'GitHub Project' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={composerMode === tab.id}
                onClick={() => {
                  setComposerMode(tab.id);
                  setLocalError('');
                }}
                className={`min-h-[34px] rounded-md px-2 text-xs font-medium transition-colors ${
                  composerMode === tab.id
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {composerMode === 'github_repo' ? (
            <>
              <div className="space-y-1">
                <label
                  htmlFor="roadmapGithubUrl"
                  className="block text-xs font-semibold text-[var(--text-primary)]"
                >
                  Public GitHub repository URL (HTTPS)
                </label>
                <input
                  id="roadmapGithubUrl"
                  type="url"
                  value={githubRepoUrl}
                  onChange={(event) => setGithubRepoUrl(event.target.value)}
                  maxLength={1000}
                  placeholder="https://github.com/username/repo"
                  required
                  className="h-11 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="roadmapLiveUrl"
                  className="block text-xs font-semibold text-[var(--text-primary)]"
                >
                  Live demo URL <span className="font-normal text-[var(--text-muted)]">(optional)</span>
                </label>
                <input
                  id="roadmapLiveUrl"
                  type="url"
                  value={liveUrl}
                  onChange={(event) => setLiveUrl(event.target.value)}
                  maxLength={1000}
                  placeholder="https://..."
                  className="h-11 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                />
              </div>
            </>
          ) : null}

          {composerMode === 'artifact_reference' ? (
            <div className="space-y-1">
              <label
                htmlFor="roadmapEvidenceUrl"
                className="block text-xs font-semibold text-[var(--text-primary)]"
              >
                Artifact URL (HTTPS)
              </label>
              <input
                id="roadmapEvidenceUrl"
                type="url"
                value={referenceUrl}
                onChange={(event) => setReferenceUrl(event.target.value)}
                maxLength={1000}
                placeholder="https://..."
                required
                className="h-11 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
              />
            </div>
          ) : null}

          <div className="space-y-1">
            <label
              htmlFor="roadmapEvidenceText"
              className="block text-xs font-semibold text-[var(--text-primary)]"
            >
              Describe what you built or completed
            </label>
            <textarea
              id="roadmapEvidenceText"
              value={evidenceText}
              maxLength={1600}
              rows={3}
              onChange={(event) => setEvidenceText(event.target.value)}
              placeholder="Summarize what you built, what concepts you applied, or key tradeoffs…"
              className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
            />
          </div>

          <button
            type="submit"
            disabled={
              saving ||
              evidenceText.trim().length < 12 ||
              (composerMode === 'artifact_reference' && !referenceUrl.trim()) ||
              (composerMode === 'github_repo' && !githubRepoUrl.trim())
            }
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[var(--color-primary)] px-4 text-sm font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
          >
            {saving
              ? 'Verifying & saving…'
              : composerMode === 'github_repo'
                ? 'Verify GitHub Proof'
                : 'Submit evidence'}
          </button>

          <p className="mb-0 text-[11px] leading-relaxed text-[var(--text-secondary)]">
            {composerMode === 'github_repo'
              ? 'Public GitHub repos with 3+ commits, a README, and matching stack automatically promote this node to System Verified.'
              : composerMode === 'artifact_reference'
                ? 'Public HTTPS links are recorded as Evidence Submitted and checked for reachability.'
                : 'Learning notes record your progress at Step 1 (Completed). Attach a GitHub repo anytime to reach System Verified.'}
          </p>
        </form>
      ) : null}

      {node.state === 'in_progress' && !validatorReady ? (
        <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3 text-xs text-[var(--text-secondary)]">
          <strong className="block font-semibold text-[var(--text-primary)]">
            Completion validator unavailable
          </strong>
          <p className="mb-0 mt-0.5">
            You can record supported evidence, but this activity cannot be marked Completed until its approved validator and evidence requirements are supported by this release.
          </p>
        </div>
      ) : null}

      {node.state === 'in_progress' && validatorReady ? (
        <div className="space-y-1.5">
          <button
            type="button"
            disabled={saving || Math.max(node.evidenceCount || 0, historyItems.length) < 1}
            onClick={() =>
              runAction(
                `/roadmaps/${roadmapId}/nodes/${encodeURIComponent(node.nodeId)}/complete`,
                { idempotencyKey: makeIdempotencyKey() },
                'Activity marked complete and synced to your Role Tree and Skill Gap readiness.',
              )
            }
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg border border-[var(--success)]/45 bg-[var(--success)]/12 px-4 text-sm font-semibold text-[var(--success)] transition-colors hover:bg-[var(--success)]/20 disabled:cursor-not-allowed disabled:border-[var(--border-color)] disabled:bg-[var(--bg-elevated)] disabled:text-[var(--text-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
          >
            {saving ? 'Completing…' : 'Mark Activity Complete'}
          </button>
          {Math.max(node.evidenceCount || 0, historyItems.length) < 1 ? (
            <p className="mb-0 text-center text-[11px] text-[var(--text-secondary)]">
              Submit at least one evidence entry above to enable completion.
            </p>
          ) : null}
        </div>
      ) : null}

      {localError ? (
        <div
          className="rounded-lg border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-3 py-2.5 text-xs font-medium text-[var(--danger)]"
          role="alert"
        >
          {localError}
        </div>
      ) : null}
    </aside>
  );
}
