import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '@clerk/react';
import { toast } from 'sonner';
import {
  ArrowRight,
  Clock,
  Play,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Timer,
} from 'lucide-react';
import { InlineError } from '../../components/Feedback.jsx';
import { AssessmentsSkeleton } from '../../components/Skeletons.jsx';
import StatusBadge from '../../components/ui/StatusBadge.jsx';
import { apiRequest } from '../../lib/api.js';
import { useCareerState } from '../../lib/career-state.jsx';
import { SPRING_SNAPPY, m } from '../../lib/motion.js';
import { dispatchWorkspaceFocusMode } from '../../layouts/navigation-config.js';
import { formatShortDate, getTierMeta } from '../evidence/components/evidence-helpers.js';
import AssessmentRunner from './components/AssessmentRunner.jsx';
import {
  buildRecommendedRoleDiagnostics,
  formatAssessmentDomainLabel,
  formatCooldownRemaining,
  getAssessmentScoreBand,
  getAttemptStatusMeta,
  getAttemptTypeLabel,
  getEstimatedDurationRange,
  makeAssessmentIdempotencyKey,
} from './assessment-helpers.js';

const SKILL_FILTERS = [
  { id: 'all', label: 'All skills' },
  { id: 'ready', label: 'Ready to verify' },
  { id: 'verified', label: 'Assessment Verified' },
];

const LENGTH_PRESETS = Object.freeze([
  { count: 5, label: 'Quick 5 Qs', duration: '~5–7 min' },
  { count: 8, label: 'Standard 8 Qs', duration: '~8–10 min' },
  { count: 12, label: 'Full 12 Qs', duration: '~12–15 min' },
]);

export default function AssessmentsPage() {
  const { getToken } = useAuth();
  const { refreshCareerState } = useCareerState();
  const [searchParams, setSearchParams] = useSearchParams();

  const [catalog, setCatalog] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [skillFilter, setSkillFilter] = useState('all');

  // Diagnostic Generator Config
  const [questionCount, setQuestionCount] = useState(8);
  const [timedMode, setTimedMode] = useState(false);
  const [selectedTargetKey, setSelectedTargetKey] = useState('');

  const [activeAttempt, setActiveAttempt] = useState(null);
  const [activeTimedMode, setActiveTimedMode] = useState(false);
  const [startingKey, setStartingKey] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [retrying, setRetrying] = useState(false);

  const deepLinkHandledRef = useRef('');

  useEffect(() => {
    dispatchWorkspaceFocusMode(activeAttempt ? 'assessment' : null);
    return () => dispatchWorkspaceFocusMode(null);
  }, [activeAttempt]);

  const loadCatalog = useCallback(
    async (signal) => {
      setLoading(true);
      setError('');
      try {
        const token = await getToken();
        const data = await apiRequest('/assessments/available', { token, signal });
        setCatalog(data);
        if (data?.skillChecks?.length > 0) {
          const firstReady = data.skillChecks.find((c) => !c.isAssessmentVerified) || data.skillChecks[0];
          const fallbackKey = firstReady.targetNodeId || firstReady.targetSkillId || '';
          setSelectedTargetKey((prev) => prev || fallbackKey);
        }
      } catch (err) {
        if (err?.name !== 'AbortError') {
          setError(err?.message || 'Unable to load available assessments.');
        }
      } finally {
        setLoading(false);
      }
    },
    [getToken],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadCatalog(controller.signal);
    return () => controller.abort();
  }, [loadCatalog]);

  const openExistingAttempt = useCallback(
    async (attemptId) => {
      setStartingKey(`open:${attemptId}`);
      setError('');
      setSubmitError('');
      try {
        const token = await getToken();
        const result = await apiRequest(`/assessments/attempts/${encodeURIComponent(attemptId)}`, {
          token,
        });
        setActiveTimedMode(timedMode);
        setActiveAttempt(result?.attempt || null);
      } catch (err) {
        setError(err?.message || 'Unable to open this assessment attempt.');
      } finally {
        setStartingKey('');
      }
    },
    [getToken, timedMode],
  );

  const startAttempt = useCallback(
    async (payload, keyLabel = '', opts = {}) => {
      setStartingKey(keyLabel || 'starting');
      setError('');
      setSubmitError('');
      setNotice('');
      try {
        const token = await getToken();
        const result = await apiRequest('/assessments/attempts', {
          token,
          method: 'POST',
          body: {
            ...payload,
            idempotencyKey: makeAssessmentIdempotencyKey('att'),
          },
        });
        setActiveTimedMode(opts.timedMode ?? timedMode);
        setActiveAttempt(result?.attempt || null);
        if (result?.resumed) {
          setNotice('Resumed your active assessment session.');
          toast.info('Resumed your active assessment session.');
        }
      } catch (err) {
        const msg = err?.message || 'Unable to start this assessment check right now.';
        setError(msg);
        toast.error(msg);
      } finally {
        setStartingKey('');
      }
    },
    [getToken, timedMode],
  );

  // Support deep links from Roadmap (?node=...), Evidence/NBA (?evidenceId=...), and History (?attemptId=...)
  useEffect(() => {
    if (!catalog) return;
    const attemptIdParam = searchParams.get('attemptId');
    const evidenceIdParam = searchParams.get('evidenceId');
    const nodeParam = searchParams.get('node');
    const signature = `${attemptIdParam || ''}|${evidenceIdParam || ''}|${nodeParam || ''}`;
    if (!signature.replace(/\|/g, '') || deepLinkHandledRef.current === signature) return;

    deepLinkHandledRef.current = signature;
    const clearParams = () => {
      const next = new URLSearchParams(searchParams);
      next.delete('attemptId');
      next.delete('evidenceId');
      next.delete('node');
      setSearchParams(next, { replace: true });
    };

    if (attemptIdParam) {
      clearParams();
      openExistingAttempt(attemptIdParam);
      return;
    }

    if (evidenceIdParam) {
      clearParams();
      const matchedProject = (catalog.projectChecks || []).find(
        (p) => p.targetEvidenceItemId === evidenceIdParam,
      );
      if (matchedProject?.inProgressAttemptId) {
        openExistingAttempt(matchedProject.inProgressAttemptId);
      } else if (matchedProject?.eligibleToStart && !matchedProject.inCooldown) {
        startAttempt(
          { attemptType: 'project_explanation', targetEvidenceItemId: evidenceIdParam },
          `project:${evidenceIdParam}`,
        );
      } else if (matchedProject?.latestAttempt?.id) {
        openExistingAttempt(matchedProject.latestAttempt.id);
      }
      return;
    }

    if (nodeParam) {
      clearParams();
      const upperNode = nodeParam.trim().toUpperCase();
      const matchedSkill = (catalog.skillChecks || []).find(
        (s) => s.targetNodeId === upperNode,
      );
      if (matchedSkill?.inProgressAttemptId) {
        openExistingAttempt(matchedSkill.inProgressAttemptId);
      } else if (matchedSkill && !matchedSkill.inCooldown) {
        startAttempt(
          {
            attemptType: 'skill_self_check',
            targetNodeId: matchedSkill.targetNodeId,
            targetSkillId: matchedSkill.targetSkillId || undefined,
            questionCount,
          },
          `node:${upperNode}`,
        );
      } else if (matchedSkill?.latestAttempt?.id) {
        openExistingAttempt(matchedSkill.latestAttempt.id);
      }
    }
  }, [catalog, searchParams, setSearchParams, openExistingAttempt, startAttempt, questionCount]);

  async function handleSubmitAttempt(attemptId, responses) {
    setSubmitting(true);
    setSubmitError('');
    try {
      const token = await getToken();
      const result = await apiRequest(
        `/assessments/attempts/${encodeURIComponent(attemptId)}/submit`,
        {
          token,
          method: 'POST',
          body: { responses },
        },
      );
      const gradedAttempt = result?.attempt || null;
      setActiveAttempt(gradedAttempt);
      if (gradedAttempt?.passed) {
        const message = `Passed "${gradedAttempt.targetTitle}" (${gradedAttempt.score}%) — synced to Skill Gaps & Tier 4 Evidence.`;
        setNotice(message);
        toast.success(message);
      } else {
        toast.info('Assessment graded and synced to Skill Gaps. Review blind spots below.');
      }
      await Promise.all([loadCatalog(), refreshCareerState().catch(() => {})]);
    } catch (err) {
      const msg = err?.message || 'Unable to grade your submission right now.';
      setSubmitError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRetryAttempt(previousAttempt) {
    setRetrying(true);
    setError('');
    setSubmitError('');
    try {
      const payload = previousAttempt.attemptType === 'project_explanation'
        ? {
          attemptType: 'project_explanation',
          targetEvidenceItemId: previousAttempt.targetEvidenceItemId,
        }
        : {
          attemptType: 'skill_self_check',
          ...(previousAttempt.targetNodeId ? { targetNodeId: previousAttempt.targetNodeId } : {}),
          ...(previousAttempt.targetSkillId ? { targetSkillId: previousAttempt.targetSkillId } : {}),
          questionCount,
        };
      await startAttempt(payload, 'retry');
    } finally {
      setRetrying(false);
    }
  }

  async function handleRetryMissed(previousAttempt, missedItemIds = []) {
    setRetrying(true);
    setError('');
    setSubmitError('');
    try {
      const payload = {
        attemptType: 'skill_self_check',
        ...(previousAttempt.targetNodeId ? { targetNodeId: previousAttempt.targetNodeId } : {}),
        ...(previousAttempt.targetSkillId ? { targetSkillId: previousAttempt.targetSkillId } : {}),
        questionCount: Math.max(3, Math.min(12, missedItemIds.length || 5)),
        ...(missedItemIds.length > 0 ? { retryItemIds: missedItemIds } : {}),
      };
      await startAttempt(payload, 'retry-missed');
    } finally {
      setRetrying(false);
    }
  }

  function handleLaunchGenerator() {
    const skillChecks = catalog?.skillChecks || [];
    const matched = skillChecks.find(
      (c) => (c.targetNodeId || c.targetSkillId) === selectedTargetKey,
    ) || skillChecks[0];

    if (matched?.inProgressAttemptId) {
      openExistingAttempt(matched.inProgressAttemptId);
      return;
    }

    const payload = matched
      ? {
        attemptType: 'skill_self_check',
        ...(matched.targetNodeId ? { targetNodeId: matched.targetNodeId } : {}),
        ...(matched.targetSkillId ? { targetSkillId: matched.targetSkillId } : {}),
        questionCount,
      }
      : {
        attemptType: 'skill_self_check',
        targetSkillId: 'fullstack',
        questionCount,
      };

    startAttempt(payload, 'generator', { timedMode });
  }

  const filteredSkillChecks = useMemo(() => {
    const list = catalog?.skillChecks || [];
    if (skillFilter === 'ready') return list.filter((item) => !item.isAssessmentVerified);
    if (skillFilter === 'verified') return list.filter((item) => item.isAssessmentVerified);
    return list;
  }, [catalog?.skillChecks, skillFilter]);

  const recommendedDiagnostics = useMemo(
    () => buildRecommendedRoleDiagnostics(catalog?.role?.title || '', catalog?.skillChecks || []),
    [catalog?.role?.title, catalog?.skillChecks],
  );

  if (loading && !catalog) {
    return <AssessmentsSkeleton />;
  }

  if (activeAttempt) {
    return (
      <AssessmentRunner
        attempt={activeAttempt}
        timedMode={activeTimedMode}
        submitting={submitting}
        submitError={submitError}
        onSubmit={handleSubmitAttempt}
        onBack={() => {
          setActiveAttempt(null);
          setSubmitError('');
        }}
        onRetry={handleRetryAttempt}
        onRetryMissed={handleRetryMissed}
        retrying={retrying}
      />
    );
  }

  const summary = catalog?.summary || {};
  const rateLimit = catalog?.rateLimit || { remainingThisHour: 5, maxAttemptsPerHour: 5 };
  const projectChecks = catalog?.projectChecks || [];
  const skillChecks = catalog?.skillChecks || [];
  const recentAttempts = catalog?.recentAttempts || [];
  const selectedSkillCheck = skillChecks.find(
    (c) => (c.targetNodeId || c.targetSkillId) === selectedTargetKey,
  ) || skillChecks[0] || null;
  const durationRange = getEstimatedDurationRange(questionCount);

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-5">
      {/* Header */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="mb-1 text-xs font-semibold text-[var(--color-primary)]">
            Tier 4 Verification · Focus Mode Diagnostics
          </p>
          <h1 className="m-0 text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            Assessments
          </h1>
          <p className="mb-0 mt-1 max-w-2xl text-sm text-[var(--text-secondary)]">
            Validate engineering mastery with deterministic Skill Self-Checks and Project-Explanation Checks. Every graded run automatically updates your Skill Gaps and Readiness Score.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            to="/skill-gaps"
            className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] whitespace-nowrap"
          >
            Skill Gaps
          </Link>
          <Link
            to="/evidence?fastTrack=1"
            className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] whitespace-nowrap"
          >
            Add GitHub Project
          </Link>
        </div>
      </header>

      {error ? <InlineError message={error} onRetry={() => loadCatalog()} /> : null}

      {notice ? (
        <div
          className="rounded-lg border border-[var(--success)]/35 bg-[var(--success)]/10 px-4 py-3 text-xs font-medium text-[var(--success)]"
          role="status"
        >
          ✓ {notice}
        </div>
      ) : null}

      {/* 4-Cell Honest Formative Metrics Strip */}
      <section
        className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--border-color)] sm:grid-cols-2 lg:grid-cols-4"
        aria-label="Assessment verification summary"
      >
        <div className="bg-[var(--bg-surface)] px-4 py-3.5">
          <div className="text-xs font-medium text-[var(--text-secondary)]">Assessment Verified skills</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
            {summary.assessmentVerifiedSkills ?? 0}
            <span className="text-sm font-medium text-[var(--text-muted)]">/{summary.totalSkillChecks ?? 0}</span>
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">Tier 4 validated role skills</div>
        </div>

        <div className="bg-[var(--bg-surface)] px-4 py-3.5">
          <div className="text-xs font-medium text-[var(--text-secondary)]">Verified project defenses</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--success)]">
            {summary.assessmentVerifiedProjects ?? 0}
            <span className="text-sm font-medium text-[var(--text-muted)]">/{summary.totalProjectChecks ?? 0}</span>
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">3-prompt ownership checks passed</div>
        </div>

        <div className="bg-[var(--bg-surface)] px-4 py-3.5">
          <div className="text-xs font-medium text-[var(--text-secondary)]">Repos awaiting defense</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
            {summary.flaggedProjectsNeedingDefense ?? 0}
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">Fast-tracked or forked Tier 3 repos</div>
        </div>

        <div className="bg-[var(--bg-surface)] px-4 py-3.5">
          <div className="text-xs font-medium text-[var(--text-secondary)]">Hourly check quota</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
            {rateLimit.remainingThisHour}
            <span className="text-sm font-medium text-[var(--text-muted)]">/{rateLimit.maxAttemptsPerHour}</span>
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">15-min review cooldown on retries</div>
        </div>
      </section>

      {/* DIAGNOSTIC GENERATOR CARD (Pre-start Spec Strip + Length + Timed Mode) */}
      <section
        className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4"
        aria-labelledby="diagnostic-generator-heading"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
              <h2 id="diagnostic-generator-heading" className="m-0 text-base font-bold text-[var(--text-primary)]">
                Launch Focus Mode Diagnostic
              </h2>
              {catalog?.role?.title ? (
                <StatusBadge status="active" label={catalog.role.title} />
              ) : null}
            </div>
            <p className="m-0 text-xs text-[var(--text-secondary)]">
              Configure length and pacing, then launch a distraction-free Focus Mode exam with keyboard shortcuts (A–D, Enter) and instant domain analytics.
            </p>
          </div>
        </div>

        {/* Pre-Start Spec Strip */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-4 py-2.5 text-xs text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5 font-mono font-semibold tabular-nums text-[var(--text-primary)]">
            <span>{questionCount} Questions</span>
          </span>
          <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
            <Clock className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
            <span>{durationRange}</span>
          </span>
          <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
          <span className="font-medium text-[var(--text-primary)]">{timedMode ? 'Timed Mode' : 'Untimed'}</span>
          <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1 font-medium text-[var(--color-primary)]">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Auto-updates Skill Gaps &amp; Readiness</span>
          </span>
        </div>

        {/* Config Controls Row */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-end">
          {/* Focus Domain Selector */}
          <div className="lg:col-span-5 space-y-1.5">
            <label htmlFor="diagnostic-skill-select" className="block text-xs font-semibold text-[var(--text-secondary)]">
              Target Domain / Skill Check
            </label>
            {skillChecks.length > 0 ? (
              <select
                id="diagnostic-skill-select"
                value={selectedTargetKey}
                onChange={(e) => setSelectedTargetKey(e.target.value)}
                className="h-10 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-xs font-medium text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
              >
                {skillChecks.map((item) => {
                  const key = item.targetNodeId || item.targetSkillId;
                  return (
                    <option key={key} value={key}>
                      {item.title} — {formatAssessmentDomainLabel(item.targetSkillId, item.title)}
                    </option>
                  );
                })}
              </select>
            ) : (
              <div className="flex h-10 items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--text-secondary)]">
                General {catalog?.role?.title || 'Role'} Diagnostic
              </div>
            )}
          </div>

          {/* Length Selector: Quick 5 Qs / Standard 8 Qs / Full 12 Qs */}
          <div className="lg:col-span-4 space-y-1.5">
            <span className="block text-xs font-semibold text-[var(--text-secondary)]">
              Diagnostic Length
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-1">
              {LENGTH_PRESETS.map((preset) => {
                const active = questionCount === preset.count;
                return (
                  <button
                    key={preset.count}
                    type="button"
                    onClick={() => setQuestionCount(preset.count)}
                    className={`h-8 rounded-md px-2 text-[11px] font-semibold tabular-nums transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs ring-1 ring-[var(--border-color)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Timed Mode Toggle + Single Primary CTA */}
          <div className="lg:col-span-3 flex items-center justify-between gap-2 lg:justify-end">
            <button
              type="button"
              role="switch"
              aria-checked={timedMode}
              onClick={() => setTimedMode((prev) => !prev)}
              className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
                timedMode
                  ? 'border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] text-[var(--color-primary)]'
                  : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Timer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{timedMode ? 'Timed: On' : 'Timed Mode'}</span>
            </button>

            <button
              type="button"
              disabled={startingKey === 'generator' || Boolean(selectedSkillCheck?.inCooldown)}
              onClick={handleLaunchGenerator}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {startingKey === 'generator'
                  ? 'Preparing…'
                  : selectedSkillCheck?.inProgressAttemptId
                    ? 'Resume Exam'
                    : 'Start Exam'}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* RECOMMENDED ROLE DIAGNOSTICS (Fills bottom/landing space with personalized role drills) */}
      <section className="space-y-3" aria-labelledby="recommended-diagnostics-heading">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="recommended-diagnostics-heading" className="m-0 text-base font-bold text-[var(--text-primary)]">
              Recommended Role Diagnostics
            </h2>
            <p className="mb-0 text-xs text-[var(--text-secondary)]">
              Curated domain drills matched to your {catalog?.role?.title || 'target engineering'} track.
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
            {recommendedDiagnostics.length} role drills
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {recommendedDiagnostics.map((diag) => {
            const isBusy = startingKey === `diag:${diag.id}`;
            const cooldownLabel = diag.inCooldown ? formatCooldownRemaining(diag.cooldownUntil) : '';
            return (
              <article
                key={diag.id}
                className="flex flex-col justify-between rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 transition-colors hover:border-[var(--color-soft-green)]"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge
                      status={diag.isVerified ? 'verified' : 'active'}
                      label={diag.domain}
                    />
                    <span className="font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                      {diag.defaultQuestions} Qs
                    </span>
                  </div>
                  <h3 className="m-0 text-sm font-bold text-[var(--text-primary)]">
                    {diag.title}
                  </h3>
                  <p className="m-0 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {diag.description}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-[var(--border-color)]">
                  <button
                    type="button"
                    disabled={isBusy || diag.inCooldown}
                    onClick={() =>
                      startAttempt(
                        {
                          attemptType: 'skill_self_check',
                          ...(diag.targetNodeId ? { targetNodeId: diag.targetNodeId } : {}),
                          targetSkillId: diag.targetSkillId,
                          questionCount: diag.defaultQuestions,
                        },
                        `diag:${diag.id}`,
                        { timedMode },
                      )
                    }
                    className="inline-flex min-h-[34px] w-full items-center justify-between rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-active-nav)] hover:text-[var(--color-primary)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span>
                      {isBusy
                        ? 'Starting…'
                        : diag.inCooldown
                          ? `Retry in ${cooldownLabel}`
                          : diag.isVerified
                            ? 'Retake Drill'
                            : 'Launch Drill'}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* No Active Goal Guidance */}
      {catalog?.status === 'no_active_goal' ? (
        <section className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-8 text-center">
          <h2 className="text-base font-bold text-[var(--text-primary)]">
            Select a target role to unlock tailored diagnostics
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-[var(--text-secondary)]">
            Assessments anchor directly to your active Career Goal, Role Tree skill nodes, and verified GitHub projects.
          </p>
          <div className="mt-4">
            <Link
              to="/career-selection"
              className="inline-flex min-h-[40px] items-center justify-center rounded-lg bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)]"
            >
              Choose target role →
            </Link>
          </div>
        </section>
      ) : null}

      {/* SECTION 1: PROJECT-EXPLANATION CHECKS */}
      <section className="space-y-3" aria-labelledby="project-checks-heading">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="project-checks-heading" className="m-0 text-base font-bold text-[var(--text-primary)]">
              Project-Explanation Checks
            </h2>
            <p className="mb-0 text-xs text-[var(--text-secondary)]">
              Confirm ownership of System-Verified GitHub repositories in 3 short architectural prompts to reach Tier 4.
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
            {projectChecks.length} {projectChecks.length === 1 ? 'project' : 'projects'}
          </span>
        </div>

        {projectChecks.length > 0 ? (
          <div className="space-y-3">
            {projectChecks.map((proj) => {
              const tierMeta = getTierMeta(proj.currentTier);
              const isBusy = startingKey === `project:${proj.targetEvidenceItemId}`;
              const cooldownLabel = proj.inCooldown
                ? formatCooldownRemaining(proj.cooldownUntil || proj.cooldownRemainingSeconds)
                : '';

              return (
                <article
                  key={proj.targetEvidenceItemId}
                  className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 transition-colors hover:border-[var(--color-soft-green)]"
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                        <span className={`inline-flex items-center gap-1.5 font-semibold ${tierMeta.textClass}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${tierMeta.dotClass}`} aria-hidden="true" />
                          <span>{proj.currentTierLabel}</span>
                        </span>
                        <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
                        <span className="font-mono text-[var(--text-secondary)]">{proj.repoFullName}</span>
                        {proj.fastTrackedCount > 0 ? (
                          <>
                            <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
                            <span className="font-mono text-[11px] font-medium text-[var(--success)]">
                              Fast-tracked {proj.fastTrackedCount} {proj.fastTrackedCount === 1 ? 'node' : 'nodes'}
                            </span>
                          </>
                        ) : null}
                      </div>

                      <h3 className="m-0 text-base font-bold text-[var(--text-primary)]">{proj.title}</h3>

                      {proj.gamingSignals?.reasons?.length > 0 && !proj.isAssessmentVerified ? (
                        <p className="mb-0 text-xs leading-relaxed text-[var(--warning)]">
                          Recommended defense: {proj.gamingSignals.reasons[0]}
                        </p>
                      ) : (
                        <p className="mb-0 text-xs text-[var(--text-secondary)]">
                          {proj.isAssessmentVerified
                            ? 'Project ownership verified at Tier 4. Linked roadmap nodes carry Assessment Verified status.'
                            : `${proj.promptCount} structured prompts · ${proj.passThreshold}% deterministic rubric threshold`}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {proj.latestAttempt?.status === 'graded' ? (
                        <button
                          type="button"
                          onClick={() => openExistingAttempt(proj.latestAttempt.id)}
                          className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-semibold tabular-nums text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] whitespace-nowrap"
                        >
                          Review ({proj.latestAttempt.score}%)
                        </button>
                      ) : null}

                      {proj.inProgressAttemptId ? (
                        <button
                          type="button"
                          onClick={() => openExistingAttempt(proj.inProgressAttemptId)}
                          className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-3.5 text-xs font-semibold text-[var(--color-primary)] hover:bg-[var(--color-soft-green)]/20 whitespace-nowrap"
                        >
                          Resume Check →
                        </button>
                      ) : proj.isAssessmentVerified ? (
                        <StatusBadge status="verified" label="Tier 4 Verified" size="md" showDot />
                      ) : proj.eligibleToStart ? (
                        <button
                          type="button"
                          disabled={isBusy || proj.inCooldown}
                          onClick={() =>
                            startAttempt(
                              {
                                attemptType: 'project_explanation',
                                targetEvidenceItemId: proj.targetEvidenceItemId,
                              },
                              `project:${proj.targetEvidenceItemId}`,
                            )
                          }
                          className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-active-nav)] hover:text-[var(--color-primary)] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                        >
                          {isBusy
                            ? 'Preparing…'
                            : proj.inCooldown
                              ? `Retry in ${cooldownLabel}`
                              : 'Verify Ownership →'}
                        </button>
                      ) : (
                        <Link
                          to="/evidence"
                          className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] whitespace-nowrap"
                        >
                          Verify Repo First →
                        </Link>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-6 text-center">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">No GitHub projects submitted yet</h3>
            <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
              Submit or Fast-Track a public GitHub repository in your Evidence Ledger to unlock 3-prompt Project-Explanation Checks.
            </p>
            <div className="mt-4">
              <Link
                to="/evidence?fastTrack=1"
                className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
              >
                Fast-Track a GitHub Project →
              </Link>
            </div>
          </div>
        )}
      </section>

      {/* SECTION 2: SKILL SELF-CHECKS */}
      <section className="space-y-3" aria-labelledby="skill-checks-heading">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 id="skill-checks-heading" className="m-0 text-base font-bold text-[var(--text-primary)]">
              Role Skill Self-Checks
            </h2>
            <p className="mb-0 text-xs text-[var(--text-secondary)]">
              Practical engineering checks mapped directly to your {catalog?.role?.title || 'target role'} roadmap nodes.
            </p>
          </div>

          <div
            className="inline-flex rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] p-0.5 self-start sm:self-auto"
            role="tablist"
            aria-label="Filter skill self-checks"
          >
            {SKILL_FILTERS.map((opt) => {
              const isActive = skillFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setSkillFilter(opt.id)}
                  className={`relative min-h-[32px] rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'text-[var(--color-primary-fg)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {isActive ? (
                    <m.span
                      layoutId="assessments-filter-active"
                      transition={SPRING_SNAPPY}
                      aria-hidden="true"
                      className="absolute inset-0 rounded-md bg-[var(--color-primary)]"
                    />
                  ) : null}
                  <span className="relative z-10">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {filteredSkillChecks.length > 0 ? (
          <div className="overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] divide-y divide-[var(--border-color)]">
            {filteredSkillChecks.map((item) => {
              const rowKey = item.targetNodeId || item.targetSkillId;
              const isBusy = startingKey === `skill:${rowKey}`;
              const cooldownLabel = item.inCooldown
                ? formatCooldownRemaining(item.cooldownUntil || item.cooldownRemainingSeconds)
                : '';
              const domainLabel = formatAssessmentDomainLabel(item.targetSkillId, item.title);
              const lastBand = item.latestAttempt?.status === 'graded'
                ? getAssessmentScoreBand(item.latestAttempt.score)
                : null;

              return (
                <div
                  key={rowKey}
                  className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <StatusBadge
                        status={item.isAssessmentVerified ? 'verified' : 'upcoming'}
                        label={domainLabel}
                      />
                      <span className="font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                        {questionCount} Qs · {item.passThreshold}% target
                      </span>
                      {lastBand ? (
                        <>
                          <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
                          <span className={`font-mono text-[11px] font-semibold tabular-nums ${lastBand.textClass}`}>
                            Last: {item.latestAttempt.score}% ({lastBand.label})
                          </span>
                        </>
                      ) : null}
                    </div>

                    <div className="text-sm font-bold text-[var(--text-primary)]">{item.title}</div>
                    <div className="text-xs text-[var(--text-secondary)]">{item.templateTitle}</div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {item.latestAttempt?.status === 'graded' ? (
                      <button
                        type="button"
                        onClick={() => openExistingAttempt(item.latestAttempt.id)}
                        className="inline-flex min-h-[36px] items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] whitespace-nowrap"
                      >
                        Review
                      </button>
                    ) : null}

                    {item.inProgressAttemptId ? (
                      <button
                        type="button"
                        onClick={() => openExistingAttempt(item.inProgressAttemptId)}
                        className="inline-flex min-h-[36px] items-center justify-center rounded-lg border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-3.5 text-xs font-semibold text-[var(--color-primary)] hover:bg-[var(--color-soft-green)]/20 whitespace-nowrap"
                      >
                        Resume →
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy || item.inCooldown}
                        onClick={() =>
                          startAttempt(
                            {
                              attemptType: 'skill_self_check',
                              ...(item.targetNodeId ? { targetNodeId: item.targetNodeId } : {}),
                              ...(item.targetSkillId ? { targetSkillId: item.targetSkillId } : {}),
                              questionCount,
                            },
                            `skill:${rowKey}`,
                            { timedMode },
                          )
                        }
                        className={`inline-flex min-h-[36px] items-center justify-center rounded-lg border px-3.5 text-xs font-semibold transition-colors whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50 ${
                          item.isAssessmentVerified
                            ? 'border-[var(--success)]/35 bg-[var(--success)]/10 text-[var(--success)] hover:bg-[var(--success)]/15'
                            : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-active-nav)] hover:text-[var(--color-primary)]'
                        }`}
                      >
                        {isBusy
                          ? 'Starting…'
                          : item.inCooldown
                            ? `Retry in ${cooldownLabel}`
                            : item.isAssessmentVerified
                              ? 'Practice Again'
                              : 'Start Check →'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-8 text-center text-xs text-[var(--text-secondary)]">
            {skillFilter === 'verified'
              ? 'No skills have reached Tier 4 Assessment Verified yet. Launch any diagnostic above to earn Tier 4 proof.'
              : 'Initialize your Career Roadmap to unlock skill self-checks mapped to your target role.'}
          </div>
        )}
      </section>

      {/* SECTION 3: RECENT ATTEMPTS */}
      {recentAttempts.length > 0 ? (
        <section className="space-y-3" aria-labelledby="recent-attempts-heading">
          <h2 id="recent-attempts-heading" className="m-0 text-base font-bold text-[var(--text-primary)]">
            Recent Assessment History
          </h2>
          <div className="overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] divide-y divide-[var(--border-color)]">
            {recentAttempts.map((att) => {
              const statusMeta = getAttemptStatusMeta(att.status, att.passed);
              const attBand = att.status === 'graded' ? getAssessmentScoreBand(att.score) : null;
              return (
                <div
                  key={att.id}
                  className="flex flex-col gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <StatusBadge
                        status={attBand ? attBand.badgeStatus : statusMeta.badgeStatus}
                        label={attBand ? attBand.label : statusMeta.label}
                        showDot
                      />
                      <span className="text-[var(--text-secondary)]">{getAttemptTypeLabel(att.attemptType)}</span>
                      {att.status === 'graded' ? (
                        <>
                          <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
                          <span className={`font-mono tabular-nums font-semibold ${attBand?.textClass || 'text-[var(--text-primary)]'}`}>
                            {att.score}%
                          </span>
                        </>
                      ) : null}
                      <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
                      <span className="text-[var(--text-muted)]">
                        {formatShortDate(att.submittedAt || att.startedAt)}
                      </span>
                    </div>
                    <div className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {att.targetTitle}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => openExistingAttempt(att.id)}
                    className="inline-flex min-h-[36px] items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] whitespace-nowrap self-start sm:self-auto"
                  >
                    {att.status === 'in_progress' ? 'Resume →' : 'View Breakdown'}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        <section className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
            <div className="space-y-0.5">
              <h3 className="m-0 text-sm font-bold text-[var(--text-primary)]">
                Close your first Skill Gap with a 5-question baseline
              </h3>
              <p className="m-0 text-xs text-[var(--text-secondary)]">
                Completed diagnostics immediately map blind spots into your Skill Gaps view and unlock Tier 4 verification badges.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLaunchGenerator}
            className="inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] whitespace-nowrap"
          >
            Run Quick Baseline →
          </button>
        </section>
      )}
    </div>
  );
}
