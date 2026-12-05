/**
 * Phase 11 Growth Layer — Pure Grounded Career Coach Engine.
 *
 * Builds deterministic, context-grounded coaching responses strictly from:
 * - Active Career OS snapshots (goal, skill gaps with weights, verified proofs,
 *   portfolio readiness, next best action, latest interview readiness, and
 *   application outcome calibration metrics).
 * - Non-excluded (`isExcluded: false`) user-controlled `CoachMemoryEntry` records ONLY.
 * - The last 10 turns of `chatHistory` so follow-up prompts like
 *   "break it into daily tasks" stay anchored to the active coaching thread.
 *
 * Enforces formative language (zero placement guarantees or hiring probabilities).
 */

import { stripDisallowedGuaranteeLanguage } from '../interviews/interview-guardrails.js';

export const COACH_DISCLAIMER =
  'Grounded in your live TalentBridge career state and active coach memory. Formative guidance only — never a guarantee of hiring or placement.';

const STOP_WORDS = new Set([
  'about', 'after', 'also', 'and', 'are', 'can', 'for', 'from', 'have', 'help',
  'how', 'into', 'just', 'like', 'make', 'more', 'most', 'need', 'next', 'should',
  'some', 'that', 'the', 'their', 'them', 'then', 'there', 'these', 'this', 'what',
  'when', 'where', 'which', 'will', 'with', 'would', 'your',
]);

function extractKeywords(text) {
  return [...new Set(
    String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9+#.\s-]/g, ' ')
      .split(/\s+/)
      .filter((word) => word.length >= 3 && !STOP_WORDS.has(word)),
  )];
}

function selectRelevantMemories(question, activeMemories = [], chatHistory = []) {
  const eligible = (Array.isArray(activeMemories) ? activeMemories : [])
    .filter((entry) => entry && entry.isExcluded !== true);

  if (eligible.length === 0) return [];

  const recentUserText = (Array.isArray(chatHistory) ? chatHistory : [])
    .slice(-4)
    .map((m) => m?.content || '')
    .join(' ');
  const qKeywords = extractKeywords(`${question} ${recentUserText}`);

  const scored = eligible.map((entry) => {
    const haystack = `${entry.title || ''} ${entry.content || ''} ${entry.category || ''}`.toLowerCase();
    let score = 0;
    for (const kw of qKeywords) {
      if (haystack.includes(kw)) score += 2;
    }
    if (entry.category === 'goal' || entry.category === 'constraint') score += 1;
    return { entry, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 4).map((item) => item.entry);
}

function formatSkillToken(skill) {
  if (!skill) return '';
  const name = skill.skillName || skill.name || String(skill);
  return `\`${name}\``;
}

function extractPriorFocusSkill(chatHistory = [], topGaps = []) {
  const recentText = (Array.isArray(chatHistory) ? chatHistory : [])
    .slice(-6)
    .map((m) => String(m?.content || '').toLowerCase())
    .join(' ');

  for (const gap of topGaps) {
    const name = String(gap?.skillName || '').toLowerCase();
    if (name && recentText.includes(name)) {
      return gap;
    }
  }
  return topGaps[0] || null;
}

/**
 * Generates starter prompts grounded in the candidate's current Career OS snapshots.
 */
export function buildCoachStarterPrompts(context = {}) {
  const roleTitle = context.roleTitle || 'my target role';
  const topGap = context.topGaps?.[0]?.skillName || '';
  return [
    `What should I prioritize this week to move closer to ${roleTitle} readiness?`,
    topGap
      ? `How can I turn "${topGap}" from a skill gap into Tier 3/4 verified proof?`
      : 'Which project evidence will strengthen my portfolio readiness band fastest?',
    'Break my next milestone into daily tasks for the next 7 days.',
    'How should I prepare for my next mock interview based on my current profile?',
  ];
}

/**
 * Generates 2–3 contextual follow-up suggestion pills for any assistant reply.
 */
export function buildCoachFollowUpPrompts({ question = '', context = {}, coachContent = '' } = {}) {
  const qLower = `${question} ${coachContent}`.toLowerCase();
  const primaryGap = context.topGaps?.[0]?.skillName || '';
  const secondaryGap = context.topGaps?.[1]?.skillName || '';
  const roleTitle = context.roleTitle || 'my target role';

  const alreadyDailyPlan = /\bday\s*1\b/i.test(coachContent) && /\bday\s*7\b/i.test(coachContent);
  const suggestions = [];

  if (!alreadyDailyPlan) {
    suggestions.push('Break it into daily tasks for the next 7 days');
  } else {
    suggestions.push(
      primaryGap
        ? `What concrete GitHub proof artifact should I ship for ${primaryGap}?`
        : 'What concrete GitHub proof artifact should I ship by Day 5?',
    );
  }

  if (!/\binterview\b/.test(qLower) || alreadyDailyPlan) {
    suggestions.push(
      primaryGap
        ? `Give me 3 mock interview questions focused on ${primaryGap}`
        : `How do I raise my ${roleTitle} interview score above 70/100?`,
    );
  } else {
    suggestions.push('Rewrite my weakest STAR answer pattern into an L4 structure');
  }

  if (secondaryGap) {
    suggestions.push(`How should I tackle ${secondaryGap} right after ${primaryGap || 'this milestone'}?`);
  } else {
    suggestions.push('Audit my current readiness gaps before I apply to more roles');
  }

  return [...new Set(suggestions)].slice(0, 3);
}

/**
 * Builds a concrete Day 1–Day 7 execution schedule anchored to the candidate's
 * real skill gaps, next milestone, weekly hours, active memories, and chat history.
 */
function buildSevenDayPlanSections({ context, safeMemories, chatHistory }) {
  const roleTitle = context.roleTitle || context.targetRole || 'your target role';
  const topGaps = Array.isArray(context.topGaps) ? context.topGaps.slice(0, 3) : [];
  const primaryGap = extractPriorFocusSkill(chatHistory, topGaps);
  const secondaryGap = topGaps.find((g) => g.skillName !== primaryGap?.skillName) || null;
  const primaryLabel = primaryGap ? formatSkillToken(primaryGap) : '`Core Architecture`';
  const secondaryLabel = secondaryGap ? formatSkillToken(secondaryGap) : '`Testing & Reliability`';
  const nextMilestone = context.nextBestAction?.action || `Ship verified proof for ${primaryLabel}`;
  const readiness = Number.isFinite(context.skillReadinessScore) ? `**${context.skillReadinessScore}%**` : null;
  const weeklyHours = Number.isFinite(Number(context.weeklyAvailabilityHours)) && Number(context.weeklyAvailabilityHours) > 0
    ? Number(context.weeklyAvailabilityHours)
    : 8;
  const dailyMins = Math.max(30, Math.round((weeklyHours * 60) / 7 / 15) * 15);
  const verifiedProofs = Number.isFinite(Number(context.verifiedProofsCount)) ? Number(context.verifiedProofsCount) : 0;
  const latestInterview = context.latestInterview || null;

  const lastCoachMsg = [...(Array.isArray(chatHistory) ? chatHistory : [])]
    .reverse()
    .find((m) => m?.role === 'coach');

  const introParts = [
    `### 7-Day Daily Execution Plan for ${roleTitle}`,
    readiness
      ? `Built directly from your live profile (${readiness} readiness, **${topGaps.length}** priority gaps, **${verifiedProofs}** verified proofs) paced at ~**${dailyMins} min/day** (~**${weeklyHours} hrs/week**).`
      : `Built directly from your active **${roleTitle}** milestones paced at ~**${dailyMins} min/day** (~**${weeklyHours} hrs/week**).`,
  ];

  if (lastCoachMsg) {
    introParts.push(
      `Continuing from our thread: this breaks **${nextMilestone}** and ${primaryLabel} into concrete daily deliverables.`,
    );
  }

  const days = [
    `1. **Day 1 — Scope & Baseline (${dailyMins}m):** Audit your current gaps in ${primaryLabel}${primaryGap?.weight ? ` (weight: **${primaryGap.weight}%**)` : ''}. Outline one minimal, production-style feature or bug fix you can ship in a public repo.`,
    `2. **Day 2 — Core Implementation (${dailyMins}m):** Build the core ${primaryLabel} workflow cleanly with typed contracts or strict validation, committing in small logical slices.`,
    `3. **Day 3 — Edge Cases & Tests (${dailyMins}m):** Add error handling, failure-path tests, and measurable benchmarks (latency, query count, or test coverage) for ${primaryLabel}.`,
    `4. **Day 4 — Secondary Gap Integration (${dailyMins}m):** Layer in ${secondaryLabel} so your artifact covers multiple rubric signals for **${roleTitle}**.`,
    `5. **Day 5 — Ship & Verify Proof (${dailyMins}m):** Document architecture trade-offs in \`README.md\`, push commits, and submit the repo in Evidence Ledger to earn Tier 3 System-Verified proof.`,
    `6. **Day 6 — Diagnostic Self-Check (${dailyMins}m):** Run a focused **${primaryGap?.skillName || roleTitle}** assessment check in Focus Mode to validate blind spots and advance to Tier 4.`,
    `7. **Day 7 — Mock Interview & Calibration (${dailyMins}m):** ${
      latestInterview
        ? `Run a targeted mock interview to push past your last **${latestInterview.overallScore}/100** score, defending your Day 2–5 trade-offs using STAR.`
        : `Run a 3-question Project Deep-Dive in Interview Studio defending the architecture trade-offs you built on Days 2–5.`
    }`,
  ];

  const sections = [introParts.join('\n\n'), days.join('\n')];

  if (safeMemories.length > 0) {
    const memoryHighlights = safeMemories
      .map((entry) => `**${entry.title}** (${entry.content.slice(0, 120)}${entry.content.length > 120 ? '…' : ''})`)
      .join('; ');
    sections.push(`> **Respecting your Coach Memory:** ${memoryHighlights}.`);
  }

  return sections;
}

/**
 * Deterministic grounded coach response generator (used when `aiProcessing` consent
 * is false OR when offline/unconfigured/fallback).
 */
export function buildDeterministicCoachResponse({
  question,
  context = {},
  activeMemories = [],
  chatHistory = [],
}) {
  const qLower = String(question || '').toLowerCase();
  const safeMemories = selectRelevantMemories(question, activeMemories, chatHistory);
  const groundedSources = [];
  const sections = [];
  const suggestedActions = [];

  const roleTitle = context.roleTitle || context.targetRole || '';
  const readinessScore = context.skillReadinessScore;
  const verifiedReadinessScore = context.verifiedReadinessScore;
  const portfolioScore = context.portfolioReadinessScore;
  const portfolioBandLabel = context.portfolioBandLabel || '';
  const verifiedProofsCount = Number.isFinite(Number(context.verifiedProofsCount))
    ? Number(context.verifiedProofsCount)
    : null;
  const topGaps = Array.isArray(context.topGaps) ? context.topGaps.slice(0, 4) : [];
  const nba = context.nextBestAction || null;
  const latestInterview = context.latestInterview || null;
  const outcomeSummary = context.outcomeSummary || null;

  const asksDailyPlan =
    /\b(daily|day[\s-]*by[\s-]*day|7[\s-]*day|seven[\s-]*day|break\s*(it|this|that|my\s+\w+)?\s*(down|into)|schedule|routine|tasks?\s+for\s+(each|every)\s+day|step[\s-]*by[\s-]*step\s+plan)\b/.test(
      qLower,
    );
  const asksInterview = /\b(interview|mock|behavioral|system\s*design|project\s*defense|rubric|star)\b/.test(qLower);
  const asksOutcomes = /\b(application|apply|applied|outcome|offer|reject|funnel|resume|job|callback)\b/.test(qLower);
  const asksPortfolio = /\b(portfolio|github|evidence|proof|project|tier|public|share|handle|artifact)\b/.test(qLower);
  const asksGap = /\b(gap|missing|skill|learn|study|week|roadmap|next|priorit)\b/.test(qLower);

  if (asksDailyPlan) {
    if (roleTitle) groundedSources.push('career_goal');
    if (topGaps.length > 0) groundedSources.push('skill_gaps');
    if (nba?.action) groundedSources.push('next_best_action');
    if (latestInterview) groundedSources.push('interview_readiness');
    if (safeMemories.length > 0) groundedSources.push('coach_memory');
    if (context.weeklyAvailabilityHours) groundedSources.push('career_profile');

    sections.push(...buildSevenDayPlanSections({ context, safeMemories, chatHistory }));

    suggestedActions.push(
      { label: 'Open Skill Gap', to: '/skill-gaps', reason: 'Inspect weighted skill priorities.' },
      { label: 'Log Proof', to: '/evidence', reason: 'Submit your Day 5 GitHub artifact for Tier 3 verification.' },
      { label: 'Start Mock Interview', to: '/interviews', reason: 'Defend your architecture on Day 7.' },
    );
  } else {
    if (roleTitle) {
      groundedSources.push('career_goal');
      const scoreBits = [];
      if (Number.isFinite(readinessScore)) {
        scoreBits.push(`overall readiness is **${readinessScore}%**`);
      }
      if (Number.isFinite(verifiedReadinessScore)) {
        scoreBits.push(`verified skill readiness is **${verifiedReadinessScore}%**`);
      }
      if (Number.isFinite(portfolioScore)) {
        scoreBits.push(
          `portfolio readiness is **${portfolioScore}/100**${portfolioBandLabel ? ` (${portfolioBandLabel})` : ''}`,
        );
      }
      if (verifiedProofsCount !== null) {
        scoreBits.push(`**${verifiedProofsCount}** verified ${verifiedProofsCount === 1 ? 'proof' : 'proofs'} logged`);
      }

      sections.push(
        scoreBits.length > 0
          ? `For your active **${roleTitle}** track, your ${scoreBits.join(', ')}.`
          : `Your active target track is **${roleTitle}**.`,
      );
    } else {
      sections.push(
        'You have not locked in a canonical target role path yet. Selecting a role track unlocks structured skill gap tracking, roadmap milestones, and targeted evidence checks.',
      );
      suggestedActions.push({
        label: 'Select target role',
        to: '/roles',
        reason: 'Anchor your roadmap, gaps, and coaching to a published role tree.',
      });
    }

    if (nba?.action) {
      groundedSources.push('next_best_action');
      sections.push(
        `**Primary Next Milestone:** ${nba.action}${nba.reason ? ` — ${nba.reason}` : ''}`,
      );
      if (nba.cta?.to) {
        suggestedActions.push({
          label: nba.cta.label || 'Open Next Milestone',
          to: nba.cta.to,
          reason: nba.whyThisMatters || nba.reason || 'Highest-leverage next milestone.',
        });
      }
    }

    if (topGaps.length > 0 && (asksGap || !asksOutcomes || sections.length < 3)) {
      groundedSources.push('skill_gaps');
      const gapBullets = topGaps.slice(0, 3).map((gap) => {
        const meta = [];
        if (gap.priority) meta.push(`${gap.priority} priority`);
        if (Number.isFinite(Number(gap.weight))) meta.push(`weight ${gap.weight}%`);
        if (gap.status) meta.push(String(gap.status).replace(/_/g, ' '));
        return `- ${formatSkillToken(gap)}${meta.length ? ` — ${meta.join(' · ')}` : ''}`;
      });
      sections.push(
        `### Priority Skill Gaps to Close\n${gapBullets.join('\n')}\n\nFocus on shipping one concrete GitHub artifact or passing a Tier 4 Focus Mode self-check for ${formatSkillToken(topGaps[0])} so it advances from claimed to verified proof.`,
      );
      suggestedActions.push({
        label: 'Open Skill Gap',
        to: '/skill-gaps',
        reason: `Address ${topGaps[0].skillName} with structured milestones.`,
      });
    }

    if (asksPortfolio || Number.isFinite(portfolioScore)) {
      groundedSources.push('portfolio_readiness');
      if (asksPortfolio) {
        sections.push(
          Number.isFinite(portfolioScore)
            ? `**Proof & Portfolio Readiness:** Your portfolio score is **${portfolioScore}/100** (${portfolioBandLabel || 'In Progress'}). Linking a public GitHub repository with verified commits and passing a 3-prompt Project-Explanation Check promotes work to **Tier 4 Externally Validated** status.`
            : '**Proof & Portfolio Readiness:** Submit a verified project in Evidence Ledger and pass a Project-Explanation Check to earn **Tier 4** validation.',
        );
        suggestedActions.push({
          label: 'Log Proof',
          to: '/evidence',
          reason: 'Verify projects to Tier 3/4 and strengthen your shareable proof.',
        });
      }
    }

    if (asksInterview || latestInterview) {
      if (latestInterview) {
        groundedSources.push('interview_readiness');
        sections.push(
          `**Interview Readiness:** Your latest mock interview scored **${latestInterview.overallScore}/100** (${latestInterview.readinessBand || 'formative'})${latestInterview.improvementAreas?.length ? `. Focus next on: ${latestInterview.improvementAreas.slice(0, 2).join('; ')}` : ''}.`,
        );
      } else if (asksInterview) {
        sections.push(
          '**Interview Practice:** You have not completed a mock interview session yet. Run a 4-question Behavioral (STAR) or Project Deep-Dive drill in Interview Studio to get honest rubric feedback anchored to your answers.',
        );
      }
      if (asksInterview) {
        suggestedActions.push({
          label: 'Start Mock Interview',
          to: '/interviews',
          reason: 'Practice structured role-specific questions with transparent rubric scoring.',
        });
      }
    }

    if (asksOutcomes || (outcomeSummary && outcomeSummary.totalApplications > 0)) {
      if (outcomeSummary && outcomeSummary.totalApplications > 0) {
        groundedSources.push('application_outcomes');
        sections.push(
          `**Outcome Calibration:** You have logged **${outcomeSummary.totalApplications}** application${outcomeSummary.totalApplications === 1 ? '' : 's'} (**${outcomeSummary.interviewCount}** reaching interview, **${outcomeSummary.offerCount}** offer${outcomeSummary.offerCount === 1 ? '' : 's'}).${outcomeSummary.responseRate !== null ? ` Current response rate: **${outcomeSummary.responseRate}%**.` : ''} Keep logging stages so Readiness Correlation unlocks at 5+ applications.`,
        );
      } else if (asksOutcomes) {
        sections.push(
          '**Outcome Calibration:** Log your active applications in Career Outcomes along with channel and resume version. After 5 applications, Readiness Correlation unlocks to show what score drives callbacks.',
        );
      }
      if (asksOutcomes) {
        suggestedActions.push({
          label: 'Open Career Outcomes',
          to: '/outcomes',
          reason: 'Log applications and review readiness-to-interview calibration metrics.',
        });
      }
    }

    if (safeMemories.length > 0) {
      groundedSources.push('coach_memory');
      const memoryHighlights = safeMemories
        .map((entry) => `**${entry.title}** (${entry.content.slice(0, 120)}${entry.content.length > 120 ? '…' : ''})`)
        .join('; ');
      sections.push(`> **Factoring in your active Coach Memory:** ${memoryHighlights}.`);
    }

    if (context.weeklyAvailabilityHours) {
      groundedSources.push('career_profile');
      sections.push(
        `**Pacing Check:** With ~**${context.weeklyAvailabilityHours} hours/week** set in your profile, aim for one focused deliverable per week rather than splitting effort across too many tracks.`,
      );
    }
  }

  // Deduplicate suggested actions by route path and keep top 3.
  const dedupedActions = [];
  const seenRoutes = new Set();
  for (const action of suggestedActions) {
    if (!action?.to || seenRoutes.has(action.to)) continue;
    seenRoutes.add(action.to);
    dedupedActions.push({
      label: String(action.label || 'Open').slice(0, 120),
      to: String(action.to).slice(0, 200),
      reason: stripDisallowedGuaranteeLanguage(String(action.reason || '')).slice(0, 240),
    });
    if (dedupedActions.length >= 3) break;
  }

  if (dedupedActions.length === 0) {
    dedupedActions.push(
      { label: 'Open Skill Gap', to: '/skill-gaps', reason: 'Inspect your weighted skill gaps.' },
      { label: 'Log Proof', to: '/evidence', reason: 'Build Tier 3 & Tier 4 verified evidence.' },
      { label: 'Start Mock Interview', to: '/interviews', reason: 'Validate readiness under rubric scoring.' },
    );
  }

  const content = stripDisallowedGuaranteeLanguage(sections.join('\n\n')).slice(0, 3900);
  const followUpPrompts = buildCoachFollowUpPrompts({ question, context, coachContent: content });

  return {
    content,
    coachMode: 'deterministic',
    aiConsentUsed: false,
    groundedSources: [...new Set(groundedSources)],
    usedMemoryIds: safeMemories
      .map((entry) => entry._id)
      .filter(Boolean),
    suggestedActions: dedupedActions,
    followUpPrompts,
    disclaimer: COACH_DISCLAIMER,
  };
}

/**
 * Merges and sanitizes an optional AI-generated coaching response with the
 * deterministic grounded baseline, stripping any placement guarantees and
 * restricting suggested actions strictly to valid internal TalentBridge routes.
 */
const ALLOWED_ACTION_PREFIXES = [
  '/dashboard',
  '/roadmap',
  '/skill-gaps',
  '/evidence',
  '/assessments',
  '/interviews',
  '/resumes',
  '/roles',
  '/profile',
  '/outcomes',
  '/coach',
];

export function mergeGroundedAiCoachResponse(baseResponse, aiResponse, providerLabel = 'groq') {
  if (!aiResponse || typeof aiResponse !== 'object') {
    return baseResponse;
  }

  const cleanedContent = stripDisallowedGuaranteeLanguage(aiResponse.reply || aiResponse.content || '').trim();
  if (cleanedContent.length < 30) {
    return baseResponse;
  }

  const aiActions = Array.isArray(aiResponse.suggestedActions)
    ? aiResponse.suggestedActions
      .filter((action) => (
        action
        && typeof action.label === 'string'
        && typeof action.to === 'string'
        && ALLOWED_ACTION_PREFIXES.some((prefix) => action.to.startsWith(prefix))
      ))
      .slice(0, 3)
      .map((action) => ({
        label: action.label.trim().slice(0, 120),
        to: action.to.trim().slice(0, 200),
        reason: stripDisallowedGuaranteeLanguage(String(action.reason || '')).slice(0, 240),
      }))
    : [];

  return {
    ...baseResponse,
    content: cleanedContent.slice(0, 3900),
    coachMode: providerLabel === 'gemini' ? 'gemini_grounded' : 'groq_grounded',
    aiConsentUsed: true,
    suggestedActions: aiActions.length > 0 ? aiActions : baseResponse.suggestedActions,
    followUpPrompts: baseResponse.followUpPrompts || [],
    disclaimer: COACH_DISCLAIMER,
  };
}
