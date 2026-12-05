import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@clerk/react';
import { toast } from 'sonner';
import './RoadmapJourney.css';

import { InlineError, PageLoader } from '../../components/Feedback.jsx';
import { apiRequest } from '../../lib/api.js';
import { useCareerState } from '../../lib/career-state.jsx';
import ProgressionStageTree from './components/ProgressionStageTree.jsx';
import RegenerateRoadmapModal from './components/RegenerateRoadmapModal.jsx';
import RoadmapFocusHeader from './components/RoadmapFocusHeader.jsx';
import RoadmapNodeDetails, { MobileNodeDrawer } from './components/RoadmapNodeDetails.jsx';
import {
  CareerDirectionPanel,
  CareerMilestoneCards,
  JobReadinessPanel,
  RoadmapEmptyState,
} from './components/RoadmapOverviewPanels.jsx';
import { deriveJourneyData } from './components/roadmap-constants.js';
import {
  buildDependencyIndex,
  computeDefaultExpandedStages,
  computeTaskWeightedRoadmapProgress,
  filterProgressionStages,
  getRelatedNodeHighlight,
  loadRoadmapLocalPrefs,
  saveRoadmapLocalPrefs,
  selectInitialFocusNodeId,
} from './components/roadmap-tree-helpers.js';

const DependencyMapCanvas = lazy(() => import('./components/DependencyMapCanvas.jsx'));

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
}

export default function RoadmapPage() {
  const { getToken } = useAuth();
  const navigate = useNavigate();
  const { roadmapState, controlCenter, refreshCareerState } = useCareerState();
  const [searchParams] = useSearchParams();
  const requestedNodeId = (searchParams.get('node') || '').trim().toUpperCase();

  const [current, setCurrent] = useState(() => roadmapState || null);
  const [tree, setTree] = useState(null);
  const [selectedNodeId, setSelectedNodeId] = useState('');
  const [nodeHistory, setNodeHistory] = useState([]);
  const [viewMode, setViewMode] = useState('tree');
  const [expandedStageIds, setExpandedStageIds] = useState(() => new Set());
  const [filter, setFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  // Roadmap pacing, Edit Mode & safe Regenerate modal state
  const [weeklyHours, setWeeklyHours] = useState(8);
  const [targetLevel, setTargetLevel] = useState('mid');
  const [keepVerifiedProofs, setKeepVerifiedProofs] = useState(true);
  const [customTasksByStage, setCustomTasksByStage] = useState({});
  const [completedCustomTaskIds, setCompletedCustomTaskIds] = useState([]);
  const [editMode, setEditMode] = useState(false);
  const [regenModalOpen, setRegenModalOpen] = useState(false);
  const [regenerating, setRegenerating] = useState(false);

  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const nodeButtonRefs = useRef({});
  const stageSectionRefs = useRef({});
  const hasAutoFocusedInitialRef = useRef(false);
  const lastAutoOpenedNodeRef = useRef('');
  const roadmapStateRef = useRef(roadmapState);
  roadmapStateRef.current = roadmapState;

  const roadmapId = tree?.roadmap?.id || current?.roadmap?.id || '';

  // Hydrate persisted weekly pacing & custom tasks when roadmap loads
  useEffect(() => {
    if (!roadmapId) return;
    const prefs = loadRoadmapLocalPrefs(roadmapId);
    setWeeklyHours(prefs.weeklyHours);
    setTargetLevel(prefs.targetLevel);
    setKeepVerifiedProofs(prefs.keepVerifiedProofs);
    setCustomTasksByStage(prefs.customTasksByStage);
    setCompletedCustomTaskIds(prefs.completedCustomTaskIds);
  }, [roadmapId]);

  const persistPrefs = useCallback(
    (patch) => {
      if (!roadmapId) return;
      const next = {
        weeklyHours: patch.weeklyHours ?? weeklyHours,
        targetLevel: patch.targetLevel ?? targetLevel,
        keepVerifiedProofs: patch.keepVerifiedProofs ?? keepVerifiedProofs,
        customTasksByStage: patch.customTasksByStage ?? customTasksByStage,
        completedCustomTaskIds: patch.completedCustomTaskIds ?? completedCustomTaskIds,
      };
      saveRoadmapLocalPrefs(roadmapId, next);
    },
    [
      roadmapId,
      weeklyHours,
      targetLevel,
      keepVerifiedProofs,
      customTasksByStage,
      completedCustomTaskIds,
    ],
  );

  const nextBestAction = controlCenter?.nextBestAction || null;
  const nextBestActionNodeId =
    nextBestAction?.recommendation?.actionType === 'roadmap_node'
      ? nextBestAction.recommendation.nodeId || ''
      : '';

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(max-width: 767px)');
    const syncViewport = () => {
      const mobile = mq.matches;
      setIsMobileViewport(mobile);
      if (mobile) {
        setViewMode('tree');
      }
    };
    syncViewport();
    mq.addEventListener?.('change', syncViewport);
    return () => mq.removeEventListener?.('change', syncViewport);
  }, []);

  const load = useCallback(
    async (signal, forceRefreshCurrent = false) => {
      setLoading(true);

      try {
        const token = await getToken();
        const cachedRoadmapState = roadmapStateRef.current;

        const nextCurrent =
          !forceRefreshCurrent && cachedRoadmapState?.status
            ? cachedRoadmapState
            : await apiRequest('/roadmaps/current', {
                token,
                signal,
              });

        setCurrent(nextCurrent);
        setTree(null);

        if (nextCurrent.status === 'ready' && nextCurrent.roadmap?.id) {
          const nextTree = await apiRequest(`/roadmaps/${nextCurrent.roadmap.id}/tree`, {
            token,
            signal,
          });

          setTree(nextTree);
        } else {
          setSelectedNodeId('');
        }

        setError('');
      } catch (requestError) {
        if (requestError.name !== 'AbortError') {
          setError(requestError.message);
        }
      } finally {
        setLoading(false);
      }
    },
    [getToken],
  );

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal, reloadKey > 0);
    return () => controller.abort();
  }, [load, reloadKey]);

  const graphNodes = useMemo(() => tree?.graph?.nodes || [], [tree]);
  const graphEdges = useMemo(() => tree?.graph?.edges || [], [tree]);
  const journeyData = useMemo(() => deriveJourneyData(tree), [tree]);

  const weightedProgress = useMemo(
    () =>
      computeTaskWeightedRoadmapProgress(journeyData.stages, {
        weeklyHours,
        customTasksByStage,
        completedCustomTaskIds,
      }),
    [journeyData.stages, weeklyHours, customTasksByStage, completedCustomTaskIds],
  );

  const dependencyIndex = useMemo(
    () => buildDependencyIndex(graphNodes, graphEdges, journeyData.stages),
    [graphNodes, graphEdges, journeyData.stages],
  );

  useEffect(() => {
    if (!graphNodes.length) return;

    const hasRequestedNode = Boolean(
      requestedNodeId && graphNodes.some((n) => n.nodeId === requestedNodeId),
    );

    const initialId = selectInitialFocusNodeId({
      nodes: graphNodes,
      requestedNodeId,
      nextBestActionNodeId,
    });

    setSelectedNodeId((prev) => {
      if (hasRequestedNode) {
        return requestedNodeId;
      }
      if (prev && graphNodes.some((n) => n.nodeId === prev)) {
        return prev;
      }
      return initialId;
    });

    setExpandedStageIds((prev) => {
      if (hasRequestedNode) {
        const requestedStageId = dependencyIndex.stageMetaByNodeId.get(requestedNodeId)?.stageId;
        if (prev.size > 0 && journeyData.stages.some((s) => prev.has(s.id))) {
          if (!requestedStageId || prev.has(requestedStageId)) return prev;
          const next = new Set(prev);
          next.add(requestedStageId);
          return next;
        }
        const defaults = computeDefaultExpandedStages(journeyData.stages, {
          nextBestActionNodeId,
          selectedNodeId: requestedNodeId,
        });
        if (requestedStageId) defaults.add(requestedStageId);
        return defaults;
      }

      if (prev.size > 0 && journeyData.stages.some((s) => prev.has(s.id))) {
        return prev;
      }
      return computeDefaultExpandedStages(journeyData.stages, {
        nextBestActionNodeId,
        selectedNodeId: initialId,
      });
    });

    if (
      hasRequestedNode &&
      typeof window !== 'undefined' &&
      window.innerWidth < 1024 &&
      lastAutoOpenedNodeRef.current !== requestedNodeId
    ) {
      lastAutoOpenedNodeRef.current = requestedNodeId;
      setMobileDrawerOpen(true);
    }
  }, [graphNodes, journeyData.stages, requestedNodeId, nextBestActionNodeId, dependencyIndex]);

  useEffect(() => {
    if (loading || !tree || viewMode !== 'tree') {
      return undefined;
    }

    const focusTargetId = requestedNodeId || nextBestActionNodeId;
    if (!focusTargetId) {
      hasAutoFocusedInitialRef.current = true;
      return undefined;
    }

    if (hasAutoFocusedInitialRef.current && !requestedNodeId) {
      return undefined;
    }

    const timer = window.setTimeout(() => {
      const targetEl = nodeButtonRefs.current[focusTargetId];
      if (targetEl) {
        targetEl.scrollIntoView({
          behavior: prefersReducedMotion() ? 'auto' : 'smooth',
          block: 'center',
        });
      }
      hasAutoFocusedInitialRef.current = true;
    }, 120);

    return () => window.clearTimeout(timer);
  }, [loading, tree, requestedNodeId, nextBestActionNodeId, viewMode, expandedStageIds]);

  const selectedNode = useMemo(
    () => graphNodes.find((node) => node.nodeId === selectedNodeId) || null,
    [graphNodes, selectedNodeId],
  );

  const selectedDependencyInfo = useMemo(
    () => (selectedNodeId ? dependencyIndex.infoByNodeId.get(selectedNodeId) || null : null),
    [dependencyIndex, selectedNodeId],
  );

  const relatedHighlight = useMemo(
    () => getRelatedNodeHighlight(selectedNodeId, dependencyIndex),
    [selectedNodeId, dependencyIndex],
  );

  const activeStageId = selectedDependencyInfo?.stageMeta?.stageId || '';

  const filteredStages = useMemo(
    () => filterProgressionStages(journeyData.stages, { filter, query: searchQuery }),
    [journeyData.stages, filter, searchQuery],
  );

  const hasActiveFilter = filter !== 'all' || searchQuery.trim().length > 0;
  const allExpanded =
    journeyData.stages.length > 0 &&
    journeyData.stages.every((stage) => expandedStageIds.has(stage.id));

  const expandStageForNode = useCallback(
    (nodeId) => {
      const stageId = dependencyIndex.stageMetaByNodeId.get(nodeId)?.stageId;
      if (!stageId) return;
      setExpandedStageIds((prev) => {
        if (prev.has(stageId)) return prev;
        const next = new Set(prev);
        next.add(stageId);
        return next;
      });
    },
    [dependencyIndex],
  );

  const handleSelectNode = useCallback(
    (nodeId, { openDrawer = false, fromDependency = false } = {}) => {
      if (!nodeId) return;

      if (fromDependency && selectedNodeId && selectedNodeId !== nodeId) {
        setNodeHistory((prev) => [...prev.slice(-8), selectedNodeId]);
      } else if (!fromDependency) {
        setNodeHistory([]);
      }

      setSelectedNodeId(nodeId);
      expandStageForNode(nodeId);

      const targetNode = dependencyIndex.nodeById.get(nodeId);
      if (targetNode) {
        setLiveAnnouncement(`Selected ${targetNode.title}.`);
      }

      if (openDrawer && typeof window !== 'undefined' && window.innerWidth < 1024) {
        setMobileDrawerOpen(true);
      }

      if (fromDependency && viewMode === 'tree') {
        window.setTimeout(() => {
          nodeButtonRefs.current[nodeId]?.scrollIntoView({
            behavior: prefersReducedMotion() ? 'auto' : 'smooth',
            block: 'nearest',
          });
        }, 60);
      }
    },
    [selectedNodeId, expandStageForNode, dependencyIndex, viewMode],
  );

  const handleNavigateBack = useCallback(() => {
    setNodeHistory((prev) => {
      if (!prev.length) return prev;
      const previousId = prev[prev.length - 1];
      setSelectedNodeId(previousId);
      expandStageForNode(previousId);
      return prev.slice(0, -1);
    });
  }, [expandStageForNode]);

  const handleToggleStage = useCallback((stageId) => {
    setExpandedStageIds((prev) => {
      const next = new Set(prev);
      if (next.has(stageId)) {
        next.delete(stageId);
      } else {
        next.add(stageId);
      }
      return next;
    });
  }, []);

  const handleToggleExpandAll = useCallback(() => {
    if (allExpanded) {
      setExpandedStageIds(
        computeDefaultExpandedStages(journeyData.stages, {
          nextBestActionNodeId,
          selectedNodeId,
        }),
      );
      setLiveAnnouncement('Focused on active phase.');
    } else {
      setExpandedStageIds(new Set(journeyData.stages.map((s) => s.id)));
      setLiveAnnouncement('Expanded all career phases.');
    }
  }, [allExpanded, journeyData.stages, nextBestActionNodeId, selectedNodeId]);

  const handleSelectStageFromStepper = useCallback(
    (stageId) => {
      setExpandedStageIds((prev) => {
        const next = new Set(prev);
        next.add(stageId);
        return next;
      });

      const stage = journeyData.stages.find((s) => s.id === stageId);
      if (stage?.nodes?.length && !stage.nodes.some((n) => n.nodeId === selectedNodeId)) {
        setSelectedNodeId(stage.nodes[0].nodeId);
      }

      if (viewMode === 'tree') {
        window.setTimeout(() => {
          stageSectionRefs.current[stageId]?.scrollIntoView({
            behavior: prefersReducedMotion() ? 'auto' : 'smooth',
            block: 'start',
          });
        }, 50);
      }
    },
    [journeyData.stages, selectedNodeId, viewMode],
  );

  const handleFocusNextBestAction = useCallback(() => {
    if (!nextBestActionNodeId) return;
    setFilter('all');
    setSearchQuery('');
    setSelectedNodeId(nextBestActionNodeId);
    setNodeHistory([]);
    expandStageForNode(nextBestActionNodeId);

    const targetNode = dependencyIndex.nodeById.get(nextBestActionNodeId);
    if (targetNode) {
      setLiveAnnouncement(`Focused Next Best Action: ${targetNode.title}.`);
    }

    if (viewMode === 'tree') {
      window.setTimeout(() => {
        const el = nodeButtonRefs.current[nextBestActionNodeId];
        if (el) {
          el.scrollIntoView({
            behavior: prefersReducedMotion() ? 'auto' : 'smooth',
            block: 'center',
          });
          el.focus({ preventScroll: true });
        }
      }, 75);
    }
  }, [nextBestActionNodeId, expandStageForNode, dependencyIndex, viewMode]);

  const handleChangeWeeklyHours = useCallback(
    (nextHours) => {
      const safe = Number(nextHours) > 0 ? Number(nextHours) : 8;
      setWeeklyHours(safe);
      persistPrefs({ weeklyHours: safe });
    },
    [persistPrefs],
  );

  const handleSaveEditChanges = useCallback(
    ({ weeklyHours: nextHours, customTasksByStage: nextCustom }) => {
      setWeeklyHours(nextHours);
      setCustomTasksByStage(nextCustom);
      persistPrefs({ weeklyHours: nextHours, customTasksByStage: nextCustom });
      setEditMode(false);
      toast.success('Roadmap pacing and custom tasks saved.');
    },
    [persistPrefs],
  );

  const handleToggleCustomTask = useCallback(
    (taskId) => {
      setCompletedCustomTaskIds((prev) => {
        const exists = prev.includes(taskId);
        const next = exists ? prev.filter((id) => id !== taskId) : [...prev, taskId];
        persistPrefs({ completedCustomTaskIds: next });
        return next;
      });
    },
    [persistPrefs],
  );

  const handleDeleteCustomTask = useCallback(
    (stageId, taskId) => {
      setCustomTasksByStage((prev) => {
        const nextCustom = {
          ...prev,
          [stageId]: (prev[stageId] || []).filter((t) => t.id !== taskId),
        };
        const nextDone = completedCustomTaskIds.filter((id) => id !== taskId);
        setCompletedCustomTaskIds(nextDone);
        persistPrefs({
          customTasksByStage: nextCustom,
          completedCustomTaskIds: nextDone,
        });
        return nextCustom;
      });
    },
    [completedCustomTaskIds, persistPrefs],
  );

  const handleSubmitProof = useCallback(
    (prefillState) => {
      navigate('/evidence', { state: prefillState });
    },
    [navigate],
  );

  async function handleConfirmRegenerate({
    targetLevel: nextLevel,
    weeklyHours: nextHours,
    keepVerifiedProofs: keepProofs,
  }) {
    setRegenerating(true);
    setError('');
    try {
      const token = await getToken();
      await apiRequest('/roadmaps/current', {
        token,
        method: 'POST',
      });
      setWeeklyHours(nextHours);
      setTargetLevel(nextLevel);
      setKeepVerifiedProofs(keepProofs);
      persistPrefs({
        weeklyHours: nextHours,
        targetLevel: nextLevel,
        keepVerifiedProofs: keepProofs,
      });
      setRegenModalOpen(false);
      const message = keepProofs
        ? 'Roadmap refreshed with verified proofs preserved.'
        : 'Roadmap refreshed to latest published version.';
      setNotice(message);
      toast.success(message);
      setReloadKey((value) => value + 1);
      refreshCareerState().catch(() => {});
    } catch (requestError) {
      const message = requestError?.message || 'Unable to regenerate roadmap right now.';
      setError(message);
      toast.error(message);
    } finally {
      setRegenerating(false);
    }
  }

  const previousNodeId = nodeHistory.length ? nodeHistory[nodeHistory.length - 1] : '';
  const previousNodeTitle = previousNodeId
    ? dependencyIndex.nodeById.get(previousNodeId)?.title || ''
    : '';

  async function createRoadmap() {
    setCreating(true);
    setError('');
    setNotice('');

    try {
      const token = await getToken();

      await apiRequest('/roadmaps/current', {
        token,
        method: 'POST',
      });

      setNotice('Your roadmap has been created from the published role path.');
      setReloadKey((value) => value + 1);
      refreshCareerState().catch(() => {});
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setCreating(false);
    }
  }

  async function refreshAfterAction(successMessage) {
    setNotice(successMessage);
    setLiveAnnouncement(successMessage);
    setReloadKey((value) => value + 1);
    refreshCareerState().catch(() => {});
  }

  if (loading) {
    return <PageLoader label="Loading your career roadmap" />;
  }

  const roleTitle = current?.role?.title || current?.roadmap?.roleId || '';
  const effectiveViewMode = isMobileViewport ? 'tree' : viewMode;

  return (
    <div className="tb-roadmap-page mx-auto w-full max-w-[1440px] min-w-0 grid-cols-[minmax(0,1fr)]">
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      {current?.status !== 'ready' || !tree ? (
        <header className="flex flex-col gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div>
            <span className="text-xs font-semibold text-[var(--color-primary)]">
              Career Roadmap
            </span>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              Career Roadmap
            </h1>
            <p className="mb-0 mt-1 text-sm text-[var(--text-secondary)]">
              Finish each step to unlock the next phase and build verified proof for your target role.
            </p>
          </div>

          <Link
            className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] whitespace-nowrap"
            to="/career-selection"
          >
            Review career direction
          </Link>
        </header>
      ) : null}

      {error ? (
        <InlineError
          message={error}
          onRetry={() => setReloadKey((value) => value + 1)}
        />
      ) : null}

      {notice ? (
        <div
          className="rounded-lg border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-4 py-3 text-xs font-medium text-[var(--success)]"
          role="status"
        >
          {notice}
        </div>
      ) : null}

      {current?.status === 'no_active_goal' ? (
        <RoadmapEmptyState
          title="Choose your career direction first"
          action={
            <Link className="tb-roadmap-primary-link" to="/career-selection">
              Choose a career direction
            </Link>
          }
        >
          Your roadmap will be connected to the published role path selected in
          Career Selection. No role or learning path has been assumed.
        </RoadmapEmptyState>
      ) : null}

      {current?.status === 'career_path_unavailable' ? (
        <RoadmapEmptyState
          title="Your selected career path is unavailable"
          action={
            <Link className="tb-roadmap-secondary-link" to="/roles">
              Browse published roles
            </Link>
          }
        >
          {current.message} Your saved career goal and its history have not been
          deleted.
        </RoadmapEmptyState>
      ) : null}

      {current?.status === 'graph_not_published' ? (
        <RoadmapEmptyState
          title="Your roadmap content is being reviewed"
          action={
            <Link className="tb-roadmap-secondary-link" to="/roles">
              Explore the role catalogue
            </Link>
          }
        >
          {current.message} TalentBridge will not generate or display an
          invented roadmap while reviewed graph content is unavailable.
        </RoadmapEmptyState>
      ) : null}

      {current?.status === 'ready_to_create' ? (
        <section className="tb-roadmap-create-panel">
          <div className="tb-roadmap-create-icon" aria-hidden="true">
            ◇
          </div>

          <span className="tb-roadmap-eyebrow">
            Published role path available
          </span>

          <h2>Build your roadmap for {current.role?.title}</h2>

          <p>
            This will create your personal roadmap using global graph version{' '}
            {current.graph?.graphVersion}, pinned to your currently selected
            career goal.
          </p>

          <button
            className="tb-roadmap-primary-button"
            type="button"
            onClick={createRoadmap}
            disabled={creating}
          >
            {creating ? 'Creating roadmap…' : 'Create my roadmap'}
          </button>
        </section>
      ) : null}

      {current?.status === 'ready' && tree ? (
        <>
          <RoadmapFocusHeader
            roleTitle={roleTitle}
            roadmapMeta={tree.roadmap}
            progress={tree.roadmap.progress}
            weightedProgress={weightedProgress}
            evidencedReadiness={
              controlCenter?.skillGaps?.status === 'ready'
                ? controlCenter.whereYouAre.readinessScore
                : null
            }
            stages={journeyData.stages}
            nextBestAction={nextBestAction}
            activeStageId={activeStageId}
            viewMode={effectiveViewMode}
            onViewModeChange={(mode) => {
              if (mode === 'map' && isMobileViewport) return;
              setViewMode(mode);
            }}
            filter={filter}
            onFilterChange={setFilter}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            allExpanded={allExpanded}
            onToggleExpandAll={handleToggleExpandAll}
            onSelectStage={handleSelectStageFromStepper}
            onFocusNextBestAction={handleFocusNextBestAction}
            weeklyHours={weeklyHours}
            onChangeWeeklyHours={handleChangeWeeklyHours}
            editMode={editMode}
            onToggleEditMode={setEditMode}
            customTasksByStage={customTasksByStage}
            onSaveEditChanges={handleSaveEditChanges}
            onOpenRegenerateModal={() => setRegenModalOpen(true)}
          />

          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(320px,1fr)] lg:gap-5">
            <div className="min-w-0 space-y-4 sm:space-y-5">
              {effectiveViewMode === 'tree' ? (
                <ProgressionStageTree
                  stages={filteredStages}
                  totalStageCount={journeyData.stages.length}
                  roleTitle={roleTitle}
                  weightedProgress={weightedProgress}
                  expandedStageIds={expandedStageIds}
                  onToggleStage={handleToggleStage}
                  selectedNodeId={selectedNodeId}
                  onSelectNode={handleSelectNode}
                  nextBestActionNodeId={nextBestActionNodeId}
                  nextBestAction={nextBestAction}
                  dependencyIndex={dependencyIndex}
                  relatedHighlight={relatedHighlight}
                  hasActiveFilter={hasActiveFilter}
                  onResetFilters={() => {
                    setFilter('all');
                    setSearchQuery('');
                  }}
                  ungroupedNodes={journeyData.ungroupedNodes}
                  nodeButtonRefs={nodeButtonRefs}
                  stageSectionRefs={stageSectionRefs}
                  customTasksByStage={customTasksByStage}
                  completedCustomTaskIds={completedCustomTaskIds}
                  onToggleCustomTask={handleToggleCustomTask}
                  onDeleteCustomTask={handleDeleteCustomTask}
                  editMode={editMode}
                  onSubmitProof={handleSubmitProof}
                />
              ) : (
                <Suspense
                  fallback={
                    <div className="flex h-[540px] items-center justify-center rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]">
                      <PageLoader label="Loading vertical dependency map" />
                    </div>
                  }
                >
                  <DependencyMapCanvas
                    stages={journeyData.stages}
                    nodes={graphNodes}
                    edges={graphEdges}
                    selectedNodeId={selectedNodeId}
                    nextBestActionNodeId={nextBestActionNodeId}
                    relatedHighlight={relatedHighlight}
                    onSelectNode={(nodeId) => handleSelectNode(nodeId, { openDrawer: true })}
                    onFocusNextBestAction={handleFocusNextBestAction}
                  />
                </Suspense>
              )}

              <details className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]">
                <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] sm:px-5">
                  <span>About this career path &amp; curriculum scope</span>
                  <span className="text-xs font-medium text-[var(--text-secondary)]">Toggle</span>
                </summary>
                <div className="border-t border-[var(--border-color)] p-4">
                  <CareerDirectionPanel
                    roleTitle={roleTitle}
                    roleOverview={tree.roadmap.roleOverview}
                    stages={journeyData.stages}
                  />
                </div>
              </details>

              <CareerMilestoneCards
                milestones={journeyData.milestones}
                onSelectNode={(nodeId) => handleSelectNode(nodeId, { openDrawer: true })}
              />

              <JobReadinessPanel nodes={journeyData.jobReadinessNodes} />
            </div>

            <div className="hidden lg:sticky lg:top-5 lg:block">
              <RoadmapNodeDetails
                node={selectedNode}
                roadmapId={tree.roadmap.id}
                roleTitle={roleTitle}
                getToken={getToken}
                onChanged={refreshAfterAction}
                onError={setError}
                dependencyInfo={selectedDependencyInfo}
                onSelectNode={handleSelectNode}
                onSubmitProof={handleSubmitProof}
                isNextBestAction={Boolean(
                  nextBestActionNodeId && selectedNode?.nodeId === nextBestActionNodeId,
                )}
                nextBestAction={nextBestAction}
                previousNodeTitle={previousNodeTitle}
                onNavigateBack={handleNavigateBack}
              />
            </div>
          </div>

          <MobileNodeDrawer
            open={mobileDrawerOpen && Boolean(selectedNode)}
            title={selectedNode?.title || ''}
            onClose={() => setMobileDrawerOpen(false)}
          >
            <RoadmapNodeDetails
              node={selectedNode}
              roadmapId={tree.roadmap.id}
              roleTitle={roleTitle}
              getToken={getToken}
              onChanged={refreshAfterAction}
              onError={setError}
              dependencyInfo={selectedDependencyInfo}
              onSelectNode={handleSelectNode}
              onSubmitProof={(prefill) => {
                setMobileDrawerOpen(false);
                handleSubmitProof(prefill);
              }}
              isNextBestAction={Boolean(
                nextBestActionNodeId && selectedNode?.nodeId === nextBestActionNodeId,
              )}
              nextBestAction={nextBestAction}
              previousNodeTitle={previousNodeTitle}
              onNavigateBack={handleNavigateBack}
              embedded
            />
          </MobileNodeDrawer>

          <RegenerateRoadmapModal
            open={regenModalOpen}
            onClose={() => setRegenModalOpen(false)}
            roleTitle={roleTitle}
            initialLevel={targetLevel}
            initialWeeklyHours={weeklyHours}
            initialKeepProofs={keepVerifiedProofs}
            submitting={regenerating}
            onConfirm={handleConfirmRegenerate}
          />
        </>
      ) : null}
    </div>
  );
}
