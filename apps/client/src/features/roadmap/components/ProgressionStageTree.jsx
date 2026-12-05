import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Award, Check, ChevronDown, ChevronRight, MessageSquare, Trash2 } from 'lucide-react';
import { ArtifactTypeBadge } from '../../../components/ui/ArtifactTypeIcon.jsx';
import StatusBadge from '../../../components/ui/StatusBadge.jsx';
import {
  TYPE_LABELS,
  getStageEffort,
} from './roadmap-constants.js';
import {
  buildCoachDeepLink,
  buildEvidencePrefillState,
  derivePhaseCompletionCriteria,
  deriveStageSummary,
  formatCompactTaskEffort,
  resolveNodeProofArtifactType,
} from './roadmap-tree-helpers.js';

const NODE_STATE_DOT = Object.freeze({
  verified: 'bg-[var(--success)]',
  completed: 'bg-[var(--success)]',
  in_progress: 'bg-[var(--warning)]',
  unlocked: 'bg-[var(--color-primary)]',
  locked: 'bg-[var(--text-muted)]',
});

function summarizeTitles(items = [], maxVisible = 2) {
  if (!items.length) return '';
  const visible = items.slice(0, maxVisible).map((item) => item.title);
  const overflow = items.length - visible.length;
  return overflow > 0 ? `${visible.join(', ')} +${overflow} more` : visible.join(', ');
}

export default function ProgressionStageTree({
  stages = [],
  totalStageCount = 0,
  roleTitle = '',
  weightedProgress = null,
  expandedStageIds = new Set(),
  onToggleStage,
  selectedNodeId = '',
  onSelectNode,
  nextBestActionNodeId = '',
  nextBestAction = null,
  dependencyIndex = null,
  relatedHighlight = null,
  hasActiveFilter = false,
  onResetFilters,
  ungroupedNodes = [],
  nodeButtonRefs,
  stageSectionRefs,
  customTasksByStage = {},
  completedCustomTaskIds = [],
  onToggleCustomTask,
  onDeleteCustomTask,
  editMode = false,
  onSubmitProof,
}) {
  const nbaRec = nextBestAction?.recommendation || null;
  const upstreamSet = relatedHighlight?.upstreamNodeIds || new Set();
  const downstreamSet = relatedHighlight?.downstreamNodeIds || new Set();
  const hasSelectionContext =
    Boolean(selectedNodeId) && (upstreamSet.size > 0 || downstreamSet.size > 0);
  const completedCustomSet = new Set(completedCustomTaskIds || []);

  const visibleMatchCount = stages.reduce(
    (sum, stage) => sum + (stage.visibleNodes?.length ?? stage.nodes?.length ?? 0),
    0,
  );

  const handleTreeKeyDown = useCallback((event) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const container = event.currentTarget;
    const buttons = Array.from(
      container.querySelectorAll('button[data-roadmap-node-button="true"]'),
    );
    if (!buttons.length) return;

    const currentIndex = buttons.indexOf(document.activeElement);
    if (currentIndex === -1) return;

    event.preventDefault();
    const delta = event.key === 'ArrowDown' ? 1 : -1;
    const nextIndex = (currentIndex + delta + buttons.length) % buttons.length;
    buttons[nextIndex]?.focus();
  }, []);

  if (hasActiveFilter && visibleMatchCount === 0) {
    return (
      <section
        className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-8 text-center"
        aria-label="Filtered roadmap activities"
      >
        <p className="text-sm font-semibold text-[var(--text-primary)]">
          No activities match your current filter or search.
        </p>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Clear the filter or search query to view all phases in your Career Roadmap.
        </p>
        <button
          type="button"
          onClick={onResetFilters}
          className="mt-4 inline-flex min-h-[40px] items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
        >
          Reset filters
        </button>
      </section>
    );
  }

  return (
    <section
      className="space-y-4"
      aria-label="Career progression phases"
      onKeyDown={handleTreeKeyDown}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-0.5">
        <div>
          <h2 className="text-base font-bold tracking-tight text-[var(--text-primary)]">
            Progression Tree
          </h2>
          <p className="mb-0 text-xs text-[var(--text-secondary)]">
            Active phase is expanded by default. Select any task to inspect prerequisites, ask Coach, or submit verified proof.
          </p>
        </div>
        <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
          {totalStageCount || stages.length}{' '}
          {(totalStageCount || stages.length) === 1 ? 'phase' : 'phases'}
        </span>
      </div>

      {/* Vertical 1px Hairline Timeline Rail connecting phase badges (✓, 2, 3, 4, 5) */}
      <ol className="relative space-y-4 pl-10">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-6 left-[15px] top-6 w-px bg-[var(--border-color)]"
        />

        {stages.map((stage, index) => {
          const allStageNodes = stage.nodes || [];
          const visibleNodes = stage.visibleNodes ?? allStageNodes;
          const stageCustomTasks = Array.isArray(customTasksByStage?.[stage.id])
            ? customTasksByStage[stage.id]
            : [];

          if (hasActiveFilter && visibleNodes.length === 0) {
            return null;
          }

          const baseSummary = deriveStageSummary(stage, index, totalStageCount || stages.length);
          const phaseMetrics = weightedProgress?.phaseMetricsById?.[stage.id] || {
            ...baseSummary,
            doneTasks: baseSummary.doneCount,
            totalTasks: baseSummary.totalCount,
            remainingTasks: Math.max(0, baseSummary.totalCount - baseSummary.doneCount),
            statusKey:
              baseSummary.stageStatus === 'completed'
                ? 'completed'
                : baseSummary.stageStatus === 'locked'
                  ? 'upcoming'
                  : 'active',
          };

          const isExpanded = hasActiveFilter ? true : expandedStageIds.has(stage.id);
          const panelId = `stage-panel-${stage.id}`;
          const isCompletedStage = phaseMetrics.statusKey === 'completed';
          const isLockedStage = phaseMetrics.statusKey === 'upcoming';
          const isActiveStage = phaseMetrics.statusKey === 'active';
          const containsNba = Boolean(
            nextBestActionNodeId &&
              allStageNodes.some((n) => n.nodeId === nextBestActionNodeId),
          );

          const phaseProgressPercent = phaseMetrics.progressPercent ?? baseSummary.progressPercent;
          const phaseDoneCount = phaseMetrics.doneTasks ?? baseSummary.doneCount;
          const phaseTotalCount = phaseMetrics.totalTasks ?? baseSummary.totalCount;
          const completionCriteria = derivePhaseCompletionCriteria(stage, index, phaseMetrics);

          const badgeRailClasses = isCompletedStage
            ? 'border-[var(--success)] bg-[var(--success)] text-[var(--color-primary-fg)]'
            : isActiveStage
              ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--color-primary-fg)] ring-4 ring-[var(--bg-active-nav)]'
              : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)]';

          const stageCardClasses = isActiveStage
            ? 'border-[var(--color-soft-green)] bg-[var(--bg-surface)]'
            : isCompletedStage
              ? 'border-[var(--success)]/35 bg-[var(--bg-surface)]'
              : 'border-[var(--border-color)] bg-[var(--bg-surface)]';

          return (
            <li
              key={stage.id}
              ref={(el) => {
                if (stageSectionRefs?.current) {
                  stageSectionRefs.current[stage.id] = el;
                }
              }}
              className="relative"
            >
              {/* Timeline Rail Phase Badge (✓, 2, 3, 4, 5) */}
              <span
                aria-hidden="true"
                className={`absolute -left-10 top-4 z-10 flex h-8 w-8 items-center justify-center rounded-full border font-mono text-xs font-bold tabular-nums transition-colors ${badgeRailClasses}`}
              >
                {isCompletedStage ? <Check className="h-4 w-4" strokeWidth={2.5} /> : index + 1}
              </span>

              <div className={`rounded-xl border transition-colors ${stageCardClasses}`}>
                {/* Phase Header Accordion Trigger */}
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  aria-controls={panelId}
                  onClick={() => onToggleStage(stage.id)}
                  className="flex min-h-[60px] w-full items-center justify-between gap-3 rounded-xl px-4 py-3.5 text-left transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] sm:px-5"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold tabular-nums text-[var(--text-secondary)]">
                        Phase {index + 1}
                      </span>
                      <StatusBadge
                        status={isCompletedStage ? 'completed' : isActiveStage ? 'active' : 'upcoming'}
                        showDot
                      />
                      {containsNba ? (
                        <span className="text-[11px] font-semibold text-[var(--color-primary)]">
                          · Next Best Action
                        </span>
                      ) : null}
                    </div>

                    <h3 className="m-0 truncate text-sm font-bold text-[var(--text-primary)] sm:text-base">
                      {stage.title}
                    </h3>
                  </div>

                  <div className="flex shrink-0 items-center gap-3">
                    <div className="text-right">
                      <span className="block font-mono text-xs font-semibold tabular-nums text-[var(--text-primary)]">
                        {phaseDoneCount}/{phaseTotalCount}
                      </span>
                      <span className="block font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                        {phaseProgressPercent}%
                      </span>
                    </div>

                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)]">
                      {isExpanded ? (
                        <ChevronDown className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                      )}
                    </span>
                  </div>
                </button>

                {/* Expanded Phase Content */}
                {isExpanded ? (
                  <div
                    id={panelId}
                    className="border-t border-[var(--border-color)] px-4 pb-4 pt-3.5 sm:px-5 sm:pb-5"
                  >
                    {/* Explicit Phase Completion Criteria + Mini Progress Bar */}
                    <div className="mb-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5">
                      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
                        <p className="mb-0 text-xs font-medium text-[var(--text-primary)]">
                          {completionCriteria}
                        </p>
                        <span className="font-mono text-[11px] font-semibold tabular-nums text-[var(--text-secondary)] whitespace-nowrap">
                          {getStageEffort(allStageNodes)}
                        </span>
                      </div>

                      <div className="mt-2.5 flex items-center gap-2.5">
                        <div
                          className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--border-color)]"
                          role="progressbar"
                          aria-label={`Phase ${index + 1} progress`}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={phaseProgressPercent}
                        >
                          <div
                            className={`h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none ${
                              isCompletedStage ? 'bg-[var(--success)]' : 'bg-[var(--color-primary)]'
                            }`}
                            style={{ width: `${phaseProgressPercent}%` }}
                          />
                        </div>
                        <span className="font-mono text-[11px] font-semibold tabular-nums text-[var(--text-secondary)]">
                          {phaseProgressPercent}%
                        </span>
                      </div>

                      {stage.description ? (
                        <p className="mb-0 mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                          {stage.description}
                        </p>
                      ) : null}

                      {isLockedStage ? (
                        <p className="mb-0 mt-2 text-xs font-medium text-[var(--text-secondary)]">
                          Complete Phase {Math.max(1, index)} to unlock task actions. You can preview any item below to plan ahead.
                        </p>
                      ) : null}
                    </div>

                    {/* Task Rows */}
                    {visibleNodes.length ? (
                      <div className="space-y-2">
                        {visibleNodes.map((node) => {
                          const isSelected = node.nodeId === selectedNodeId;
                          const isNba = Boolean(
                            nextBestActionNodeId && node.nodeId === nextBestActionNodeId,
                          );
                          const isUpstream = upstreamSet.has(node.nodeId);
                          const isDownstream = downstreamSet.has(node.nodeId);
                          const isUnrelated =
                            hasSelectionContext && !isSelected && !isUpstream && !isDownstream && !isNba;

                          const depInfo = dependencyIndex?.infoByNodeId?.get(node.nodeId) || null;
                          const blockingRequires = depInfo?.blockingRequires || [];
                          const unlocksNext = depInfo?.unlocksNext || [];
                          const proofType = resolveNodeProofArtifactType(node);
                          const isDoneNode = node.state === 'completed' || node.state === 'verified';
                          const showProofAction =
                            node.availability === 'available' &&
                            (node.nodeType === 'project' ||
                              node.state === 'in_progress' ||
                              node.state === 'unlocked' ||
                              node.state === 'completed');

                          const rowClasses = isSelected
                            ? 'border-[var(--color-primary)] bg-[var(--bg-active-nav)] ring-1 ring-[var(--focus-ring)]/50'
                            : isNba
                              ? 'border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] hover:border-[var(--color-primary)]'
                              : isUpstream
                                ? 'border-[var(--warning)]/45 bg-[var(--warning)]/10'
                                : 'border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--color-soft-green)]';

                          const dotColor = NODE_STATE_DOT[node.state] || NODE_STATE_DOT.locked;

                          return (
                            <div
                              key={node.nodeId}
                              className={`group rounded-lg border px-3.5 py-3 transition-colors ${rowClasses} ${
                                isUnrelated ? 'opacity-70 hover:opacity-100' : ''
                              }`}
                            >
                              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
                                <button
                                  ref={(el) => {
                                    if (nodeButtonRefs?.current) {
                                      if (el) {
                                        nodeButtonRefs.current[node.nodeId] = el;
                                      } else {
                                        delete nodeButtonRefs.current[node.nodeId];
                                      }
                                    }
                                  }}
                                  type="button"
                                  data-roadmap-node-button="true"
                                  data-node-id={node.nodeId}
                                  aria-current={isSelected ? 'step' : undefined}
                                  onClick={() => onSelectNode(node.nodeId, { openDrawer: true })}
                                  className="flex min-w-0 flex-1 items-start gap-2.5 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                                >
                                  <span
                                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${dotColor}`}
                                    aria-hidden="true"
                                  />

                                  <div className="min-w-0 flex-1 space-y-1">
                                    {isNba ? (
                                      <div className="flex flex-wrap items-center gap-x-2 text-[11px] font-semibold text-[var(--color-primary)]">
                                        <span>Next Best Action</span>
                                        {nbaRec?.readinessImpact?.label ? (
                                          <span className="font-mono tabular-nums text-[var(--success)]">
                                            · {nbaRec.readinessImpact.label} readiness
                                          </span>
                                        ) : null}
                                      </div>
                                    ) : null}

                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                      <span
                                        className={`text-sm font-semibold ${
                                          isDoneNode
                                            ? 'text-[var(--text-secondary)] line-through decoration-[var(--border-color)]'
                                            : 'text-[var(--text-primary)]'
                                        }`}
                                      >
                                        {node.title}
                                      </span>
                                      {isDoneNode ? (
                                        <StatusBadge
                                          status={node.state === 'verified' ? 'verified' : 'completed'}
                                        />
                                      ) : node.state === 'in_progress' ? (
                                        <StatusBadge status="active" label="In Progress" />
                                      ) : null}
                                    </div>

                                    {/* Metadata Row: Formatted Artifact Type + Type + Compact Effort (~2h) */}
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--text-secondary)]">
                                      <span>{TYPE_LABELS[node.nodeType] || 'Activity'}</span>
                                      <span className="text-[var(--border-color)]" aria-hidden="true">·</span>
                                      <span className="font-mono text-[11px] font-medium tabular-nums text-[var(--text-secondary)]">
                                        {formatCompactTaskEffort(
                                          node.effortEstimate,
                                          node.nodeType === 'project' ? 6 : 2,
                                        )}
                                      </span>
                                      {(node.nodeType === 'project' ||
                                        (Array.isArray(node.requiredEvidence) && node.requiredEvidence.length > 0)) ? (
                                        <>
                                          <span className="text-[var(--border-color)]" aria-hidden="true">·</span>
                                          <ArtifactTypeBadge type={proofType} />
                                        </>
                                      ) : null}
                                    </div>

                                    {blockingRequires.length > 0 ? (
                                      <p className="mb-0 text-xs text-[var(--warning)]">
                                        Requires: {summarizeTitles(blockingRequires, 2)}
                                      </p>
                                    ) : unlocksNext.length > 0 ? (
                                      <p className="mb-0 text-xs text-[var(--text-secondary)]">
                                        Unlocks: {summarizeTitles(unlocksNext, 2)}
                                      </p>
                                    ) : null}
                                  </div>
                                </button>

                                {/* Inline Hover/Focus Actions: Ask Coach + Submit Proof → */}
                                <div className="flex shrink-0 flex-wrap items-center gap-1.5 pl-4 sm:pl-0">
                                  <Link
                                    to={buildCoachDeepLink(node.title, stage.title, roleTitle)}
                                    className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-[11px] font-medium text-[var(--text-secondary)] opacity-90 transition-all hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] group-hover:opacity-100 sm:opacity-0 sm:focus:opacity-100"
                                  >
                                    <MessageSquare className="h-3 w-3" aria-hidden="true" />
                                    <span>Ask Coach</span>
                                  </Link>

                                  {showProofAction ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onSubmitProof?.(buildEvidencePrefillState(node, stage))
                                      }
                                      className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-2.5 text-[11px] font-semibold text-[var(--color-primary)] transition-colors hover:border-[var(--color-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] whitespace-nowrap"
                                    >
                                      <span>Submit Proof</span>
                                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                                    </button>
                                  ) : null}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="mb-0 text-xs text-[var(--text-secondary)]">
                        No published activities in this phase.
                      </p>
                    )}

                    {/* User Custom Tasks in this Phase */}
                    {stageCustomTasks.length > 0 ? (
                      <div className="mt-3 space-y-1.5 border-t border-[var(--border-color)] pt-3">
                        <span className="block text-[11px] font-semibold text-[var(--text-secondary)]">
                          Custom tasks
                        </span>
                        {stageCustomTasks.map((task) => {
                          const checked = completedCustomSet.has(task.id);
                          return (
                            <div
                              key={task.id}
                              className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
                            >
                              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => onToggleCustomTask?.(task.id)}
                                  className="h-4 w-4 rounded border-[var(--border-color)] bg-[var(--input-bg)] text-[var(--color-primary)] accent-[var(--color-primary)] focus:ring-2 focus:ring-[var(--focus-ring)]"
                                />
                                <span
                                  className={`truncate font-medium ${
                                    checked
                                      ? 'text-[var(--text-secondary)] line-through'
                                      : 'text-[var(--text-primary)]'
                                  }`}
                                >
                                  {task.title}
                                </span>
                              </label>
                              <div className="flex shrink-0 items-center gap-2">
                                <span className="font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                                  ~{task.hours || 2}h
                                </span>
                                <Link
                                  to={buildCoachDeepLink(task.title, stage.title, roleTitle)}
                                  className="text-[11px] font-medium text-[var(--color-primary)] hover:underline"
                                >
                                  Ask Coach
                                </Link>
                                {editMode ? (
                                  <button
                                    type="button"
                                    onClick={() => onDeleteCustomTask?.(stage.id, task.id)}
                                    aria-label={`Remove ${task.title}`}
                                    className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--danger)]/10 hover:text-[var(--danger)]"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                ) : null}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>

      {/* Completion Outcome Footer Card */}
      {stages.length > 0 && !hasActiveFilter ? (
        <section
          className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5"
          aria-label="Roadmap completion outcome"
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--success)]/35 bg-[var(--success)]/12 text-[var(--success)]">
                <Award className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-[var(--success)]">
                    Completion Outcome
                  </span>
                  <StatusBadge
                    status={
                      (weightedProgress?.progressPercent ?? 0) >= 80
                        ? 'recruiter_ready'
                        : 'upcoming'
                    }
                    label={
                      (weightedProgress?.progressPercent ?? 0) >= 80
                        ? 'Recruiter-Ready'
                        : 'Target Milestone'
                    }
                  />
                </div>
                <h3 className="m-0 mt-1 text-sm font-bold text-[var(--text-primary)]">
                  Verified {roleTitle || 'Target Role'} Readiness
                </h3>
                <p className="mb-0 mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                  Completing all phases verifies your core stack, unlocks a recruiter-ready Proof Dossier, and qualifies your profile for high-match Verified Jobs.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link
                to="/proof/create"
                className="inline-flex h-9 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                Preview Proof Dossier
              </Link>
              <Link
                to="/evidence"
                className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-3.5 text-xs font-semibold text-[var(--color-primary)] transition-colors hover:border-[var(--color-primary)] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                <span>Open Evidence Ledger</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      ) : null}

      {/* Fallback section for any ungrouped nodes outside primary phases */}
      {ungroupedNodes.length > 0 && !hasActiveFilter ? (
        <section className="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5">
          <h3 className="text-sm font-bold text-[var(--text-primary)]">
            Additional roadmap activities
          </h3>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Published activities outside the primary phase sequence.
          </p>

          <div className="mt-3 space-y-2">
            {ungroupedNodes.map((node) => {
              const isSelected = node.nodeId === selectedNodeId;
              return (
                <button
                  key={node.nodeId}
                  type="button"
                  data-roadmap-node-button="true"
                  data-node-id={node.nodeId}
                  aria-current={isSelected ? 'step' : undefined}
                  onClick={() => onSelectNode(node.nodeId, { openDrawer: true })}
                  className={`flex min-h-[50px] w-full items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                    isSelected
                      ? 'border-[var(--color-primary)] bg-[var(--bg-active-nav)]'
                      : 'border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-elevated)]'
                  }`}
                >
                  <div className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-[var(--text-primary)]">
                      {node.title}
                    </span>
                    <span className="block text-xs text-[var(--text-secondary)]">
                      {TYPE_LABELS[node.nodeType] || 'Activity'} ·{' '}
                      <span className="font-mono tabular-nums">
                        {formatCompactTaskEffort(node.effortEstimate)}
                      </span>
                    </span>
                  </div>
                  <ChevronRight className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        </section>
      ) : null}
    </section>
  );
}
