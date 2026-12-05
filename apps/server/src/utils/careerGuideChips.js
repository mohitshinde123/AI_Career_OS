/**
 * Contextual quick-reply chips and verified in-app deep-link actions
 * for TalentBridge's AI Career Guide.
 *
 * IMPORTANT: Every `to` route below MUST exist in apps/client/src/app/App.jsx.
 */

export const STARTER_PROMPTS = Object.freeze([
  'How can I improve my readiness score this week?',
  'Make a 7-day study plan for my missing skills',
  'Which project should I build next for my target role?',
  'Review my profile and tell me if I am ready to apply',
]);

const VERIFIED_ROUTES = new Set([
  '/dashboard',
  '/profile',
  '/industries',
  '/roles',
  '/roadmap',
  '/evidence',
  '/proof/create',
  '/assessments',
  '/interviews',
  '/coach',
  '/outcomes',
  '/jobs',
  '/resumes',
]);

const REFUSAL_PATTERNS = [
  /only help with career/i,
  /only answer.*career/i,
  /stick to career/i,
  /outside.*career/i,
  /cannot help with (?:that|this|non-career|unrelated)/i,
  /i can(?:'t| not) help with (?:that|movies|sports|cricket|recipes|jokes|astrology|politics|general)/i,
  /career planning, skills, study plans/i,
  /live (?:graded )?(?:oa|online assessment|exam)/i,
];

export function isOffTopicRefusal(replyText = '') {
  const text = String(replyText || '').trim();
  if (!text) return false;
  return REFUSAL_PATTERNS.some((pattern) => pattern.test(text));
}

function normalizeActionLinks(links) {
  const seen = new Set();
  const safe = [];
  for (const link of links) {
    if (!link || typeof link.label !== 'string' || typeof link.to !== 'string') continue;
    if (!VERIFIED_ROUTES.has(link.to)) continue;
    const key = `${link.to}::${link.label}`;
    if (seen.has(key)) continue;
    seen.add(key);
    safe.push({ label: link.label.trim(), to: link.to });
    if (safe.length >= 2) break;
  }
  return safe;
}

function normalizeQuickReplies(replies) {
  const seen = new Set();
  const unique = [];
  for (const item of replies) {
    const cleaned = String(item || '').replace(/\s+/g, ' ').trim();
    if (!cleaned) continue;
    const lower = cleaned.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    unique.push(cleaned);
    if (unique.length >= 3) break;
  }
  for (const fallback of STARTER_PROMPTS) {
    if (unique.length >= 3) break;
    if (!seen.has(fallback.toLowerCase())) {
      seen.add(fallback.toLowerCase());
      unique.push(fallback);
    }
  }
  return unique.slice(0, 3);
}

export function buildContextualChips(userContext = {}, lastReplyText = '') {
  const ctx = userContext && typeof userContext === 'object' ? userContext : {};
  const reply = String(lastReplyText || '').trim();

  if (isOffTopicRefusal(reply)) {
    return {
      quickReplies: STARTER_PROMPTS.slice(0, 3),
      actionLinks: [{ label: 'View Career Roadmap', to: '/roadmap' }],
    };
  }

  const topGap = String(ctx?.topGaps?.[0]?.skillName || '').trim();
  const targetRole = String(ctx?.targetRole || '').trim();
  const hasTargetRole = Boolean(targetRole && targetRole.toLowerCase() !== 'not set yet');
  const verifiedProofsCount = Number(ctx?.verifiedProofsCount || 0);

  // 1. 7-day study plan / schedule reply
  if (/\bday\s*1\b/i.test(reply) || /\b7[- ]day\b/i.test(reply) || /\bstudy plan\b/i.test(reply)) {
    return {
      quickReplies: normalizeQuickReplies([
        topGap
          ? `Give me exact resources and Day 1 tasks for ${topGap}`
          : 'Break Day 1 into a 60-minute step-by-step checklist',
        topGap
          ? `What mini-project can prove ${topGap} by the weekend?`
          : 'Which small project can I finish this week to prove progress?',
        'Quiz me with 3 quick questions to check my basics',
      ]),
      actionLinks: normalizeActionLinks([
        { label: 'Open Career Roadmap', to: '/roadmap' },
        { label: 'Take Skill Assessment', to: '/assessments' },
      ]),
    };
  }

  // 2. Project / GitHub / portfolio proof reply
  if (/\b(?:github|portfolio|project|proof|readme|deploy|deployment)\b/i.test(reply)) {
    return {
      quickReplies: normalizeQuickReplies([
        'Give me a clean README and feature checklist for this project',
        'How should I explain this project in an interview?',
        'How do I verify this project in TalentBridge Proof Vault?',
      ]),
      actionLinks: normalizeActionLinks([
        { label: 'Submit Proof in Vault', to: '/evidence' },
        { label: 'View Career Roadmap', to: '/roadmap' },
      ]),
    };
  }

  // 3. Interview / mock interview reply
  if (/\b(?:interview|rubric|mock|star method|hr round|technical round)\b/i.test(reply)) {
    return {
      quickReplies: normalizeQuickReplies([
        topGap
          ? `Ask me 3 interview questions on ${topGap} one by one`
          : 'Ask me 3 practical interview questions for my target role',
        'Give me a simple 60-second self-introduction template',
        'What common mistakes should I avoid in my next mock interview?',
      ]),
      actionLinks: normalizeActionLinks([
        { label: 'Practice Mock Interview', to: '/interviews' },
        { label: 'Take Skill Assessment', to: '/assessments' },
      ]),
    };
  }

  // 4. Resume / ATS / application readiness reply
  if (/\b(?:resume|ats|cv|apply|application|shortlist|recruiter|cover letter)\b/i.test(reply)) {
    return {
      quickReplies: normalizeQuickReplies([
        topGap
          ? `Write 2 strong resume bullet points showing ${topGap}`
          : 'Help me rewrite my project bullet points for ATS',
        'Draft a short cold message to a recruiter on LinkedIn',
        'What must I fix first before sending more applications?',
      ]),
      actionLinks: normalizeActionLinks([
        { label: 'Open Resume Studio', to: '/resumes' },
        { label: 'Track Applications', to: '/outcomes' },
      ]),
    };
  }

  // 5. Workplace / professional communication reply
  if (/\b(?:linkedin|cold email|manager|follow[- ]up email|outreach|referral)\b/i.test(reply)) {
    return {
      quickReplies: normalizeQuickReplies([
        'Make this message shorter and more direct for LinkedIn',
        'Write a polite follow-up message if they do not reply in 4 days',
        'Check if my profile is ready before I message recruiters',
      ]),
      actionLinks: normalizeActionLinks([
        { label: 'Track Applications', to: '/outcomes' },
        { label: 'Open Resume Studio', to: '/resumes' },
      ]),
    };
  }

  // 6. Default / readiness & skill gap guidance
  if (!hasTargetRole) {
    return {
      quickReplies: normalizeQuickReplies([
        'Help me pick the best tech role for my background',
        'What skills are most in demand for freshers right now?',
        'Make a 7-day starter plan to build momentum',
      ]),
      actionLinks: normalizeActionLinks([
        { label: 'Choose Target Role', to: '/roles' },
        { label: 'Update Profile', to: '/profile' },
      ]),
    };
  }

  return {
    quickReplies: normalizeQuickReplies([
      topGap
        ? `Make a 7-day plan to close my ${topGap} gap`
        : 'Make a 7-day study plan for my missing skills',
      verifiedProofsCount === 0
        ? `Which starter project should I build first for ${targetRole}?`
        : `How can I lift my ${targetRole} readiness score fastest?`,
      topGap
        ? `Give me 3 interview questions on ${topGap}`
        : 'Review my profile and tell me if I am ready to apply',
    ]),
    actionLinks: normalizeActionLinks([
      { label: 'View Career Roadmap', to: '/roadmap' },
      verifiedProofsCount === 0
        ? { label: 'Add First Proof', to: '/evidence' }
        : { label: 'Practice Mock Interview', to: '/interviews' },
    ]),
  };
}
