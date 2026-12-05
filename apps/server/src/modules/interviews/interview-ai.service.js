/**
 * Phase 10 AI Interview Studio — Optional Groq -> Gemini Enrichment Service.
 *
 * Uses the existing `generateStructuredJson` pipeline from `resume-gemini.service.js`
 * (Groq primary -> Google Gemini `@google/genai` `gemini-4-hydrogen` fallback).
 *
 * Critical guarantees:
 * - Never executes inside a MongoDB transaction.
 * - Automatically bypassed in test/offline/unconfigured environments so the deterministic
 *   rubric engine runs with zero external network calls.
 * - Every AI-returned quote is strictly verified verbatim against the candidate's text
 *   and stripped of any placement-guarantee language before use.
 */

import { env } from '../../config/env.js';
import {
  generateStructuredJson,
  normalizeEnvSecret,
} from '../resumes/resume-gemini.service.js';
import {
  stripDisallowedGuaranteeLanguage,
} from './interview-guardrails.js';
import {
  RUBRIC_CRITERIA,
  mergeVerifiedAiEvaluation,
} from './interview-rubric.engine.js';

function isAiEnrichmentConfigured() {
  if (process.env.NODE_ENV === 'test' || process.env.INTERVIEW_AI_DISABLED === 'true') {
    return false;
  }
  const groqKey = normalizeEnvSecret(process.env.GROQ_API_KEY || env.GROQ_API_KEY || '');
  const geminiKey = normalizeEnvSecret(process.env.GEMINI_API_KEY || env.GEMINI_API_KEY || '');
  return Boolean(groqKey || geminiKey);
}

function activeProviderLabel() {
  const groqKey = normalizeEnvSecret(process.env.GROQ_API_KEY || env.GROQ_API_KEY || '');
  return groqKey ? 'groq' : 'gemini';
}

const QUESTION_ENRICHMENT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['prompts'],
  properties: {
    prompts: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['turnIndex', 'promptText', 'contextCue'],
        properties: {
          turnIndex: { type: 'integer' },
          promptText: { type: 'string' },
          contextCue: { type: 'string' },
        },
      },
    },
  },
};

const EVALUATION_ENRICHMENT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'strengths', 'improvementAreas', 'criteria'],
  properties: {
    summary: { type: 'string' },
    strengths: { type: 'array', items: { type: 'string' } },
    improvementAreas: { type: 'array', items: { type: 'string' } },
    criteria: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['key', 'verbatimQuote', 'feedback'],
        properties: {
          key: { type: 'string', enum: RUBRIC_CRITERIA.map((c) => c.key) },
          verbatimQuote: { type: 'string' },
          feedback: { type: 'string' },
        },
      },
    },
  },
};

/**
 * Optionally refines deterministic turn prompts with Groq/Gemini phrasing tailored to the
 * candidate's project and target role. Falls back seamlessly to the deterministic plan.
 */
export async function maybeEnrichInterviewPlan({
  plan,
  roleTitle,
  sessionType,
  difficulty,
  projectContext,
  focusSkills = [],
  missingSkills = [],
}) {
  if (!isAiEnrichmentConfigured() || !Array.isArray(plan) || plan.length === 0) {
    return { turns: plan, aiEnrichmentMode: 'deterministic' };
  }

  try {
    const provider = activeProviderLabel();
    const prompt = JSON.stringify({
      roleTitle,
      sessionType,
      difficulty,
      projectTitle: projectContext?.projectTitle || '',
      detectedLanguages: projectContext?.detectedLanguages || [],
      detectedDependencies: projectContext?.detectedDependencies || [],
      focusSkills: focusSkills.slice(0, 6),
      missingSkills: missingSkills.slice(0, 6),
      baseTurns: plan.map((t) => ({
        turnIndex: t.turnIndex,
        turnKind: t.turnKind,
        competencyArea: t.competencyArea,
        targetConcept: t.targetConcept,
        promptText: t.promptText,
        contextCue: t.contextCue,
      })),
    });

    const response = await generateStructuredJson({
      systemInstruction:
        'You are a senior engineering interviewer for TalentBridge. Refine the provided mock-interview questions to sound sharp, realistic, and grounded in the candidate role and project stack. Keep the exact turnIndex count, never reveal expected answers or rubric keywords, and never claim hiring probabilities or job guarantees.',
      prompt,
      responseJsonSchema: QUESTION_ENRICHMENT_SCHEMA,
      maxOutputTokens: 1800,
    });

    const aiPrompts = Array.isArray(response?.prompts) ? response.prompts : [];
    if (aiPrompts.length === 0) {
      return { turns: plan, aiEnrichmentMode: 'deterministic' };
    }

    const enriched = plan.map((turn) => {
      const match = aiPrompts.find((p) => Number(p?.turnIndex) === turn.turnIndex);
      const nextPrompt = stripDisallowedGuaranteeLanguage(match?.promptText || '');
      const nextCue = stripDisallowedGuaranteeLanguage(match?.contextCue || '');
      return {
        ...turn,
        promptText: nextPrompt.length >= 24 ? nextPrompt.slice(0, 1500) : turn.promptText,
        contextCue: nextCue.length >= 12 ? nextCue.slice(0, 380) : turn.contextCue,
      };
    });

    return { turns: enriched, aiEnrichmentMode: provider };
  } catch {
    return { turns: plan, aiEnrichmentMode: 'deterministic' };
  }
}

/**
 * Optionally enriches the deterministic rubric evaluation with deeper narrative coaching
 * while enforcing verbatim quote verification against candidate answers.
 */
export async function maybeEnrichInterviewEvaluation({
  baseEvaluation,
  session,
  answeredTurns = [],
}) {
  if (
    !isAiEnrichmentConfigured()
    || answeredTurns.length === 0
    || (Number(baseEvaluation?.overallScore) || 0) <= 15
  ) {
    return baseEvaluation;
  }

  try {
    const provider = activeProviderLabel();
    const candidateTexts = answeredTurns.map((t) => String(t.candidateAnswer || ''));
    const prompt = JSON.stringify({
      roleTitle: session?.roleTitle || '',
      sessionType: session?.sessionType || 'technical',
      difficulty: session?.difficulty || 'intermediate',
      deterministicOverallScore: baseEvaluation.overallScore,
      criteria: baseEvaluation.criteria.map((c) => ({
        key: c.key,
        label: c.label,
        weight: c.weight,
        score: c.score,
      })),
      transcript: answeredTurns.map((t) => ({
        turnIndex: t.turnIndex,
        competencyArea: t.competencyArea,
        promptText: t.promptText,
        candidateAnswer: t.candidateAnswer,
      })),
    });

    const response = await generateStructuredJson({
      systemInstruction:
        'You are a formative engineering rubric reviewer for TalentBridge. For each of the 4 criteria, write concise, actionable feedback and copy an EXACT verbatim quote (substring) from the candidateAnswer field. Never invent quotes, never guarantee job placement, and never state hiring probabilities.',
      prompt,
      responseJsonSchema: EVALUATION_ENRICHMENT_SCHEMA,
      maxOutputTokens: 2000,
    });

    return mergeVerifiedAiEvaluation(
      baseEvaluation,
      { ...response, provider },
      candidateTexts,
    );
  } catch {
    return baseEvaluation;
  }
}
