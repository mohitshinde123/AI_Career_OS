import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@clerk/react';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Flag,
  Mic,
  MicOff,
  Quote,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import ResponsiveDrawer from '../../components/ResponsiveDrawer.jsx';
import { InterviewsSkeleton } from '../../components/Skeletons.jsx';
import { InlineError } from '../../components/Feedback.jsx';
import StatusBadge from '../../components/ui/StatusBadge.jsx';
import { dispatchWorkspaceFocusMode } from '../../layouts/navigation-config.js';
import { apiRequest } from '../../lib/api.js';
import { useCareerState } from '../../lib/career-state.jsx';
import {
  AnimatePresence,
  PANEL_FADE_UP,
  STEP_TRANSITION,
  m,
} from '../../lib/motion.js';
import {
  STAR_ELEMENTS,
  buildModelL4Rewrite,
  detectStarCoverage,
  evaluateSessionGuardrail,
  getHiringBarVerdict,
  getWordCountFeedback,
} from '../../utils/interviewEvaluator.js';
import {
  computeSessionProgressRatio,
  countAnswerWords,
  formatDurationClock,
  getDifficultyLabel,
  getInterviewStyleLabel,
  getSessionTypeLabel,
  getTurnPhaseLabel,
} from './interview-helpers.js';

function getBrowserSpeechRecognition() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

const STAR_TEMPLATES = Object.freeze({
  situation: 'Situation: In our production service, ',
  task: 'Task: My goal was to ',
  action: 'Action: Instead of taking a shortcut, I implemented ',
  result: 'Result: This measurably reduced ',
});

export default function InterviewSessionPage() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const { getToken } = useAuth();
  const { refreshCareerState } = useCareerState();

  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [guardrailError, setGuardrailError] = useState('');

  const [answerText, setAnswerText] = useState('');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [endModalMode, setEndModalMode] = useState(''); // '' | 'complete' | 'abandon'
  const [rubricOpen, setRubricOpen] = useState(false);
  const [expandedTurnIds, setExpandedTurnIds] = useState({});
  const [isListening, setIsListening] = useState(false);

  const recognitionRef = useRef(null);
  const textareaRef = useRef(null);
  const speechSupported = useMemo(() => Boolean(getBrowserSpeechRecognition()), []);

  const interviewStyle = useMemo(() => {
    try {
      return window.sessionStorage.getItem(`tb_interview_style_${sessionId}`) || 'coaching';
    } catch {
      return 'coaching';
    }
  }, [sessionId]);

  const loadSession = useCallback(async () => {
    if (!sessionId) return;
    setLoading(true);
    setError('');
    try {
      const token = await getToken();
      const data = await apiRequest(`/interviews/sessions/${encodeURIComponent(sessionId)}`, { token });
      setDetail(data);
    } catch (err) {
      setError(err?.message || 'Could not load interview session.');
    } finally {
      setLoading(false);
    }
  }, [getToken, sessionId]);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  const session = detail?.session || null;
  const turns = useMemo(() => detail?.turns || [], [detail]);
  const evaluation = detail?.evaluation || null;
  const rubricCriteria = detail?.rubricCriteria || [];

  useEffect(() => {
    dispatchWorkspaceFocusMode(session?.status === 'in_progress' ? 'interview' : null);
    return () => dispatchWorkspaceFocusMode(null);
  }, [session?.status]);

  // Stop Web Speech recognition cleanly on unmount
  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // Ignore stop errors
        }
      }
    };
  }, []);

  const activeTurn = useMemo(() => {
    if (!session || session.status !== 'in_progress') return null;
    return (
      turns.find((t) => t.turnIndex === session.currentTurnIndex)
      || turns.find((t) => t.status === 'pending')
      || null
    );
  }, [session, turns]);

  const answeredTurns = useMemo(
    () => turns.filter((t) => t.status === 'answered'),
    [turns],
  );

  // Guardrailed evaluation report (guarantees anti-inflation honesty on all sessions)
  const guardedReport = useMemo(() => {
    if (session?.status !== 'completed' || !evaluation) return null;
    // Backend already applies proportional completion scaling on new runs; detect whether already scaled
    const isAlreadyScaled = Boolean(
      evaluation.summary && /of \d+ questions answered/i.test(evaluation.summary),
    );
    return evaluateSessionGuardrail(turns, session.totalTurns, {
      ...evaluation,
      completionScaled: isAlreadyScaled,
    });
  }, [session?.status, session?.totalTurns, turns, evaluation]);

  // Per-turn elapsed clock while active
  useEffect(() => {
    if (!activeTurn || session?.status !== 'in_progress') return undefined;
    setElapsedSeconds(0);
    const interval = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [activeTurn?.id, session?.status]);

  function toggleVoiceDictation() {
    const SpeechRec = getBrowserSpeechRecognition();
    if (!SpeechRec) {
      toast.info('Voice dictation requires a browser with Web Speech API support (Chrome or Edge).');
      return;
    }

    if (isListening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      setIsListening(false);
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.lang = 'en-US';

      recognition.onresult = (event) => {
        let spokenChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          if (event.results[i].isFinal) {
            spokenChunk += `${event.results[i][0].transcript} `;
          }
        }
        if (spokenChunk.trim()) {
          setAnswerText((prev) => {
            const sep = prev.trim() ? ' ' : '';
            return `${prev}${sep}${spokenChunk.trim()}`;
          });
        }
      };

      recognition.onerror = () => {
        setIsListening(false);
      };
      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
      setIsListening(true);
    } catch {
      setIsListening(false);
      toast.error('Unable to start microphone dictation in this browser context.');
    }
  }

  function handleInsertStarPrompt(key) {
    const starter = STAR_TEMPLATES[key];
    if (!starter) return;
    setAnswerText((prev) => {
      if (!prev.trim()) return starter;
      return `${prev.trimEnd()}\n${starter}`;
    });
    textareaRef.current?.focus();
  }

  async function handleSubmitTurn(event) {
    event?.preventDefault?.();
    if (!activeTurn || submitting) return;
    const trimmed = answerText.trim();
    if (!trimmed) return;

    if (isListening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      setIsListening(false);
    }

    setSubmitting(true);
    setGuardrailError('');
    setError('');

    try {
      const token = await getToken();
      const result = await apiRequest(`/interviews/sessions/${encodeURIComponent(sessionId)}/turns`, {
        token,
        method: 'POST',
        body: {
          turnIndex: activeTurn.turnIndex,
          answerText: trimmed,
          elapsedSeconds,
        },
      });

      setDetail(result);
      setAnswerText('');
      setElapsedSeconds(0);

      if (result.autoCompleted) {
        toast.success('Interview completed and evaluated against your 4-criterion rubric.');
        refreshCareerState?.();
      } else {
        toast.success(`Question ${activeTurn.turnIndex + 1} recorded. Moving to next prompt.`);
      }
    } catch (err) {
      if (err?.code === 'LIVE_ASSESSMENT_BLOCKED') {
        setGuardrailError(err.message);
        toast.error('Live interview or online assessment answer requests are blocked.');
      } else {
        const msg = err?.message || 'Could not submit answer.';
        setError(msg);
        toast.error(msg);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCompleteEarly() {
    if (completing) return;
    setCompleting(true);
    setError('');
    try {
      const token = await getToken();
      const result = await apiRequest(`/interviews/sessions/${encodeURIComponent(sessionId)}/complete`, {
        token,
        method: 'POST',
        body: { confirmEarlyCompletion: true },
      });
      setDetail(result);
      setEndModalMode('');
      toast.success('Interview evaluated against the 4-criterion rubric.');
      refreshCareerState?.();
    } catch (err) {
      toast.error(err?.message || 'Could not evaluate session.');
    } finally {
      setCompleting(false);
    }
  }

  async function handleAbandon() {
    if (completing) return;
    setCompleting(true);
    try {
      const token = await getToken();
      await apiRequest(`/interviews/sessions/${encodeURIComponent(sessionId)}/abandon`, {
        token,
        method: 'POST',
      });
      toast.success('Interview session closed without scoring.');
      navigate('/interviews');
    } catch (err) {
      toast.error(err?.message || 'Could not abandon session.');
    } finally {
      setCompleting(false);
    }
  }

  function toggleTurnExpanded(turnId) {
    setExpandedTurnIds((prev) => ({ ...prev, [turnId]: !prev[turnId] }));
  }

  if (loading) {
    return <InterviewsSkeleton />;
  }

  if (error && !session) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <Link to="/interviews" className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--color-primary)]">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Interview Studio
        </Link>
        <InlineError message={error} onRetry={loadSession} />
      </div>
    );
  }

  if (!session) return null;

  const progressRatio = computeSessionProgressRatio(answeredTurns.length, session.totalTurns);
  const wordCount = countAnswerWords(answerText);
  const wordFeedback = getWordCountFeedback(wordCount);
  const starCoverage = detectStarCoverage(answerText);
  const currentQuestionNum = Math.min(session.currentTurnIndex + 1, session.totalTurns);
  const isFinalQuestion = activeTurn ? activeTurn.turnIndex + 1 >= session.totalTurns : false;
  const displayCriteria = guardedReport?.criteria?.length ? guardedReport.criteria : (evaluation?.criteria || []);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* Top Studio Header & Progress Bar */}
      <header className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <Link
              to="/interviews"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Interview Studio</span>
            </Link>

            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status="active" label={getSessionTypeLabel(session.sessionType)} />
              <StatusBadge status="upcoming" label={getDifficultyLabel(session.difficulty)} />
              <StatusBadge status="upcoming" label={getInterviewStyleLabel(interviewStyle)} />
            </div>

            <h1 className="m-0 font-display text-xl font-bold tracking-tight text-[var(--text-primary)]">
              {session.title}
            </h1>
            {session.groundedContext?.projectTitle ? (
              <p className="m-0 text-xs text-[var(--text-secondary)]">
                Grounded in verified project:{' '}
                <strong className="font-semibold text-[var(--text-primary)]">
                  {session.groundedContext.projectTitle}
                </strong>
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {session.status === 'in_progress' ? (
              <span className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-3 font-mono text-xs font-semibold tabular-nums text-[var(--text-primary)]">
                <Clock className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                {formatDurationClock(elapsedSeconds)}
              </span>
            ) : null}
            <button
              type="button"
              onClick={() => setRubricOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Rubric</span>
            </button>
          </div>
        </div>

        {/* Phase Status & GPU Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
            <span className="font-medium text-[var(--text-secondary)]">
              {session.status === 'completed'
                ? `Completed · ${answeredTurns.length} of ${session.totalTurns} Questions Answered`
                : session.status === 'abandoned'
                  ? 'Session closed without scoring'
                  : `Question ${currentQuestionNum} of ${session.totalTurns} · ${getTurnPhaseLabel(activeTurn?.turnKind)}`}
            </span>
            <span className="font-mono tabular-nums font-semibold text-[var(--text-primary)]">
              {answeredTurns.length} of {session.totalTurns} answered
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
            <m.div
              className="h-full origin-left rounded-full bg-[var(--color-primary)]"
              initial={false}
              animate={{ scaleX: progressRatio }}
              transition={STEP_TRANSITION}
            />
          </div>
        </div>
      </header>

      {error ? <InlineError message={error} onRetry={loadSession} /> : null}

      {/* ============================================================
          EVALUATION REPORT (HONEST GUARDRAILED VERDICT)
          ============================================================ */}
      {session.status === 'completed' && guardedReport ? (
        <m.section
          variants={PANEL_FADE_UP}
          initial="initial"
          animate="animate"
          className="space-y-5"
        >
          {/* Top Hiring Bar Verdict Card */}
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${guardedReport.verdictMeta.badgeClass}`}
                  >
                    <span>Hiring Bar Verdict: {guardedReport.verdict}</span>
                  </span>
                  <span className="inline-flex items-center rounded-full border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-[var(--text-primary)]">
                    {guardedReport.answeredCount} of {guardedReport.totalQuestions} Questions Answered
                  </span>
                  <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                    Avg {guardedReport.avgWords} words/answer
                  </span>
                </div>

                <h2 className="m-0 text-lg font-bold text-[var(--text-primary)]">
                  {guardedReport.isInsufficient
                    ? 'Insufficient Evidence to Evaluate Role Readiness'
                    : guardedReport.passed
                      ? 'Interview Rubric Passed — Evidence Verified'
                      : 'Formative Evaluation Complete'}
                </h2>
                <p className="m-0 text-sm leading-relaxed text-[var(--text-secondary)]">
                  {guardedReport.summary}
                </p>
              </div>

              <div className="flex flex-col items-start sm:items-end shrink-0 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-4 py-3">
                <span className="text-[11px] font-medium text-[var(--text-secondary)]">Overall Rubric Score</span>
                <span className={`font-mono text-4xl font-bold tabular-nums ${guardedReport.verdictMeta.textClass}`}>
                  {guardedReport.overallScore}
                  <span className="text-base font-normal text-[var(--text-muted)]">/100</span>
                </span>
                <span className="mt-0.5 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                  Pass bar: {evaluation.passThreshold}/100
                </span>
              </div>
            </div>

            {/* Insufficient Evidence Honest STAR Guidance Alert */}
            {guardedReport.isInsufficient ? (
              <div className="rounded-xl border border-[var(--danger)]/35 bg-[var(--danger)]/10 p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[var(--danger)]">
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Minimum Evidence Guardrail Triggered — Actionable STAR Guidance</span>
                </div>
                <ul className="m-0 list-disc space-y-1 pl-5 text-xs leading-relaxed text-[var(--text-primary)]">
                  {guardedReport.guidance.map((tip, idx) => (
                    <li key={idx}>{tip}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {/* Career OS Loop Propagation Strip */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
                <div className="text-xs text-[var(--text-primary)]">
                  <p className="m-0 font-semibold">Career OS Ledger Synced</p>
                  <p className="mt-0.5 mb-0 text-[var(--text-secondary)]">
                    {guardedReport.passed
                      ? 'Logged as Tier 4 Externally Validated interview proof.'
                      : 'Logged as formative practice attempt (zero inflation applied to readiness score).'}
                    {evaluation.advancedNodeIds?.length
                      ? ` Verified roadmap nodes: ${evaluation.advancedNodeIds.join(', ')}.`
                      : ''}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to="/interviews"
                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-[var(--color-primary)] px-3 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)]"
                >
                  <span>Start Fresh Drill</span>
                </Link>
                <Link
                  to="/evidence"
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
                >
                  <span>View Evidence</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>

          {/* 4-Criterion Breakdown with /100 Denominators & Semantic Progress Bars */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {displayCriteria.map((crit) => {
              const critVerdict = getHiringBarVerdict(crit.score, guardedReport.isInsufficient);
              return (
                <article
                  key={crit.key}
                  className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="m-0 text-sm font-bold text-[var(--text-primary)]">
                        {crit.label}
                      </h3>
                      <p className="mt-0.5 mb-0 font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                        Weight {crit.weight}% · Earned {crit.earnedPoints}/{crit.weight} pts
                      </p>
                    </div>
                    <span className={`font-mono text-lg font-bold tabular-nums ${critVerdict.textClass}`}>
                      {crit.score}
                      <span className="text-xs font-normal text-[var(--text-muted)]">/100</span>
                    </span>
                  </div>

                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${critVerdict.barClass}`}
                      style={{ width: `${Math.max(2, Math.min(100, Number(crit.score) || 0))}%` }}
                    />
                  </div>

                  <p className="m-0 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {crit.feedback}
                  </p>

                  {crit.verbatimQuote ? (
                    <blockquote className="m-0 rounded-lg border-l-2 border-[var(--color-soft-green)] bg-[var(--bg-elevated)] px-3 py-2.5">
                      <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                        <Quote className="h-3 w-3" aria-hidden="true" />
                        <span>{crit.quoteVerified ? 'Verified Verbatim Quote' : 'Candidate Excerpt'}</span>
                      </div>
                      <p className="m-0 text-xs italic leading-relaxed text-[var(--text-secondary)]">
                        &ldquo;{crit.verbatimQuote}&rdquo;
                      </p>
                    </blockquote>
                  ) : null}
                </article>
              );
            })}
          </div>

          {/* Strengths (Honest Empty State) & Next Concepts to Sharpen */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-2.5">
              <h3 className="m-0 flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                <CheckCircle2 className="h-4 w-4 text-[var(--success)]" aria-hidden="true" />
                <span>Demonstrated Strengths</span>
              </h3>
              {guardedReport.strengths.length > 0 ? (
                <ul className="m-0 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {guardedReport.strengths.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              ) : (
                <div className="rounded-lg border border-dashed border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                  <strong className="block font-semibold text-[var(--text-primary)]">
                    No rubric strengths demonstrated yet.
                  </strong>
                  Provide 80–150 word STAR responses detailing the concrete problem, architecture trade-offs, and measurable impact to earn verified strength signals.
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-2.5">
              <h3 className="m-0 flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                <Sparkles className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
                <span>Next Concepts to Sharpen</span>
              </h3>
              {evaluation.missedConcepts?.length ? (
                <ul className="m-0 space-y-2 p-0 list-none">
                  {evaluation.missedConcepts.map((mc, idx) => (
                    <li
                      key={idx}
                      className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-2.5 text-xs"
                    >
                      <p className="m-0 font-semibold text-[var(--text-primary)]">{mc.concept}</p>
                      <p className="mt-0.5 mb-0 text-[11px] text-[var(--text-secondary)]">{mc.whyItMatters}</p>
                      {mc.recommendedNodeTitle ? (
                        <Link
                          to="/roadmap"
                          className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)]"
                        >
                          <span>Review node: {mc.recommendedNodeTitle} →</span>
                        </Link>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="m-0 text-xs text-[var(--text-secondary)]">
                  No major rubric gaps flagged across answered turns.
                </p>
              )}
            </div>
          </div>

          {/* Collapsible Per-Question Transcript & Strong L4 Model Rewrite Cards */}
          <section className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="m-0 text-sm font-bold text-[var(--text-primary)]">
                  Transcript &amp; Strong L4 Model Rewrites
                </h3>
                <p className="mt-0.5 mb-0 text-xs text-[var(--text-secondary)]">
                  Expand any question to compare your recorded answer against an L4 hiring-bar rewrite.
                </p>
              </div>
              <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                {answeredTurns.length} of {session.totalTurns} answered
              </span>
            </div>

            <div className="space-y-3">
              {turns.map((turn) => {
                const isExpanded = Boolean(expandedTurnIds[turn.id]);
                const isAnswered = turn.status === 'answered';
                const turnWords = countAnswerWords(turn.candidateAnswer);
                const turnScore = turn.turnFeedback?.score ?? 0;
                const turnVerdict = getHiringBarVerdict(turnScore, turnWords < 15);
                const modelRewrite = buildModelL4Rewrite(
                  turn,
                  session.groundedContext?.roleTitle || session.roleTitle || 'Software Engineer',
                );

                return (
                  <article
                    key={turn.id}
                    className="overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)]"
                  >
                    <button
                      type="button"
                      onClick={() => toggleTurnExpanded(turn.id)}
                      aria-expanded={isExpanded}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[var(--bg-surface)]"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold tabular-nums text-[var(--text-primary)]">
                            Q{turn.turnIndex + 1}
                          </span>
                          <span className="text-xs font-semibold text-[var(--text-primary)]">
                            {turn.targetConcept || getTurnPhaseLabel(turn.turnKind)}
                          </span>
                          {isAnswered ? (
                            <StatusBadge status={turnVerdict.badgeStatus} label={`${turnScore}/100`} />
                          ) : (
                            <StatusBadge status="upcoming" label="Skipped" />
                          )}
                        </div>
                        <p className="m-0 truncate text-xs text-[var(--text-secondary)]">
                          {turn.promptText}
                        </p>
                      </div>
                      <span className="flex items-center gap-2 shrink-0 text-xs font-medium text-[var(--text-muted)]">
                        <span className="hidden sm:inline font-mono tabular-nums">
                          {isAnswered ? `${turnWords} words` : 'Unanswered'}
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-4 w-4" aria-hidden="true" />
                        )}
                      </span>
                    </button>

                    {isExpanded ? (
                      <div className="border-t border-[var(--border-color)] bg-[var(--bg-surface)] p-4 space-y-4">
                        <div className="space-y-1">
                          <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                            Prompt
                          </span>
                          <p className="m-0 text-xs font-medium leading-relaxed text-[var(--text-primary)]">
                            {turn.promptText}
                          </p>
                        </div>

                        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                          <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5 space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--text-secondary)]">
                              <span>Your Recorded Response</span>
                              <span className="font-mono tabular-nums">{turnWords} words</span>
                            </div>
                            <p className="m-0 text-xs leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap">
                              {isAnswered ? turn.candidateAnswer : 'No response recorded before session ended.'}
                            </p>
                            {turn.turnFeedback?.conciseFeedback ? (
                              <p className="m-0 pt-2 border-t border-[var(--border-color)] text-[11px] leading-relaxed text-[var(--text-secondary)]">
                                <strong className="text-[var(--text-primary)]">Feedback:</strong>{' '}
                                {turn.turnFeedback.conciseFeedback}
                              </p>
                            ) : null}
                          </div>

                          <div className="rounded-lg border border-[var(--success)]/35 bg-[var(--success)]/10 p-3.5 space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--success)]">
                              <span>Strong L4 Model Rewrite (STAR)</span>
                              <span className="font-mono">Reference</span>
                            </div>
                            <p className="m-0 text-xs leading-relaxed text-[var(--text-primary)] whitespace-pre-line">
                              {modelRewrite}
                            </p>
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          </section>

          {/* Formative Disclaimer */}
          <p className="m-0 rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] px-4 py-3 text-xs text-[var(--text-secondary)]">
            {evaluation.disclaimer}
          </p>
        </m.section>
      ) : null}

      {/* ============================================================
          LIVE ACTIVE INTERVIEW TURN COMPOSER
          ============================================================ */}
      {session.status === 'in_progress' && activeTurn ? (
        <AnimatePresence mode="wait">
          <m.section
            key={activeTurn.id}
            variants={PANEL_FADE_UP}
            initial="initial"
            animate="animate"
            exit="exit"
            className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4"
          >
            {/* Question Header & Phase Status */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-[var(--color-primary)]">
                  Question {activeTurn.turnIndex + 1} of {session.totalTurns}
                </span>
                <StatusBadge
                  status="active"
                  label={getTurnPhaseLabel(activeTurn.turnKind)}
                />
                {activeTurn.targetConcept ? (
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    {activeTurn.targetConcept}
                  </span>
                ) : null}
              </div>
              <span className="text-xs text-[var(--text-muted)]">
                Auto-saved per turn
              </span>
            </div>

            <div className="space-y-2">
              <h2 className="m-0 text-base font-semibold leading-relaxed text-[var(--text-primary)]">
                {activeTurn.promptText}
              </h2>
              {activeTurn.contextCue ? (
                <p className="m-0 text-xs text-[var(--text-secondary)]">
                  {activeTurn.contextCue}
                </p>
              ) : null}
            </div>

            {guardrailError ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-[var(--danger)]/35 bg-[var(--danger)]/10 p-3.5 text-xs text-[var(--text-primary)]"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--danger)]" aria-hidden="true" />
                <div>
                  <p className="m-0 font-semibold text-[var(--danger)]">Live Assessment Guardrail Triggered</p>
                  <p className="mt-0.5 mb-0 text-[var(--text-primary)]">{guardrailError}</p>
                </div>
              </div>
            ) : null}

            <form onSubmit={handleSubmitTurn} className="space-y-4">
              {/* Persistent STAR Guide Pills (always visible while typing) */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--text-secondary)]">
                    STAR Structure Guide <span className="font-normal text-[var(--text-muted)]">(click any pill to scaffold)</span>
                  </span>
                  <span className={`font-mono text-xs tabular-nums ${wordFeedback.toneClass}`}>
                    {wordCount} {wordCount === 1 ? 'word' : 'words'} · {wordFeedback.label}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {STAR_ELEMENTS.map((el) => {
                    const covered = Boolean(starCoverage[el.key]);
                    return (
                      <button
                        key={el.key}
                        type="button"
                        onClick={() => handleInsertStarPrompt(el.key)}
                        title={el.hint}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          covered
                            ? 'border-[var(--success)]/35 bg-[var(--success)]/10 text-[var(--success)]'
                            : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--color-soft-green)] hover:bg-[var(--bg-active-nav)] hover:text-[var(--color-primary)]'
                        }`}
                      >
                        <span
                          className={`flex h-4 w-4 items-center justify-center rounded-full font-mono text-[10px] font-bold ${
                            covered
                              ? 'bg-[var(--success)] text-[var(--color-primary-fg)]'
                              : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {el.letter}
                        </span>
                        <span>{el.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Composer Textarea + Voice Input Mic */}
              <div className="relative">
                <textarea
                  ref={textareaRef}
                  id="interview-answer-input"
                  aria-label="Your interview answer"
                  rows={7}
                  value={answerText}
                  onChange={(e) => {
                    setAnswerText(e.target.value);
                    if (guardrailError) setGuardrailError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      if (answerText.trim() && !submitting) {
                        handleSubmitTurn(e);
                      }
                    }
                  }}
                  placeholder="Structure your answer using STAR: state the Situation & Task, detail your exact technical Action & trade-offs, and close with the measurable Result…"
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--input-bg)] p-4 pr-14 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                />
                <button
                  type="button"
                  onClick={toggleVoiceDictation}
                  title={
                    !speechSupported
                      ? 'Voice input requires Chrome or Edge Web Speech API support'
                      : isListening
                        ? 'Stop voice dictation'
                        : 'Start voice dictation (Web Speech API)'
                  }
                  aria-label={isListening ? 'Stop voice dictation' : 'Start voice dictation'}
                  aria-pressed={isListening}
                  className={`absolute bottom-3 right-3 inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${
                    isListening
                      ? 'border-[var(--danger)]/40 bg-[var(--danger)]/10 text-[var(--danger)] hover:bg-[var(--danger)]/15'
                      : speechSupported
                        ? 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--color-soft-green)] hover:text-[var(--color-primary)]'
                        : 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-muted)]'
                  }`}
                >
                  {isListening ? (
                    <MicOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Mic className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>

              {/* Shortcut hint + Actions */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  {answeredTurns.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setEndModalMode('complete')}
                      className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
                    >
                      <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>End &amp; Evaluate</span>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setEndModalMode('abandon')}
                    className="inline-flex h-10 items-center rounded-lg px-3 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                  >
                    End Without Scoring
                  </button>
                  <span className="hidden text-[11px] text-[var(--text-muted)] md:inline">
                    Enter to send · Shift+Enter for new line
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={submitting || !answerText.trim()}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[var(--color-primary)] px-5 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
                >
                  {isFinalQuestion ? (
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : null}
                  <span>
                    {submitting
                      ? 'Evaluating Answer…'
                      : isFinalQuestion
                        ? 'Submit Final Answer & Evaluate'
                        : 'Next Question'}
                  </span>
                  {!isFinalQuestion && !submitting ? (
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : null}
                </button>
              </div>
            </form>
          </m.section>
        </AnimatePresence>
      ) : null}

      {/* Live Recorded Turns Feed (while session is still in_progress) */}
      {session.status === 'in_progress' && answeredTurns.length > 0 ? (
        <section className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="m-0 text-sm font-bold text-[var(--text-primary)]">
              Recorded Responses ({answeredTurns.length} of {session.totalTurns})
            </h2>
          </div>
          <div className="space-y-3">
            {answeredTurns.map((turn) => {
              const turnWords = countAnswerWords(turn.candidateAnswer);
              const score = turn.turnFeedback?.score ?? 0;
              const verdict = getHiringBarVerdict(score, turnWords < 15);
              return (
                <article
                  key={turn.id}
                  className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      Question {turn.turnIndex + 1}: {turn.targetConcept || 'Prompt'}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                        {turnWords} words
                      </span>
                      <StatusBadge status={verdict.badgeStatus} label={`${score}/100`} />
                    </div>
                  </div>
                  <p className="m-0 text-xs text-[var(--text-secondary)]">
                    {turn.promptText}
                  </p>
                  <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] p-3 text-xs leading-relaxed text-[var(--text-primary)]">
                    {turn.candidateAnswer}
                  </div>
                  {turn.turnFeedback?.conciseFeedback ? (
                    <p className="m-0 text-xs leading-relaxed text-[var(--text-secondary)]">
                      <strong className="text-[var(--text-primary)]">Evaluator note:</strong>{' '}
                      {turn.turnFeedback.conciseFeedback}
                    </p>
                  ) : null}
                </article>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Confirmation Modal for Premature End & Evaluate or Abandon */}
      {endModalMode ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#151C17]/55 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="end-interview-modal-title"
        >
          <div className="w-full max-w-md rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 space-y-4 shadow-lg">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--warning)]/35 bg-[var(--warning)]/10 text-[var(--warning)]">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="space-y-1">
                <h2 id="end-interview-modal-title" className="m-0 text-base font-bold text-[var(--text-primary)]">
                  {endModalMode === 'complete'
                    ? 'End & evaluate incomplete interview?'
                    : 'Close session without scoring?'}
                </h2>
                <p className="m-0 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {endModalMode === 'complete'
                    ? `You have answered ${answeredTurns.length} of ${session.totalTurns} questions. Ending early proportionally scales your rubric score (${answeredTurns.length}/${session.totalTurns}) and enforces our minimum-evidence guardrail.`
                    : 'This session will be closed without generating a rubric evaluation or logging evidence to your Career OS.'}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEndModalMode('')}
                className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={completing}
                onClick={endModalMode === 'complete' ? handleCompleteEarly : handleAbandon}
                className={`inline-flex min-h-[38px] items-center justify-center rounded-lg px-4 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors disabled:opacity-60 ${
                  endModalMode === 'complete'
                    ? 'bg-[var(--color-primary)] hover:bg-[var(--color-primary-hover)]'
                    : 'bg-[var(--danger)] hover:opacity-90'
                }`}
              >
                {completing
                  ? 'Working…'
                  : endModalMode === 'complete'
                    ? 'End & Evaluate Now'
                    : 'Confirm Discard'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Rubric Drawer */}
      <ResponsiveDrawer
        open={rubricOpen}
        onClose={() => setRubricOpen(false)}
        kicker="Transparent Scoring"
        title="4-Criterion Interview Rubric"
        description="Answers are evaluated against four weighted criteria with verified verbatim quotes and an anti-inflation minimum-evidence guardrail."
      >
        <div className="space-y-4">
          {rubricCriteria.map((criterion) => (
            <div
              key={criterion.key}
              className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-elevated)] p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="m-0 text-sm font-bold text-[var(--text-primary)]">{criterion.label}</h3>
                <span className="font-mono text-xs font-bold tabular-nums text-[var(--color-primary)]">
                  {criterion.weight} pts
                </span>
              </div>
              <p className="mt-1.5 mb-0 text-xs leading-relaxed text-[var(--text-secondary)]">
                {criterion.description}
              </p>
            </div>
          ))}
          <div className="rounded-xl border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] p-4 text-xs leading-relaxed text-[var(--text-primary)]">
            <strong>Pass threshold: 70/100.</strong> Responses averaging fewer than 15 words trigger the Insufficient Evidence guardrail (capped at ≤ 15/100 with zero fabricated strengths).
          </div>
        </div>
      </ResponsiveDrawer>
    </div>
  );
}
