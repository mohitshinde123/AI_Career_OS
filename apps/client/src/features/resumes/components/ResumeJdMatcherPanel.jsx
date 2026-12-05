import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Sparkles } from 'lucide-react';
import { apiRequest } from '../../../lib/api.js';
import {
  buildCoachGapPrompt,
  clampPercent,
  getReadinessBadgeMeta,
  getScoreColorVar,
} from '../resume-analysis-helpers.js';

const SCORE_LABELS = [
  ['keywords', 'Keywords'],
  ['impact', 'Impact'],
  ['formatting', 'Formatting'],
  ['roleFit', 'Role fit'],
];

function ScoreBar({ label, score }) {
  return (
    <div className="tb-resume-score-row">
      <div>
        <span>{label}</span>
        <strong>{clampPercent(score)}/100</strong>
      </div>
      <div className="tb-resume-score-track">
        <i style={{ width: `${clampPercent(score)}%` }} />
      </div>
    </div>
  );
}

function evidenceLabel(value) {
  if (value === 'verified') return 'Already verified on your roadmap';
  if (value === 'not_verified') return 'Present on roadmap, not verified';
  return 'No matching roadmap evidence found';
}

export default function ResumeJdMatcherPanel({
  resumeId,
  getToken,
  beforeAiAction,
  onAcceptSuggestion,
  defaultTargetRoleTitle = '',
  disabled = false,
}) {
  const [jobDescription, setJobDescription] = useState('');
  const [targetRoleTitle, setTargetRoleTitle] = useState(defaultTargetRoleTitle || '');
  const [consent, setConsent] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [matcherInsight, setMatcherInsight] = useState(null);
  const [accepted, setAccepted] = useState([]);

  async function analyze(event) {
    event.preventDefault();
    setError('');
    setResult(null);
    setMatcherInsight(null);

    if (!consent) {
      setError('Consent is required before sending resume and job-description content for AI analysis.');
      return;
    }
    if (jobDescription.trim().length < 50) {
      setError('Paste a job description containing at least 50 characters.');
      return;
    }

    setWorking(true);
    try {
      const expectedRecordVersion = await beforeAiAction();
      const token = await getToken();
      if (!resumeId || resumeId === 'new') {
        throw new Error('Save your resume draft before running JD match analysis.');
      }

      const [atsSettlement, matcherSettlement] = await Promise.allSettled([
        apiRequest(`/resumes/${encodeURIComponent(resumeId)}/analyze-jd`, {
          token,
          method: 'POST',
          body: {
            expectedRecordVersion,
            jobDescription,
            targetRoleTitle,
            aiProcessingConsent: true,
          },
        }),
        apiRequest('/job-matcher/analyze-jd', {
          token,
          method: 'POST',
          body: {
            resumeId,
            jobTitle: targetRoleTitle || defaultTargetRoleTitle || '',
            targetRoleTitle: targetRoleTitle || defaultTargetRoleTitle || '',
            jobDescription,
          },
        }),
      ]);

      if (atsSettlement.status !== 'fulfilled') {
        throw atsSettlement.reason;
      }

      setResult(atsSettlement.value);
      if (matcherSettlement.status === 'fulfilled' && matcherSettlement.value?.match) {
        setMatcherInsight(matcherSettlement.value.match);
      }
      setAccepted([]);
    } catch (requestError) {
      setError(requestError.message || 'Job description analysis failed.');
    } finally {
      setWorking(false);
    }
  }

  async function acceptSuggestion(suggestion, index) {
    const key = `${suggestion.resumeSection}:${suggestion.keyword}:${(suggestion.sourceNodeIds || []).join(',')}:${index}`;
    setWorking(true);
    setError('');
    try {
      await onAcceptSuggestion(suggestion);
      setAccepted((current) => [...current, key]);
    } catch (requestError) {
      setError(requestError.message || 'The suggestion could not be added.');
    } finally {
      setWorking(false);
    }
  }

  const readinessMeta = matcherInsight
    ? getReadinessBadgeMeta(matcherInsight.readinessLevel)
    : null;
  const mustHaveMissing = matcherInsight?.missingSkills?.mustHave || [];
  const niceToHaveMissing = matcherInsight?.missingSkills?.niceToHave || [];
  const coachUrl = `/coach?prompt=${encodeURIComponent(
    buildCoachGapPrompt({
      jobTitle: matcherInsight?.jobTitle || targetRoleTitle || defaultTargetRoleTitle || 'this role',
      missingMustHave: mustHaveMissing.length
        ? mustHaveMissing
        : (result?.missingKeywords || []).map((k) => k.keyword),
      overallMatchScore: matcherInsight?.overallMatchScore ?? result?.atsScore,
    }),
  )}`;

  return (
    <section className="tb-resume-ai-card tb-resume-jd-panel">
      <div className="tb-resume-ai-heading">
        <div>
          <span className="eyebrow">AI JOB MATCH</span>
          <h2>JD Matcher &amp; ATS Score</h2>
          <p>
            Compare your current saved draft with a job description. Uses verified roadmap skills and multi-factor role fit scoring.
          </p>
        </div>
        <span className="tb-resume-ai-pill">AI + rules</span>
      </div>

      <form className="tb-resume-ai-form" onSubmit={analyze}>
        <label className="tb-resume-field">
          <span>Target role title (optional)</span>
          <input
            value={targetRoleTitle}
            onChange={(event) => setTargetRoleTitle(event.target.value)}
            maxLength={160}
            placeholder="Use this resume's target role by default"
            disabled={disabled || working}
          />
        </label>
        <label className="tb-resume-field">
          <span>Job description</span>
          <textarea
            value={jobDescription}
            onChange={(event) => setJobDescription(event.target.value)}
            rows={7}
            maxLength={30000}
            placeholder="Paste the target job description here…"
            disabled={disabled || working}
          />
        </label>
        <label className="tb-resume-consent">
          <input
            type="checkbox"
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
            disabled={disabled || working}
          />
          <span>
            I consent to processing my resume content and this job description with AI for this analysis.
          </span>
        </label>
        <button
          className="tb-resume-primary-button"
          type="submit"
          disabled={disabled || working || !consent || jobDescription.trim().length < 50}
        >
          {working ? 'Analyzing…' : 'Analyze match'}
        </button>
      </form>

      {error ? (
        <p className="tb-resume-ai-inline-error" role="alert">
          {error}
        </p>
      ) : null}

      {result ? (
        <div className="tb-resume-jd-results" aria-live="polite">
          <div className="tb-resume-ats-score">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span>Overall match score</span>
              {readinessMeta ? (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${readinessMeta.badgeClass}`}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: readinessMeta.dotColor }}
                    aria-hidden="true"
                  />
                  {readinessMeta.label}
                </span>
              ) : null}
            </div>
            <strong style={{ color: getScoreColorVar(result.atsScore) }}>
              {result.atsScore}
              <small>/100</small>
            </strong>
            <p>Keywords 35% · Impact 20% · Formatting 20% · Role fit 25%</p>
          </div>

          <div className="tb-resume-score-breakdown">
            {SCORE_LABELS.map(([key, label]) => (
              <ScoreBar key={key} label={label} score={result.categoryScores?.[key] ?? 0} />
            ))}
          </div>

          {matcherInsight ? (
            <div className="space-y-3 rounded-[11px] border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--text-primary)]">
                  Multi-Factor Fit Breakdown
                </span>
                <span className="font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
                  Skills {matcherInsight.breakdown?.skillsMatch ?? 0}% · Exp {matcherInsight.breakdown?.experienceMatch ?? 0}% · Domain {matcherInsight.breakdown?.projectDomainMatch ?? 0}%
                </span>
              </div>

              {matcherInsight.whyYouFit?.length ? (
                <div className="space-y-1">
                  <p className="m-0 text-[11px] font-semibold text-[var(--color-primary)]">
                    Why You Fit
                  </p>
                  <ul className="m-0 list-disc space-y-1 pl-4 text-xs text-[var(--text-secondary)]">
                    {matcherInsight.whyYouFit.map((reason, idx) => (
                      <li key={idx}>{reason}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {(mustHaveMissing.length > 0 || niceToHaveMissing.length > 0) ? (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="space-y-1">
                    <p className="m-0 text-[11px] font-semibold text-[var(--danger)]">
                      Missing Must-Have ({mustHaveMissing.length})
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {mustHaveMissing.length ? mustHaveMissing.map((item) => (
                        <span
                          key={item}
                          className="rounded border border-[var(--danger)]/35 bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--danger)]"
                        >
                          {item}
                        </span>
                      )) : (
                        <span className="text-[11px] text-[var(--success)]">None missing</span>
                      )}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <p className="m-0 text-[11px] font-semibold text-[var(--text-secondary)]">
                      Missing Nice-to-Have ({niceToHaveMissing.length})
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {niceToHaveMissing.length ? niceToHaveMissing.map((item) => (
                        <span
                          key={item}
                          className="rounded border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]"
                        >
                          {item}
                        </span>
                      )) : (
                        <span className="text-[11px] text-[var(--text-muted)]">None</span>
                      )}
                    </div>
                  </div>
                </div>
              ) : null}

              {matcherInsight.tailoringTips?.length ? (
                <div className="space-y-1 border-t border-[var(--border-color)] pt-2">
                  <p className="m-0 text-[11px] font-semibold text-[var(--text-primary)]">
                    Tailor Resume Checklist
                  </p>
                  <ul className="m-0 space-y-1 pl-0 list-none">
                    {matcherInsight.tailoringTips.map((tip, idx) => (
                      <li key={idx} className="flex items-start gap-1.5 text-xs text-[var(--text-secondary)]">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Link
                  to={coachUrl}
                  className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--color-primary)] bg-[var(--bg-active-nav)] px-3 py-1.5 text-xs font-semibold text-[var(--color-primary)] hover:bg-[var(--bg-surface)]"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Ask Career Coach about gaps</span>
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </Link>
              </div>
            </div>
          ) : null}

          {result.scoreExplanation?.length ? (
            <ul className="tb-resume-score-explanations">
              {result.scoreExplanation.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : null}

          <div className="tb-resume-ai-result-section">
            <h3>
              Matched keywords <span>{result.matchedKeywords?.length || 0}</span>
            </h3>
            {result.matchedKeywords?.length ? (
              <div className="tb-resume-keyword-chips">
                {result.matchedKeywords.map((item) => (
                  <span className="matched" key={`${item.keyword}-${item.category}`}>
                    {item.keyword}
                  </span>
                ))}
              </div>
            ) : (
              <p className="tb-resume-ai-empty">No direct keyword matches were found.</p>
            )}
          </div>

          <div className="tb-resume-ai-result-section">
            <h3>
              Missing keywords <span>{result.missingKeywords?.length || 0}</span>
            </h3>
            {result.missingKeywords?.length ? (
              <div className="tb-resume-missing-keyword-list">
                {result.missingKeywords.map((item) => (
                  <article key={`${item.keyword}-${item.category}`}>
                    <div>
                      <strong>{item.keyword}</strong>
                      <small>
                        {item.category === 'hard'
                          ? 'Hard skill / requirement'
                          : 'Soft skill / requirement'}
                      </small>
                      <p>{item.context}</p>
                      <span
                        className={`tb-resume-evidence-state ${item.roadmapEvidence || 'not_found'}`}
                      >
                        {evidenceLabel(item.roadmapEvidence)}
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p className="tb-resume-ai-empty">No missing keywords were identified.</p>
            )}
          </div>

          <div className="tb-resume-ai-result-section">
            <h3>
              Formatting red flags <span>{result.formattingRedFlags?.length || 0}</span>
            </h3>
            {result.formattingRedFlags?.length ? (
              <div className="tb-resume-red-flag-list">
                {result.formattingRedFlags.map((flag, index) => (
                  <article key={`${flag.code}-${index}`} className={`severity-${flag.severity}`}>
                    <strong>{flag.message}</strong>
                    <small>
                      {flag.severity.toUpperCase()} · {flag.section || flag.code}
                    </small>
                  </article>
                ))}
              </div>
            ) : (
              <p className="tb-resume-ai-empty">
                No formatting flags were returned by the deterministic checks.
              </p>
            )}
          </div>

          <div className="tb-resume-ai-result-section">
            <h3>
              One-click resume suggestions{' '}
              <span>{result.skillInsertionSuggestions?.length || 0}</span>
            </h3>
            {result.skillInsertionSuggestions?.length ? (
              <div className="tb-resume-suggestion-list">
                {result.skillInsertionSuggestions.map((suggestion, index) => {
                  const key = `${suggestion.resumeSection}:${suggestion.keyword}:${(suggestion.sourceNodeIds || []).join(',')}:${index}`;
                  const canImport =
                    suggestion.source === 'verified_roadmap'
                    && suggestion.sourceNodeIds?.length
                    && ['skills', 'projects'].includes(suggestion.resumeSection);
                  return (
                    <article key={key}>
                      <div>
                        <strong>{suggestion.keyword}</strong>
                        <small>
                          {suggestion.resumeSection} ·{' '}
                          {suggestion.source === 'verified_roadmap'
                            ? 'Verified roadmap evidence'
                            : 'Existing resume facts'}
                        </small>
                        <p>{suggestion.suggestedText}</p>
                      </div>
                      <button
                        type="button"
                        className="tb-resume-secondary-button"
                        disabled={working || accepted.includes(key) || !canImport}
                        onClick={() => acceptSuggestion(suggestion, index)}
                      >
                        {accepted.includes(key)
                          ? 'Added'
                          : canImport
                            ? 'Add to resume'
                            : 'Manual review required'}
                      </button>
                    </article>
                  );
                })}
              </div>
            ) : (
              <p className="tb-resume-ai-empty">
                No importable verified roadmap suggestions were returned.
              </p>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
