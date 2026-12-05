import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@clerk/react';
import { toast } from 'sonner';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  FolderGit2,
  Lock,
  MessageSquareCode,
  Play,
  ShieldAlert,
  Sparkles,
  Unlock,
} from 'lucide-react';
import { InterviewsSkeleton } from '../../components/Skeletons.jsx';
import { InlineError } from '../../components/Feedback.jsx';
import StatusBadge from '../../components/ui/StatusBadge.jsx';
import { apiRequest } from '../../lib/api.js';
import { useCareerState } from '../../lib/career-state.jsx';
import {
  SPRING_SNAPPY,
  STAGGER_CONTAINER,
  STAGGER_ITEM,
  m,
} from '../../lib/motion.js';
import {
  DIFFICULTY_OPTIONS,
  INTERVIEW_STYLE_OPTIONS,
  SESSION_TYPE_OPTIONS,
  TURN_COUNT_OPTIONS,
  buildRecommendedInterviewDrills,
  formatShortDate,
  getDifficultyLabel,
  getSessionStatusMeta,
  getSessionTypeLabel,
} from './interview-helpers.js';

export default function InterviewsPage() {
  const { getToken } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { refreshCareerState } = useCareerState();

  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Session composer state
  const [sessionType, setSessionType] = useState('behavioral_system');
  const [difficulty, setDifficulty] = useState('intermediate');
  const [interviewStyle, setInterviewStyle] = useState('coaching');
  const [totalTurns, setTotalTurns] = useState(4);
  const [targetEvidenceItemId, setTargetEvidenceItemId] = useState('');
  const [focusTopic, setFocusTopic] = useState(() => String(searchParams.get('focus') || '').slice(0, 240));
  const [startingKey, setStartingKey] = useState('');
  const [abandoningId, setAbandoningId] = useState('');
  const [confirmAbandonId, setConfirmAbandonId] = useState('');

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const token = await getToken();
      const data = await apiRequest('/interviews/overview', { token });
      setOverview(data);
      if (data?.verifiedProjects?.length > 0) {
        const firstProjectId = data.verifiedProjects[0].id;
        setTargetEvidenceItemId((prev) => prev || firstProjectId);
      }
    } catch (err) {
      setError(err?.message || 'Could not load Interview Studio.');
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const launchInterview = useCallback(
    async (config, key = 'form') => {
      if (startingKey) return;
      setStartingKey(key);
      setError('');

      try {
        const token = await getToken();
        const body = {
          sessionType: config.sessionType,
          difficulty: config.difficulty,
          interviewStyle: config.interviewStyle || 'coaching',
          totalTurns: config.totalTurns || 4,
          ...(config.targetEvidenceItemId
            ? { targetEvidenceItemId: config.targetEvidenceItemId }
            : {}),
          ...(config.focusTopic ? { focusTopic: String(config.focusTopic).trim() } : {}),
        };

        const result = await apiRequest('/interviews/sessions', {
          token,
          method: 'POST',
          body,
        });

        try {
          window.sessionStorage.setItem(
            `tb_interview_style_${result.session.id}`,
            body.interviewStyle,
          );
        } catch {
          // Ignore storage quota errors
        }

        toast.success('Mock interview session started.');
        navigate(`/interviews/${result.session.id}`);
      } catch (err) {
        const msg = err?.message || 'Could not start mock interview session.';
        setError(msg);
        toast.error(msg);
      } finally {
        setStartingKey('');
      }
    },
    [getToken, navigate, startingKey],
  );

  function handleStartSession(event) {
    event.preventDefault();
    launchInterview(
      {
        sessionType,
        difficulty,
        interviewStyle,
        totalTurns,
        targetEvidenceItemId:
          targetEvidenceItemId && (sessionType === 'project_defense' || sessionType === 'technical')
            ? targetEvidenceItemId
            : undefined,
        focusTopic: focusTopic.trim() || undefined,
      },
      'form',
    );
  }

  async function handleAbandonActive(sessionId) {
    setAbandoningId(sessionId);
    try {
      const token = await getToken();
      await apiRequest(`/interviews/sessions/${encodeURIComponent(sessionId)}/abandon`, {
        token,
        method: 'POST',
      });
      setConfirmAbandonId('');
      toast.success('Active session closed.');
      await loadOverview();
      refreshCareerState?.();
    } catch (err) {
      toast.error(err?.message || 'Could not close session.');
    } finally {
      setAbandoningId('');
    }
  }

  const recommendedDrills = useMemo(
    () =>
      buildRecommendedInterviewDrills({
        roleTitle: overview?.role?.title || 'Full-Stack Developer',
        verifiedProjects: overview?.verifiedProjects || [],
        missingSkills: overview?.missingSkills || [],
      }),
    [overview?.role?.title, overview?.verifiedProjects, overview?.missingSkills],
  );

  if (loading) {
    return <InterviewsSkeleton />;
  }

  const activeSession = overview?.activeSession || null;
  const verifiedProjects = overview?.verifiedProjects || [];
  const rubricCriteria = overview?.rubricCriteria || [];
  const interviewNodes = overview?.interviewNodes || [];
  const recentSessions = overview?.recentSessions || [];
  const summary = overview?.summary || {};

  return (
    <m.div
      variants={STAGGER_CONTAINER}
      initial="hidden"
      animate="visible"
      className="mx-auto w-full max-w-[1440px] space-y-5"
    >
      {/* Unified Header */}
      <m.header variants={STAGGER_ITEM} className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-1 text-xs font-semibold text-[var(--color-primary)]">
            Evidence-Grounded Practice · 4-Criterion Rubric
          </p>
          <h1 className="m-0 font-display text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            Interview Studio
          </h1>
          <p className="mt-1 mb-0 max-w-2xl text-sm text-[var(--text-secondary)]">
            Practice behavioral STAR, system design, and project deep-dive interviews evaluated against an honest, anti-inflation rubric with verbatim answer citations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/evidence"
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
          >
            Evidence Ledger
          </Link>
          <Link
            to="/roadmap"
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
          >
            Career Roadmap
          </Link>
        </div>
      </m.header>

      {error ? <InlineError message={error} onRetry={loadOverview} /> : null}

      {/* Interrupted Session Resume Banner */}
      {activeSession ? (
        <m.section
          variants={STAGGER_ITEM}
          className="rounded-xl border border-[var(--warning)]/35 bg-[var(--warning)]/10 p-4"
          aria-label="Resume interrupted interview session"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--warning)]">
                <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Interrupted session saved automatically</span>
              </div>
              <p className="mt-1 mb-0 truncate text-sm font-semibold text-[var(--text-primary)]">
                {activeSession.title}
              </p>
              <p className="mt-0.5 mb-0 text-xs text-[var(--text-secondary)]">
                {getSessionTypeLabel(activeSession.sessionType)} · {getDifficultyLabel(activeSession.difficulty)} · Question{' '}
                <span className="font-mono tabular-nums font-semibold">
                  {Math.min(activeSession.currentTurnIndex + 1, activeSession.totalTurns)} of {activeSession.totalTurns}
                </span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {confirmAbandonId === activeSession.id ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={abandoningId === activeSession.id}
                    onClick={() => handleAbandonActive(activeSession.id)}
                    className="inline-flex h-9 items-center rounded-lg bg-[var(--danger)] px-3 text-xs font-semibold text-[var(--color-primary-fg)] hover:opacity-90 disabled:opacity-60"
                  >
                    {abandoningId === activeSession.id ? 'Closing…' : 'Confirm Discard'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmAbandonId('')}
                    className="inline-flex h-9 items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmAbandonId(activeSession.id)}
                  className="inline-flex h-9 items-center rounded-lg border border-[var(--warning)]/40 bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--warning)] hover:bg-[var(--bg-elevated)]"
                >
                  Discard
                </button>
              )}
              <Link
                to={`/interviews/${activeSession.id}`}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-3.5 text-xs font-semibold text-[var(--color-primary)] transition-colors hover:bg-[var(--color-soft-green)]/20"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Resume Session</span>
              </Link>
            </div>
          </div>
        </m.section>
      ) : null}

      {/* Summary KPI Strip */}
      <m.section
        variants={STAGGER_ITEM}
        className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--border-color)] sm:grid-cols-3"
      >
        <div className="bg-[var(--bg-surface)] p-4 sm:p-5">
          <p className="m-0 text-xs font-medium text-[var(--text-secondary)]">Active Target Role</p>
          <p className="mt-1.5 mb-0 truncate text-lg font-bold text-[var(--text-primary)]">
            {overview?.role?.title || 'Select a target role'}
          </p>
          <p className="mt-1 mb-0 text-xs text-[var(--text-secondary)]">
            {overview?.missingSkills?.length
              ? `Targeting ${overview.missingSkills.slice(0, 2).join(', ')}`
              : 'Questions adapt to your roadmap & skill gaps'}
          </p>
        </div>

        <div className="bg-[var(--bg-surface)] p-4 sm:p-5">
          <p className="m-0 text-xs font-medium text-[var(--text-secondary)]">Passed Mock Interviews</p>
          <p className="mt-1.5 mb-0 font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
            {summary.passedSessions ?? 0}
            <span className="ml-1.5 text-sm font-normal text-[var(--text-secondary)]">
              / {summary.completedSessions ?? 0} completed
            </span>
          </p>
          <p className="mt-1 mb-0 text-xs text-[var(--text-secondary)]">
            Pass bar: <span className="font-mono tabular-nums font-semibold">{overview?.passThreshold ?? 70}/100</span>
          </p>
        </div>

        <div className="bg-[var(--bg-surface)] p-4 sm:p-5">
          <p className="m-0 text-xs font-medium text-[var(--text-secondary)]">Average Rubric Score</p>
          <p className="mt-1.5 mb-0 font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
            {summary.averageScore !== null && summary.averageScore !== undefined ? `${summary.averageScore}/100` : '—'}
          </p>
          <p className="mt-1 mb-0 text-xs text-[var(--text-secondary)]">
            Up to {overview?.maxSessionsPerHour ?? 10} sessions / hour
          </p>
        </div>
      </m.section>

      {/* Main Split: Setup Composer (8) + Rubric & Roadmap Linkage (4) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5">
        <m.form
          variants={STAGGER_ITEM}
          onSubmit={handleStartSession}
          className="min-w-0 lg:col-span-8 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="m-0 text-base font-bold text-[var(--text-primary)]">
                Configure Mock Interview
              </h2>
              <p className="mt-1 mb-0 text-xs text-[var(--text-secondary)]">
                Choose your track, target seniority bar, and interviewer style. Answers require real depth (80–150 words) — short non-answers are scored honestly.
              </p>
            </div>
            <MessageSquareCode className="h-5 w-5 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
          </div>

          {/* Interview Track Picker */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[var(--text-secondary)]">
              Interview Type
            </label>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {SESSION_TYPE_OPTIONS.map((opt) => {
                const selected = sessionType === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setSessionType(opt.value)}
                    className={`relative rounded-xl border p-3.5 text-left transition-colors ${
                      selected
                        ? 'border-[var(--color-soft-green)] text-[var(--text-primary)]'
                        : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--color-soft-green)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {selected ? (
                      <m.span
                        layoutId="interview-track-active"
                        transition={SPRING_SNAPPY}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-xl bg-[var(--bg-active-nav)] ring-1 ring-[var(--focus-ring)]"
                      />
                    ) : null}
                    <span className="relative z-10 block text-sm font-semibold text-[var(--text-primary)]">{opt.label}</span>
                    <span className="relative z-10 mt-1 block text-xs leading-relaxed text-[var(--text-secondary)]">
                      {opt.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Seniority & Interviewer Style Row */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                Seniority Bar
              </label>
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-1">
                {DIFFICULTY_OPTIONS.map((opt) => {
                  const selected = difficulty === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setDifficulty(opt.value)}
                      className={`relative h-9 rounded-lg text-xs font-semibold transition-colors ${
                        selected
                          ? 'text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {selected ? (
                        <m.span
                          layoutId="interview-difficulty-active"
                          transition={SPRING_SNAPPY}
                          aria-hidden="true"
                          className="absolute inset-0 rounded-lg bg-[var(--bg-surface)] shadow-xs ring-1 ring-[var(--border-color)]"
                        />
                      ) : null}
                      <span className="relative z-10">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                Interviewer Style
              </label>
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-1">
                {INTERVIEW_STYLE_OPTIONS.map((opt) => {
                  const selected = interviewStyle === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setInterviewStyle(opt.value)}
                      className={`relative h-9 rounded-lg text-xs font-semibold transition-colors ${
                        selected
                          ? 'text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {selected ? (
                        <m.span
                          layoutId="interview-style-active"
                          transition={SPRING_SNAPPY}
                          aria-hidden="true"
                          className="absolute inset-0 rounded-lg bg-[var(--bg-surface)] shadow-xs ring-1 ring-[var(--border-color)]"
                        />
                      ) : null}
                      <span className="relative z-10">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Question Count + Grounded Project Selector */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
            <div className="sm:col-span-4 space-y-2">
              <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                Questions
              </label>
              <div className="grid grid-cols-4 gap-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-1">
                {TURN_COUNT_OPTIONS.map((count) => {
                  const selected = totalTurns === count;
                  return (
                    <button
                      key={count}
                      type="button"
                      onClick={() => setTotalTurns(count)}
                      className={`relative h-9 rounded-lg font-mono text-xs font-semibold tabular-nums transition-colors ${
                        selected
                          ? 'text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {selected ? (
                        <m.span
                          layoutId="interview-turns-active"
                          transition={SPRING_SNAPPY}
                          aria-hidden="true"
                          className="absolute inset-0 rounded-lg bg-[var(--bg-surface)] shadow-xs ring-1 ring-[var(--border-color)]"
                        />
                      ) : null}
                      <span className="relative z-10">{count}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="sm:col-span-8 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="interview-project-select" className="text-xs font-semibold text-[var(--text-secondary)]">
                  Reference Verified Project (Project Deep-Dive / Technical)
                </label>
                <Link to="/evidence?fastTrack=1" className="text-xs font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)]">
                  + Add Repo
                </Link>
              </div>
              {verifiedProjects.length > 0 ? (
                <select
                  id="interview-project-select"
                  value={targetEvidenceItemId}
                  onChange={(e) => setTargetEvidenceItemId(e.target.value)}
                  className="h-11 w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-xs font-medium text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                >
                  <option value="">General role context (no specific repository)</option>
                  {verifiedProjects.map((proj) => (
                    <option key={proj.id} value={proj.id}>
                      {proj.title} {proj.detectedLanguages?.length ? `(${proj.detectedLanguages.slice(0, 3).join(', ')})` : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="flex min-h-[44px] items-center gap-2 rounded-lg border border-dashed border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--text-secondary)]">
                  <FolderGit2 className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                  <span>No verified repos yet — questions will target your role &amp; skill gaps.</span>
                </div>
              )}
            </div>
          </div>

          {/* Optional Focus Topic */}
          <div className="space-y-2">
            <label htmlFor="interview-focus-topic" className="block text-xs font-semibold text-[var(--text-secondary)]">
              Optional Focus Skill or Scenario
            </label>
            <input
              id="interview-focus-topic"
              type="text"
              maxLength={240}
              value={focusTopic}
              onChange={(e) => setFocusTopic(e.target.value)}
              placeholder="e.g., PostgreSQL transaction isolation, React state concurrency, cross-team conflict"
              className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
            />
          </div>

          <div className="flex flex-col gap-3 border-t border-[var(--border-color)] pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="m-0 flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              <span>Practice only — live external interviews &amp; OA cheating are blocked.</span>
            </p>
            <button
              type="submit"
              disabled={Boolean(startingKey)}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[var(--color-primary)] px-5 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] disabled:opacity-60 whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{startingKey === 'form' ? 'Preparing Interview…' : 'Start Mock Interview'}</span>
            </button>
          </div>
        </m.form>

        {/* Right Rail: 4-Criterion Rubric + Roadmap Linkage */}
        <m.aside variants={STAGGER_ITEM} className="min-w-0 lg:col-span-4 space-y-4">
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="m-0 text-sm font-bold text-[var(--text-primary)]">
                4-Criterion Weighted Rubric
              </h2>
              <span className="font-mono text-xs font-semibold tabular-nums text-[var(--color-primary)]">
                100 pts
              </span>
            </div>
            <div className="space-y-2.5">
              {rubricCriteria.map((criterion) => (
                <div
                  key={criterion.key}
                  className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      {criterion.label}
                    </span>
                    <span className="font-mono text-xs font-semibold tabular-nums text-[var(--text-secondary)]">
                      {criterion.weight}%
                    </span>
                  </div>
                  <p className="mt-1 mb-0 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    {criterion.description}
                  </p>
                </div>
              ))}
            </div>
            <p className="m-0 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
              Integrity Guardrail: responses averaging under 15 words or unfinished sessions are scored honestly with zero invented strengths.
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3">
            <h2 className="m-0 text-sm font-bold text-[var(--text-primary)]">
              Roadmap Readiness Linkage
            </h2>
            {interviewNodes.length > 0 ? (
              <div className="space-y-2">
                {interviewNodes.map((node) => (
                  <div
                    key={node.nodeId}
                    className="flex items-start gap-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3"
                  >
                    {node.state === 'verified' ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]" aria-hidden="true" />
                    ) : node.eligibleForAdvance ? (
                      <Unlock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
                    ) : (
                      <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="m-0 text-xs font-semibold text-[var(--text-primary)]">
                        {node.title}
                      </p>
                      <p className="mt-0.5 mb-0 text-[11px] text-[var(--text-secondary)]">
                        {node.state === 'verified'
                          ? 'Verified via interview rubric'
                          : node.eligibleForAdvance
                            ? 'Unlocked — passes to Verified at ≥ 70/100'
                            : `Locked by prerequisites (${(node.blockedBy || []).join(', ') || 'roadmap path'})`}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="m-0 text-xs text-[var(--text-secondary)]">
                Initialize your Career Roadmap to link passing interviews directly to Interview Readiness milestones.
              </p>
            )}
          </div>
        </m.aside>
      </div>

      {/* RECOMMENDED INTERVIEW DRILLS (3 clickable cards filling bottom space) */}
      <m.section variants={STAGGER_ITEM} className="space-y-3" aria-labelledby="recommended-drills-heading">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="recommended-drills-heading" className="m-0 text-base font-bold text-[var(--text-primary)]">
              Recommended Interview Drills
            </h2>
            <p className="mb-0 text-xs text-[var(--text-secondary)]">
              One-click mock sessions calibrated to your target role, verified projects, and current gaps.
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
            {recommendedDrills.length} drills ready
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {recommendedDrills.map((drill) => {
            const isBusy = startingKey === drill.id;
            return (
              <article
                key={drill.id}
                className="flex flex-col justify-between rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 transition-colors hover:border-[var(--color-soft-green)]"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge status="active" label={drill.badgeLabel} />
                    <span className="font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                      {drill.totalTurns} Qs
                    </span>
                  </div>
                  <h3 className="m-0 text-sm font-bold text-[var(--text-primary)]">
                    {drill.title}
                  </h3>
                  <p className="m-0 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {drill.description}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-[var(--border-color)] space-y-2.5">
                  <p className="m-0 font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                    {drill.meta}
                  </p>
                  <button
                    type="button"
                    disabled={Boolean(startingKey)}
                    onClick={() => launchInterview(drill, drill.id)}
                    className="inline-flex min-h-[36px] w-full items-center justify-between rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-active-nav)] hover:text-[var(--color-primary)] disabled:opacity-50"
                  >
                    <span>{isBusy ? 'Starting Drill…' : 'Start Drill'}</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </m.section>

      {/* Recent Sessions History */}
      <m.section
        variants={STAGGER_ITEM}
        className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="m-0 text-base font-bold text-[var(--text-primary)]">
            Recent Interview Sessions
          </h2>
          <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
            {recentSessions.length} recorded
          </span>
        </div>

        {recentSessions.length > 0 ? (
          <div className="divide-y divide-[var(--border-color)]">
            {recentSessions.map((item) => {
              const statusMeta = getSessionStatusMeta(item.status, item.passed, item.overallScore);
              return (
                <div
                  key={item.id}
                  className="flex flex-col gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {item.title}
                      </span>
                      <StatusBadge status={statusMeta.badgeStatus} label={statusMeta.label} showDot />
                    </div>
                    <p className="m-0 text-xs text-[var(--text-secondary)]">
                      {getSessionTypeLabel(item.sessionType)} · {getDifficultyLabel(item.difficulty)} · {formatShortDate(item.startedAt)}
                      {item.advancedNodeIds?.length ? ` · Verified nodes: ${item.advancedNodeIds.join(', ')}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {item.overallScore !== null && item.overallScore !== undefined ? (
                      <span className="font-mono text-sm font-bold tabular-nums text-[var(--text-primary)]">
                        {item.overallScore}/100
                      </span>
                    ) : (
                      <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                        Q{Math.min(item.currentTurnIndex + 1, item.totalTurns)}/{item.totalTurns}
                      </span>
                    )}
                    <Link
                      to={`/interviews/${item.id}`}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
                    >
                      <span>{item.status === 'in_progress' ? 'Resume' : 'Review'}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="m-0 rounded-lg border border-dashed border-[var(--border-color)] bg-[var(--bg-elevated)] px-4 py-6 text-center text-sm text-[var(--text-secondary)]">
            No mock interviews recorded yet. Launch a recommended drill above to build verified interview evidence.
          </p>
        )}
      </m.section>
    </m.div>
  );
}
