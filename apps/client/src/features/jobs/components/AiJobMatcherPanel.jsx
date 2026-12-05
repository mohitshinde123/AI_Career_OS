import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Clock,
  Compass,
  FileText,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { apiRequest } from '../../../lib/api.js';
import { formatRelativeTime } from '../../../utils/formatters.js';
import {
  findMatchingCompanySlug,
  getExperienceFitBadgeMeta,
} from '../../companies/company-helpers.js';
import {
  buildCoachGapPrompt,
  clampPercent,
  getReadinessBadgeMeta,
  getScoreColorVar,
  getScoreRingMetrics,
} from '../../resumes/resume-analysis-helpers.js';

const INPUT_CLASS =
  'h-10 w-full rounded-[8px] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]/40';

const TEXTAREA_CLASS =
  'w-full rounded-[8px] border border-[var(--border-color)] bg-[var(--input-bg)] p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]/40';

function MatchScoreRing({ score }) {
  const metrics = getScoreRingMetrics(score, 38);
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
          {metrics.score}%
        </span>
        <span className="text-[10px] font-semibold text-[var(--text-muted)]">Match</span>
      </div>
    </div>
  );
}

function BreakdownBar({ label, weightLabel, value }) {
  const pct = clampPercent(value);
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-[var(--text-secondary)]">
          {label} <span className="text-[11px] text-[var(--text-muted)]">({weightLabel})</span>
        </span>
        <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
          {pct}%
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{
            width: `${pct}%`,
            backgroundColor: getScoreColorVar(pct),
          }}
        />
      </div>
    </div>
  );
}

export default function AiJobMatcherPanel({
  selectedResumeId = 'active',
  signals = null,
  history = [],
  companies = [],
  onHistoryAdded,
  getToken,
}) {
  const [jobTitle, setJobTitle] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState('');
  const [activeMatch, setActiveMatch] = useState(() => history[0] || null);

  async function handleAnalyzeSubmit(event) {
    event.preventDefault();
    setError('');

    if (jobDescription.trim().length < 30) {
      setError('Paste a job description of at least 30 characters to analyze fit.');
      return;
    }

    setAnalyzing(true);
    try {
      const token = await getToken();
      const data = await apiRequest('/job-matcher/analyze-jd', {
        token,
        method: 'POST',
        body: {
          resumeId: selectedResumeId || 'active',
          jobTitle: jobTitle.trim(),
          companyName: companyName.trim(),
          targetRoleTitle: jobTitle.trim(),
          jobDescription: jobDescription.trim(),
        },
      });
      if (data?.match) {
        setActiveMatch(data.match);
      }
      if (data?.historyItem && onHistoryAdded) {
        onHistoryAdded(data.historyItem);
      }
    } catch (requestError) {
      setError(requestError?.message || 'Could not analyze job description right now.');
    } finally {
      setAnalyzing(false);
    }
  }

  const displayedMatch = activeMatch;
  const readinessMeta = displayedMatch
    ? getReadinessBadgeMeta(displayedMatch.readinessLevel)
    : null;
  const experienceFitMeta = displayedMatch
    ? getExperienceFitBadgeMeta(displayedMatch.experienceFit)
    : null;
  const styleFeedback = displayedMatch?.resumeStyleFeedback || null;
  const mustHaveMissing = displayedMatch?.missingSkills?.mustHave || [];
  const niceToHaveMissing = displayedMatch?.missingSkills?.niceToHave || [];
  const matchedSkills = displayedMatch?.matchedSkills || [];
  const resumeEditUrl =
    selectedResumeId && selectedResumeId !== 'profile' && selectedResumeId !== 'active'
      ? `/resumes/${encodeURIComponent(selectedResumeId)}?tab=analysis`
      : '/resumes';

  const matchedCompanySlug = displayedMatch?.companyName
    ? findMatchingCompanySlug(displayedMatch.companyName, companies)
    : '';
  const prepPlanUrl = matchedCompanySlug
    ? `/companies?company=${encodeURIComponent(matchedCompanySlug)}&tab=prep${
        displayedMatch?.jobTitle ? `&role=${encodeURIComponent(displayedMatch.jobTitle)}` : ''
      }`
    : `/companies${displayedMatch?.companyName ? `?search=${encodeURIComponent(displayedMatch.companyName)}` : ''}`;

  const coachPromptUrl = displayedMatch
    ? `/coach?prompt=${encodeURIComponent(
        buildCoachGapPrompt({
          jobTitle: displayedMatch.jobTitle || jobTitle || 'this role',
          companyName: displayedMatch.companyName || companyName || '',
          missingMustHave: mustHaveMissing,
          overallMatchScore: displayedMatch.overallMatchScore,
        }),
      )}`
    : '/coach';

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5">
      {/* Left: Paste JD Form + Saved History */}
      <div className="min-w-0 space-y-4 lg:col-span-5">
        <section className="rounded-[12px] border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5">
          <div className="mb-4 space-y-1">
            <p className="mb-0 inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wide text-[var(--color-primary)]">
              <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
              Custom Job Evaluation
            </p>
            <h2 className="m-0 text-base font-bold text-[var(--text-primary)]">
              Paste a Job Description
            </h2>
            <p className="m-0 text-xs text-[var(--text-secondary)]">
              Score any external JD against{' '}
              <strong className="text-[var(--text-primary)]">
                {signals?.resumeTitle || 'your active profile'}
              </strong>{' '}
              across skills, experience, and project domain fit.
            </p>
          </div>

          <form onSubmit={handleAnalyzeSubmit} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  Role Title (optional)
                </span>
                <input
                  type="text"
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  maxLength={160}
                  placeholder="e.g., Full-Stack Engineer"
                  disabled={analyzing}
                  className={INPUT_CLASS}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  Company (optional)
                </span>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  maxLength={160}
                  placeholder="e.g., Razorpay"
                  disabled={analyzing}
                  className={INPUT_CLASS}
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                Job Description
              </span>
              <textarea
                value={jobDescription}
                onChange={(e) => setJobDescription(e.target.value)}
                rows={8}
                maxLength={30000}
                placeholder="Paste the full requirements, responsibilities, and preferred qualifications here…"
                disabled={analyzing}
                className={TEXTAREA_CLASS}
              />
            </label>

            {error ? (
              <p
                role="alert"
                className="m-0 rounded-[8px] border border-[var(--danger)]/40 bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--danger)]"
              >
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={analyzing || jobDescription.trim().length < 30}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-[8px] bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] disabled:opacity-55"
            >
              {analyzing ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>Scoring Job Match…</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Analyze JD Match</span>
                </>
              )}
            </button>
          </form>
        </section>

        {/* Saved JD Match History */}
        <section className="rounded-[12px] border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="m-0 text-sm font-bold text-[var(--text-primary)]">
              Recent JD Matches
            </h3>
            <span className="font-mono text-[11px] text-[var(--text-muted)]">
              {history.length} saved
            </span>
          </div>

          {history.length > 0 ? (
            <div className="space-y-2">
              {history.map((item) => {
                const badge = getReadinessBadgeMeta(item.readinessLevel);
                const isSelected =
                  displayedMatch &&
                  ((displayedMatch.id && displayedMatch.id === item.id) ||
                    (displayedMatch.jobTitle === item.jobTitle &&
                      displayedMatch.overallMatchScore === item.overallMatchScore &&
                      displayedMatch.createdAt === item.createdAt));

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveMatch(item)}
                    className={`w-full rounded-[10px] border p-3 text-left transition-colors ${
                      isSelected
                        ? 'border-[var(--color-primary)] bg-[var(--bg-active-nav)]'
                        : 'border-[var(--border-color)] bg-[var(--bg-elevated)] hover:border-[var(--color-soft-green)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="m-0 truncate text-xs font-bold text-[var(--text-primary)]">
                          {item.jobTitle || 'Untitled Role'}
                          {item.companyName ? ` · ${item.companyName}` : ''}
                        </p>
                        <p className="mt-0.5 mb-0 inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                          <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>
                            {item.resumeTitle || 'Career Profile'} ·{' '}
                            {item.createdAt ? formatRelativeTime(item.createdAt) : 'Just now'}
                          </span>
                        </p>
                      </div>
                      <span
                        className="shrink-0 font-mono text-sm font-bold tabular-nums"
                        style={{ color: getScoreColorVar(item.overallMatchScore) }}
                      >
                        {clampPercent(item.overallMatchScore)}%
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${badge.badgeClass}`}
                      >
                        {badge.label}
                      </span>
                      {(item.missingSkills?.mustHave || []).length > 0 ? (
                        <span className="text-[10px] text-[var(--text-secondary)]">
                          {item.missingSkills.mustHave.length} must-have gap
                          {item.missingSkills.mustHave.length === 1 ? '' : 's'}
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="m-0 text-xs text-[var(--text-muted)]">
              Your pasted job analyses will appear here so you can compare roles side by side.
            </p>
          )}
        </section>
      </div>

      {/* Right: Match Breakdown & Action Plan */}
      <div className="min-w-0 lg:col-span-7">
        {displayedMatch ? (
          <section
            aria-live="polite"
            className="space-y-4 sm:space-y-5 rounded-[12px] border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5"
          >
            {/* Score Header */}
            <div className="flex flex-col gap-4 border-b border-[var(--border-color)] pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-4">
                <MatchScoreRing score={displayedMatch.overallMatchScore} />
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {readinessMeta ? (
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${readinessMeta.badgeClass}`}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: readinessMeta.dotColor }}
                          aria-hidden="true"
                        />
                        {readinessMeta.label}
                      </span>
                    ) : null}
                    {experienceFitMeta ? (
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${experienceFitMeta.badgeClass}`}
                      >
                        {experienceFitMeta.label}
                      </span>
                    ) : null}
                    <span className="rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                      {displayedMatch.analysisProvider === 'gemini'
                        ? 'AI + Heuristic Match'
                        : 'Deterministic Fit'}
                    </span>
                  </div>
                  <h3 className="m-0 text-lg font-bold text-[var(--text-primary)]">
                    {displayedMatch.jobTitle || 'Target Role'}
                    {displayedMatch.companyName ? ` — ${displayedMatch.companyName}` : ''}
                  </h3>
                  <p className="m-0 text-xs text-[var(--text-secondary)]">
                    Matched against {signals?.resumeTitle || 'your Career Profile'}
                  </p>
                </div>
              </div>
            </div>

            {/* 3-Factor Breakdown */}
            <div className="space-y-3 rounded-[10px] border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4">
              <p className="m-0 text-xs font-bold text-[var(--text-primary)]">
                Multi-Factor Match Breakdown
              </p>
              <BreakdownBar
                label="Skills Match"
                weightLabel="55%"
                value={displayedMatch.breakdown?.skillsMatch}
              />
              <BreakdownBar
                label="Experience Alignment"
                weightLabel="20%"
                value={displayedMatch.breakdown?.experienceMatch}
              />
              <BreakdownBar
                label="Project & Domain Fit"
                weightLabel="25%"
                value={displayedMatch.breakdown?.projectDomainMatch}
              />
            </div>

            {/* Why You Fit */}
            {displayedMatch.whyYouFit?.length ? (
              <div className="space-y-2">
                <p className="m-0 text-xs font-bold text-[var(--color-primary)]">
                  Why You Fit This Role
                </p>
                <ul className="m-0 space-y-1.5 pl-0 list-none">
                  {displayedMatch.whyYouFit.map((reason, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2 rounded-[8px] border border-[var(--color-soft-green)]/50 bg-[var(--bg-active-nav)] px-3 py-2 text-xs text-[var(--text-primary)]"
                    >
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]" aria-hidden="true" />
                      <span>{reason}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {/* Matched & Missing Skills Split */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2 rounded-[10px] border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5">
                <p className="m-0 text-xs font-bold text-[var(--text-primary)]">
                  Matched Skills ({matchedSkills.length})
                </p>
                {matchedSkills.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {matchedSkills.map((skill) => (
                      <span
                        key={skill}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-2 py-0.5 text-xs font-medium text-[var(--success)]"
                      >
                        <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>{skill}</span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="m-0 text-xs text-[var(--text-muted)]">
                    No overlapping keywords detected yet.
                  </p>
                )}
              </div>

              <div className="space-y-3 rounded-[10px] border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5">
                <div className="space-y-1.5">
                  <p className="m-0 text-xs font-bold text-[var(--danger)]">
                    Missing Must-Have ({mustHaveMissing.length})
                  </p>
                  {mustHaveMissing.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {mustHaveMissing.map((skill) => (
                        <span
                          key={skill}
                          className="rounded-md border border-[var(--danger)]/40 bg-[var(--bg-surface)] px-2 py-0.5 text-xs font-medium text-[var(--danger)]"
                        >
                          {skill}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="m-0 text-xs text-[var(--success)]">
                      All must-have requirements covered.
                    </p>
                  )}
                </div>

                <div className="space-y-1.5 border-t border-[var(--border-color)] pt-2.5">
                  <p className="m-0 text-xs font-bold text-[var(--text-secondary)]">
                    Nice-to-Have Gaps ({niceToHaveMissing.length})
                  </p>
                  {niceToHaveMissing.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {niceToHaveMissing.map((skill) => (
                        <span
                          key={skill}
                          className="rounded-md border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-0.5 text-xs font-medium text-[var(--text-secondary)]"
                        >
                          {skill}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="m-0 text-xs text-[var(--text-muted)]">
                      No additional nice-to-have gaps.
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Tailor Resume Checklist */}
            {displayedMatch.tailoringTips?.length ? (
              <div className="space-y-2">
                <p className="m-0 text-xs font-bold text-[var(--text-primary)]">
                  Tailor Resume Checklist
                </p>
                <ul className="m-0 space-y-1.5 pl-0 list-none">
                  {displayedMatch.tailoringTips.map((tip, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2 rounded-[8px] border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-secondary)]"
                    >
                      <CheckCircle2
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--color-primary)]"
                        aria-hidden="true"
                      />
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {/* Fresher vs Switcher Resume Style Calibration */}
            {styleFeedback ? (
              <div className="space-y-2 rounded-[10px] border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="m-0 text-xs font-bold text-[var(--text-primary)]">
                    {styleFeedback.trackLabel} Resume Calibration
                  </p>
                  <span className="rounded border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-secondary)]">
                    {styleFeedback.band} yrs band
                  </span>
                </div>
                {styleFeedback.summary ? (
                  <p className="m-0 text-xs text-[var(--text-secondary)]">
                    {styleFeedback.summary}
                  </p>
                ) : null}
                {styleFeedback.adjustments?.length ? (
                  <ul className="m-0 list-none space-y-1 pl-0">
                    {styleFeedback.adjustments.map((item, idx) => (
                      <li key={idx} className="text-[11px] text-[var(--text-secondary)]">
                        • {item}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}

            {/* Action CTAs */}
            <div className="flex flex-wrap items-center gap-2.5 border-t border-[var(--border-color)] pt-4">
              <Link
                to={prepPlanUrl}
                className="inline-flex h-10 items-center gap-1.5 rounded-[8px] bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)]"
              >
                <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Build Company Prep Plan</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>

              <Link
                to={resumeEditUrl}
                className="inline-flex h-10 items-center gap-1.5 rounded-[8px] border border-[var(--border-color)] bg-[var(--bg-elevated)] px-4 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--color-primary)]"
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Fix in Resume Studio</span>
              </Link>

              <Link
                to={coachPromptUrl}
                className="inline-flex h-10 items-center gap-1.5 rounded-[8px] border border-[var(--color-primary)] bg-[var(--bg-active-nav)] px-4 text-xs font-semibold text-[var(--color-primary)] hover:bg-[var(--bg-surface)]"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ask Career Coach about gaps</span>
              </Link>
            </div>
          </section>
        ) : (
          <section className="flex min-h-[220px] flex-col items-center justify-center rounded-[12px] border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-8 text-center">
            <ClipboardPaste className="mb-3 h-8 w-8 text-[var(--color-primary)]" aria-hidden="true" />
            <h3 className="m-0 text-base font-bold text-[var(--text-primary)]">
              See exactly how your resume stacks up
            </h3>
            <p className="mt-1.5 mb-0 max-w-md text-xs text-[var(--text-secondary)]">
              Paste any job description on the left to get an immediate Skills, Experience, and Project Domain breakdown with must-have vs. nice-to-have skill gaps and tailoring tips.
            </p>
          </section>
        )}
      </div>
    </div>
  );
}
