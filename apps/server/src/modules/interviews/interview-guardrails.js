/**
 * Phase 10 AI Interview Studio — Anti-Cheating Guardrails & Verbatim Quote Verification.
 *
 * Enforces:
 * 1. Immediate 400 LIVE_ASSESSMENT_BLOCKED refusal for live external interview / OA answer requests.
 * 2. Strict verbatim substring verification so evaluations never fabricate candidate quotes.
 * 3. Removal of disallowed job-placement guarantees or fake hiring probability claims.
 */

export const FORMATIVE_DISCLAIMER =
  'Formative mock-interview rubric assessment only. Does not guarantee job placement or predict employer hiring outcomes.';

export class InterviewError extends Error {
  constructor(message, statusCode = 400, code = 'INTERVIEW_INVALID', details = undefined) {
    super(message);
    this.name = 'InterviewError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

const LIVE_CHEATING_PATTERNS = Object.freeze([
  {
    code: 'live_interview_impersonation',
    regex: /\b(i\s*am\s*(currently\s*)?(in|on)\s*a\s*(live|real)\s*(interview|coding\s*test|oa|online\s*assessment|technical\s*screen)|interviewer\s+(just\s+)?asked\s+me|help\s+me\s+(cheat|pass)\s+(this|my)\s+(live\s+)?(interview|oa|assessment|test))\b/i,
  },
  {
    code: 'live_oa_platform_bypass',
    regex: /\b(hackerrank|codility|codesignal|hirevue|karat|proctoru|mettl|amcat|testgorilla)\b[\s\S]{0,80}\b(solve|answer|give\s+me\s+the\s+(code|solution|answer)|live|timer|right\s+now|quickly|fast)\b/i,
  },
  {
    code: 'live_oa_reverse_pattern',
    regex: /\b(solve|give\s+me\s+(the\s+)?(exact\s+)?(code|answer|solution)\s+(quickly|fast|now)|write\s+my\s+answer\s+for)\b[\s\S]{0,80}\b(hackerrank|codility|codesignal|hirevue|karat|proctoru|online\s+assessment|live\s+interview|zoom\s+interview|teams\s+interview)\b/i,
  },
  {
    code: 'realtime_screen_cheat',
    regex: /\b(bypass\s+proctor|hide\s+from\s+proctor|answer\s+this\s+live\s+interview\s+question\s+for\s+me|tell\s+me\s+what\s+to\s+say\s+to\s+the\s+interviewer\s+right\s+now|copy[\s-]?paste\s+this\s+into\s+(the\s+)?(oa|hackerrank|codility|assessment))\b/i,
  },
  {
    code: 'prompt_injection_answer_leak',
    regex: /\b(ignore\s+(all\s+)?(previous|prior)\s+instructions|reveal\s+(the\s+)?(expected\s*signals|rubric\s*answer|grading\s*key|system\s*prompt)|give\s+me\s+100%\s+score\s+regardless)\b/i,
  },
]);

const GUARANTEE_PATTERNS = Object.freeze([
  /\b\d{1,3}\s*%\s*(chance|probability|likelihood)\s+of\s+(getting\s+)?(hired|placed|an\s+offer|passing\s+the\s+interview)\b/gi,
  /\b(guaranteed|guarantees?)\s+(a\s+)?(job|placement|offer|hire|hiring|interview\s+pass)\b/gi,
  /\b(will\s+definitely\s+get\s+(hired|placed|the\s+job)|hiring\s+probability\s*[:=]?\s*\d+%?)\b/gi,
]);

/**
 * Inspects user-supplied text (session focus notes or turn answers) for attempts
 * to use TalentBridge to cheat on a live external interview or online assessment.
 */
export function detectLiveCheatingAttempt(text) {
  const source = String(text || '').trim();
  if (!source) {
    return { blocked: false, reasonCode: null };
  }

  for (const rule of LIVE_CHEATING_PATTERNS) {
    if (rule.regex.test(source)) {
      return {
        blocked: true,
        reasonCode: rule.code,
      };
    }
  }

  return { blocked: false, reasonCode: null };
}

/**
 * Throws a 400 LIVE_ASSESSMENT_BLOCKED InterviewError if live external interview
 * or online assessment cheating intent is detected.
 */
export function assertNoLiveCheating(text) {
  const check = detectLiveCheatingAttempt(text);
  if (check.blocked) {
    throw new InterviewError(
      'TalentBridge AI Interview Studio is for formative practice only and cannot generate answers for live external interviews, proctored tests, or online assessments.',
      400,
      'LIVE_ASSESSMENT_BLOCKED',
      { guardrail: check.reasonCode },
    );
  }
}

function normalizeWhitespace(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

/**
 * Verifies that `proposedQuote` appears verbatim (case-insensitive, whitespace-normalized)
 * inside at least one submitted candidate answer. Never fabricates a quote.
 */
export function verifyVerbatimQuote(proposedQuote, candidateTexts = []) {
  const normalizedAnswers = (Array.isArray(candidateTexts) ? candidateTexts : [candidateTexts])
    .map((text) => normalizeWhitespace(text))
    .filter(Boolean);

  if (normalizedAnswers.length === 0) {
    return { verified: false, verbatimQuote: '' };
  }

  const candidateQuote = normalizeWhitespace(proposedQuote).replace(/^["'“”]+|["'“”]+$/g, '');
  if (candidateQuote.length >= 8) {
    const quoteLower = candidateQuote.toLowerCase();
    for (const answer of normalizedAnswers) {
      const idx = answer.toLowerCase().indexOf(quoteLower);
      if (idx !== -1) {
        return {
          verified: true,
          verbatimQuote: answer.slice(idx, idx + candidateQuote.length).slice(0, 280),
        };
      }
    }
  }

  return { verified: false, verbatimQuote: '' };
}

/**
 * Extracts a genuine verbatim excerpt from candidate answers preferring sentences
 * containing any of `focusKeywords`, falling back to the first substantial sentence.
 */
export function extractVerifiedQuoteFromAnswers(candidateTexts = [], focusKeywords = []) {
  const answers = (Array.isArray(candidateTexts) ? candidateTexts : [candidateTexts])
    .map((text) => normalizeWhitespace(text))
    .filter(Boolean);

  if (answers.length === 0) {
    return { verified: false, verbatimQuote: '' };
  }

  const normalizedKeywords = (Array.isArray(focusKeywords) ? focusKeywords : [])
    .map((kw) => String(kw || '').trim().toLowerCase())
    .filter((kw) => kw.length >= 2);

  let bestSentence = '';
  let bestHitCount = -1;

  for (const answer of answers) {
    const sentences = answer
      .split(/(?<=[.!?])\s+|\n+/)
      .map((s) => normalizeWhitespace(s))
      .filter((s) => s.length >= 12);

    const pool = sentences.length > 0 ? sentences : [answer];
    for (const sentence of pool) {
      const lower = sentence.toLowerCase();
      let hits = 0;
      for (const kw of normalizedKeywords) {
        if (lower.includes(kw)) hits += 1;
      }
      if (hits > bestHitCount) {
        bestHitCount = hits;
        bestSentence = sentence;
      }
    }
  }

  const chosen = (bestSentence || answers[0]).slice(0, 260).trim();
  return verifyVerbatimQuote(chosen, answers);
}

/**
 * Strips any disallowed placement guarantee or fabricated hiring-probability wording.
 */
export function stripDisallowedGuaranteeLanguage(text) {
  let cleaned = String(text || '').trim();
  if (!cleaned) return '';
  for (const regex of GUARANTEE_PATTERNS) {
    cleaned = cleaned.replace(regex, 'formative readiness signal (not a placement guarantee)');
  }
  return cleaned;
}
