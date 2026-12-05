import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Keyboard,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import StatusBadge from '../../../components/ui/StatusBadge.jsx';
import VerificationLadder from '../../evidence/components/VerificationLadder.jsx';
import { formatShortDate, isSafeHttpsUrl } from '../../evidence/components/evidence-helpers.js';
import {
  ANTI_GAMING_FLAG_LABELS,
  computeDomainBreakdown,
  countPromptWords,
  formatAssessmentDomainLabel,
  formatCooldownRemaining,
  formatElapsedClock,
  getAssessmentScoreBand,
  getAttemptTypeLabel,
  tokenizeCodeLine,
} from '../assessment-helpers.js';

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

const CODE_TOKEN_CLASSES = Object.freeze({
  keyword: 'text-[var(--color-soft-green)] font-semibold',
  string: 'text-[#8AB45A]',
  comment: 'text-[#929D90] italic',
  number: 'text-[#E6B65B]',
  identifier: 'text-[#F2F0E9]',
  plain: 'text-[#D6DBD4]',
});

function HighlightedCodeBlock({ code }) {
  const lines = String(code || '').split('\n');
  return (
    <div className="overflow-hidden rounded-lg border border-[var(--border-color)] bg-[#151C17]">
      <div className="flex items-center justify-between border-b border-[#364438] bg-[#222D24] px-3.5 py-1.5 text-[11px] font-mono text-[#B5BDB3]">
        <span>Code Context</span>
        <span className="tabular-nums">{lines.length} {lines.length === 1 ? 'line' : 'lines'}</span>
      </div>
      <pre className="m-0 overflow-x-auto px-4 py-3 font-mono text-xs leading-relaxed">
        <code>
          {lines.map((line, lineIdx) => (
            <div key={lineIdx} className="flex gap-4">
              <span className="w-5 shrink-0 select-none text-right tabular-nums text-[#929D90]">
                {lineIdx + 1}
              </span>
              <span className="min-w-0 flex-1 whitespace-pre">
                {tokenizeCodeLine(line).map((tok, tokIdx) => (
                  <span key={tokIdx} className={CODE_TOKEN_CLASSES[tok.type] || 'text-[#F2F0E9]'}>
                    {tok.text}
                  </span>
                ))}
              </span>
            </div>
          ))}
        </code>
      </pre>
    </div>
  );
}

export default function AssessmentRunner({
  attempt,
  timedMode = false,
  submitting = false,
  submitError = '',
  onSubmit,
  onBack,
  onRetry,
  onRetryMissed,
  retrying = false,
}) {
  const [mcqAnswers, setMcqAnswers] = useState({});
  const [textAnswers, setTextAnswers] = useState({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [completionSeconds, setCompletionSeconds] = useState(null);
  const [exitModalOpen, setExitModalOpen] = useState(false);
  const [localError, setLocalError] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const servedItems = useMemo(() => attempt?.servedItems || [], [attempt?.servedItems]);
  const isProjectCheck = attempt?.attemptType === 'project_explanation';
  const isGraded = attempt?.status === 'graded';

  // Timed mode gives 90s per MCQ question or 240s per structured explanation prompt
  const timeBudgetSeconds = useMemo(() => {
    if (!timedMode) return null;
    const perItem = isProjectCheck ? 240 : 90;
    return Math.max(180, servedItems.length * perItem);
  }, [timedMode, isProjectCheck, servedItems.length]);

  useEffect(() => {
    setMcqAnswers({});
    setTextAnswers({});
    setCurrentIndex(0);
    setElapsedSeconds(0);
    setCompletionSeconds(null);
    setExitModalOpen(false);
    setLocalError('');
  }, [attempt?.id]);

  // Capture elapsed duration once graded
  useEffect(() => {
    if (isGraded && completionSeconds === null) {
      if (attempt?.startedAt && attempt?.submittedAt) {
        const startMs = new Date(attempt.startedAt).getTime();
        const endMs = new Date(attempt.submittedAt).getTime();
        if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs) {
          setCompletionSeconds(Math.max(1, Math.round((endMs - startMs) / 1000)));
          return;
        }
      }
      if (elapsedSeconds > 0) {
        setCompletionSeconds(elapsedSeconds);
      }
    }
  }, [isGraded, completionSeconds, attempt?.startedAt, attempt?.submittedAt, elapsedSeconds]);

  useEffect(() => {
    if (typeof window !== 'undefined' && attempt?.id) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, [attempt?.id, attempt?.status]);

  // Live elapsed timer during active Focus Mode exam
  useEffect(() => {
    if (isGraded || !attempt?.id) return undefined;
    const interval = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isGraded, attempt?.id]);

  // Cooldown countdown while viewing a failed graded attempt
  useEffect(() => {
    if (!attempt?.cooldownUntil || attempt.passed) return undefined;
    const targetMs = new Date(attempt.cooldownUntil).getTime();
    if (!Number.isFinite(targetMs) || targetMs <= Date.now()) return undefined;
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, [attempt?.cooldownUntil, attempt?.passed]);

  const isItemAnswered = useCallback(
    (item) => {
      if (!item) return false;
      if (item.itemKind === 'structured_text') {
        return String(textAnswers[item.itemId] || '').trim().length >= 10;
      }
      return Boolean(mcqAnswers[item.itemId]);
    },
    [mcqAnswers, textAnswers],
  );

  const answeredCount = useMemo(
    () => servedItems.filter((item) => isItemAnswered(item)).length,
    [servedItems, isItemAnswered],
  );

  const currentItem = servedItems[currentIndex] || servedItems[0] || null;
  const isLastStep = currentIndex >= Math.max(0, servedItems.length - 1);

  const buildSubmissionPayload = useCallback(() => {
    const missingIndices = [];
    const responses = servedItems.map((item, idx) => {
      if (item.itemKind === 'structured_text') {
        const answerText = String(textAnswers[item.itemId] || '').trim();
        if (answerText.length < 10) missingIndices.push(idx + 1);
        return { itemId: item.itemId, answerText };
      }
      const selectedOptionId = String(mcqAnswers[item.itemId] || '').trim();
      if (!selectedOptionId) missingIndices.push(idx + 1);
      return { itemId: item.itemId, selectedOptionId };
    });
    return { responses, missingIndices };
  }, [servedItems, textAnswers, mcqAnswers]);

  const submitFinalResponses = useCallback(() => {
    setLocalError('');
    const { responses, missingIndices } = buildSubmissionPayload();
    if (missingIndices.length > 0) {
      setLocalError(
        isProjectCheck
          ? `Complete all ${servedItems.length} explanation prompts before submitting (missing or too brief: Prompt ${missingIndices.join(', ')}).`
          : `Select an answer for every question before submitting (unanswered: Question ${missingIndices.join(', ')}).`,
      );
      setCurrentIndex(missingIndices[0] - 1);
      return;
    }
    setCompletionSeconds(elapsedSeconds);
    onSubmit?.(attempt.id, responses);
  }, [buildSubmissionPayload, isProjectCheck, servedItems.length, elapsedSeconds, onSubmit, attempt?.id]);

  // Keyboard shortcuts during active Focus Mode (A–D / 1–4 select option, Enter advances, Escape toggles exit prompt)
  useEffect(() => {
    if (isGraded || !currentItem) return undefined;

    function handleKeyDown(event) {
      if (exitModalOpen) {
        if (event.key === 'Escape') {
          event.preventDefault();
          setExitModalOpen(false);
        }
        return;
      }

      const targetTag = String(event.target?.tagName || '').toLowerCase();
      const isTextInput = targetTag === 'textarea' || targetTag === 'input';

      if (event.key === 'Escape') {
        event.preventDefault();
        setExitModalOpen(true);
        return;
      }

      if (isTextInput || currentItem.itemKind === 'structured_text') return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const options = currentItem.options || [];
      const upperKey = String(event.key || '').toUpperCase();
      const letterIdx = OPTION_LETTERS.indexOf(upperKey);
      const digitIdx = /^[1-6]$/.test(upperKey) ? Number(upperKey) - 1 : -1;
      const pickedIdx = letterIdx >= 0 ? letterIdx : digitIdx;

      if (pickedIdx >= 0 && pickedIdx < options.length) {
        event.preventDefault();
        const picked = options[pickedIdx];
        setMcqAnswers((prev) => ({ ...prev, [currentItem.itemId]: picked.optionId }));
        setLocalError('');
        return;
      }

      if (event.key === 'Enter' && mcqAnswers[currentItem.itemId]) {
        event.preventDefault();
        if (!isLastStep) {
          setCurrentIndex((prev) => Math.min(servedItems.length - 1, prev + 1));
        } else if (!submitting) {
          submitFinalResponses();
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isGraded,
    currentItem,
    exitModalOpen,
    mcqAnswers,
    isLastStep,
    servedItems.length,
    submitting,
    submitFinalResponses,
  ]);

  const cooldownText = useMemo(() => {
    if (!attempt?.cooldownUntil || attempt?.passed) return '';
    return formatCooldownRemaining(attempt.cooldownUntil, nowMs);
  }, [attempt?.cooldownUntil, attempt?.passed, nowMs]);

  const domainBreakdown = useMemo(
    () => (isGraded ? computeDomainBreakdown(servedItems, attempt?.rubricBreakdown, attempt?.targetTitle) : []),
    [isGraded, servedItems, attempt?.rubricBreakdown, attempt?.targetTitle],
  );

  const missedBreakdownRows = useMemo(
    () => (attempt?.rubricBreakdown || []).filter((row) => !row.passed),
    [attempt?.rubricBreakdown],
  );

  const servedItemById = useMemo(
    () => new Map(servedItems.map((it) => [String(it.itemId), it])),
    [servedItems],
  );

  if (!attempt) return null;

  const scoreBand = isGraded ? getAssessmentScoreBand(attempt.score) : null;
  const repoContext = attempt.repoContext || null;
  const remainingTimedSeconds = timeBudgetSeconds !== null ? Math.max(0, timeBudgetSeconds - elapsedSeconds) : null;
  const isTimeRunningLow = remainingTimedSeconds !== null && remainingTimedSeconds <= 60;

  function handleRequestExit() {
    if (isGraded || answeredCount === 0) {
      onBack?.();
      return;
    }
    setExitModalOpen(true);
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {/* Top Focus Mode / Results Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={handleRequestExit}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isGraded ? 'Back to Assessments' : 'Exit Exam'}</span>
        </button>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <span className="font-medium text-[var(--text-secondary)]">
            {getAttemptTypeLabel(attempt.attemptType)}
          </span>
          <span className="text-[var(--text-muted)]" aria-hidden="true">·</span>
          {isGraded ? (
            <StatusBadge
              status={scoreBand.badgeStatus}
              label={scoreBand.label}
              showDot
            />
          ) : (
            <span
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-xs font-semibold tabular-nums ${
                isTimeRunningLow
                  ? 'border-[var(--danger)]/35 bg-[var(--danger)]/10 text-[var(--danger)]'
                  : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
              }`}
              aria-live="off"
              title={timedMode ? 'Remaining time' : 'Elapsed time'}
            >
              <Clock className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
              <span>
                {timedMode
                  ? `${formatElapsedClock(remainingTimedSeconds)} left`
                  : formatElapsedClock(elapsedSeconds)}
              </span>
            </span>
          )}
        </div>
      </div>

      {/* Assessment Header Card */}
      <section className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge
                status={isProjectCheck ? 'active' : 'verified'}
                label={formatAssessmentDomainLabel(currentItem || attempt.targetSkillId, attempt.targetTitle)}
              />
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                {isProjectCheck ? 'Deterministic Ownership Rubric' : 'Focus Mode Diagnostic'}
              </span>
            </div>
            <h1 className="m-0 text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
              {attempt.targetTitle}
            </h1>
            <p className="mb-0 text-sm text-[var(--text-secondary)]">
              {isProjectCheck
                ? `Answer ${servedItems.length} structured prompts grounded in your verified repository. Scoring ${attempt.passThreshold}%+ upgrades this project to Tier 4.`
                : `Answer ${servedItems.length} practical engineering questions. Results automatically sync to your Skill Gaps and Readiness Score.`}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3.5 py-2.5">
            <div>
              <div className="text-[11px] font-medium text-[var(--text-secondary)]">Target</div>
              <div className="font-mono text-base font-bold tabular-nums text-[var(--text-primary)]">
                {attempt.passThreshold}%+
              </div>
            </div>
            <div className="h-7 w-px bg-[var(--border-color)]" aria-hidden="true" />
            <div>
              <div className="text-[11px] font-medium text-[var(--text-secondary)]">
                {isGraded ? 'Score' : 'Answered'}
              </div>
              <div
                className={`font-mono text-base font-bold tabular-nums ${
                  isGraded ? scoreBand.textClass : 'text-[var(--color-primary)]'
                }`}
              >
                {isGraded ? `${attempt.score}%` : `${answeredCount}/${servedItems.length}`}
              </div>
            </div>
          </div>
        </div>

        {/* Repository Context Strip for Project-Explanation Checks */}
        {isProjectCheck && repoContext ? (
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-4 py-3 text-xs">
            {isSafeHttpsUrl(repoContext.repoUrl) ? (
              <a
                href={repoContext.repoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono font-semibold text-[var(--text-primary)] hover:text-[var(--color-primary)]"
              >
                {repoContext.repoFullName || 'GitHub repository'} ↗
              </a>
            ) : (
              <span className="font-mono font-semibold text-[var(--text-primary)]">
                {repoContext.repoFullName}
              </span>
            )}
            {repoContext.detectedLanguages?.length > 0 ? (
              <span className="text-[var(--text-secondary)]">
                <strong className="font-medium text-[var(--text-primary)]">Languages:</strong>{' '}
                {repoContext.detectedLanguages.slice(0, 4).join(', ')}
              </span>
            ) : null}
            {repoContext.detectedDependencies?.length > 0 ? (
              <span className="text-[var(--text-secondary)]">
                <strong className="font-medium text-[var(--text-primary)]">Stack:</strong>{' '}
                {repoContext.detectedDependencies.slice(0, 5).join(', ')}
              </span>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* ============================================================
          GRADED RESULTS SCREEN
          ============================================================ */}
      {isGraded ? (
        <div className="space-y-5">
          {/* Semantic Result Band Banner */}
          <section
            className={`rounded-xl border p-4 sm:p-5 space-y-4 ${scoreBand.bannerClass}`}
            aria-label="Assessment result summary"
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={scoreBand.badgeStatus} label={scoreBand.label} showDot size="md" />
                  {completionSeconds !== null ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-[var(--text-primary)]">
                      <Clock className="h-3 w-3 text-[var(--text-muted)]" aria-hidden="true" />
                      <span>{formatElapsedClock(completionSeconds)}</span>
                    </span>
                  ) : null}
                </div>

                <h2 className="m-0 text-xl font-bold text-[var(--text-primary)]">
                  <span className={`font-mono tabular-nums ${scoreBand.textClass}`}>{attempt.score}%</span>
                  <span className="ml-2 text-sm font-medium text-[var(--text-secondary)]">
                    ({scoreBand.headline})
                  </span>
                </h2>

                <p className="mb-0 text-sm leading-relaxed text-[var(--text-secondary)]">
                  {attempt.verificationOutcome?.summary}
                </p>

                {attempt.submittedAt ? (
                  <p className="mb-0 text-xs text-[var(--text-secondary)]">
                    Graded deterministically on {formatShortDate(attempt.submittedAt)} · Threshold{' '}
                    <span className="font-mono tabular-nums">{attempt.passThreshold}%</span>
                  </p>
                ) : null}
              </div>

              {/* Single Primary CTA Discipline */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {attempt.passed ? (
                  <>
                    <Link
                      to="/evidence"
                      className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] whitespace-nowrap"
                    >
                      Evidence Ledger
                    </Link>
                    <Link
                      to={attempt.targetNodeId ? `/roadmap?node=${encodeURIComponent(attempt.targetNodeId)}` : '/roadmap'}
                      className="inline-flex min-h-[40px] items-center justify-center rounded-lg bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)] whitespace-nowrap"
                    >
                      View in Roadmap →
                    </Link>
                  </>
                ) : (
                  <>
                    {missedBreakdownRows.length > 0 && !isProjectCheck ? (
                      <button
                        type="button"
                        disabled={Boolean(cooldownText) || retrying}
                        onClick={() =>
                          onRetryMissed
                            ? onRetryMissed(attempt, missedBreakdownRows.map((r) => r.key))
                            : onRetry?.(attempt)
                        }
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 text-xs font-semibold tabular-nums text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {retrying
                            ? 'Preparing…'
                            : cooldownText
                              ? `Retry in ${cooldownText}`
                              : `Retry Missed (${missedBreakdownRows.length})`}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={Boolean(cooldownText) || retrying}
                        onClick={() => onRetry?.(attempt)}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 text-xs font-semibold tabular-nums text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {retrying
                            ? 'Preparing…'
                            : cooldownText
                              ? `Retry in ${cooldownText}`
                              : 'Retry Assessment'}
                        </span>
                      </button>
                    )}
                    <Link
                      to="/skill-gaps"
                      className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] whitespace-nowrap"
                    >
                      Open Skill Gaps
                    </Link>
                  </>
                )}
              </div>
            </div>

            {/* Score Progress Bar */}
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${scoreBand.barClass}`}
                style={{ width: `${Math.max(4, Math.min(100, Number(attempt.score) || 0))}%` }}
              />
            </div>

            {attempt.passed ? (
              <div className="rounded-lg border border-[var(--success)]/35 bg-[var(--bg-surface)] p-3.5">
                <VerificationLadder currentTier="externally_validated" compact />
              </div>
            ) : null}

            {attempt.antiGamingFlags?.length > 0 ? (
              <div className="rounded-lg border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-4 py-3 text-xs text-[var(--danger)]">
                <strong className="block font-semibold">Originality signals flagged</strong>
                <ul className="mt-1 mb-0 list-disc space-y-0.5 pl-4">
                  {attempt.antiGamingFlags.map((flag) => (
                    <li key={flag}>{ANTI_GAMING_FLAG_LABELS[flag] || flag}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>

          {/* Synced to Skill Gaps Impact Banner */}
          <section
            className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5"
            aria-label="Skill Gap sync confirmation"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] text-[var(--color-primary)]">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="m-0 text-sm font-bold text-[var(--text-primary)]">
                      Synced to Skill Gaps &amp; Readiness
                    </h3>
                    <StatusBadge
                      status={attempt.passed ? 'verified' : 'active'}
                      label={attempt.passed ? 'Tier 4 Recorded' : 'Blind Spots Logged'}
                    />
                  </div>
                  <p className="m-0 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {attempt.missedConcepts?.length > 0
                      ? `Detected ${attempt.missedConcepts.length} priority blind ${attempt.missedConcepts.length === 1 ? 'spot' : 'spots'} (${attempt.missedConcepts.slice(0, 3).map((m) => m.conceptLabel).join(', ')}) and updated your Skill Gap & Next Best Action priorities.`
                      : `Verified "${attempt.targetTitle}" at ${attempt.score}% and updated your Readiness Score, Role Tree, and Evidence Ledger.`}
                  </p>
                </div>
              </div>

              <Link
                to="/skill-gaps"
                className="inline-flex min-h-[36px] shrink-0 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--color-primary)] hover:bg-[var(--bg-elevated)] whitespace-nowrap"
              >
                View Skill Gaps →
              </Link>
            </div>
          </section>

          {/* Per-Domain Breakdown Grid */}
          {domainBreakdown.length > 0 ? (
            <section
              className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4"
              aria-labelledby="domain-breakdown-heading"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 id="domain-breakdown-heading" className="m-0 text-sm font-bold text-[var(--text-primary)]">
                    Per-Domain Breakdown
                  </h3>
                  <p className="mt-0.5 mb-0 text-xs text-[var(--text-secondary)]">
                    Accuracy grouped by evaluated engineering domain.
                  </p>
                </div>
                <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                  {domainBreakdown.length} {domainBreakdown.length === 1 ? 'domain' : 'domains'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {domainBreakdown.map((item) => (
                  <div
                    key={item.domain}
                    className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        {item.domain}
                      </span>
                      <StatusBadge status={item.badgeStatus} label={item.statusLabel} />
                    </div>
                    <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                      <span className="font-mono tabular-nums font-semibold text-[var(--text-primary)]">
                        {item.passedCount}/{item.totalCount} passed
                      </span>
                      <span className="font-mono tabular-nums">{item.accuracyPct}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
                      <div
                        className={`h-full rounded-full ${
                          item.accuracyPct >= 75
                            ? 'bg-[var(--success)]'
                            : item.accuracyPct >= 50
                              ? 'bg-[var(--warning)]'
                              : 'bg-[var(--danger)]'
                        }`}
                        style={{ width: `${Math.max(4, item.accuracyPct)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {/* Question-by-Question Review & Rubric Breakdown */}
          <section
            className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4"
            aria-labelledby="rubric-breakdown-heading"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 id="rubric-breakdown-heading" className="m-0 text-sm font-bold text-[var(--text-primary)]">
                Question &amp; Criterion Breakdown
              </h3>
              <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                {attempt.rubricBreakdown?.length || 0} evaluated
              </span>
            </div>

            <div className="space-y-3">
              {(attempt.rubricBreakdown || []).map((row, idx) => {
                const matchedItem = servedItemById.get(String(row.key));
                const domainLabel = formatAssessmentDomainLabel(matchedItem || row.label, attempt.targetTitle);
                const selectedOpt = matchedItem?.options?.find((o) => o.optionId === row.selectedOptionId);
                const correctOpt = matchedItem?.options?.find((o) => o.optionId === row.correctOptionId);
                const practiceHref = attempt.targetNodeId
                  ? `/roadmap?node=${encodeURIComponent(attempt.targetNodeId)}`
                  : `/skill-gaps?focus=${encodeURIComponent(row.label || domainLabel)}`;

                return (
                  <article
                    key={`${row.key}-${idx}`}
                    className={`rounded-lg border p-4 space-y-2.5 ${
                      row.passed
                        ? 'border-[var(--border-color)] bg-[var(--bg-surface)]'
                        : 'border-[var(--danger)]/35 bg-[var(--danger)]/10'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {row.passed ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--success)]" aria-hidden="true" />
                        ) : (
                          <XCircle className="h-4 w-4 shrink-0 text-[var(--danger)]" aria-hidden="true" />
                        )}
                        <span className="text-sm font-semibold text-[var(--text-primary)]">
                          {row.label}
                        </span>
                        <StatusBadge status={row.passed ? 'verified' : 'needs_proof'} label={domainLabel} />
                      </div>
                      <span className="font-mono text-xs font-semibold tabular-nums text-[var(--text-secondary)]">
                        {row.earnedPoints}/{row.maxPoints} pts
                      </span>
                    </div>

                    {matchedItem?.prompt ? (
                      <p className="m-0 text-xs font-medium text-[var(--text-secondary)]">
                        {matchedItem.prompt}
                      </p>
                    ) : null}

                    {/* Highlight wrong vs expected answer on failed MCQ cards */}
                    {!row.passed && (selectedOpt || correctOpt) ? (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {selectedOpt ? (
                          <div className="rounded-lg border border-[var(--danger)]/35 bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--danger)]">
                            <span className="block text-[10px] font-semibold uppercase tracking-wide text-[var(--danger)]">
                              Your Answer
                            </span>
                            <span className="mt-0.5 block font-medium text-[var(--text-primary)]">{selectedOpt.text}</span>
                          </div>
                        ) : null}
                        {correctOpt ? (
                          <div className="rounded-lg border border-[var(--success)]/35 bg-[var(--success)]/10 px-3 py-2 text-xs text-[var(--success)]">
                            <span className="block text-[10px] font-semibold uppercase tracking-wide text-[var(--success)]">
                              Expected Answer
                            </span>
                            <span className="mt-0.5 block font-medium text-[var(--text-primary)]">{correctOpt.text}</span>
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    <p className="m-0 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {row.feedback}
                    </p>

                    {!row.passed ? (
                      <div className="pt-1">
                        <Link
                          to={practiceHref}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)]"
                        >
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          <span>Practice this skill →</span>
                        </Link>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          </section>
        </div>
      ) : (
        /* ============================================================
           ACTIVE FOCUS MODE EXAM (STEP-BY-STEP)
           ============================================================ */
        <div className="space-y-5">
          {/* Clickable Progress Stepper Bar */}
          <nav
            aria-label="Assessment question progress"
            className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 space-y-3"
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[var(--text-primary)]">
                {isProjectCheck ? 'Prompt' : 'Question'}{' '}
                <span className="font-mono tabular-nums">
                  {currentIndex + 1} of {servedItems.length}
                </span>
              </span>
              <span className="font-mono tabular-nums text-[var(--text-secondary)]">
                {answeredCount}/{servedItems.length} answered
              </span>
            </div>

            <div
              className="grid gap-1.5"
              style={{ gridTemplateColumns: `repeat(${Math.max(1, servedItems.length)}, minmax(0, 1fr))` }}
            >
              {servedItems.map((item, idx) => {
                const answered = isItemAnswered(item);
                const isCurrent = idx === currentIndex;
                return (
                  <button
                    key={item.itemId}
                    type="button"
                    onClick={() => {
                      setCurrentIndex(idx);
                      setLocalError('');
                    }}
                    aria-label={`Jump to question ${idx + 1}${answered ? ' (answered)' : ''}`}
                    aria-current={isCurrent ? 'step' : undefined}
                    className="group flex flex-col items-center gap-1 rounded-md py-1 focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                  >
                    <span
                      className={`h-2 w-full rounded-full transition-colors ${
                        isCurrent
                          ? 'bg-[var(--color-primary)]'
                          : answered
                            ? 'bg-[var(--success)]'
                            : 'bg-[var(--bg-elevated)] group-hover:bg-[var(--border-color)]'
                      }`}
                    />
                    <span
                      className={`font-mono text-[10px] tabular-nums ${
                        isCurrent
                          ? 'font-bold text-[var(--color-primary)]'
                          : answered
                            ? 'font-medium text-[var(--success)]'
                            : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {idx + 1}
                    </span>
                  </button>
                );
              })}
            </div>
          </nav>

          {/* Active Question Card */}
          {currentItem ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!isLastStep) {
                  setCurrentIndex((prev) => Math.min(servedItems.length - 1, prev + 1));
                } else {
                  submitFinalResponses();
                }
              }}
              className="space-y-5"
            >
              <fieldset className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge
                      status="active"
                      label={formatAssessmentDomainLabel(currentItem, attempt.targetTitle)}
                    />
                    <legend className="text-xs font-medium text-[var(--text-secondary)]">
                      {currentItem.conceptLabel}
                    </legend>
                  </div>

                  {currentItem.itemKind === 'structured_text' ? (
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        countPromptWords(textAnswers[currentItem.itemId] || '') >= (currentItem.minWords || 25)
                          ? 'font-semibold text-[var(--success)]'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {countPromptWords(textAnswers[currentItem.itemId] || '')} words (target {currentItem.minWords || 25}+)
                    </span>
                  ) : null}
                </div>

                <p className="m-0 text-base font-semibold leading-relaxed text-[var(--text-primary)]">
                  {currentItem.prompt}
                </p>

                {currentItem.codeSnippet ? (
                  <HighlightedCodeBlock code={currentItem.codeSnippet} />
                ) : null}

                {currentItem.itemKind === 'structured_text' ? (
                  <div className="space-y-2">
                    {currentItem.guidance ? (
                      <p className="m-0 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {currentItem.guidance}
                      </p>
                    ) : null}
                    <textarea
                      id={`prompt-${currentItem.itemId}`}
                      aria-label={`Response for prompt ${currentIndex + 1}: ${currentItem.conceptLabel}`}
                      rows={6}
                      maxLength={2500}
                      value={textAnswers[currentItem.itemId] || ''}
                      onChange={(event) => {
                        const nextValue = event.target.value;
                        setTextAnswers((prev) => ({ ...prev, [currentItem.itemId]: nextValue }));
                        if (localError) setLocalError('');
                      }}
                      placeholder="Explain in your own words how your code handles this architecture, trade-off, or failure path…"
                      className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] p-3.5 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                    />
                  </div>
                ) : (
                  <div
                    className="space-y-2.5"
                    role="radiogroup"
                    aria-label={`Options for question ${currentIndex + 1}`}
                  >
                    {(currentItem.options || []).map((option, optIdx) => {
                      const isSelected = mcqAnswers[currentItem.itemId] === option.optionId;
                      const letter = OPTION_LETTERS[optIdx] || String(optIdx + 1);
                      return (
                        <label
                          key={option.optionId}
                          className={`flex min-h-[48px] cursor-pointer items-start gap-3 rounded-lg border px-4 py-3 text-sm transition-colors ${
                            isSelected
                              ? 'border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] text-[var(--text-primary)] ring-1 ring-[var(--focus-ring)]'
                              : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <input
                            type="radio"
                            name={`mcq-${currentItem.itemId}`}
                            value={option.optionId}
                            checked={isSelected}
                            onChange={() => {
                              setMcqAnswers((prev) => ({ ...prev, [currentItem.itemId]: option.optionId }));
                              if (localError) setLocalError('');
                            }}
                            className="sr-only"
                          />
                          <span
                            className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-semibold ${
                              isSelected
                                ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--color-primary-fg)]'
                                : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {letter}
                          </span>
                          <span className="leading-relaxed">{option.text}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </fieldset>

              {(localError || submitError) ? (
                <div
                  className="rounded-lg border border-[var(--danger)]/35 bg-[var(--danger)]/10 px-4 py-3 text-xs font-medium text-[var(--danger)]"
                  role="alert"
                >
                  {localError || submitError}
                </div>
              ) : null}

              {/* Focus Mode Stepper Footer */}
              <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={currentIndex === 0}
                    onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Previous</span>
                  </button>

                  {!isProjectCheck ? (
                    <span className="hidden items-center gap-1.5 text-[11px] text-[var(--text-secondary)] sm:inline-flex">
                      <Keyboard className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                      <span>A–D / 1–4 select · Enter next</span>
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center gap-2">
                  {!isLastStep ? (
                    <button
                      type="submit"
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] whitespace-nowrap"
                    >
                      <span>Next Question</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex min-h-[40px] items-center justify-center rounded-lg bg-[var(--color-primary)] px-5 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                    >
                      {submitting ? 'Grading deterministically…' : 'Submit Assessment'}
                    </button>
                  )}
                </div>
              </div>
            </form>
          ) : null}
        </div>
      )}

      {/* Exit Confirmation Dialog */}
      {exitModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#151C17]/55 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="exit-exam-title"
        >
          <div className="w-full max-w-md rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 space-y-4 shadow-lg">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--warning)]/35 bg-[var(--warning)]/10 text-[var(--warning)]">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="space-y-1">
                <h2 id="exit-exam-title" className="m-0 text-base font-bold text-[var(--text-primary)]">
                  Exit active assessment?
                </h2>
                <p className="m-0 text-xs leading-relaxed text-[var(--text-secondary)]">
                  You have selected answers for{' '}
                  <span className="font-mono font-semibold tabular-nums">
                    {answeredCount} of {servedItems.length}
                  </span>{' '}
                  questions. Unsubmitted selections in this view will be cleared if you leave now, though you can resume this attempt later.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setExitModalOpen(false)}
                className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setExitModalOpen(false);
                  onBack?.();
                }}
                className="inline-flex min-h-[38px] items-center justify-center rounded-lg bg-[var(--danger)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] hover:opacity-90"
              >
                Leave Exam
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
