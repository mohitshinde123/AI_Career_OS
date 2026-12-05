import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@clerk/react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { InlineError } from '../../components/Feedback.jsx';
import { EvidenceSkeleton } from '../../components/Skeletons.jsx';
import { ArtifactTypeBadge } from '../../components/ui/ArtifactTypeIcon.jsx';
import GitHubMark from '../../components/ui/GitHubMark.jsx';
import StatusBadge from '../../components/ui/StatusBadge.jsx';
import { apiRequest } from '../../lib/api.js';
import { useCareerState } from '../../lib/career-state.jsx';
import { SPRING_SNAPPY, m } from '../../lib/motion.js';
import {
  formatRelativeTime,
  getSemanticScoreTone,
} from '../../utils/formatters.js';
import EvidenceTimeline from './components/EvidenceTimeline.jsx';
import FastTrackProjectDrawer from './components/FastTrackProjectDrawer.jsx';
import LogEvidenceDrawer from './components/LogEvidenceDrawer.jsx';
import PortfolioReadinessCard from './components/PortfolioReadinessCard.jsx';
import VerificationChecklistModal from './components/VerificationChecklistModal.jsx';
import VerificationLadder from './components/VerificationLadder.jsx';
import {
  TIER_RANK,
  computeEvidenceKpiSummary,
  deriveEvidenceRubricBreakdown,
  deriveRequiredRoadmapProofs,
  formatShortDate,
  isSafeHttpsUrl,
  loadDossierHiddenIds,
  mapEvidenceItemStatus,
  saveDossierHiddenIds,
} from './components/evidence-helpers.js';

const FILTER_OPTIONS = [
  { id: 'all', label: 'All Proof' },
  { id: 'externally_validated', label: 'Assessment Verified' },
  { id: 'system_verified', label: 'System Verified' },
  { id: 'artifact_submitted', label: 'In Review' },
  { id: 'self_reported', label: 'Completed' },
  { id: 'needs_attention', label: 'Needs Attention' },
];

export default function EvidencePage() {
  const { getToken } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const { controlCenter, roadmapState, refreshCareerState } = useCareerState();
  const [searchParams, setSearchParams] = useSearchParams();

  const [items, setItems] = useState([]);
  const [timeline, setTimeline] = useState([]);
  const [summary, setSummary] = useState(null);
  const [roadmapNodes, setRoadmapNodes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [filter, setFilter] = useState('all');
  const [viewMode, setViewMode] = useState('ledger');
  const [fastTrackOpen, setFastTrackOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [drawerPrefill, setDrawerPrefill] = useState(null);

  const [expandedRubricIds, setExpandedRubricIds] = useState(() => new Set());
  const [checklistItem, setChecklistItem] = useState(null);
  const [verifyingId, setVerifyingId] = useState('');
  const [confirmArchiveId, setConfirmArchiveId] = useState('');
  const [archivingId, setArchivingId] = useState('');
  const [hiddenOnDossierIds, setHiddenOnDossierIds] = useState(() => loadDossierHiddenIds());

  // Auto-open Fast-Track drawer when linked with ?fastTrack=1
  useEffect(() => {
    if (searchParams.get('fastTrack') === '1') {
      setFastTrackOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('fastTrack');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Accept router-state prefill when navigated from Roadmap's `Submit Proof →` button
  useEffect(() => {
    const state = location.state;
    if (state && (state.openEvidenceDrawer || state.prefillTitle || state.nodeId)) {
      setEditingItem(null);
      setDrawerPrefill(state);
      setLogOpen(true);
      navigate(location.pathname + location.search, { replace: true, state: null });
    }
  }, [location.state, location.pathname, location.search, navigate]);

  const loadEvidence = useCallback(
    async (signal) => {
      setLoading(true);
      setError('');
      try {
        const token = await getToken();
        const activeRoadmapId =
          roadmapState?.roadmap?.id || controlCenter?.roadmap?.roadmapId || '';

        const requests = [
          apiRequest('/evidence/summary', { token, signal }),
          apiRequest('/evidence?status=active', { token, signal }),
        ];

        if (activeRoadmapId) {
          requests.push(
            apiRequest(`/roadmaps/${activeRoadmapId}/tree`, { token, signal }).catch(() => null),
          );
        }

        const [summaryRes, listRes, treeRes] = await Promise.all(requests);
        setSummary(summaryRes);
        setItems(listRes?.items || []);
        setTimeline(listRes?.timeline || []);
        if (treeRes?.graph?.nodes) {
          setRoadmapNodes(treeRes.graph.nodes);
        }
      } catch (requestError) {
        if (requestError?.name !== 'AbortError') {
          setError(requestError?.message || 'Unable to load your Evidence Ledger.');
        }
      } finally {
        setLoading(false);
      }
    },
    [getToken, roadmapState?.roadmap?.id, controlCenter?.roadmap?.roadmapId],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadEvidence(controller.signal);
    return () => controller.abort();
  }, [loadEvidence]);

  const roadmapSkills = useMemo(() => {
    const seen = new Set();
    const list = [];
    const addSkill = (id, label) => {
      const cleanLabel = String(label || '').trim();
      const key = cleanLabel.toLowerCase();
      if (!cleanLabel || seen.has(key)) return;
      seen.add(key);
      list.push({ id: String(id || cleanLabel), label: cleanLabel });
    };

    const gaps = controlCenter?.skillGaps?.gaps || [];
    for (const gap of gaps) {
      addSkill(gap.skillId || gap.skillName, gap.skillName || gap.title);
    }
    for (const node of roadmapNodes) {
      if (node.nodeType === 'skill' || node.nodeType === 'technology') {
        addSkill(node.nodeId, node.title);
      }
    }
    return list;
  }, [controlCenter?.skillGaps?.gaps, roadmapNodes]);

  const highestReachedTier = useMemo(() => {
    let best = 'none';
    for (const item of items) {
      const tier = item?.verification?.tier || 'none';
      if ((TIER_RANK[tier] || 0) > (TIER_RANK[best] || 0)) {
        best = tier;
      }
    }
    return best;
  }, [items]);

  const filteredItems = useMemo(() => {
    if (filter === 'all') return items;
    if (filter === 'needs_attention') {
      return items.filter(
        (item) =>
          item.verification?.status === 'needs_attention' ||
          item.verification?.status === 'inconclusive' ||
          item.verification?.status === 'failed',
      );
    }
    return items.filter((item) => item.verification?.tier === filter);
  }, [items, filter]);

  const filteredTimeline = useMemo(() => {
    if (filter === 'all') return timeline;
    if (filter === 'needs_attention') {
      return timeline.filter(
        (entry) =>
          entry.status === 'needs_attention' ||
          entry.status === 'inconclusive' ||
          entry.status === 'failed',
      );
    }
    return timeline.filter((entry) => entry.tier === filter);
  }, [timeline, filter]);

  const portfolioReadiness =
    summary?.portfolioReadiness || controlCenter?.evidence?.portfolioReadiness || null;
  const profileGithubUsername =
    summary?.profileGithubUsername || controlCenter?.evidence?.profileGithubUsername || '';

  const kpis = useMemo(
    () => computeEvidenceKpiSummary(items, portfolioReadiness, { targetCount: 5 }),
    [items, portfolioReadiness],
  );

  const requiredRoadmapProofs = useMemo(
    () => deriveRequiredRoadmapProofs(roadmapNodes, items, { maxItems: 4 }),
    [roadmapNodes, items],
  );

  const hiddenSet = useMemo(() => new Set(hiddenOnDossierIds), [hiddenOnDossierIds]);

  function toggleRubricBreakdown(itemId) {
    setExpandedRubricIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) {
        next.delete(itemId);
      } else {
        next.add(itemId);
      }
      return next;
    });
  }

  function handleToggleDossierVisibility(item) {
    const isHidden = hiddenSet.has(item.id);
    const next = isHidden
      ? hiddenOnDossierIds.filter((id) => id !== item.id)
      : [...hiddenOnDossierIds, item.id];
    setHiddenOnDossierIds(next);
    saveDossierHiddenIds(next);
    toast.success(
      isHidden
        ? `"${item.title}" is now visible on your Proof Dossier.`
        : `"${item.title}" hidden from your public Proof Dossier.`,
    );
  }

  function handleOpenCreateDrawer(prefill = null) {
    setEditingItem(null);
    setDrawerPrefill(prefill);
    setLogOpen(true);
  }

  function handleOpenEditDrawer(item) {
    setDrawerPrefill(null);
    setEditingItem(item);
    setLogOpen(true);
  }

  async function handleRunVerificationCheck(evidenceId) {
    setVerifyingId(evidenceId);
    setError('');
    setNotice('');
    try {
      const token = await getToken();
      const result = await apiRequest(`/evidence/${encodeURIComponent(evidenceId)}/verify`, {
        token,
        method: 'POST',
      });
      setChecklistItem(null);
      const message = `Checked "${result.item?.title}" — ${result.item?.verification?.tierLabel} (${result.item?.verification?.score}/100).`;
      setNotice(message);
      toast.success(message);
      await Promise.all([loadEvidence(), refreshCareerState().catch(() => {})]);
    } catch (requestError) {
      const message = requestError?.message || 'Unable to verify this proof artifact right now.';
      setError(message);
      toast.error(message);
    } finally {
      setVerifyingId('');
    }
  }

  async function handleArchive(evidenceId) {
    setArchivingId(evidenceId);
    setError('');
    setNotice('');
    try {
      const token = await getToken();
      await apiRequest(`/evidence/${encodeURIComponent(evidenceId)}`, {
        token,
        method: 'DELETE',
      });
      setConfirmArchiveId('');
      const message = 'Evidence item archived and Portfolio Readiness updated.';
      setNotice(message);
      toast.success(message);
      await Promise.all([loadEvidence(), refreshCareerState().catch(() => {})]);
    } catch (requestError) {
      const message = requestError?.message || 'Unable to archive this evidence item.';
      setError(message);
      toast.error(message);
    } finally {
      setArchivingId('');
    }
  }

  async function handleDrawerSuccess(response, { isEdit = false } = {}) {
    const title = response?.item?.title || 'Evidence';
    const creditedCount = response?.item?.fastTrack?.creditedNodeIds?.length || 0;
    const message = isEdit
      ? `Updated "${title}" in your Evidence Ledger.`
      : creditedCount > 0
        ? `Verified "${title}" and fast-tracked ${creditedCount} roadmap skill node${creditedCount === 1 ? '' : 's'}.`
        : `Recorded "${title}" in your Evidence Ledger.`;
    setNotice(message);
    toast.success(message);
    await Promise.all([loadEvidence(), refreshCareerState().catch(() => {})]);
  }

  if (loading && !summary && !items.length) {
    return <EvidenceSkeleton />;
  }

  const avgScoreTone = getSemanticScoreTone(kpis.avgProofScore, { zeroAsNeutral: true });
  const portfolioTone = getSemanticScoreTone(kpis.portfolioScore, { zeroAsNeutral: true });

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5">
      {/* Page Header — Strictly ONE primary Nature Green CTA */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="mb-1 text-xs font-semibold text-[var(--color-primary)]">
            Evidence Layer
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            Evidence Ledger
          </h1>
          <p className="mb-0 mt-1 max-w-2xl text-sm text-[var(--text-secondary)]">
            Turn claimed skills into auditable engineering proof. Every verified submission strengthens your Career Roadmap, Skill Gaps, and Proof Dossier.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setFastTrackOpen(true)}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            <GitHubMark className="h-3.5 w-3.5" />
            <span>Fast-Track GitHub</span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenCreateDrawer(null)}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--bg-main)]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Log Proof</span>
          </button>
        </div>
      </header>

      {error ? <InlineError message={error} onRetry={() => loadEvidence()} /> : null}

      {notice ? (
        <div
          className="rounded-lg border border-[var(--success)]/35 bg-[var(--success)]/10 px-4 py-3 text-xs font-medium text-[var(--success)]"
          role="status"
        >
          ✓ {notice}
        </div>
      ) : null}

      {/* Uniform 4-Card KPI Strip with Denominators, Avg Proof Score, & Neutral Zero Pending */}
      <section
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
        aria-label="Evidence metrics summary"
      >
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 sm:p-4">
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            Verified Proofs
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
              {kpis.verifiedCount}
            </span>
            <span className="font-mono text-sm font-medium tabular-nums text-[var(--text-muted)]">
              / {kpis.targetCount}
            </span>
          </div>
          <p className="mb-0 mt-1 text-[11px] text-[var(--text-secondary)]">
            {kpis.verifiedCount >= kpis.targetCount
              ? 'Target proof threshold reached'
              : `${kpis.targetCount - kpis.verifiedCount} more to reach target depth`}
          </p>
        </div>

        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 sm:p-4">
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            Avg Proof Score
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            {kpis.avgProofScore !== null ? (
              <>
                <span className={`font-mono text-2xl font-bold tabular-nums ${avgScoreTone.textClass}`}>
                  {kpis.avgProofScore}
                </span>
                <span className="font-mono text-sm font-medium tabular-nums text-[var(--text-muted)]">
                  / 100
                </span>
              </>
            ) : (
              <span className="font-mono text-2xl font-bold tabular-nums text-[var(--text-muted)]">
                —
              </span>
            )}
          </div>
          <p className="mb-0 mt-1 text-[11px] text-[var(--text-secondary)]">
            {kpis.avgProofScore !== null
              ? 'Click any score pill to inspect rubric'
              : 'Verify a GitHub repo to generate score'}
          </p>
        </div>

        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 sm:p-4">
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            Pending Review
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span
              className={`font-mono text-2xl font-bold tabular-nums ${
                kpis.pendingReviewCount === 0
                  ? 'text-[var(--text-muted)]'
                  : 'text-[var(--warning)]'
              }`}
            >
              {kpis.pendingReviewCount}
            </span>
            <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
              items
            </span>
          </div>
          <p className="mb-0 mt-1 text-[11px] text-[var(--text-secondary)]">
            {kpis.pendingReviewCount === 0
              ? 'All submitted proofs up to date'
              : 'Run verification check to promote'}
          </p>
        </div>

        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 sm:p-4">
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            Portfolio Readiness
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className={`font-mono text-2xl font-bold tabular-nums ${portfolioTone.textClass}`}>
              {kpis.portfolioScore}%
            </span>
            <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
              / 100%
            </span>
          </div>
          <p className="mb-0 mt-1 text-[11px] text-[var(--text-secondary)]">
            {portfolioReadiness?.bandLabel || 'Deterministic 4-pillar score'}
          </p>
        </div>
      </section>

      {/* Portfolio Readiness Breakdown */}
      <PortfolioReadinessCard
        portfolioReadiness={portfolioReadiness}
        onOpenFastTrack={() => setFastTrackOpen(true)}
      />

      {/* Explicit 4-Step Verification Ladder */}
      <VerificationLadder currentTier={highestReachedTier} showDescriptions />

      {/* Ledger & Timeline Controls */}
      <section className="space-y-4" aria-labelledby="evidence-ledger-heading">
        <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 md:flex-row md:items-center md:justify-between">
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="tablist"
            aria-label="Filter evidence by verification tier"
          >
            <h2 id="evidence-ledger-heading" className="sr-only">
              Evidence Ledger and Timeline
            </h2>
            {FILTER_OPTIONS.map((option) => {
              const isActive = filter === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setFilter(option.id)}
                  className={`relative min-h-[34px] rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                    isActive
                      ? 'text-[var(--color-primary-fg)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isActive ? (
                    <m.span
                      layoutId="evidence-filter-active"
                      transition={SPRING_SNAPPY}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-md bg-[var(--color-primary)]"
                    />
                  ) : null}
                  <span className="relative z-10">{option.label}</span>
                </button>
              );
            })}
          </div>

          <div
            className="inline-flex self-start rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-0.5 md:self-auto"
            role="group"
            aria-label="Evidence display mode"
          >
            {[
              { id: 'ledger', label: `Ledger View (${filteredItems.length})` },
              { id: 'timeline', label: `Timeline View (${filteredTimeline.length})` },
            ].map((mode) => {
              const isSelected = viewMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setViewMode(mode.id)}
                  className={`relative min-h-[32px] rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                    isSelected
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isSelected ? (
                    <m.span
                      layoutId="evidence-view-active"
                      transition={SPRING_SNAPPY}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-md bg-[var(--bg-surface)] shadow-2xs ring-1 ring-[var(--border-color)]"
                    />
                  ) : null}
                  <span className="relative z-10 tabular-nums">{mode.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* VIEW 1: LEDGER VIEW */}
        {viewMode === 'ledger' ? (
          filteredItems.length > 0 ? (
            <div className="space-y-3">
              {filteredItems.map((item) => {
                const tier = item.verification?.tier || 'self_reported';
                const statusInfo = mapEvidenceItemStatus(item);
                const github = item.artifacts?.github || null;
                const isVerifying = verifyingId === item.id;
                const isConfirmingArchive = confirmArchiveId === item.id;
                const isArchiving = archivingId === item.id;
                const isRubricOpen = expandedRubricIds.has(item.id);
                const isHiddenOnDossier = hiddenSet.has(item.id);
                const canRunCheck = Boolean(
                  github?.repoUrl || item.artifacts?.liveUrl || item.artifacts?.referenceUrl,
                );
                const score = Number(item.verification?.score || 0);
                const scoreTone = getSemanticScoreTone(score, { zeroAsNeutral: true });
                const rubricBreakdown = score > 0 ? deriveEvidenceRubricBreakdown(item) : [];

                return (
                  <article
                    key={item.id}
                    className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 transition-colors hover:border-[var(--color-soft-green)]"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 space-y-1.5">
                        {/* Strict Title Case StatusBadge + Formatted ArtifactTypeBadge + Clickable Score Pill + Date */}
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <StatusBadge status={statusInfo.status} label={statusInfo.label} showDot />
                          <ArtifactTypeBadge type={item.evidenceType} />

                          {score > 0 ? (
                            <button
                              type="button"
                              aria-expanded={isRubricOpen}
                              onClick={() => toggleRubricBreakdown(item.id)}
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${scoreTone.badgeClass}`}
                              title="Click to inspect 4-part verification rubric breakdown"
                            >
                              <span>{score}/100</span>
                              {isRubricOpen ? (
                                <ChevronUp className="h-3 w-3" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="h-3 w-3" aria-hidden="true" />
                              )}
                            </button>
                          ) : null}

                          <span
                            className="font-mono text-[11px] tabular-nums text-[var(--text-secondary)]"
                            title={formatShortDate(item.verifiedAt || item.submittedAt)}
                          >
                            {statusInfo.isVerified ? 'Verified ' : 'Added '}
                            {formatRelativeTime(item.verifiedAt || item.submittedAt)}
                          </span>
                        </div>

                        <h3 className="m-0 text-base font-bold text-[var(--text-primary)]">
                          {item.title}
                        </h3>

                        <p className="mb-0 text-sm leading-relaxed text-[var(--text-secondary)]">
                          {item.description}
                        </p>

                        {item.roleContribution ? (
                          <p className="mb-0 text-xs text-[var(--text-secondary)]">
                            <strong className="font-semibold text-[var(--text-primary)]">
                              Your contribution:
                            </strong>{' '}
                            {item.roleContribution}
                          </p>
                        ) : null}
                      </div>

                      {/* Card Controls — Secondary Hairline Buttons ONLY */}
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleDossierVisibility(item)}
                          title={
                            isHiddenOnDossier
                              ? 'Hidden from public Proof Dossier — click to show'
                              : 'Visible on public Proof Dossier — click to hide'
                          }
                          className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                            isHiddenOnDossier
                              ? 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:bg-[var(--bg-main)] hover:text-[var(--text-primary)]'
                              : 'border-[var(--success)]/35 bg-[var(--success)]/10 text-[var(--success)] hover:bg-[var(--success)]/15'
                          }`}
                        >
                          {isHiddenOnDossier ? (
                            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{isHiddenOnDossier ? 'Hidden' : 'On Dossier'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleOpenEditDrawer(item)}
                          aria-label={`Edit ${item.title}`}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                          <span>Edit</span>
                        </button>

                        {canRunCheck ? (
                          <button
                            type="button"
                            disabled={isVerifying}
                            onClick={() => setChecklistItem(item)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] disabled:opacity-50 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                          >
                            <RefreshCw
                              className={`h-3 w-3 ${isVerifying ? 'animate-spin' : ''}`}
                              aria-hidden="true"
                            />
                            <span>
                              {isVerifying
                                ? 'Checking…'
                                : statusInfo.isVerified
                                  ? 'Re-check'
                                  : 'Run Check'}
                            </span>
                          </button>
                        ) : null}

                        {github?.repoUrl && tier === 'system_verified' ? (
                          <Link
                            to={`/assessments?evidenceId=${encodeURIComponent(item.id)}`}
                            className="inline-flex h-8 items-center justify-center rounded-lg border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-2.5 text-xs font-semibold text-[var(--color-primary)] transition-colors hover:bg-[var(--color-soft-green)]/20 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                          >
                            Verify Ownership →
                          </Link>
                        ) : null}

                        {isConfirmingArchive ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isArchiving}
                              onClick={() => handleArchive(item.id)}
                              className="inline-flex h-8 items-center justify-center rounded-lg bg-[var(--danger)] px-2.5 text-xs font-semibold text-[var(--color-primary-fg)] hover:opacity-90 disabled:opacity-50"
                            >
                              {isArchiving ? 'Archiving…' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmArchiveId('')}
                              className="inline-flex h-8 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmArchiveId(item.id)}
                            className="inline-flex h-8 items-center justify-center rounded-lg px-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                          >
                            Archive
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Collapsible 4-Part Verification Rubric Breakdown */}
                    {isRubricOpen && rubricBreakdown.length > 0 ? (
                      <div className="mt-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4">
                        <div className="mb-3 flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                            <ShieldCheck className="h-3.5 w-3.5 text-[var(--color-primary)]" aria-hidden="true" />
                            <span>Verification Rubric Breakdown</span>
                          </span>
                          <span className="font-mono text-xs font-semibold tabular-nums text-[var(--text-primary)]">
                            Total: {score}/100
                          </span>
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {rubricBreakdown.map((part) => {
                            const pct = Math.round((part.score / part.maxScore) * 100);
                            const partTone = getSemanticScoreTone(pct);
                            return (
                              <div
                                key={part.key}
                                className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] p-3"
                              >
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="font-semibold text-[var(--text-primary)]">
                                    {part.label}
                                  </span>
                                  <span
                                    className={`font-mono font-semibold tabular-nums ${partTone.textClass}`}
                                  >
                                    {part.score}/{part.maxScore}
                                  </span>
                                </div>
                                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                                  <div
                                    className={`h-full rounded-full ${partTone.barClass}`}
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                                <p className="mb-0 mt-1.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                                  {part.detail}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}

                    {/* GitHub Metadata & Safe Artifact Links */}
                    {(github?.repoUrl ||
                      isSafeHttpsUrl(item.artifacts?.liveUrl) ||
                      isSafeHttpsUrl(item.artifacts?.referenceUrl)) ? (
                      <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs">
                        {isSafeHttpsUrl(github?.repoUrl) ? (
                          <a
                            href={github.repoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 font-mono font-semibold text-[var(--text-primary)] hover:text-[var(--color-primary)]"
                          >
                            <GitHubMark className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              {github.owner && github.repo
                                ? `${github.owner}/${github.repo}`
                                : 'GitHub Repository'}{' '}
                              ↗
                            </span>
                          </a>
                        ) : null}

                        {github?.commitCountChecked > 0 ? (
                          <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                            {github.commitCountChecked} commits
                          </span>
                        ) : null}

                        {github?.readmePresent ? (
                          <span className="font-medium text-[var(--success)]">
                            README ✓
                          </span>
                        ) : null}

                        {github?.detectedLanguages?.length > 0 ? (
                          <span className="text-[var(--text-secondary)]">
                            {github.detectedLanguages.slice(0, 4).join(' · ')}
                          </span>
                        ) : null}

                        {isSafeHttpsUrl(item.artifacts?.liveUrl) ? (
                          <a
                            href={item.artifacts.liveUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)]"
                          >
                            Live Deployment ↗
                          </a>
                        ) : null}

                        {isSafeHttpsUrl(item.artifacts?.referenceUrl) &&
                        item.artifacts.referenceUrl !== github?.repoUrl ? (
                          <a
                            href={item.artifacts.referenceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)]"
                          >
                            Artifact Link ↗
                          </a>
                        ) : null}
                      </div>
                    ) : null}

                    {/* Verification Signals & Failure Reasons */}
                    {(item.verification?.passedSignals?.length > 0 ||
                      item.verification?.failureReasons?.length > 0) ? (
                      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        {item.verification.passedSignals.map((signalText, idx) => (
                          <span key={`p-${idx}`} className="text-[var(--success)]">
                            ✓ {signalText}
                          </span>
                        ))}
                        {item.verification.failureReasons.map((reasonText, idx) => (
                          <span key={`f-${idx}`} className="text-[var(--warning)]">
                            ! {reasonText}
                          </span>
                        ))}
                      </div>
                    ) : null}

                    {/* Linked Nodes & Skills */}
                    {(item.linkedNodes?.length > 0 || item.linkedSkills?.length > 0) ? (
                      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)] pt-3 text-xs">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                          {item.linkedNodes?.length > 0 ? (
                            <span className="text-[var(--text-secondary)]">
                              Roadmap milestones:{' '}
                              {item.linkedNodes.map((node, index) => (
                                <span key={node.nodeId}>
                                  {index > 0 ? ', ' : ''}
                                  <Link
                                    to={`/roadmap?node=${encodeURIComponent(node.nodeId)}`}
                                    className="font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)]"
                                  >
                                    {node.title}
                                  </Link>
                                </span>
                              ))}
                            </span>
                          ) : null}

                          {item.linkedSkills?.length > 0 ? (
                            <div className="flex flex-wrap items-center gap-1">
                              {item.linkedSkills.slice(0, 5).map((skill) => {
                                const label =
                                  typeof skill === 'string'
                                    ? skill
                                    : skill?.skillName || skill?.name || skill?.skillId;
                                if (!label) return null;
                                return (
                                  <span
                                    key={label}
                                    className="rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]"
                                  >
                                    {label}
                                  </span>
                                );
                              })}
                            </div>
                          ) : null}
                        </div>

                        {item.fastTrack?.applied &&
                        item.fastTrack?.creditedNodeIds?.length > 0 ? (
                          <span className="font-mono text-[11px] font-semibold tabular-nums text-[var(--success)] whitespace-nowrap">
                            Fast-tracked {item.fastTrack.creditedNodeIds.length}{' '}
                            {item.fastTrack.creditedNodeIds.length === 1 ? 'node' : 'nodes'}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-8 text-center">
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                {items.length === 0
                  ? 'No proof artifacts recorded yet'
                  : 'No proof artifacts match this filter'}
              </h3>
              <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
                {items.length === 0
                  ? 'Log a GitHub repository, live deployment, or technical artifact to start verifying your skills and unlocking your Proof Dossier.'
                  : 'Switch back to All Proof to view every recorded item in your ledger.'}
              </p>
              {items.length === 0 ? (
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleOpenCreateDrawer(null)}
                    className="inline-flex h-10 items-center justify-center rounded-lg bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                  >
                    Log Your First Proof →
                  </button>
                  <button
                    type="button"
                    onClick={() => setFastTrackOpen(true)}
                    className="inline-flex h-10 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                  >
                    Fast-Track a GitHub Repo
                  </button>
                </div>
              ) : null}
            </div>
          )
        ) : (
          <EvidenceTimeline timeline={filteredTimeline} />
        )}
      </section>

      {/* Dashed "Required by Your Active Roadmap" Section (replaces empty whitespace when proofs < 5) */}
      {items.length < 5 && requiredRoadmapProofs.length > 0 ? (
        <section
          className="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5"
          aria-labelledby="required-roadmap-proofs-heading"
        >
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2
                id="required-roadmap-proofs-heading"
                className="m-0 text-sm font-bold text-[var(--text-primary)]"
              >
                Required by Your Active Roadmap
              </h2>
              <p className="mb-0 mt-0.5 text-xs text-[var(--text-secondary)]">
                Submit proof for upcoming milestones below to unlock phases and raise your verified readiness score.
              </p>
            </div>
            <Link
              to="/roadmap"
              className="text-xs font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)] whitespace-nowrap"
            >
              View full roadmap →
            </Link>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {requiredRoadmapProofs.map((req) => (
              <div
                key={req.nodeId}
                className="flex flex-col justify-between gap-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-[var(--text-secondary)]">
                      Phase {req.stageNumber}
                    </span>
                    <ArtifactTypeBadge type={req.artifactType} />
                  </div>
                  <h3 className="m-0 text-sm font-bold text-[var(--text-primary)]">
                    {req.title}
                  </h3>
                  <p className="mb-0 line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {req.description}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap gap-1">
                    {req.skills.slice(0, 2).map((skill) => (
                      <span
                        key={skill}
                        className="rounded border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleOpenCreateDrawer(req.prefillState)}
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-3 text-xs font-semibold text-[var(--color-primary)] transition-colors hover:bg-[var(--color-soft-green)]/20 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                  >
                    <span>Submit</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <FastTrackProjectDrawer
        open={fastTrackOpen}
        onClose={() => setFastTrackOpen(false)}
        getToken={getToken}
        profileGithubUsername={profileGithubUsername}
        roadmapSkills={roadmapSkills}
        onSuccess={handleDrawerSuccess}
      />

      <LogEvidenceDrawer
        open={logOpen}
        onClose={() => {
          setLogOpen(false);
          setEditingItem(null);
          setDrawerPrefill(null);
        }}
        getToken={getToken}
        onSuccess={handleDrawerSuccess}
        editingItem={editingItem}
        prefill={drawerPrefill}
        roadmapNodes={roadmapNodes}
        roadmapSkills={roadmapSkills}
      />

      <VerificationChecklistModal
        open={Boolean(checklistItem)}
        item={checklistItem}
        running={Boolean(checklistItem && verifyingId === checklistItem.id)}
        onClose={() => setChecklistItem(null)}
        onConfirmRun={handleRunVerificationCheck}
      />
    </div>
  );
}
