/**
 * Pure JavaScript Interview Integrity Guardrail & Evaluation Helpers.
 *
 * Enforces anti-inflation scoring rules across the AI Interview Studio:
 * 1. Minimum Evidence Guardrail: empty answers or average < 15 words per answered
 *    question (e.g., "i just did it") ALWAYS return `isInsufficient: true`,
 *    `overallScore <= 15`, `verdict: 'Insufficient Evidence'`, and `strengths: []`.
 * 2. Proportional Incomplete-Session Penalty: ending before completing all planned
 *    questions scales scores proportionally (`answeredCount / totalQuestions`).
 * 3. Honest Hiring Bar Verdict classification, live word-count coaching (80–150 target),
 *    STAR coverage detection, and Strong L4 Model Rewrite generation.
 */

export const MIN_EVIDENCE_AVG_WORDS = 15;
export const INSUFFICIENT_SCORE_CAP = 15;
export const TARGET_WORDS_MIN = 80;
export const TARGET_WORDS_MAX = 150;

export const STAR_ELEMENTS = Object.freeze([
  {
    key: 'situation',
    letter: 'S',
    label: 'Situation',
    hint: 'Context, scale, and technical constraint you faced',
    patterns: [
      /\b(when|while|during|at|in\s+my|in\s+our|production|staging|team|project|service|system|app|latency|outage|traffic|migration|sprint)\b/i,
    ],
  },
  {
    key: 'task',
    letter: 'T',
    label: 'Task',
    hint: 'Your specific ownership, goal, or SLA target',
    patterns: [
      /\b(needed\s+to|had\s+to|goal|objective|responsible|owned|assigned|target|requirement|sla|constraint|prevent|reduce|ensure|migrate|design)\b/i,
    ],
  },
  {
    key: 'action',
    letter: 'A',
    label: 'Action',
    hint: 'Architecture, trade-offs, and exact steps YOU executed',
    patterns: [
      /\b(implemented|built|designed|refactored|added|introduced|migrated|indexed|cached|isolated|reproduced|wrote|configured|chose|instead\s+of|trade-?off|transaction|middleware|schema|query)\b/i,
    ],
  },
  {
    key: 'result',
    letter: 'R',
    label: 'Result',
    hint: 'Measurable outcome, metric delta, or verification proof',
    patterns: [
      /\b(reduced|improved|increased|cut|eliminated|prevented|verified|passed|zero|ms|%|percent|latency|throughput|uptime|p95|p99|faster|result|outcome|shipped|deployed)\b/i,
    ],
  },
]);

export function countWords(text) {
  const cleaned = String(text || '').trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

function clampScore(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(0, Math.min(100, Math.round(numeric)));
}

function extractAnswerText(turn) {
  if (typeof turn === 'string') return turn.trim();
  if (!turn || typeof turn !== 'object') return '';
  if (turn.status && turn.status !== 'answered') return '';
  return String(turn.candidateAnswer ?? turn.answerText ?? turn.answer ?? '').trim();
}

/**
 * Classifies an evaluated score into a Hiring Bar Verdict with semantic color tone.
 */
export function getHiringBarVerdict(score, isInsufficient = false) {
  const numeric = clampScore(score);
  if (isInsufficient || numeric <= INSUFFICIENT_SCORE_CAP) {
    return {
      key: 'insufficient_evidence',
      label: 'Insufficient Evidence',
      tone: 'rose',
      badgeStatus: 'needs_proof',
      textClass: 'text-rose-700 dark:text-rose-400',
      badgeClass: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300',
      barClass: 'bg-rose-600 dark:bg-rose-400',
    };
  }
  if (numeric < 60) {
    return {
      key: 'needs_practice',
      label: 'Needs Practice',
      tone: 'amber',
      badgeStatus: 'developing',
      textClass: 'text-amber-700 dark:text-amber-400',
      badgeClass: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300',
      barClass: 'bg-amber-500 dark:bg-amber-400',
    };
  }
  if (numeric < 80) {
    return {
      key: 'lean_hire',
      label: 'Lean Hire',
      tone: 'blue',
      badgeStatus: 'active',
      textClass: 'text-[var(--color-primary)] ',
      badgeClass: 'border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] text-[var(--color-primary)] dark:border-[var(--color-soft-green)] /15 ',
      barClass: 'bg-[var(--color-primary)]',
    };
  }
  return {
    key: 'strong_hire_signal',
    label: 'Strong Hire Signal',
    tone: 'emerald',
    badgeStatus: 'verified',
    textClass: 'text-emerald-700 dark:text-emerald-400',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
    barClass: 'bg-emerald-600 dark:bg-emerald-400',
  };
}

/**
 * Core integrity guardrail enforcing honest evaluation across both live client rendering
 * and session summaries. Guarantees short/empty non-answers (e.g. "i just did it") NEVER
 * receive inflated scores or fabricated strengths.
 */
export function evaluateSessionGuardrail(turns = [], totalQuestions = 4, rawEvaluation = null) {
  const turnList = Array.isArray(turns) ? turns : [];
  const answeredTexts = turnList.map(extractAnswerText).filter(Boolean);
  const answeredCount = answeredTexts.length;
  const plannedTotal = Math.max(
    1,
    Number(totalQuestions) || turnList.length || 1,
  );
  const completionRatio = Math.min(1, answeredCount / plannedTotal);

  const wordCounts = answeredTexts.map(countWords);
  const totalWords = wordCounts.reduce((sum, wc) => sum + wc, 0);
  const avgWords = answeredCount > 0 ? totalWords / answeredCount : 0;
  const roundedAvgWords = Math.round(avgWords * 10) / 10;

  const isInsufficient = answeredCount === 0 || avgWords < MIN_EVIDENCE_AVG_WORDS;
  const isIncomplete = answeredCount < plannedTotal;

  const rawCriteria = Array.isArray(rawEvaluation?.criteria) ? rawEvaluation.criteria : [];
  const rawOverall = rawEvaluation?.overallScore !== undefined && rawEvaluation?.overallScore !== null
    ? clampScore(rawEvaluation.overallScore)
    : null;

  if (isInsufficient) {
    const cappedScore = answeredCount === 0
      ? 0
      : Math.min(
        INSUFFICIENT_SCORE_CAP,
        Math.max(1, Math.round((avgWords / MIN_EVIDENCE_AVG_WORDS) * INSUFFICIENT_SCORE_CAP * completionRatio)),
      );

    const verdict = getHiringBarVerdict(cappedScore, true);
    const honestGuidance = [
      'Use STAR structure (Situation, Task, Action, Result) to frame concrete engineering decisions.',
      `Aim for ${TARGET_WORDS_MIN}–${TARGET_WORDS_MAX} words per answer with specific system constraints, trade-offs considered, and measurable outcomes.`,
      isIncomplete
        ? `Complete all ${plannedTotal} interview questions (${answeredCount} of ${plannedTotal} answered) so every rubric dimension can be evaluated.`
        : 'Cite specific endpoints, schemas, debugging steps, or repository architecture rather than brief summaries.',
    ];

    const guardedCriteria = rawCriteria.map((criterion) => {
      const cappedCriterionScore = Math.min(cappedScore, clampScore(criterion.score ?? cappedScore));
      const weight = Number(criterion.weight) || 25;
      return {
        ...criterion,
        score: cappedCriterionScore,
        earnedPoints: Math.round(((cappedCriterionScore * weight) / 100) * 10) / 10,
        feedback: `Insufficient evidence (${roundedAvgWords} avg words across ${answeredCount} of ${plannedTotal} questions). Provide specific technical mechanics, trade-offs, and measurable outcomes to evaluate ${String(criterion.label || 'this criterion').toLowerCase()}.`,
      };
    });

    const summary = answeredCount === 0
      ? `Insufficient evidence: 0 of ${plannedTotal} questions answered. Complete each prompt using STAR structure (${TARGET_WORDS_MIN}–${TARGET_WORDS_MAX} words) to generate a real rubric score.`
      : `Insufficient evidence: ${answeredCount} of ${plannedTotal} questions answered with an average of ${roundedAvgWords} words per response (minimum ${MIN_EVIDENCE_AVG_WORDS} words required). Brief responses cannot validate technical depth, architecture trade-offs, or project ownership.`;

    return {
      isInsufficient: true,
      isIncomplete,
      overallScore: cappedScore,
      passed: false,
      verdict: verdict.label,
      verdictMeta: verdict,
      answeredCount,
      totalQuestions: plannedTotal,
      completionRatio,
      avgWords: roundedAvgWords,
      strengths: [],
      guidance: honestGuidance,
      improvementAreas: honestGuidance,
      criteria: guardedCriteria,
      summary,
    };
  }

  // Substantive responses: enforce proportional completion scaling if ended early
  const criteriaAlreadyScaled = Boolean(rawEvaluation?.completionScaled);
  const scaleFactor = isIncomplete && !criteriaAlreadyScaled ? completionRatio : 1;

  const adjustedCriteria = rawCriteria.map((criterion) => {
    const baseScore = clampScore(criterion.score);
    const scaledScore = clampScore(baseScore * scaleFactor);
    const weight = Number(criterion.weight) || 25;
    return {
      ...criterion,
      score: scaledScore,
      earnedPoints: Math.round(((scaledScore * weight) / 100) * 10) / 10,
    };
  });

  const computedFromCriteria = adjustedCriteria.length > 0
    ? clampScore(
      adjustedCriteria.reduce((sum, c) => sum + (c.score * (Number(c.weight) || 25)) / 100, 0),
    )
    : null;

  const baseOverall = rawOverall !== null
    ? clampScore(rawOverall * scaleFactor)
    : (computedFromCriteria ?? 0);

  const overallScore = computedFromCriteria !== null
    ? Math.min(baseOverall, computedFromCriteria)
    : baseOverall;

  const passThreshold = Number(rawEvaluation?.passThreshold) || 70;
  const passed = overallScore >= passThreshold && answeredCount > 0;
  const verdict = getHiringBarVerdict(overallScore, false);

  // Never keep canned filler strengths when no criterion met the bar
  const rawStrengths = Array.isArray(rawEvaluation?.strengths) ? rawEvaluation.strengths : [];
  const filteredStrengths = rawStrengths.filter(
    (s) => !/completed structured mock-interview turns with recorded evidence/i.test(String(s || '')),
  );
  const hasPassingCriterion = adjustedCriteria.length === 0
    || adjustedCriteria.some((c) => c.score >= passThreshold);
  const honestStrengths = hasPassingCriterion ? filteredStrengths : [];

  const guidance = Array.isArray(rawEvaluation?.improvementAreas) && rawEvaluation.improvementAreas.length > 0
    ? rawEvaluation.improvementAreas
    : [];

  const summary = isIncomplete
    ? `Scored ${overallScore}/100 across ${answeredCount} of ${plannedTotal} questions answered (proportionally scaled for incomplete session). Complete all ${plannedTotal} turns to unlock full rubric potential.`
    : (rawEvaluation?.summary || `Scored ${overallScore}/100 across ${answeredCount} of ${plannedTotal} questions answered.`);

  return {
    isInsufficient: false,
    isIncomplete,
    overallScore,
    passed,
    verdict: verdict.label,
    verdictMeta: verdict,
    answeredCount,
    totalQuestions: plannedTotal,
    completionRatio,
    avgWords: roundedAvgWords,
    strengths: honestStrengths,
    guidance,
    improvementAreas: guidance,
    criteria: adjustedCriteria,
    summary,
  };
}

/**
 * Evaluates live composer word count against the 80–150 word target range.
 */
export function getWordCountFeedback(wordCount) {
  const count = Math.max(0, Number(wordCount) || 0);
  if (count === 0) {
    return {
      status: 'empty',
      label: `Target ${TARGET_WORDS_MIN}–${TARGET_WORDS_MAX} words`,
      toneClass: 'text-[var(--text-secondary)]',
      progressRatio: 0,
    };
  }
  if (count < MIN_EVIDENCE_AVG_WORDS) {
    return {
      status: 'too_short',
      label: `Too brief · Target ${TARGET_WORDS_MIN}–${TARGET_WORDS_MAX} words`,
      toneClass: 'text-rose-600 dark:text-rose-400 font-semibold',
      progressRatio: Math.min(1, count / TARGET_WORDS_MIN),
    };
  }
  if (count < TARGET_WORDS_MIN) {
    return {
      status: 'building',
      label: `Keep building · Target ${TARGET_WORDS_MIN}–${TARGET_WORDS_MAX} words`,
      toneClass: 'text-amber-700 dark:text-amber-400 font-medium',
      progressRatio: Math.min(1, count / TARGET_WORDS_MIN),
    };
  }
  if (count <= TARGET_WORDS_MAX + 30) {
    return {
      status: 'optimal',
      label: `Strong depth (${TARGET_WORDS_MIN}–${TARGET_WORDS_MAX} word target)`,
      toneClass: 'text-emerald-700 dark:text-emerald-400 font-semibold',
      progressRatio: 1,
    };
  }
  return {
    status: 'long',
    label: `Detailed (${count} words · aim to keep crisp)`,
    toneClass: 'text-[var(--color-primary)] font-medium',
    progressRatio: 1,
  };
}

/**
 * Detects which STAR components are present in the candidate's live draft.
 */
export function detectStarCoverage(text) {
  const content = String(text || '');
  return STAR_ELEMENTS.reduce((acc, el) => {
    acc[el.key] = el.patterns.some((regex) => regex.test(content));
    return acc;
  }, {});
}

/**
 * Generates an actionable Strong L4 Model Rewrite tailored to a specific interview turn
 * so candidates can directly compare their recorded answer against L4 hiring bar depth.
 */
export function buildModelL4Rewrite(turn, roleTitle = 'Software Engineer') {
  if (!turn) return '';
  const concept = turn.targetConcept || 'this engineering problem';
  const signals = Array.isArray(turn.expectedSignals) && turn.expectedSignals.length > 0
    ? turn.expectedSignals
    : [
      'clear architecture and contract invariants',
      'explicit comparison of two approaches and accepted trade-offs',
      'concrete failure-mode mitigation and automated verification',
    ];

  const s1 = signals[0] || 'system constraints and baseline metrics';
  const s2 = signals[1] || 'two competing implementation approaches and their exact trade-offs';
  const s3 = signals[2] || 'edge-case isolation and failure recovery';
  const s4 = signals[3] || 'automated regression tests and production verification';

  return [
    `Situation & Task: On a production ${roleTitle} workflow centered on ${concept}, we needed to guarantee ${s1} without degrading p95 latency or risking partial state updates.`,
    `Action & Trade-offs: I compared two designs and chose the approach that prioritized ${s2}, explicitly accepting minor upfront complexity instead of fragile implicit behavior. To harden failure paths, I implemented ${s3} with strict schema validation and idempotent retries.`,
    `Result & Verification: After validating the rollout with ${s4}, error rates dropped to zero on edge-case payloads and latency stayed within our SLA budget under burst load.`,
  ].join('\n\n');
}
