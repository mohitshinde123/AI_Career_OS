import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '@clerk/react';
import { toast } from 'sonner';
import {
  ArrowRight,
  Briefcase,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  FileText,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { InlineError } from '../../components/Feedback.jsx';
import { OutcomesSkeleton } from '../../components/Skeletons.jsx';
import StatusBadge from '../../components/ui/StatusBadge.jsx';
import { apiRequest } from '../../lib/api.js';
import { useCareerState } from '../../lib/career-state.jsx';
import { m, STAGGER_CONTAINER, STAGGER_ITEM } from '../../lib/motion.js';
import { isSafeExternalUrl } from '../../lib/url-safety.js';
import { formatScorePercent, formatShortDate } from '../growth/growth-helpers.js';
import {
  ACTIVE_INTERVIEW_PREP_STATUSES,
  OUTCOME_FUNNEL_STAGES,
  OUTCOME_SOURCE_CHANNELS,
  OUTCOME_STAGE_META,
  aggregateNormalizedFunnelCounts,
  buildEmptyOutcomesReadinessTip,
  computeReadinessCorrelationState,
  countActivePipelineStages,
  countApplicationsThisWeek,
  extractReadinessAtApply,
  isFollowUpDue,
  normalizeStageKey,
} from './outcome-helpers.js';

const INPUT_CLASS =
  'w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]';

function createEmptyForm(defaultRoleTitle = '') {
  return {
    companyName: '',
    roleTitle: defaultRoleTitle || '',
    jobUrl: '',
    location: '',
    source: 'Direct',
    salaryRange: '',
    status: 'applied',
    statusNote: '',
    resumeVersionId: '',
    notes: '',
    appliedAt: new Date().toISOString().slice(0, 10),
  };
}

export default function OutcomesPage() {
  const { getToken } = useAuth();
  const { account, controlCenter } = useCareerState();
  const [searchParams, setSearchParams] = useSearchParams();

  const [allOutcomes, setAllOutcomes] = useState([]);
  const [calibration, setCalibration] = useState(null);
  const [resumeVersions, setResumeVersions] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [editingOutcome, setEditingOutcome] = useState(null);
  const [form, setForm] = useState(() => createEmptyForm(''));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [expandedHistoryId, setExpandedHistoryId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const activeTargetRole =
    (controlCenter?.currentGoal?.hasCanonicalGoal ? controlCenter.currentGoal.roleTitle : '')
    || controlCenter?.currentGoal?.preferredFocus
    || account?.profile?.targetRole
    || '';

  const currentReadiness = useMemo(() => {
    const raw =
      controlCenter?.whereYouAre?.verifiedReadinessScore
      ?? controlCenter?.whereYouAre?.readinessScore;
    return Number.isFinite(Number(raw)) && raw !== null ? Math.round(Number(raw)) : null;
  }, [controlCenter]);

  const topGapName = controlCenter?.whatIsMissing?.topGaps?.[0]?.skillName || '';

  const loadOutcomes = useCallback(async (signal) => {
    try {
      const token = await getToken();
      const result = await apiRequest('/outcomes', { token, signal });
      setAllOutcomes(Array.isArray(result?.items) ? result.items : []);
      setCalibration(result?.calibration || null);
      setResumeVersions(Array.isArray(result?.availableResumeVersions) ? result.availableResumeVersions : []);
      setError('');
    } catch (requestError) {
      if (requestError?.name !== 'AbortError') {
        setError(requestError?.message || 'Could not load career outcomes.');
      }
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    const controller = new AbortController();
    loadOutcomes(controller.signal);
    return () => controller.abort();
  }, [loadOutcomes]);

  const shouldPrefill = searchParams.get('prefill') === '1';
  useEffect(() => {
    if (!shouldPrefill) return;
    const prefillCompany = (searchParams.get('company') || '').trim();
    const prefillRole = (searchParams.get('role') || '').trim();
    const prefillUrl = (searchParams.get('url') || '').trim();
    const prefillLocation = (searchParams.get('location') || '').trim();
    const prefillSalary = (searchParams.get('salary') || '').trim();
    const prefillSource = (searchParams.get('source') || '').trim() || 'Job Market';

    setEditingOutcome(null);
    setForm({
      ...createEmptyForm(prefillRole || activeTargetRole),
      companyName: prefillCompany,
      roleTitle: prefillRole || activeTargetRole,
      jobUrl: isSafeExternalUrl(prefillUrl) ? prefillUrl : '',
      location: prefillLocation,
      salaryRange: prefillSalary,
      source: OUTCOME_SOURCE_CHANNELS.includes(prefillSource) ? prefillSource : 'Job Market',
    });
    setFormError('');
    setShowForm(true);

    const nextParams = new URLSearchParams(searchParams);
    ['prefill', 'company', 'role', 'url', 'location', 'salary', 'source'].forEach((key) => {
      nextParams.delete(key);
    });
    setSearchParams(nextParams, { replace: true });
  }, [shouldPrefill, searchParams, setSearchParams, activeTargetRole]);

  function openCreateForm() {
    setEditingOutcome(null);
    setForm(createEmptyForm(activeTargetRole));
    setFormError('');
    setShowForm(true);
  }

  function closeForm() {
    setShowForm(false);
    setEditingOutcome(null);
    setFormError('');
  }

  function openEditForm(item) {
    setEditingOutcome(item);
    setForm({
      companyName: item.companyName || '',
      roleTitle: item.roleTitle || activeTargetRole || '',
      jobUrl: item.jobUrl || '',
      location: item.location || '',
      source: item.source || 'Direct',
      salaryRange: item.salaryRange || '',
      status: normalizeStageKey(item.status || 'applied'),
      statusNote: '',
      resumeVersionId: item.resumeVersionId || '',
      notes: item.notes || '',
      appliedAt: item.appliedAt
        ? new Date(item.appliedAt).toISOString().slice(0, 10)
        : new Date().toISOString().slice(0, 10),
    });
    setFormError('');
    setShowForm(true);
  }

  async function handleSaveOutcome(event) {
    event.preventDefault();
    if (saving || !form.companyName.trim() || !form.roleTitle.trim()) return;
    setSaving(true);
    setFormError('');
    try {
      const token = await getToken();
      const body = {
        companyName: form.companyName.trim(),
        roleTitle: form.roleTitle.trim(),
        jobUrl: form.jobUrl.trim(),
        location: form.location.trim(),
        source: form.source.trim(),
        salaryRange: form.salaryRange.trim(),
        status: form.status,
        statusNote: form.statusNote.trim(),
        resumeVersionId: form.resumeVersionId || null,
        notes: form.notes.trim(),
        ...(form.appliedAt ? { appliedAt: new Date(`${form.appliedAt}T12:00:00.000Z`).toISOString() } : {}),
        ...(!editingOutcome && currentReadiness !== null ? { readinessAtApply: currentReadiness } : {}),
      };

      if (editingOutcome) {
        await apiRequest(`/outcomes/${encodeURIComponent(editingOutcome.id)}`, {
          token,
          method: 'PATCH',
          body,
        });
        toast.success('Application updated');
      } else {
        await apiRequest('/outcomes', {
          token,
          method: 'POST',
          body,
        });
        toast.success('Application logged with readiness snapshot');
      }

      closeForm();
      await loadOutcomes();
    } catch (requestError) {
      setFormError(requestError?.message || 'Could not save application.');
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickStatusChange(item, nextStatus) {
    if (normalizeStageKey(item.status) === nextStatus) return;
    try {
      const token = await getToken();
      await apiRequest(`/outcomes/${encodeURIComponent(item.id)}`, {
        token,
        method: 'PATCH',
        body: {
          status: nextStatus,
          statusNote: `Moved to ${OUTCOME_STAGE_META[nextStatus]?.label || nextStatus}`,
        },
      });
      toast.success(`Stage updated to ${OUTCOME_STAGE_META[nextStatus]?.label || nextStatus}`);
      await loadOutcomes();
    } catch (requestError) {
      toast.error(requestError?.message || 'Could not update application stage.');
    }
  }

  async function handleDeleteOutcome(outcomeId) {
    try {
      const token = await getToken();
      await apiRequest(`/outcomes/${encodeURIComponent(outcomeId)}`, {
        token,
        method: 'DELETE',
      });
      setConfirmDeleteId(null);
      toast.success('Application deleted');
      await loadOutcomes();
    } catch (requestError) {
      toast.error(requestError?.message || 'Could not delete application.');
    }
  }

  const normalizedFunnelCounts = useMemo(
    () => aggregateNormalizedFunnelCounts(calibration?.funnelCounts || {}),
    [calibration?.funnelCounts],
  );

  const visibleOutcomes = useMemo(() => {
    if (statusFilter === 'all') return allOutcomes;
    return allOutcomes.filter((item) => normalizeStageKey(item.status) === statusFilter);
  }, [allOutcomes, statusFilter]);

  const correlationState = useMemo(
    () => computeReadinessCorrelationState(allOutcomes, calibration),
    [allOutcomes, calibration],
  );

  const appsThisWeek = useMemo(() => countApplicationsThisWeek(allOutcomes), [allOutcomes]);
  const activeStageCount = useMemo(() => countActivePipelineStages(allOutcomes), [allOutcomes]);
  const emptyReadinessTip = useMemo(
    () =>
      buildEmptyOutcomesReadinessTip({
        readinessScore: currentReadiness,
        roleTitle: activeTargetRole,
        topGapName,
      }),
    [currentReadiness, activeTargetRole, topGapName],
  );

  if (loading) {
    return <OutcomesSkeleton />;
  }

  const totalApps = allOutcomes.length;
  const maxFunnelCount = Math.max(1, ...OUTCOME_FUNNEL_STAGES.map((s) => normalizedFunnelCounts[s] || 0));
  const isFormValid = Boolean(form.companyName.trim() && form.roleTitle.trim());

  return (
    <m.div
      variants={STAGGER_CONTAINER}
      initial="initial"
      animate="animate"
      className="mx-auto w-full max-w-[1440px] space-y-5"
    >
      {/* Header — toggles primary Log Application CTA to neutral outline Close when form is open */}
      <m.header
        variants={STAGGER_ITEM}
        className="flex flex-col gap-4 border-b border-[var(--border-color)] pb-4 sm:flex-row sm:items-end sm:justify-between"
      >
        <div className="space-y-1">
          <p className="m-0 text-xs font-semibold text-[var(--color-primary)]">
            Growth Layer · Application Calibration Loop
          </p>
          <h1 className="m-0 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Career Outcomes
          </h1>
          <p className="m-0 max-w-2xl text-sm text-[var(--text-secondary)]">
            Track every application, channel, and interview stage while silently snapshotting your live readiness at submission time.
          </p>
        </div>

        {showForm ? (
          <button
            type="button"
            onClick={closeForm}
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] whitespace-nowrap"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            <span>Close</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={openCreateForm}
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Log Application</span>
          </button>
        )}
      </m.header>

      <InlineError message={error} onRetry={() => loadOutcomes()} />

      {/* 5-Card Balanced KPI Strip (uniform 2-line height + micro-context + honest Readiness Correlation) */}
      <m.section
        variants={STAGGER_ITEM}
        className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--border-color)] sm:grid-cols-2 lg:grid-cols-5"
        aria-label="Career outcomes calibration metrics"
      >
        <div className="flex flex-col justify-between bg-[var(--bg-surface)] p-3.5 sm:p-4">
          <p className="m-0 text-xs font-medium text-[var(--text-secondary)]">Total Applications</p>
          <p className="mt-1.5 mb-0 font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
            {totalApps}
          </p>
          <p className="mt-1 mb-0 font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
            {appsThisWeek} this week
          </p>
        </div>

        <div className="flex flex-col justify-between bg-[var(--bg-surface)] p-3.5 sm:p-4">
          <p className="m-0 text-xs font-medium text-[var(--text-secondary)]">Active Pipeline</p>
          <p className="mt-1.5 mb-0 font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
            {activeStageCount}
          </p>
          <p className="mt-1 mb-0 font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
            {activeStageCount} active {activeStageCount === 1 ? 'stage' : 'stages'}
          </p>
        </div>

        <div className="flex flex-col justify-between bg-[var(--bg-surface)] p-3.5 sm:p-4">
          <p className="m-0 text-xs font-medium text-[var(--text-secondary)]">Response Rate</p>
          <p className="mt-1.5 mb-0 font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
            {formatScorePercent(calibration?.responseRate)}
          </p>
          <p className="mt-1 mb-0 font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
            Benchmark: 15%+
          </p>
        </div>

        <div className="flex flex-col justify-between bg-[var(--bg-surface)] p-3.5 sm:p-4">
          <p className="m-0 text-xs font-medium text-[var(--text-secondary)]">Interviews</p>
          <p className="mt-1.5 mb-0 font-mono text-2xl font-bold tabular-nums text-[var(--color-primary)]">
            {calibration?.interviewCount ?? 0}
          </p>
          <p className="mt-1 mb-0 font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
            {calibration?.offerCount ?? 0} {calibration?.offerCount === 1 ? 'offer' : 'offers'}
          </p>
        </div>

        <div className="flex flex-col justify-between bg-[var(--bg-surface)] p-3.5 sm:p-4">
          <p className="m-0 text-xs font-medium text-[var(--text-secondary)]">Readiness Correlation</p>
          <p
            className={`mt-1.5 mb-0 font-mono text-2xl font-bold tabular-nums ${
              correlationState.unlocked && correlationState.averageReadiness !== null
                ? 'text-[var(--success)]'
                : 'text-[var(--text-muted)]'
            }`}
          >
            {correlationState.displayValue}
          </p>
          <p className="mt-1 mb-0 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
            {correlationState.sublabel}
          </p>
        </div>
      </m.section>

      {/* Inline Collapsible Log / Edit Application Form */}
      {showForm ? (
        <section
          aria-labelledby="log-application-heading"
          className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-start justify-between gap-3 border-b border-[var(--border-color)] pb-4">
            <div>
              <h2 id="log-application-heading" className="m-0 text-base font-bold text-[var(--text-primary)]">
                {editingOutcome ? 'Edit Logged Application' : 'Log New Application'}
              </h2>
              <p className="mb-0 mt-0.5 text-xs text-[var(--text-secondary)]">
                {editingOutcome
                  ? 'Stage transitions append an immutable entry to your application timeline.'
                  : currentReadiness !== null
                    ? `Silently snapshots your live readiness (${currentReadiness}%) to calibrate callback correlation.`
                    : 'Silently snapshots your live Career OS readiness scores at log time.'}
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveOutcome} className="space-y-4">
            <InlineError message={formError} />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <label className="flex flex-col gap-1.5" htmlFor="outcomeCompany">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">Company *</span>
                <input
                  id="outcomeCompany"
                  type="text"
                  required
                  maxLength={120}
                  value={form.companyName}
                  onChange={(event) => setForm((prev) => ({ ...prev, companyName: event.target.value }))}
                  placeholder="e.g., Stripe, Linear, Razorpay"
                  className={INPUT_CLASS}
                />
              </label>

              <label className="flex flex-col gap-1.5" htmlFor="outcomeRole">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">Role Title *</span>
                <input
                  id="outcomeRole"
                  type="text"
                  required
                  maxLength={120}
                  value={form.roleTitle}
                  onChange={(event) => setForm((prev) => ({ ...prev, roleTitle: event.target.value }))}
                  placeholder={activeTargetRole || 'e.g., Full-Stack Software Engineer'}
                  className={INPUT_CLASS}
                />
              </label>

              <label className="flex flex-col gap-1.5" htmlFor="outcomeStatus">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">Stage</span>
                <select
                  id="outcomeStatus"
                  value={form.status}
                  onChange={(event) => setForm((prev) => ({ ...prev, status: event.target.value }))}
                  className={INPUT_CLASS}
                >
                  {OUTCOME_FUNNEL_STAGES.map((stage) => (
                    <option key={stage} value={stage}>
                      {OUTCOME_STAGE_META[stage].label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1.5" htmlFor="outcomeAppliedAt">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">Applied Date</span>
                <input
                  id="outcomeAppliedAt"
                  type="date"
                  value={form.appliedAt}
                  onChange={(event) => setForm((prev) => ({ ...prev, appliedAt: event.target.value }))}
                  className={`font-mono tabular-nums ${INPUT_CLASS}`}
                />
              </label>

              <label className="flex flex-col gap-1.5" htmlFor="outcomeSource">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">Source / Channel</span>
                <select
                  id="outcomeSource"
                  value={OUTCOME_SOURCE_CHANNELS.includes(form.source) ? form.source : 'Direct'}
                  onChange={(event) => setForm((prev) => ({ ...prev, source: event.target.value }))}
                  className={INPUT_CLASS}
                >
                  {OUTCOME_SOURCE_CHANNELS.map((channel) => (
                    <option key={channel} value={channel}>
                      {channel}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1.5" htmlFor="outcomeSalary">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">Salary Range (optional)</span>
                <input
                  id="outcomeSalary"
                  type="text"
                  maxLength={80}
                  value={form.salaryRange}
                  onChange={(event) => setForm((prev) => ({ ...prev, salaryRange: event.target.value }))}
                  placeholder="e.g., $120k–$150k or ₹18–24 LPA"
                  className={INPUT_CLASS}
                />
              </label>

              <label className="flex flex-col gap-1.5" htmlFor="outcomeLocation">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">Location</span>
                <input
                  id="outcomeLocation"
                  type="text"
                  maxLength={120}
                  value={form.location}
                  onChange={(event) => setForm((prev) => ({ ...prev, location: event.target.value }))}
                  placeholder="Remote, Bengaluru, San Francisco…"
                  className={INPUT_CLASS}
                />
              </label>

              <label className="flex flex-col gap-1.5" htmlFor="outcomeJobUrl">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">Job URL (optional)</span>
                <input
                  id="outcomeJobUrl"
                  type="url"
                  maxLength={500}
                  value={form.jobUrl}
                  onChange={(event) => setForm((prev) => ({ ...prev, jobUrl: event.target.value }))}
                  placeholder="https://company.com/careers/role"
                  className={INPUT_CLASS}
                />
              </label>

              <label className="flex flex-col gap-1.5" htmlFor="outcomeResumeVersion">
                <span className="text-xs font-semibold text-[var(--text-secondary)]">Linked Resume Snapshot</span>
                <select
                  id="outcomeResumeVersion"
                  value={form.resumeVersionId}
                  onChange={(event) => setForm((prev) => ({ ...prev, resumeVersionId: event.target.value }))}
                  className={INPUT_CLASS}
                >
                  <option value="">No linked resume version</option>
                  {resumeVersions.map((ver) => (
                    <option key={ver.id} value={ver.id}>
                      v{ver.versionNumber || 1} — {ver.label}
                      {ver.targetRole ? ` (${ver.targetRole})` : ''}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="flex flex-col gap-1.5" htmlFor="outcomeNotes">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">Notes</span>
              <textarea
                id="outcomeNotes"
                rows={2}
                maxLength={2000}
                value={form.notes}
                onChange={(event) => setForm((prev) => ({ ...prev, notes: event.target.value }))}
                placeholder="Referral contact, interview focus areas, compensation details, or follow-up reminder…"
                className={INPUT_CLASS}
              />
            </label>

            <div className="flex items-center justify-end gap-2 border-t border-[var(--border-color)] pt-4">
              <button
                type="button"
                onClick={closeForm}
                className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !isFormValid}
                className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
                <span>{editingOutcome ? 'Save Changes' : 'Log Application'}</span>
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {/* Pipeline Distribution & Readiness Calibration (shown when 1+ apps logged) */}
      {totalApps > 0 ? (
        <m.section variants={STAGGER_ITEM} className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5">
          <div className="min-w-0 lg:col-span-7 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
                <h2 className="m-0 text-sm font-bold text-[var(--text-primary)]">
                  Funnel Stage Distribution
                </h2>
              </div>
              <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">
                {totalApps} total
              </span>
            </div>
            <div className="space-y-2.5">
              {OUTCOME_FUNNEL_STAGES.map((stageKey) => {
                const meta = OUTCOME_STAGE_META[stageKey];
                const count = normalizedFunnelCounts[stageKey] || 0;
                const ratio = Math.min(1, count / maxFunnelCount);
                return (
                  <div key={stageKey} className="grid grid-cols-[105px_1fr_36px] items-center gap-3 text-xs">
                    <span className="font-medium text-[var(--text-secondary)]">{meta.label}</span>
                    <div className="h-2 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                      <div
                        className={`h-full w-full origin-left rounded-full transition-transform duration-300 ${meta.barClass}`}
                        style={{ transform: `scaleX(${count > 0 ? Math.max(0.04, ratio) : 0})` }}
                      />
                    </div>
                    <span className="text-right font-mono tabular-nums font-semibold text-[var(--text-primary)]">
                      {count}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="min-w-0 lg:col-span-5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="m-0 text-sm font-bold text-[var(--text-primary)]">
                Readiness vs. Callbacks
              </h2>
              <StatusBadge
                status={correlationState.unlocked ? 'verified' : 'upcoming'}
                label={correlationState.unlocked ? 'Calibrated' : `${totalApps}/5 Apps`}
              />
            </div>
            <p className="m-0 text-xs text-[var(--text-secondary)]">
              {correlationState.unlocked
                ? 'Compares your snapshotted readiness at submission time against applications reaching Phone Screen, Technical, or Offer.'
                : `Log ${Math.max(1, 5 - totalApps)} more application${5 - totalApps === 1 ? '' : 's'} to unlock reliable Readiness Correlation insights.`}
            </p>
            <div className="divide-y divide-[var(--border-color)]">
              {(calibration?.readinessBands || []).map((band) => (
                <div key={band.key} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                  <div>
                    <p className="m-0 font-medium text-[var(--text-primary)]">{band.label}</p>
                    <p className="m-0 text-[11px] font-mono tabular-nums text-[var(--text-secondary)]">
                      {band.advancing} of {band.applications} advancing
                    </p>
                  </div>
                  <span className="font-mono tabular-nums font-semibold text-[var(--text-primary)]">
                    {correlationState.unlocked && band.advancementRate !== null ? `${band.advancementRate}%` : '—'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </m.section>
      ) : null}

      {/* Applications Ledger — Hide Empty State completely whenever showForm === true */}
      {totalApps > 0 || !showForm ? (
        <m.section
          variants={STAGGER_ITEM}
          className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4"
        >
          {totalApps > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-color)] pb-4">
              <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter applications by stage">
                {['all', ...OUTCOME_FUNNEL_STAGES].map((key) => {
                  const active = statusFilter === key;
                  const label = key === 'all' ? 'All' : OUTCOME_STAGE_META[key]?.label;
                  const count = key === 'all' ? totalApps : (normalizedFunnelCounts[key] || 0);
                  return (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setStatusFilter(key)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? 'border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] text-[var(--color-primary)]'
                          : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span>{label}</span>
                      <span className="font-mono text-[11px] tabular-nums opacity-75">{count}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {visibleOutcomes.length > 0 ? (
            <ul className="m-0 list-none space-y-3 p-0">
              {visibleOutcomes.map((item) => {
                const normalizedStage = normalizeStageKey(item.status);
                const meta = OUTCOME_STAGE_META[normalizedStage] || OUTCOME_STAGE_META.applied;
                const readinessAtApply = extractReadinessAtApply(item);
                const followUpDue = isFollowUpDue(item);
                const showInterviewPrep = ACTIVE_INTERVIEW_PREP_STATUSES.has(item.status);
                const expanded = expandedHistoryId === item.id;

                return (
                  <li
                    key={item.id}
                    className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="m-0 text-sm font-bold text-[var(--text-primary)]">
                            {item.companyName}
                          </h3>
                          <span className="text-[var(--border-color)]" aria-hidden="true">·</span>
                          <span className="text-sm font-medium text-[var(--text-secondary)]">
                            {item.roleTitle}
                          </span>
                          <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}>
                            {meta.label}
                          </span>
                          {followUpDue ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--warning)]/35 bg-[var(--warning)]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--warning)]">
                              <Clock className="h-3 w-3" aria-hidden="true" />
                              <span>Follow-up due</span>
                            </span>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)]">
                          <span className="font-mono tabular-nums">
                            Applied {formatShortDate(item.appliedAt || item.createdAt)}
                          </span>
                          {item.source ? <span>via {item.source}</span> : null}
                          {item.location ? <span>{item.location}</span> : null}
                          {item.salaryRange ? (
                            <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                              {item.salaryRange}
                            </span>
                          ) : null}
                          {item.resumeVersionNumber ? (
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--color-primary)]">
                              <FileText className="h-3 w-3" aria-hidden="true" />
                              Resume v{item.resumeVersionNumber}
                            </span>
                          ) : null}
                          {isSafeExternalUrl(item.jobUrl) ? (
                            <a
                              href={item.jobUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[var(--color-primary)] hover:underline"
                            >
                              Posting <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </a>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px]">
                          <span className="rounded border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono tabular-nums text-[var(--text-secondary)]">
                            Readiness at Apply: {formatScorePercent(readinessAtApply)}
                          </span>
                          {showInterviewPrep ? (
                            <Link
                              to={`/interviews?focus=${encodeURIComponent(`${item.companyName} ${item.roleTitle}`)}`}
                              className="inline-flex items-center gap-1 rounded border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--color-primary)] transition-colors hover:bg-[var(--bg-surface)]"
                            >
                              <span>Prep Interview</span>
                              <ArrowRight className="h-3 w-3" aria-hidden="true" />
                            </Link>
                          ) : null}
                        </div>

                        {item.notes ? (
                          <p className="mb-0 mt-1.5 whitespace-pre-line text-xs leading-relaxed text-[var(--text-secondary)]">
                            {item.notes}
                          </p>
                        ) : null}
                      </div>

                      {/* Row Controls */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <label className="sr-only" htmlFor={`status-${item.id}`}>
                          Update stage for {item.companyName}
                        </label>
                        <select
                          id={`status-${item.id}`}
                          value={normalizedStage}
                          onChange={(event) => handleQuickStatusChange(item, event.target.value)}
                          className="rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                        >
                          {OUTCOME_FUNNEL_STAGES.map((stage) => (
                            <option key={stage} value={stage}>
                              {OUTCOME_STAGE_META[stage].label}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          onClick={() => setExpandedHistoryId(expanded ? null : item.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                        >
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className="font-mono tabular-nums">{item.statusHistory?.length || 0}</span>
                          {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                        </button>

                        <button
                          type="button"
                          onClick={() => openEditForm(item)}
                          aria-label={`Edit ${item.companyName}`}
                          className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] p-1.5 text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>

                        {confirmDeleteId === item.id ? (
                          <button
                            type="button"
                            onClick={() => handleDeleteOutcome(item.id)}
                            className="rounded-lg bg-[var(--danger)] px-2.5 py-1.5 text-xs font-semibold text-[var(--color-primary-fg)] transition-opacity hover:opacity-90"
                          >
                            Confirm
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            aria-label={`Delete ${item.companyName}`}
                            className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] p-1.5 text-[var(--text-muted)] transition-colors hover:border-[var(--danger)]/40 hover:bg-[var(--danger)]/10 hover:text-[var(--danger)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    {expanded ? (
                      <div className="mt-3 border-t border-[var(--border-color)] pt-3">
                        <p className="m-0 text-[11px] font-semibold text-[var(--text-secondary)]">
                          Immutable Stage History
                        </p>
                        <ol className="mb-0 mt-2 list-none space-y-1.5 p-0 text-xs">
                          {(item.statusHistory || []).map((entry, idx) => (
                            <li
                              key={`${entry.status}-${entry.changedAt || idx}-${idx}`}
                              className="flex flex-wrap items-center gap-2 text-[var(--text-secondary)]"
                            >
                              <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                                {formatShortDate(entry.changedAt)}
                              </span>
                              <span className="font-semibold text-[var(--text-primary)]">
                                {OUTCOME_STAGE_META[entry.status]?.label || entry.status}
                              </span>
                              {entry.note ? <span className="text-[var(--text-secondary)]">— {entry.note}</span> : null}
                            </li>
                          ))}
                        </ol>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            /* Context-Aware Empty State (hidden whenever showForm === true; secondary button avoids competing primary CTAs) */
            <div className="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-elevated)] px-4 py-8 text-center space-y-4">
              <Briefcase className="mx-auto h-7 w-7 text-[var(--text-muted)]" aria-hidden="true" />
              <div className="space-y-1">
                <p className="m-0 text-sm font-bold text-[var(--text-primary)]">
                  {statusFilter === 'all'
                    ? 'No applications logged yet'
                    : `No applications in "${OUTCOME_STAGE_META[statusFilter]?.label}"`}
                </p>
                <p className="mx-auto m-0 max-w-lg text-xs leading-relaxed text-[var(--text-secondary)]">
                  {statusFilter === 'all'
                    ? 'Log each application to track pipeline conversion and silently snapshot your readiness at submission time.'
                    : 'Try switching stage filters or logging a new application.'}
                </p>
              </div>

              {statusFilter === 'all' ? (
                <div className="mx-auto flex max-w-xl items-start gap-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-3 text-left text-xs text-[var(--text-primary)]">
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
                  <span className="leading-relaxed">{emptyReadinessTip}</span>
                </div>
              ) : null}

              <div>
                <button
                  type="button"
                  onClick={openCreateForm}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-active-nav)] hover:text-[var(--color-primary)]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Log your first application</span>
                </button>
              </div>
            </div>
          )}
        </m.section>
      ) : null}
    </m.div>
  );
}
