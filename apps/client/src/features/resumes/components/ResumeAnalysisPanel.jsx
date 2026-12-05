import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  FileSearch,
  RefreshCw,
  Sparkles,
  Target,
  Zap,
} from 'lucide-react';
import { apiRequest } from '../../../lib/api.js';
import {
  buildCoachGapPrompt,
  clampPercent,
  getScoreColorVar,
  getScoreRingMetrics,
  getSectionStatusMeta,
} from '../resume-analysis-helpers.js';

const SUB_SCORES = [
  { key: 'atsCompatibility', label: 'ATS Compatibility' },
  { key: 'impactAndMetrics', label: 'Impact & Metrics' },
  { key: 'keywordRelevance', label: 'Keyword Relevance' },
  { key: 'clarityAndStructure', label: 'Clarity & Structure' },
];

const INNER_TABS = [
  { id: 'quick_wins', label: 'Quick Wins' },
  { id: 'rewrites', label: 'Bullet Rewrites' },
  { id: 'keywords', label: 'Keyword Gaps' },
  { id: 'audit', label: 'Section Audit' },
  { id: 'flags', label: 'ATS Red Flags' },
];

function ScoreRing({ score }) {
  const metrics = getScoreRingMetrics(score, 40);
  return (
    <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
      <svg className="h-24 w-24 -rotate-90" viewBox="0 0 96 96" aria-hidden="true">
        <circle
          cx="48"
          cy="48"
          r={metrics.radius}
          fill="none"
          stroke="var(--border-color)"
          strokeWidth="8"
        />
        <circle
          cx="48"
          cy="48"
          r={metrics.radius}
          fill="none"
          stroke={metrics.strokeColor}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={metrics.circumference}
          strokeDashoffset={metrics.dashOffset}
          style={{ transition: 'stroke-dashoffset 0.5s ease' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
          {metrics.score}
        </span>
        <span className="text-[10px] font-semibold text-[var(--text-muted)]">/ 100</span>
      </div>
    </div>
  );
}

export default function ResumeAnalysisPanel({
  resumeId,
  draft,
  layout,
  templateId,
  targetRoleTitle = '',
  getToken,
  onApplyBulletRewrite,
  disabled = false,
}) {
  const [analysis, setAnalysis] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [activeInnerTab, setActiveInnerTab] = useState('quick_wins');
  const [roleOverride, setRoleOverride] = useState(targetRoleTitle || '');
  const [copiedKey, setCopiedKey] = useState('');
  const [appliedKeys, setAppliedKeys] = useState([]);

  async function runAnalysis() {
    if (loading) return;
    setLoading(true);
    setError('');
    try {
      const token = await getToken();
      const targetId = resumeId && resumeId !== 'new' ? resumeId : 'new';
      const payload = {
        targetRoleTitle: (roleOverride || targetRoleTitle || '').trim(),
        draftContent: draft,
        templateId,
        layout,
      };
      const data = await apiRequest(`/resumes/${encodeURIComponent(targetId)}/analyze`, {
        token,
        method: 'POST',
        body: payload,
      });
      setAnalysis(data);
      setAppliedKeys([]);
    } catch (requestError) {
      setError(requestError?.message || 'Could not analyze resume right now.');
    } finally {
      setLoading(false);
    }
  }

  async function handleCopyRewrite(text, key) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast.success('Improved bullet copied to clipboard');
      window.setTimeout(() => setCopiedKey((curr) => (curr === key ? '' : curr)), 2000);
    } catch {
      toast.error('Could not copy to clipboard');
    }
  }

  function handleApplyRewrite(rw, key) {
    if (!onApplyBulletRewrite || !rw.entryId || rw.bulletIndex < 0) return;
    onApplyBulletRewrite({
      section: rw.section,
      entryId: rw.entryId,
      bulletIndex: rw.bulletIndex,
      text: rw.after,
    });
    setAppliedKeys((prev) => [...prev, key]);
    toast.success('Updated bullet in your resume draft');
  }

  const hasContent = Boolean(
    draft?.personalInfo?.fullName?.trim()
    || draft?.summary?.trim()
    || (draft?.skills || []).length > 0
    || (draft?.experience || []).length > 0
    || (draft?.projects || []).length > 0,
  );

  const missingCritical = analysis?.missingKeywords?.criticalSkills || [];
  const coachPromptUrl = `/coach?prompt=${encodeURIComponent(
    buildCoachGapPrompt({
      jobTitle: analysis?.targetRoleTitle || roleOverride || targetRoleTitle || 'Software Engineer',
      missingMustHave: missingCritical,
      overallMatchScore: analysis?.overallScore,
    }),
  )}`;

  return (
    <section className="space-y-4 rounded-[14px] border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5">
      {/* Header + Action Bar */}
      <div className="flex flex-col gap-3 border-b border-[var(--border-color)] pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wide text-[var(--color-primary)]">
            <FileSearch className="h-3.5 w-3.5" aria-hidden="true" />
            Deep Resume Intelligence
          </span>
          <h2 className="m-0 text-lg font-bold tracking-tight text-[var(--text-primary)]">
            ATS Audit, Bullet Rewrites & Keyword Gaps
          </h2>
          <p className="m-0 text-xs text-[var(--text-secondary)]">
            Evaluates your live draft across ATS formatting, measurable impact, role keywords, and clarity.
          </p>
        </div>

        <button
          type="button"
          onClick={runAnalysis}
          disabled={disabled || loading || !hasContent}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-[9px] bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] disabled:opacity-55"
        >
          {loading ? (
            <>
              <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              <span>Analyzing…</span>
            </>
          ) : (
            <>
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{analysis ? 'Re-run Analysis' : 'Run Deep Analysis'}</span>
            </>
          )}
        </button>
      </div>

      {/* Target Role Calibration Input */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-end">
        <label className="block space-y-1 sm:col-span-8">
          <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
            Benchmark target role
          </span>
          <input
            type="text"
            value={roleOverride}
            onChange={(e) => setRoleOverride(e.target.value)}
            placeholder={targetRoleTitle || 'e.g., Full-Stack Developer, Backend Engineer, Data Analyst'}
            disabled={disabled || loading}
            className="h-9 w-full rounded-[8px] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]/40"
          />
        </label>
        <div className="flex items-center justify-end sm:col-span-4">
          {analysis ? (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
              <Target className="h-3.5 w-3.5 text-[var(--color-primary)]" aria-hidden="true" />
              {analysis.analysisProvider === 'gemini' ? 'AI + Heuristic Audit' : 'Deterministic ATS Audit'}
            </span>
          ) : null}
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-[9px] border border-[var(--danger)]/45 bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs text-[var(--danger)]"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={runAnalysis}
            className="rounded-md border border-[var(--danger)]/40 px-2.5 py-1 text-[11px] font-semibold text-[var(--danger)] hover:bg-[var(--bg-surface)]"
          >
            Retry
          </button>
        </div>
      ) : null}

      {/* Loading Skeleton */}
      {loading ? (
        <div className="space-y-4 py-2" aria-busy="true" aria-label="Analyzing resume">
          <div className="grid grid-cols-1 gap-4 rounded-[12px] border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4 sm:grid-cols-3">
            <div className="h-24 w-24 animate-pulse rounded-full bg-[var(--border-color)]/60" />
            <div className="space-y-2.5 sm:col-span-2">
              <div className="h-3 w-3/4 animate-pulse rounded bg-[var(--border-color)]/70" />
              <div className="h-3 w-2/3 animate-pulse rounded bg-[var(--border-color)]/60" />
              <div className="h-3 w-5/6 animate-pulse rounded bg-[var(--border-color)]/60" />
              <div className="h-3 w-1/2 animate-pulse rounded bg-[var(--border-color)]/50" />
            </div>
          </div>
          <div className="h-32 animate-pulse rounded-[12px] bg-[var(--bg-elevated)]" />
        </div>
      ) : null}

      {/* Initial / Empty States */}
      {!loading && !analysis ? (
        <div className="rounded-[12px] border border-dashed border-[var(--border-color)] bg-[var(--bg-elevated)] px-4 py-8 text-center">
          <FileSearch className="mx-auto h-7 w-7 text-[var(--color-primary)]" aria-hidden="true" />
          <p className="mt-2 mb-1 text-sm font-semibold text-[var(--text-primary)]">
            {hasContent ? 'Ready to audit your live resume draft' : 'Add your resume details to unlock deep analysis'}
          </p>
          <p className="mx-auto mb-4 max-w-md text-xs text-[var(--text-secondary)]">
            {hasContent
              ? 'Get an overall ATS score, 4 sub-scores, verbatim Before → After bullet rewrites, categorized missing keywords, and ranked quick wins.'
              : 'Fill in your Skills, Summary, Experience, or Projects first—or import an existing PDF/DOCX from AI Copilot.'}
          </p>
          {hasContent ? (
            <button
              type="button"
              onClick={runAnalysis}
              disabled={disabled}
              className="inline-flex h-9 items-center gap-1.5 rounded-[8px] bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)]"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Analyze Current Draft</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Results Workspace */}
      {!loading && analysis ? (
        <div className="space-y-5" aria-live="polite">
          {/* Score Overview + 4 Sub-Score Progress Bars */}
          <div className="grid grid-cols-1 gap-4 rounded-[12px] border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4 sm:grid-cols-12 sm:items-center">
            <div className="flex items-center gap-4 sm:col-span-5">
              <ScoreRing score={analysis.overallScore} />
              <div className="min-w-0">
                <p className="m-0 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Overall Resume Score
                </p>
                <p className="mt-0.5 mb-0 text-sm font-bold text-[var(--text-primary)]">
                  {analysis.overallScore >= 75
                    ? 'Strong Interview-Ready Draft'
                    : analysis.overallScore >= 50
                      ? 'Solid Base, Needs Polish'
                      : 'Early Draft — Quick Wins Ready'}
                </p>
                <p className="mt-1 mb-0 truncate text-[11px] text-[var(--text-secondary)]">
                  Target: {analysis.targetRoleTitle}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:col-span-7 sm:grid-cols-2">
              {SUB_SCORES.map(({ key, label }) => {
                const value = clampPercent(analysis.subScores?.[key] ?? 0);
                const color = getScoreColorVar(value);
                return (
                  <div key={key} className="space-y-1 rounded-[9px] border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-[var(--text-secondary)]">{label}</span>
                      <strong className="font-mono tabular-nums text-[var(--text-primary)]">{value}%</strong>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${value}%`, background: color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Interactive Detail Sub-Tabs */}
          <div className="flex flex-wrap gap-1.5 border-b border-[var(--border-color)] pb-3" role="tablist">
            {INNER_TABS.map((tab) => {
              const active = activeInnerTab === tab.id;
              const count = tab.id === 'quick_wins'
                ? (analysis.priorityActionPlan?.length || 0)
                : tab.id === 'rewrites'
                  ? (analysis.bulletRewrites?.length || 0)
                  : tab.id === 'keywords'
                    ? (
                        (analysis.missingKeywords?.criticalSkills?.length || 0)
                        + (analysis.missingKeywords?.toolsAndTech?.length || 0)
                        + (analysis.missingKeywords?.roleKeywords?.length || 0)
                      )
                    : tab.id === 'audit'
                      ? (analysis.sectionAudit?.length || 0)
                      : (analysis.atsRedFlags?.length || 0);

              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveInnerTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-[8px] border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-[var(--color-primary)] bg-[var(--bg-active-nav)] text-[var(--color-primary)]'
                      : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-[var(--text-muted)]">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* 1. Priority Quick Wins */}
          {activeInnerTab === 'quick_wins' ? (
            <div className="space-y-2.5">
              {(analysis.priorityActionPlan || []).length > 0 ? (
                analysis.priorityActionPlan.map((step, index) => (
                  <article
                    key={step.id || index}
                    className="flex flex-col justify-between gap-2 rounded-[10px] border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--bg-active-nav)] font-mono text-[11px] font-bold text-[var(--color-primary)]">
                          {index + 1}
                        </span>
                        <strong className="text-xs font-semibold text-[var(--text-primary)]">
                          {step.title}
                        </strong>
                        <span className="rounded border border-[var(--border-color)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                          {step.section}
                        </span>
                      </div>
                      <p className="m-0 text-xs text-[var(--text-secondary)]">{step.actionTip}</p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 self-start rounded-md border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-2.5 py-1 font-mono text-[11px] font-bold text-[var(--success)] sm:self-center">
                      <Zap className="h-3 w-3" aria-hidden="true" />
                      +{step.impactPoints} pts
                    </span>
                  </article>
                ))
              ) : (
                <p className="m-0 rounded-[10px] border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] p-4 text-xs font-medium text-[var(--success)]">
                  Your draft hits our core quick-win benchmarks. Consider running a JD match under "Tailor to a role" next.
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <Link
                  to="/jobs"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)]"
                >
                  <span>Match this resume in AI Job Matcher</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <Link
                  to={coachPromptUrl}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <span>Ask Career Coach to review gaps</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          ) : null}

          {/* 2. Before -> After Bullet Rewrites */}
          {activeInnerTab === 'rewrites' ? (
            <div className="space-y-3">
              {(analysis.bulletRewrites || []).length > 0 ? (
                analysis.bulletRewrites.map((rw, idx) => {
                  const key = `${rw.entryId || 'b'}-${rw.bulletIndex}-${idx}`;
                  const isCopied = copiedKey === key;
                  const isApplied = appliedKeys.includes(key);
                  const canApplyDirectly = Boolean(onApplyBulletRewrite && rw.entryId && rw.bulletIndex >= 0);

                  return (
                    <article
                      key={key}
                      className="space-y-2.5 rounded-[10px] border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                          {rw.entryTitle || 'Resume Bullet'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopyRewrite(rw.after, key)}
                            className="inline-flex h-7 items-center gap-1 rounded-[7px] border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--color-primary)]"
                          >
                            {isCopied ? <Check className="h-3 w-3 text-[var(--success)]" /> : <Copy className="h-3 w-3" />}
                            <span>{isCopied ? 'Copied' : 'Copy Rewrite'}</span>
                          </button>
                          {canApplyDirectly ? (
                            <button
                              type="button"
                              disabled={disabled || isApplied}
                              onClick={() => handleApplyRewrite(rw, key)}
                              className="inline-flex h-7 items-center gap-1 rounded-[7px] bg-[var(--color-primary)] px-2.5 text-[11px] font-semibold text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)] disabled:opacity-60"
                            >
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              <span>{isApplied ? 'Applied' : 'Apply to Draft'}</span>
                            </button>
                          ) : null}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2">
                        <div className="rounded-[8px] border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-2">
                          <span className="block text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                            Before
                          </span>
                          <p className="mt-0.5 mb-0 text-xs text-[var(--text-secondary)]">{rw.before}</p>
                        </div>
                        <div className="rounded-[8px] border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-3 py-2">
                          <span className="block text-[10px] font-bold uppercase tracking-wide text-[var(--success)]">
                            After (Action + Outcome)
                          </span>
                          <p className="mt-0.5 mb-0 text-xs font-medium text-[var(--text-primary)]">{rw.after}</p>
                        </div>
                      </div>

                      <p className="m-0 text-[11px] text-[var(--text-secondary)]">{rw.explanation}</p>
                    </article>
                  );
                })
              ) : (
                <p className="m-0 rounded-[10px] border border-dashed border-[var(--border-color)] bg-[var(--bg-elevated)] p-4 text-xs text-[var(--text-secondary)]">
                  Add Experience or Project bullet points in the Content tab to receive tailored Before → After rewrites.
                </p>
              )}
            </div>
          ) : null}

          {/* 3. Keyword Gaps */}
          {activeInnerTab === 'keywords' ? (
            <div className="space-y-4">
              <div>
                <p className="mb-2 text-xs font-semibold text-[var(--text-primary)]">
                  Matched Role Keywords ({(analysis.matchedKeywords || []).length})
                </p>
                {(analysis.matchedKeywords || []).length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {analysis.matchedKeywords.map((kw) => (
                      <span
                        key={kw}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-2.5 py-1 text-[11px] font-medium text-[var(--success)]"
                      >
                        <Check className="h-3 w-3" aria-hidden="true" />
                        {kw}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="m-0 text-xs text-[var(--text-muted)]">No benchmark keywords detected yet.</p>
                )}
              </div>

              {[
                { key: 'criticalSkills', label: 'Critical Skills Missing' },
                { key: 'toolsAndTech', label: 'Tools & Tech Missing' },
                { key: 'roleKeywords', label: 'Role & Architecture Keywords' },
              ].map((group) => {
                const list = analysis.missingKeywords?.[group.key] || [];
                return (
                  <div key={group.key}>
                    <p className="mb-1.5 text-xs font-semibold text-[var(--text-primary)]">
                      {group.label} ({list.length})
                    </p>
                    {list.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {list.map((kw) => (
                          <span
                            key={`${group.key}-${kw}`}
                            className="rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)]"
                          >
                            {kw}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="m-0 text-xs text-[var(--success)]">No gaps in {group.label.toLowerCase()}.</p>
                    )}
                  </div>
                );
              })}
            </div>
          ) : null}

          {/* 4. Section-by-Section Audit */}
          {activeInnerTab === 'audit' ? (
            <div className="space-y-2.5">
              {(analysis.sectionAudit || []).map((item) => {
                const statusMeta = getSectionStatusMeta(item.status);
                return (
                  <article
                    key={item.section}
                    className="space-y-1.5 rounded-[10px] border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <strong className="text-xs font-bold text-[var(--text-primary)]">{item.section}</strong>
                        <span className="text-[11px] text-[var(--text-muted)]">· {item.summary}</span>
                      </div>
                      <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${statusMeta.badgeClass}`}>
                        {statusMeta.label}
                      </span>
                    </div>
                    <p className="m-0 text-xs text-[var(--text-secondary)]">{item.feedback}</p>
                  </article>
                );
              })}
            </div>
          ) : null}

          {/* 5. ATS Red Flags */}
          {activeInnerTab === 'flags' ? (
            <div className="space-y-2.5">
              {(analysis.atsRedFlags || []).length > 0 ? (
                analysis.atsRedFlags.map((flag, idx) => (
                  <article
                    key={`${flag.code || idx}`}
                    className={`flex items-start gap-2.5 rounded-[10px] border p-3.5 ${
                      flag.severity === 'high'
                        ? 'border-[var(--danger)]/45 bg-[var(--bg-elevated)]'
                        : 'border-[var(--warning)]/45 bg-[var(--bg-elevated)]'
                    }`}
                  >
                    <AlertTriangle
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        flag.severity === 'high' ? 'text-[var(--danger)]' : 'text-[var(--warning)]'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-xs font-bold text-[var(--text-primary)]">{flag.title}</strong>
                        <span className="text-[10px] font-semibold uppercase text-[var(--text-muted)]">
                          {flag.severity} · {flag.section}
                        </span>
                      </div>
                      <p className="m-0 text-xs text-[var(--text-secondary)]">{flag.message}</p>
                    </div>
                  </article>
                ))
              ) : (
                <p className="m-0 rounded-[10px] border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] p-4 text-xs font-medium text-[var(--success)]">
                  Zero ATS red flags detected on this draft.
                </p>
              )}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
