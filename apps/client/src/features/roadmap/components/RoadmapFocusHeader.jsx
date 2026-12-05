import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import InfoTooltip from '../../../components/InfoTooltip.jsx';
import StatusBadge from '../../../components/ui/StatusBadge.jsx';
import { pluralize } from '../../../utils/formatters.js';
import {
  WEEKLY_HOURS_OPTIONS,
  deriveStageSummary,
} from './roadmap-tree-helpers.js';

const FILTER_OPTIONS = [
  { id: 'all', label: 'All' },
  { id: 'ready', label: 'Ready & Active' },
  { id: 'milestones', label: 'Projects & Milestones' },
  { id: 'completed', label: 'Completed' },
];

export default function RoadmapFocusHeader({
  roleTitle,
  roadmapMeta,
  progress,
  weightedProgress = null,
  evidencedReadiness = null,
  stages = [],
  nextBestAction = null,
  activeStageId = '',
  viewMode = 'tree',
  onViewModeChange,
  filter = 'all',
  onFilterChange,
  searchQuery = '',
  onSearchChange,
  allExpanded = false,
  onToggleExpandAll,
  onSelectStage,
  onFocusNextBestAction,
  weeklyHours = 8,
  onChangeWeeklyHours,
  editMode = false,
  onToggleEditMode,
  customTasksByStage = {},
  onSaveEditChanges,
  onOpenRegenerateModal,
}) {
  const counts = progress?.counts || {};
  const completedTotal = (counts.verified || 0) + (counts.completed || 0);
  const inProgressTotal = counts.in_progress || 0;
  const unlockedTotal = counts.unlocked || 0;
  const lockedTotal = counts.locked || 0;

  const doneTasks = weightedProgress?.doneTasks ?? completedTotal;
  const totalTasks =
    weightedProgress?.totalTasks ??
    (progress?.totalNodeCount ?? completedTotal + inProgressTotal + unlockedTotal + lockedTotal);
  const completedPhases = weightedProgress?.completedPhases ?? 0;
  const totalPhases = weightedProgress?.totalPhases ?? stages.length;
  const completionPercent =
    weightedProgress?.progressPercent ??
    (totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0);
  const estimatedWeeksRemaining = weightedProgress?.estimatedWeeksRemaining ?? 0;

  // Draft Edit Mode state (committed only on Save Changes; discarded on Cancel)
  const [draftWeeklyHours, setDraftWeeklyHours] = useState(weeklyHours);
  const [draftCustomTasks, setDraftCustomTasks] = useState(customTasksByStage);
  const [newTaskStageId, setNewTaskStageId] = useState('');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskHours, setNewTaskHours] = useState(2);

  useEffect(() => {
    if (editMode) {
      setDraftWeeklyHours(weeklyHours);
      setDraftCustomTasks(customTasksByStage || {});
      setNewTaskStageId(activeStageId || stages[0]?.id || '');
      setNewTaskTitle('');
      setNewTaskHours(2);
    }
  }, [editMode, weeklyHours, customTasksByStage, activeStageId, stages]);

  const nbaRec = nextBestAction?.recommendation || null;
  const hasNbaNode = Boolean(nbaRec?.actionType === 'roadmap_node' && nbaRec?.nodeId);

  function handleAddDraftTask() {
    const cleaned = newTaskTitle.trim();
    const targetStageId = newTaskStageId || stages[0]?.id;
    if (!cleaned || !targetStageId) return;
    const taskId = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const nextTask = {
      id: taskId,
      title: cleaned,
      hours: Math.max(1, Math.min(20, Number(newTaskHours) || 2)),
    };
    setDraftCustomTasks((prev) => ({
      ...prev,
      [targetStageId]: [...(prev[targetStageId] || []), nextTask],
    }));
    setNewTaskTitle('');
  }

  function handleDeleteDraftTask(stageId, taskId) {
    setDraftCustomTasks((prev) => ({
      ...prev,
      [stageId]: (prev[stageId] || []).filter((item) => item.id !== taskId),
    }));
  }

  function handleSubmitEditForm(event) {
    event.preventDefault();
    onSaveEditChanges?.({
      weeklyHours: Number(draftWeeklyHours) || 8,
      customTasksByStage: draftCustomTasks,
    });
  }

  const allDraftCustomTasks = stages.flatMap((stage, idx) =>
    (draftCustomTasks[stage.id] || []).map((task) => ({
      ...task,
      stageId: stage.id,
      stageLabel: `Phase ${idx + 1}: ${stage.title}`,
    })),
  );

  return (
    <section className="min-w-0 space-y-3" aria-label="Career roadmap overview and controls">
      {/* Top Role Title & Task-Weighted Completion Summary */}
      <div className="min-w-0 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
              <span className="font-semibold text-[var(--color-primary)]">Career Roadmap</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">Graph v{roadmapMeta?.graphVersion ?? 1}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">Plan v{roadmapMeta?.roadmapVersion ?? 1}</span>
            </div>
            <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
              {roleTitle || 'Career Roadmap'}
            </h1>
            <p className="mb-0 text-xs text-[var(--text-secondary)] sm:text-sm">
              Complete sequenced tasks and verify proof artifacts to progress from foundational skills to role readiness.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onToggleEditMode?.(!editMode)}
              aria-expanded={editMode}
              className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                editMode
                  ? 'border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] text-[var(--color-primary)]'
                  : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
              }`}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{editMode ? 'Editing Plan' : 'Edit Roadmap'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenRegenerateModal}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Generate New</span>
            </button>
          </div>
        </div>

        {/* Task-Weighted Progress Bar + Inline Pacing Selector */}
        <div className="mt-4 border-t border-[var(--border-color)] pt-3.5">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
              <span className="whitespace-nowrap font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                {completionPercent}%
              </span>
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                —{' '}
                <strong className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                  {doneTasks} of {totalTasks}
                </strong>{' '}
                tasks ·{' '}
                <strong className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                  {completedPhases} of {totalPhases}
                </strong>{' '}
                {totalPhases === 1 ? 'phase' : 'phases'}
              </span>
              <InfoTooltip
                label="Explain Task-Weighted Roadmap Progress"
                content="Calculated directly from completed tasks across all phases (including custom roadmap tasks) so every completed task updates your progress immediately."
              />

              {evidencedReadiness !== null ? (
                <>
                  <span className="text-[var(--border-color)]" aria-hidden="true">·</span>
                  <span className="text-xs text-[var(--text-secondary)]">
                    Verified skill score:{' '}
                    <strong className="whitespace-nowrap font-mono font-semibold tabular-nums text-[var(--color-primary)]">
                      {evidencedReadiness}%
                    </strong>
                  </span>
                </>
              ) : null}
            </div>

            {/* Pacing Estimate + Inline Weekly-Hours Selector */}
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <Clock className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                {estimatedWeeksRemaining > 0 ? (
                  <span>
                    Est.{' '}
                    <strong className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                      ~{pluralize(estimatedWeeksRemaining, 'week')}
                    </strong>{' '}
                    remaining at
                  </span>
                ) : (
                  <strong className="font-semibold text-[var(--success)]">
                    All roadmap tasks complete
                  </strong>
                )}
              </span>

              {estimatedWeeksRemaining > 0 ? (
                <label className="inline-flex items-center">
                  <span className="sr-only">Weekly commitment hours</span>
                  <select
                    aria-label="Weekly commitment hours"
                    value={weeklyHours}
                    onChange={(event) => onChangeWeeklyHours?.(Number(event.target.value))}
                    className="h-7 rounded-md border border-[var(--border-color)] bg-[var(--input-bg)] px-2 font-mono text-xs font-semibold tabular-nums text-[var(--text-primary)] transition-colors hover:border-[var(--color-soft-green)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                  >
                    {WEEKLY_HOURS_OPTIONS.map((hrs) => (
                      <option key={hrs} value={hrs}>
                        {hrs} hrs/wk
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>
          </div>

          <div
            className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]"
            role="progressbar"
            aria-label="Task-weighted roadmap completion"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={completionPercent}
          >
            <div
              className={`h-full rounded-full transition-[width] duration-300 ease-out motion-reduce:transition-none ${
                completionPercent >= 100
                  ? 'bg-[var(--success)]'
                  : 'bg-[var(--color-primary)]'
              }`}
              style={{ width: `${Math.min(100, Math.max(0, completionPercent))}%` }}
            />
          </div>

          {/* Inline Edit Mode Panel — Cancel & Save Changes live INSIDE the form footer */}
          {editMode ? (
            <form
              onSubmit={handleSubmitEditForm}
              className="mt-4 space-y-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4"
            >
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="m-0 text-sm font-bold text-[var(--text-primary)]">
                    Customize Pacing &amp; Tasks
                  </h2>
                  <p className="mb-0 mt-0.5 text-xs text-[var(--text-secondary)]">
                    Adjust your weekly study commitment or add custom practice tasks to any phase.
                  </p>
                </div>
                <StatusBadge status="active" label="Edit Mode" />
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div className="space-y-1">
                  <label
                    htmlFor="edit-weekly-hours"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Weekly Commitment (hrs/wk)
                  </label>
                  <select
                    id="edit-weekly-hours"
                    value={draftWeeklyHours}
                    onChange={(event) => setDraftWeeklyHours(Number(event.target.value))}
                    className="h-10 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 font-mono text-xs font-semibold tabular-nums text-[var(--text-primary)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                  >
                    {WEEKLY_HOURS_OPTIONS.map((hrs) => (
                      <option key={hrs} value={hrs}>
                        {hrs} hrs/wk
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1 md:col-span-2">
                  <label
                    htmlFor="edit-new-task-title"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Add Custom Task to a Phase
                  </label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <select
                      aria-label="Select phase for custom task"
                      value={newTaskStageId}
                      onChange={(event) => setNewTaskStageId(event.target.value)}
                      className="h-10 rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-2.5 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)] sm:w-44"
                    >
                      {stages.map((stage, idx) => (
                        <option key={stage.id} value={stage.id}>
                          Phase {idx + 1}: {stage.title}
                        </option>
                      ))}
                    </select>
                    <input
                      id="edit-new-task-title"
                      type="text"
                      value={newTaskTitle}
                      onChange={(event) => setNewTaskTitle(event.target.value)}
                      placeholder="e.g., Write integration tests for auth middleware"
                      maxLength={120}
                      className="h-10 flex-1 rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                    />
                    <div className="flex items-center gap-2">
                      <select
                        aria-label="Estimated task hours"
                        value={newTaskHours}
                        onChange={(event) => setNewTaskHours(Number(event.target.value))}
                        className="h-10 w-20 rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-2 font-mono text-xs tabular-nums text-[var(--text-primary)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                      >
                        {[1, 2, 3, 4, 6, 8].map((h) => (
                          <option key={h} value={h}>
                            ~{h}h
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!newTaskTitle.trim()}
                        onClick={handleAddDraftTask}
                        className="inline-flex h-10 items-center justify-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Add</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {allDraftCustomTasks.length > 0 ? (
                <div className="space-y-1.5">
                  <span className="block text-[11px] font-semibold text-[var(--text-secondary)]">
                    Custom tasks ({allDraftCustomTasks.length})
                  </span>
                  <ul className="divide-y divide-[var(--border-color)] rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)]">
                    {allDraftCustomTasks.map((task) => (
                      <li
                        key={task.id}
                        className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-medium text-[var(--text-primary)]">
                            {task.title}
                          </span>
                          <span className="ml-2 text-[11px] text-[var(--text-secondary)]">
                            {task.stageLabel} ·{' '}
                            <span className="font-mono tabular-nums">~{task.hours}h</span>
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteDraftTask(task.stageId, task.id)}
                          aria-label={`Delete ${task.title}`}
                          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[var(--danger)]/10 hover:text-[var(--danger)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <div className="flex flex-col gap-3 border-t border-[var(--border-color)] pt-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="mb-0 text-[11px] text-[var(--text-secondary)]">
                  Switching to a completely different role? Use{' '}
                  <button
                    type="button"
                    onClick={() => {
                      onToggleEditMode?.(false);
                      onOpenRegenerateModal?.();
                    }}
                    className="font-semibold text-[var(--color-primary)] underline underline-offset-2 hover:text-[var(--color-primary-hover)]"
                  >
                    Generate New
                  </button>{' '}
                  or visit{' '}
                  <Link
                    to="/roles"
                    className="font-semibold text-[var(--color-primary)] underline underline-offset-2 hover:text-[var(--color-primary-hover)]"
                  >
                    Role Marketplace
                  </Link>
                  .
                </p>

                <div className="flex items-center justify-end gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleEditMode?.(false)}
                    className="inline-flex h-9 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="inline-flex h-9 items-center justify-center rounded-lg bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-1"
                  >
                    Save Changes
                  </button>
                </div>
              </div>
            </form>
          ) : null}
        </div>

        {/* Phase Milestone Stepper */}
        {stages.length > 0 ? (
          <nav
            className="mt-3.5 border-t border-[var(--border-color)] pt-3"
            aria-label="Career phases navigation"
          >
            <ol className="flex items-center gap-2 overflow-x-auto pb-0.5">
              {stages.map((stage, index) => {
                const phaseMetrics =
                  weightedProgress?.phaseMetricsById?.[stage.id] ||
                  deriveStageSummary(stage, index, stages.length);
                const isSelectedStage = activeStageId === stage.id;
                const isDone = phaseMetrics.statusKey === 'completed' || phaseMetrics.stageStatus === 'completed';
                const isActive = phaseMetrics.statusKey === 'active' || phaseMetrics.stageStatus === 'active';
                const doneCount = phaseMetrics.doneTasks ?? phaseMetrics.doneCount ?? 0;
                const totalCount = phaseMetrics.totalTasks ?? phaseMetrics.totalCount ?? 0;

                return (
                  <li key={stage.id} className="shrink-0">
                    <button
                      type="button"
                      onClick={() => onSelectStage(stage.id)}
                      className={`inline-flex min-h-[36px] items-center gap-2 rounded-lg border px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                        isSelectedStage
                          ? 'border-[var(--color-primary)] bg-[var(--bg-active-nav)] text-[var(--text-primary)]'
                          : isDone
                            ? 'border-[var(--success)]/35 bg-[var(--success)]/10 text-[var(--success)] hover:bg-[var(--success)]/15'
                            : isActive
                              ? 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--color-soft-green)]'
                              : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--color-soft-green)]'
                      }`}
                    >
                      <span
                        className={`inline-flex h-5 w-5 items-center justify-center rounded-full font-mono text-[11px] font-semibold tabular-nums ${
                          isDone
                            ? 'bg-[var(--success)] text-[var(--color-primary-fg)]'
                            : isActive
                              ? 'bg-[var(--color-primary)] text-[var(--color-primary-fg)]'
                              : 'border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                        }`}
                        aria-hidden="true"
                      >
                        {isDone ? '✓' : index + 1}
                      </span>
                      <span className="max-w-[140px] truncate">{stage.title}</span>
                      <span className="font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                        {doneCount}/{totalCount}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>
        ) : null}
      </div>

      {/* Phase 7 Next Best Action Focus Anchor Strip (Single Primary CTA) */}
      {hasNbaNode ? (
        <div
          className="flex flex-col gap-2.5 rounded-xl border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
          role="region"
          aria-label="Current recommended next step"
        >
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-primary)]">
              <span className="font-semibold">Recommended next step</span>
              <span aria-hidden="true">·</span>
              <span>{nbaRec.priorityRuleLabel}</span>
              {nbaRec.readinessImpact?.label ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="whitespace-nowrap font-mono font-semibold tabular-nums text-[var(--success)]">
                    {nbaRec.readinessImpact.label} readiness
                  </span>
                </>
              ) : null}
              {nbaRec.estimatedEffort?.label ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="whitespace-nowrap font-mono tabular-nums text-[var(--text-secondary)]">
                    {nbaRec.estimatedEffort.label}
                  </span>
                </>
              ) : null}
            </div>
            <p className="mb-0 text-sm font-semibold text-[var(--text-primary)]">
              {nbaRec.action}
            </p>
            <p className="mb-0 text-xs text-[var(--text-secondary)]">
              {nbaRec.reason}
            </p>
          </div>

          <button
            type="button"
            onClick={onFocusNextBestAction}
            className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-3.5 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-1"
          >
            <span>Focus next step</span>
            <span aria-hidden="true">↓</span>
          </button>
        </div>
      ) : null}

      {/* View Switcher + Filter & Search Toolbar */}
      <div className="flex min-w-0 flex-col gap-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="hidden md:inline-flex rounded-lg bg-[var(--bg-elevated)] p-1"
            role="group"
            aria-label="Roadmap visualization mode"
          >
            <button
              type="button"
              aria-pressed={viewMode === 'tree'}
              onClick={() => onViewModeChange('tree')}
              className={`min-h-[34px] rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                viewMode === 'tree'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Progression Tree
            </button>

            <button
              type="button"
              aria-pressed={viewMode === 'map'}
              onClick={() => onViewModeChange('map')}
              className={`inline-flex min-h-[34px] items-center rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                viewMode === 'map'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Dependency Map
            </button>
          </div>

          {viewMode === 'tree' ? (
            <button
              type="button"
              onClick={onToggleExpandAll}
              className="inline-flex min-h-[36px] items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              {allExpanded ? 'Focus active phase' : 'Expand all phases'}
            </button>
          ) : null}
        </div>

        {viewMode === 'tree' ? (
          <div className="flex min-w-0 flex-col gap-2.5 sm:flex-row sm:items-center">
            <div
              className="flex min-w-0 items-center gap-1 overflow-x-auto rounded-lg bg-[var(--bg-elevated)] p-1"
              role="group"
              aria-label="Filter activities by status"
            >
              {FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={filter === opt.id}
                  onClick={() => onFilterChange(opt.id)}
                  className={`min-h-[32px] rounded-md px-2.5 text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                    filter === opt.id
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="relative min-w-[190px]">
              <label htmlFor="roadmap-tree-search" className="sr-only">
                Search roadmap skills and projects
              </label>
              <input
                id="roadmap-tree-search"
                type="search"
                value={searchQuery}
                onChange={(event) => onSearchChange(event.target.value)}
                placeholder="Search skills or projects…"
                className="h-9 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
              />
            </div>
          </div>
        ) : (
          <p className="mb-0 text-xs text-[var(--text-secondary)]">
            Select any node to trace its upstream prerequisites and downstream unlocks.
          </p>
        )}
      </div>
    </section>
  );
}
