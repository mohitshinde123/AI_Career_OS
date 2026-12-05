import { formatEnumLabel } from '../../utils/formatters.js';

export const ANTI_GAMING_FLAG_LABELS = {
  duplicate_prompt_answers: 'Repeated similar text across multiple prompts',
  copied_project_summary: 'Closely matched the saved repository description or README summary',
  generic_filler_detected: 'Used generic filler phrases without implementation specifics',
  repetitive_word_padding: 'Repeated words to pad response length',
};

const DOMAIN_PATTERN_RULES = Object.freeze([
  { pattern: /(postgres|postgresql|sql|relational|join|index|acid|transaction)/i, label: 'PostgreSQL' },
  { pattern: /(mongo|mongoose|nosql|document|collection|aggregation)/i, label: 'MongoDB & Data Modeling' },
  { pattern: /(react|jsx|hook|useeffect|usestate|render|dom|virtual|component)/i, label: 'React' },
  { pattern: /(html|css|layout|flex|grid|a11y|accessibility|semantic|wcag|tailwind)/i, label: 'Frontend & CSS' },
  { pattern: /(node|express|middleware|endpoint|rest|http|api|webhook|rate.?limit|idempoten)/i, label: 'Node.js & APIs' },
  { pattern: /(auth|jwt|oauth|rbac|idor|csrf|xss|security|session|cookie|hash|bcrypt)/i, label: 'Auth & Security' },
  { pattern: /(incident|debug|outage|rollback|triage|race|timeout|retry|failure|logging|observab)/i, label: 'Incident Response' },
  { pattern: /(system.?design|architect|scal|cache|caching|queue|distributed|trade.?off|latency|throughput|data.?flow)/i, label: 'System Design' },
  { pattern: /(javascript|closure|promise|async|event.?loop|prototype|hoist|ecmascript|js)/i, label: 'JavaScript' },
  { pattern: /(git|test|ci|cd|deploy|docker|pipeline|unit|integration|regression)/i, label: 'Testing & Delivery' },
  { pattern: /(python|pandas|ml|model|eval|feature|dataset|statistic|experiment|ab.?test)/i, label: 'Data & ML Systems' },
]);

export function countPromptWords(text) {
  const cleaned = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9+#./\-\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(' ').filter((w) => w.length >= 2 || /\d/.test(w)).length;
}

export function formatCooldownRemaining(cooldownUntilOrSeconds, nowMs = Date.now()) {
  let remainingSeconds = 0;
  if (typeof cooldownUntilOrSeconds === 'number') {
    remainingSeconds = Math.max(0, Math.ceil(cooldownUntilOrSeconds));
  } else if (cooldownUntilOrSeconds) {
    const targetMs = new Date(cooldownUntilOrSeconds).getTime();
    if (Number.isFinite(targetMs)) {
      remainingSeconds = Math.max(0, Math.ceil((targetMs - nowMs) / 1000));
    }
  }

  if (remainingSeconds <= 0) return '';
  const mins = Math.floor(remainingSeconds / 60);
  const secs = remainingSeconds % 60;
  if (mins <= 0) return `${secs}s`;
  if (secs === 0) return `${mins}m`;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

export function formatElapsedClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getEstimatedDurationRange(questionCount = 5) {
  const count = Math.max(1, Number(questionCount) || 5);
  if (count <= 3) return '~5–7 min';
  if (count <= 5) return '~5–8 min';
  if (count <= 8) return '~8–10 min';
  return '~12–15 min';
}

/**
 * Converts a question item or raw skill slug (like `full-stack` or `sql_indexes`)
 * into a crisp, specific Title Case domain label (`System Design`, `PostgreSQL`, `React`, etc.).
 */
export function formatAssessmentDomainLabel(itemOrSlug, fallbackTitle = '') {
  const haystack = typeof itemOrSlug === 'string'
    ? `${itemOrSlug} ${fallbackTitle}`
    : `${itemOrSlug?.domain || ''} ${itemOrSlug?.conceptLabel || ''} ${itemOrSlug?.conceptTag || ''} ${itemOrSlug?.itemId || ''} ${itemOrSlug?.prompt || ''} ${fallbackTitle}`;

  for (const rule of DOMAIN_PATTERN_RULES) {
    if (rule.pattern.test(haystack)) {
      return rule.label;
    }
  }

  const rawLabel = typeof itemOrSlug === 'string'
    ? itemOrSlug
    : (itemOrSlug?.conceptLabel || itemOrSlug?.conceptTag || fallbackTitle);

  const normalized = String(rawLabel || '').trim().toLowerCase();
  if (!normalized || normalized === 'full-stack' || normalized === 'full_stack' || normalized === 'fullstack') {
    return 'System Design';
  }
  return formatEnumLabel(rawLabel, 'System Design');
}

/**
 * Semantic assessment score band (<50% Rose Priority Gaps Found, 50–74% Amber Needs Reinforcement,
 * 75%+ Emerald Role-Ready). Never uses neutral blue on 50%.
 */
export function getAssessmentScoreBand(score) {
  const numeric = Math.max(0, Math.min(100, Math.round(Number(score) || 0)));
  if (numeric >= 75) {
    return {
      key: 'role_ready',
      label: 'Role-Ready',
      badgeStatus: 'verified',
      tone: 'emerald',
      bannerClass: 'border-[var(--success)]/35 bg-[var(--success)]/10',
      textClass: 'text-[var(--success)]',
      barClass: 'bg-[var(--success)]',
      headline: 'Mastery threshold reached — Assessment Verified (Tier 4)',
    };
  }
  if (numeric >= 50) {
    return {
      key: 'needs_reinforcement',
      label: 'Needs Reinforcement',
      badgeStatus: 'developing',
      tone: 'amber',
      bannerClass: 'border-[var(--warning)]/35 bg-[var(--warning)]/10',
      textClass: 'text-[var(--warning)]',
      barClass: 'bg-[var(--warning)]',
      headline: 'Partial mastery — reinforce blind spots before retrying',
    };
  }
  return {
    key: 'priority_gaps',
    label: 'Priority Gaps Found',
    badgeStatus: 'needs_proof',
    tone: 'rose',
    bannerClass: 'border-[var(--danger)]/35 bg-[var(--danger)]/10',
    textClass: 'text-[var(--danger)]',
    barClass: 'bg-[var(--danger)]',
    headline: 'Priority skill gaps detected — review concepts below',
  };
}

/**
 * Computes per-domain accuracy breakdown for the graded results grid.
 */
export function computeDomainBreakdown(servedItems = [], rubricBreakdown = [], fallbackTitle = '') {
  const itemById = new Map((servedItems || []).map((it) => [String(it.itemId), it]));
  const domainMap = new Map();

  for (const row of rubricBreakdown || []) {
    const matchedItem = itemById.get(String(row.key));
    const domain = formatAssessmentDomainLabel(
      matchedItem || row.label || row.key,
      fallbackTitle,
    );
    const entry = domainMap.get(domain) || {
      domain,
      passedCount: 0,
      totalCount: 0,
      earnedPoints: 0,
      maxPoints: 0,
    };
    entry.totalCount += 1;
    if (row.passed) entry.passedCount += 1;
    entry.earnedPoints += Number(row.earnedPoints) || 0;
    entry.maxPoints += Number(row.maxPoints) || 0;
    domainMap.set(domain, entry);
  }

  return [...domainMap.values()].map((entry) => {
    const accuracyPct = entry.totalCount > 0
      ? Math.round((entry.passedCount / entry.totalCount) * 100)
      : 0;
    const isStrong = accuracyPct >= 75;
    const isDeveloping = accuracyPct >= 50 && accuracyPct < 75;
    return {
      ...entry,
      accuracyPct,
      statusLabel: isStrong ? 'Strong' : isDeveloping ? 'Developing' : 'Gap',
      badgeStatus: isStrong ? 'verified' : isDeveloping ? 'developing' : 'needs_proof',
    };
  });
}

/**
 * Generates 3–4 clickable Recommended Role Diagnostics cards tailored to the user's target role
 * and wired directly to their available Skill Self-Checks.
 */
export function buildRecommendedRoleDiagnostics(roleTitle = '', skillChecks = []) {
  const checks = Array.isArray(skillChecks) ? skillChecks : [];
  const lowerRole = String(roleTitle || '').toLowerCase();

  const presetBlueprints = /data|ml|ai|analyst|scientist/.test(lowerRole)
    ? [
      {
        id: 'diag-sql',
        domain: 'PostgreSQL',
        title: 'SQL Grain & Query Optimization',
        description: 'Window functions, join fan-outs, indexing, and leakage checks.',
        keywords: ['sql', 'postgres', 'database', 'mongo', 'data'],
        defaultQuestions: 5,
      },
      {
        id: 'diag-system',
        domain: 'System Design',
        title: 'ML Pipeline & Evaluation Rigor',
        description: 'Offline/online eval parity, drift detection, and latency trade-offs.',
        keywords: ['system', 'fullstack', 'architecture', 'api', 'python'],
        defaultQuestions: 8,
      },
      {
        id: 'diag-apis',
        domain: 'Node.js & APIs',
        title: 'Inference APIs & Reliability',
        description: 'Batching, timeouts, idempotent webhooks, and schema contracts.',
        keywords: ['node', 'express', 'api', 'rest', 'backend'],
        defaultQuestions: 5,
      },
      {
        id: 'diag-security',
        domain: 'Auth & Security',
        title: 'Data Privacy & Access Controls',
        description: 'Tenant isolation, token scopes, and audit-safe persistence.',
        keywords: ['auth', 'security', 'git', 'test'],
        defaultQuestions: 5,
      },
    ]
    : /frontend|ui|react/.test(lowerRole)
      ? [
        {
          id: 'diag-react',
          domain: 'React',
          title: 'React Rendering & State Architecture',
          description: 'Effect lifecycles, memoization boundaries, and race-safe fetching.',
          keywords: ['react', 'component', 'frontend'],
          defaultQuestions: 5,
        },
        {
          id: 'diag-js',
          domain: 'JavaScript',
          title: 'JavaScript Async & Event Loop',
          description: 'Microtasks, closures, AbortController cleanup, and memory leaks.',
          keywords: ['javascript', 'js', 'async'],
          defaultQuestions: 5,
        },
        {
          id: 'diag-css',
          domain: 'Frontend & CSS',
          title: 'Layout Systems & Accessibility',
          description: 'Semantic landmarks, keyboard traps, focus rings, and responsive grid.',
          keywords: ['html', 'css', 'tailwind', 'ui'],
          defaultQuestions: 5,
        },
        {
          id: 'diag-security',
          domain: 'Auth & Security',
          title: 'Client Security & API Integration',
          description: 'XSS mitigation, CSRF protection, and resilient HTTP error states.',
          keywords: ['auth', 'security', 'api', 'fullstack'],
          defaultQuestions: 5,
        },
      ]
      : [
        {
          id: 'diag-system',
          domain: 'System Design',
          title: 'System Design & API Architecture',
          description: 'Caching trade-offs, idempotency, rate limits, and horizontal scaling.',
          keywords: ['fullstack', 'system', 'node', 'express', 'api'],
          defaultQuestions: 8,
        },
        {
          id: 'diag-db',
          domain: 'PostgreSQL',
          title: 'Database Modeling & Indexing',
          description: 'Compound indexes, atomic transactions, query plans, and schema design.',
          keywords: ['mongo', 'sql', 'postgres', 'database', 'db'],
          defaultQuestions: 5,
        },
        {
          id: 'diag-react',
          domain: 'React',
          title: 'React & JavaScript Runtime',
          description: 'State transitions, hook dependencies, closures, and render performance.',
          keywords: ['react', 'javascript', 'js', 'html', 'css'],
          defaultQuestions: 5,
        },
        {
          id: 'diag-security',
          domain: 'Incident Response',
          title: 'Security Hardening & Incident Triage',
          description: 'IDOR isolation, auth boundaries, CI regression gates, and rollback plans.',
          keywords: ['auth', 'security', 'git', 'test', 'deploy'],
          defaultQuestions: 5,
        },
      ];

  const usedCheckKeys = new Set();
  return presetBlueprints.map((bp, idx) => {
    const matched = checks.find((c) => {
      const key = c.targetNodeId || c.targetSkillId;
      if (usedCheckKeys.has(key)) return false;
      const hay = `${c.targetSkillId || ''} ${c.title || ''} ${c.templateTitle || ''}`.toLowerCase();
      return bp.keywords.some((kw) => hay.includes(kw));
    }) || checks[idx % Math.max(1, checks.length)] || null;

    if (matched) {
      usedCheckKeys.add(matched.targetNodeId || matched.targetSkillId);
    }

    return {
      ...bp,
      matchedCheck: matched,
      targetNodeId: matched?.targetNodeId || '',
      targetSkillId: matched?.targetSkillId || bp.keywords[0] || 'fullstack',
      inCooldown: Boolean(matched?.inCooldown),
      cooldownUntil: matched?.cooldownUntil || null,
      isVerified: Boolean(matched?.isAssessmentVerified),
    };
  });
}

const CODE_KEYWORDS = new Set([
  'const', 'let', 'var', 'function', 'return', 'async', 'await', 'if', 'else', 'for', 'while',
  'try', 'catch', 'throw', 'new', 'class', 'import', 'export', 'from', 'default', 'true',
  'false', 'null', 'undefined', 'SELECT', 'FROM', 'WHERE', 'JOIN', 'INDEX', 'CREATE', 'UPDATE',
  'DELETE', 'INSERT', 'INTO', 'VALUES', 'ORDER', 'BY', 'GROUP', 'LIMIT', 'BEGIN', 'COMMIT',
]);

/**
 * Lightweight syntax highlighter tokenizer for assessment code blocks (pure JS, zero external deps).
 */
export function tokenizeCodeLine(line) {
  const source = String(line ?? '');
  if (!source) return [{ type: 'plain', text: ' ' }];

  const trimmed = source.trim();
  if (trimmed.startsWith('//') || trimmed.startsWith('#') || trimmed.startsWith('--')) {
    return [{ type: 'comment', text: source }];
  }

  const tokens = [];
  const regex = /('(?:\\.|[^'])*'|"(?:\\.|[^"])*"|`(?:\\.|[^`])*`|\/\/.*$|\b\d+(?:\.\d+)?\b|\b[A-Za-z_$][A-Za-z0-9_$]*\b)/g;
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(source)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'plain', text: source.slice(lastIndex, match.index) });
    }
    const word = match[0];
    if (word.startsWith('//')) {
      tokens.push({ type: 'comment', text: word });
    } else if (word.startsWith("'") || word.startsWith('"') || word.startsWith('`')) {
      tokens.push({ type: 'string', text: word });
    } else if (/^\d/.test(word)) {
      tokens.push({ type: 'number', text: word });
    } else if (CODE_KEYWORDS.has(word)) {
      tokens.push({ type: 'keyword', text: word });
    } else {
      tokens.push({ type: 'identifier', text: word });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < source.length) {
    tokens.push({ type: 'plain', text: source.slice(lastIndex) });
  }

  return tokens;
}

export function getAttemptStatusMeta(status, passed) {
  if (status === 'in_progress') {
    return {
      label: 'In Progress',
      textClass: 'text-[var(--color-primary)]',
      dotClass: 'bg-[var(--color-primary)]',
      badgeStatus: 'active',
    };
  }
  if (status === 'graded' && passed) {
    return {
      label: 'Assessment Verified',
      textClass: 'text-[var(--success)]',
      dotClass: 'bg-[var(--success)]',
      badgeStatus: 'verified',
    };
  }
  if (status === 'graded' && passed === false) {
    return {
      label: 'Needs Review',
      textClass: 'text-[var(--warning)]',
      dotClass: 'bg-[var(--warning)]',
      badgeStatus: 'developing',
    };
  }
  return {
    label: 'Recorded',
    textClass: 'text-[var(--text-secondary)]',
    dotClass: 'bg-[var(--text-muted)]',
    badgeStatus: 'upcoming',
  };
}

export function getAttemptTypeLabel(attemptType) {
  if (attemptType === 'project_explanation') return 'Project-Explanation Check';
  return 'Skill Self-Check';
}

export function makeAssessmentIdempotencyKey(prefix = 'att') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}:${crypto.randomUUID()}`;
  }
  return `${prefix}:${Date.now()}:${Math.random().toString(36).slice(2, 10)}`;
}
