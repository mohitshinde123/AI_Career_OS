import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@clerk/react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Circle,
  Compass,
  FileText,
  Layers,
  Loader2,
  RefreshCw,
  Sparkles,
  Target,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../../../lib/api.js';
import {
  CAREER_TRACK_OPTIONS,
  EXPERIENCE_BAND_OPTIONS,
  PREP_DURATION_OPTIONS,
  computePrepProgress,
  getExperienceBandLabel,
} from '../company-helpers.js';
import { getScoreColorVar } from '../../resumes/resume-analysis-helpers.js';

function getGapStatusClasses(status) {
  if (status === 'Matched') {
    return 'border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] text-[var(--success)]';
  }
  if (status === 'Missing') {
    return 'border-[var(--danger)]/40 bg-[var(--danger)]/10 text-[var(--danger)]';
  }
  return 'border-[var(--warning)]/45 bg-[var(--warning)]/10 text-[var(--warning)]';
}

export default function CompanyPrepPlanTab({
  company,
  initialRole = '',
  defaultExperienceBand = '0-1',
  defaultCareerTrack = 'fresher',
}) {
  const { getToken } = useAuth();
  const openRoles = useMemo(
    () => (Array.isArray(company?.openRoles) ? company.openRoles : []),
    [company?.openRoles],
  );

  const defaultRoleTitle = useMemo(() => {
    if (initialRole) return initialRole;
    const bandMatch = openRoles.find((r) => r.experienceBand === defaultExperienceBand);
    return bandMatch?.title || openRoles[0]?.title || 'Software Engineer';
  }, [initialRole, openRoles, defaultExperienceBand]);

  const [targetRole, setTargetRole] = useState(defaultRoleTitle);
  const [experienceBand, setExperienceBand] = useState(defaultExperienceBand || '0-1');
  const [careerTrack, setCareerTrack] = useState(defaultCareerTrack || 'fresher');
  const [durationWeeks, setDurationWeeks] = useState(4);

  const [plan, setPlan] = useState(null);
  const [loadingPlan, setLoadingPlan] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [togglingTaskId, setTogglingTaskId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setTargetRole(defaultRoleTitle);
  }, [defaultRoleTitle]);

  useEffect(() => {
    if (defaultExperienceBand) setExperienceBand(defaultExperienceBand);
  }, [defaultExperienceBand]);

  useEffect(() => {
    if (defaultCareerTrack) setCareerTrack(defaultCareerTrack);
  }, [defaultCareerTrack]);

  // Load any saved prep plan for this company
  useEffect(() => {
    if (!company?.slug) return undefined;
    const controller = new AbortController();
    let active = true;

    async function loadSavedPlan() {
      setLoadingPlan(true);
      setError('');
      try {
        const token = await getToken();
        const data = await apiRequest(`/companies/${encodeURIComponent(company.slug)}/prep-plan`, {
          token,
          signal: controller.signal,
        });
        if (!active) return;
        const savedPlan = data?.plan || null;
        setPlan(savedPlan);
        if (savedPlan) {
          if (savedPlan.targetRole && !initialRole) setTargetRole(savedPlan.targetRole);
          if (savedPlan.experienceBand) setExperienceBand(savedPlan.experienceBand);
          if (savedPlan.careerTrack) setCareerTrack(savedPlan.careerTrack);
          if (savedPlan.durationWeeks) setDurationWeeks(savedPlan.durationWeeks);
        }
      } catch (err) {
        if (err?.name === 'AbortError') return;
        if (active) {
          setError(err?.message || 'Unable to load saved preparation plan.');
        }
      } finally {
        if (active && !controller.signal.aborted) {
          setLoadingPlan(false);
        }
      }
    }

    loadSavedPlan();
    return () => {
      active = false;
      controller.abort();
    };
  }, [company?.slug, getToken, initialRole]);

  async function handleGeneratePlan(event) {
    if (event) event.preventDefault();
    if (!company?.slug || generating) return;

    setGenerating(true);
    setError('');
    try {
      const token = await getToken();
      const data = await apiRequest(`/companies/${encodeURIComponent(company.slug)}/prep-plan`, {
        token,
        method: 'POST',
        body: {
          targetRole: targetRole.trim() || openRoles[0]?.title || 'Software Engineer',
          experienceBand,
          careerTrack,
          durationWeeks,
          resumeId: 'active',
        },
      });
      if (data?.plan) {
        setPlan(data.plan);
        toast.success(
          `Saved ${durationWeeks}-week ${careerTrack === 'fresher' ? 'Fresher' : 'Job Switcher'} prep plan for ${company.name}.`,
        );
      }
    } catch (err) {
      const msg = err?.message || 'Could not generate preparation plan.';
      setError(msg);
      toast.error(msg);
    } finally {
      setGenerating(false);
    }
  }

  async function handleToggleTask(task) {
    if (!plan || !company?.slug || togglingTaskId) return;
    const nextCompleted = !Boolean(task.completed);
    const previousPlan = plan;

    // Optimistic update
    setTogglingTaskId(task.id);
    setPlan((prev) => {
      if (!prev) return prev;
      const nextWeeks = (prev.weeklyPlan || []).map((week) => ({
        ...week,
        tasks: (week.tasks || []).map((t) =>
          t.id === task.id ? { ...t, completed: nextCompleted } : t,
        ),
      }));
      return {
        ...prev,
        weeklyPlan: nextWeeks,
        progress: computePrepProgress({ weeklyPlan: nextWeeks }),
      };
    });

    try {
      const token = await getToken();
      const data = await apiRequest(
        `/companies/${encodeURIComponent(company.slug)}/prep-plan/tasks/${encodeURIComponent(task.id)}`,
        {
          token,
          method: 'PATCH',
          body: { completed: nextCompleted },
        },
      );
      if (data?.plan) {
        setPlan(data.plan);
      }
      if (nextCompleted) {
        toast.success('Prep task marked complete');
      }
    } catch (err) {
      setPlan(previousPlan);
      toast.error(err?.message || 'Could not save task progress.');
    } finally {
      setTogglingTaskId('');
    }
  }

  const progress = useMemo(() => computePrepProgress(plan), [plan]);

  return (
    <div className="space-y-4 sm:space-y-5" role="tabpanel" data-testid="company-prep-plan-tab">
      {/* Builder Configuration Bar */}
      <form
        onSubmit={handleGeneratePlan}
        className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-primary)]">
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Personalized Company Roadmap</span>
            </div>
            <h3 className="m-0 mt-1 text-base font-bold text-[var(--text-primary)]">
              {company.name} Preparation Plan Builder
            </h3>
            <p className="m-0 mt-0.5 text-xs text-[var(--text-secondary)]">
              Tailors interview rounds, skill gaps, resume tweaks, and weekly milestones to your experience level and track.
            </p>
          </div>

          {company.interviewStyle ? (
            <span className="inline-flex items-center gap-1.5 self-start rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)]">
              <Layers className="h-3.5 w-3.5 text-[var(--color-primary)]" aria-hidden="true" />
              <span>{company.interviewStyle}</span>
            </span>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          {/* Career Track Toggle */}
          <div className="md:col-span-4 space-y-1">
            <span className="block text-[11px] font-semibold text-[var(--text-secondary)]">
              Preparation Track
            </span>
            <div className="grid grid-cols-2 gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-1">
              {CAREER_TRACK_OPTIONS.map((opt) => {
                const active = careerTrack === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setCareerTrack(opt.value)}
                    aria-pressed={active}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-[var(--bg-surface)] text-[var(--color-primary)] shadow-xs ring-1 ring-[var(--border-color)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {opt.value === 'fresher' ? 'Fresher / First Job' : 'Job Switcher'}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Target Role Selector */}
          <div className="md:col-span-4 space-y-1">
            <label
              htmlFor="prep-target-role"
              className="block text-[11px] font-semibold text-[var(--text-secondary)]"
            >
              Target Role at {company.name}
            </label>
            {openRoles.length > 0 ? (
              <select
                id="prep-target-role"
                value={openRoles.some((r) => r.title === targetRole) ? targetRole : '__custom__'}
                onChange={(e) => {
                  if (e.target.value !== '__custom__') {
                    setTargetRole(e.target.value);
                  }
                }}
                className="min-h-[38px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--color-primary)] focus:outline-none"
              >
                {openRoles.map((role) => (
                  <option key={role.id} value={role.title}>
                    {role.title} ({role.experience})
                  </option>
                ))}
                {!openRoles.some((r) => r.title === targetRole) ? (
                  <option value="__custom__">{targetRole}</option>
                ) : null}
              </select>
            ) : (
              <input
                id="prep-target-role"
                type="text"
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                className="min-h-[38px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-xs text-[var(--text-primary)] focus:border-[var(--color-primary)] focus:outline-none"
              />
            )}
          </div>

          {/* Experience Band */}
          <div className="md:col-span-2 space-y-1">
            <label
              htmlFor="prep-exp-band"
              className="block text-[11px] font-semibold text-[var(--text-secondary)]"
            >
              Experience Band
            </label>
            <select
              id="prep-exp-band"
              value={experienceBand}
              onChange={(e) => setExperienceBand(e.target.value)}
              className="min-h-[38px] w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-2.5 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--color-primary)] focus:outline-none"
            >
              {EXPERIENCE_BAND_OPTIONS.filter((opt) => opt.value !== '').map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Duration Selector */}
          <div className="md:col-span-2 space-y-1">
            <span className="block text-[11px] font-semibold text-[var(--text-secondary)]">
              Sprint Duration
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-1">
              {PREP_DURATION_OPTIONS.map((weeks) => {
                const active = Number(durationWeeks) === weeks;
                return (
                  <button
                    key={weeks}
                    type="button"
                    onClick={() => setDurationWeeks(weeks)}
                    aria-pressed={active}
                    className={`rounded-md py-1.5 font-mono text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-[var(--bg-surface)] text-[var(--color-primary)] shadow-xs ring-1 ring-[var(--border-color)]'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {weeks}w
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-color)] pt-3">
          <p className="m-0 text-xs text-[var(--text-muted)]">
            Grounded in your active resume, {company.name}&apos;s tech stack ({(company.techStack || []).slice(0, 3).join(', ')}), and{' '}
            <strong className="text-[var(--text-secondary)]">
              {careerTrack === 'fresher' ? 'Fresher' : 'Job Switcher'}
            </strong>{' '}
            hiring criteria.
          </p>

          <button
            type="submit"
            disabled={generating}
            data-testid="generate-prep-plan-btn"
            className="inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] disabled:opacity-60"
          >
            {generating ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Building Prep Plan…</span>
              </>
            ) : plan ? (
              <>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Regenerate Prep Plan</span>
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Generate Personalized Prep Plan</span>
              </>
            )}
          </button>
        </div>
      </form>

      {error ? (
        <div className="rounded-xl border border-[var(--danger)]/40 bg-[var(--bg-surface)] p-4 text-xs font-medium text-[var(--danger)]">
          {error}
        </div>
      ) : null}

      {loadingPlan ? (
        <div className="space-y-4">
          <div className="h-28 animate-pulse rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]" />
          <div className="h-56 animate-pulse rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]" />
        </div>
      ) : !plan ? (
        <div className="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-8 text-center">
          <Target className="mx-auto h-9 w-9 text-[var(--color-primary)]" aria-hidden="true" />
          <h4 className="m-0 mt-3 text-base font-bold text-[var(--text-primary)]">
            Build your {company.name} Preparation Roadmap
          </h4>
          <p className="mx-auto mt-1.5 max-w-lg text-xs leading-relaxed text-[var(--text-secondary)]">
            Generate a saved week-by-week study checklist, expected interview rounds, priority skill gaps, and tailored resume adjustments for{' '}
            <strong className="text-[var(--text-primary)]">{targetRole}</strong> ({getExperienceBandLabel(experienceBand)}).
          </p>
          <button
            type="button"
            onClick={() => handleGeneratePlan()}
            disabled={generating}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)] disabled:opacity-60"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Generate {durationWeeks}-Week Plan</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4 sm:space-y-5">
          {/* Readiness & Progress Header */}
          <section className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-2 py-0.5 text-[11px] font-semibold text-[var(--color-primary)]">
                    {plan.careerTrack === 'fresher' ? 'Fresher / First Job' : 'Experienced / Job Switch'}
                  </span>
                  <span className="rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
                    {getExperienceBandLabel(plan.experienceBand)}
                  </span>
                  <span className="rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                    {plan.durationWeeks}-Week Sprint
                  </span>
                </div>
                <h4 className="m-0 text-lg font-bold text-[var(--text-primary)]">
                  Target: {plan.targetRole} at {plan.companyName}
                </h4>
              </div>

              <div className="flex items-center gap-4">
                <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-4 py-2 text-center">
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    Current Readiness
                  </span>
                  <span
                    className="font-mono text-xl font-bold tabular-nums"
                    style={{ color: getScoreColorVar(plan.readinessScore) }}
                  >
                    {plan.readinessScore}%
                  </span>
                </div>
              </div>
            </div>

            {plan.switcherOrFresherStrategy ? (
              <div className="rounded-lg border border-[var(--color-soft-green)]/50 bg-[var(--bg-active-nav)]/65 px-4 py-3 text-xs leading-relaxed text-[var(--text-primary)]">
                {plan.switcherOrFresherStrategy}
              </div>
            ) : null}

            {/* Checklist Progress Bar */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--text-primary)]">
                  Checklist Progress
                </span>
                <span className="font-mono font-semibold tabular-nums text-[var(--color-primary)]">
                  {progress.completedTasks} / {progress.totalTasks} tasks completed ({progress.percent}%)
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                <div
                  className="h-full rounded-full bg-[var(--color-primary)] transition-all duration-300"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
            </div>
          </section>

          {/* Interview Rounds & Priority Skill Gaps */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5">
            <section className="min-w-0 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 lg:col-span-6">
              <h4 className="m-0 text-sm font-bold text-[var(--text-primary)]">
                Expected {company.name} Interview Rounds
              </h4>
              <p className="m-0 mt-1 text-xs text-[var(--text-secondary)]">
                Calibrated for {plan.careerTrack === 'fresher' ? 'early-career' : 'experienced switch'} evaluation.
              </p>

              <div className="mt-4 space-y-3">
                {(plan.interviewRounds || []).map((round) => (
                  <div
                    key={round.roundNumber}
                    className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-main)] p-3.5"
                  >
                    <div className="flex items-center gap-2">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--bg-active-nav)] font-mono text-xs font-bold text-[var(--color-primary)]">
                        {round.roundNumber}
                      </span>
                      <h5 className="m-0 text-xs font-bold text-[var(--text-primary)]">
                        {round.name}
                      </h5>
                    </div>
                    <p className="m-0 mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {round.focus}
                    </p>
                    <p className="m-0 mt-1.5 text-[11px] font-medium text-[var(--color-primary)]">
                      Tip: {round.tips}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            <section className="min-w-0 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 lg:col-span-6 space-y-4">
              <div>
                <h4 className="m-0 text-sm font-bold text-[var(--text-primary)]">
                  Priority Skill Gap Focus
                </h4>
                <p className="m-0 mt-1 text-xs text-[var(--text-secondary)]">
                  How your current resume aligns with {company.name}&apos;s engineering stack.
                </p>

                <div className="mt-4 space-y-2.5">
                  {(plan.skillGapFocus || []).map((gap) => (
                    <div
                      key={gap.skill}
                      className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-main)] p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-[var(--text-primary)]">
                            {gap.skill}
                          </span>
                          <span className="rounded border border-[var(--border-color)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                            {gap.priority}
                          </span>
                        </div>
                        <span
                          className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${getGapStatusClasses(gap.status)}`}
                        >
                          {gap.status}
                        </span>
                      </div>
                      <p className="m-0 mt-1.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                        {gap.actionTip}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Company-Specific Resume Tweaks */}
              {plan.resumeTweaks?.length ? (
                <div className="border-t border-[var(--border-color)] pt-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="m-0 text-sm font-bold text-[var(--text-primary)]">
                      Resume Tweaks for {company.name}
                    </h4>
                    <Link
                      to="/resumes"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--color-primary)] hover:underline"
                    >
                      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Open Resume Studio</span>
                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    </Link>
                  </div>

                  <ul className="m-0 list-none space-y-2 pl-0">
                    {plan.resumeTweaks.map((tweak, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)]/60 px-3 py-2 text-xs text-[var(--text-secondary)]"
                      >
                        <CheckCircle2
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--color-primary)]"
                          aria-hidden="true"
                        />
                        <span>{tweak}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>
          </div>

          {/* Interactive Week-by-Week Checklist */}
          <section className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="m-0 flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                  <CalendarDays className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
                  <span>Week-by-Week Action Checklist</span>
                </h4>
                <p className="m-0 mt-0.5 text-xs text-[var(--text-secondary)]">
                  Check off milestones as you complete them — progress saves automatically to your account.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {(plan.weeklyPlan || []).map((week) => {
                const doneInWeek = (week.tasks || []).filter((t) => t.completed).length;
                const totalInWeek = (week.tasks || []).length;
                return (
                  <div
                    key={week.weekNumber}
                    className="flex flex-col justify-between rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] p-4 space-y-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-bold uppercase tracking-wide text-[var(--color-primary)]">
                          Week {week.weekNumber}
                        </span>
                        <span className="rounded border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
                          {doneInWeek}/{totalInWeek} done
                        </span>
                      </div>
                      <h5 className="m-0 text-sm font-bold text-[var(--text-primary)]">
                        {week.theme}
                      </h5>
                      <p className="m-0 text-xs text-[var(--text-secondary)]">
                        {week.milestone}
                      </p>
                    </div>

                    <div className="space-y-2 border-t border-[var(--border-color)] pt-3">
                      {(week.tasks || []).map((task) => {
                        const isDone = Boolean(task.completed);
                        return (
                          <button
                            key={task.id}
                            type="button"
                            data-testid={`prep-task-${task.id}`}
                            onClick={() => handleToggleTask(task)}
                            aria-pressed={isDone}
                            aria-busy={togglingTaskId === task.id}
                            disabled={Boolean(togglingTaskId)}
                            className={`flex w-full items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors disabled:opacity-75 ${
                              isDone
                                ? 'border-[var(--color-soft-green)] bg-[var(--bg-active-nav)]/60'
                                : 'border-[var(--border-color)] bg-[var(--bg-surface)] hover:border-[var(--color-soft-green)]'
                            }`}
                          >
                            {isDone ? (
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
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span
                                  className={`text-xs font-semibold ${
                                    isDone
                                      ? 'line-through text-[var(--text-secondary)]'
                                      : 'text-[var(--text-primary)]'
                                  }`}
                                >
                                  {task.title}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                                <span className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 font-medium text-[var(--text-secondary)]">
                                  {task.category}
                                </span>
                                <span className="truncate">{task.resourceHint}</span>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
