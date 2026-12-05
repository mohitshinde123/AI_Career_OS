/**
 * Phase 9 — Pure Deterministic Assessment & Project-Explanation Rubric Engine
 *
 * Strictly Pure JavaScript, zero database calls, zero external LLM calls.
 * Enforces:
 * - Deterministic objective self-check grading + question/option rotation
 * - Fair canonical concept/synonym-group rubric grading for short structured project explanations
 * - Anti-boilerplate, cross-prompt duplication, and anti-README-copy detection
 * - Zero answer-key leakage while attempt.status === 'in_progress'
 * - Fast-Track repo gaming signal detection for targeted Next Best Action prompting
 */

import crypto from 'node:crypto';

export const ASSESSMENT_ENGINE_VERSION = 1;
export const DEFAULT_PASS_THRESHOLD = 75;
export const DEFAULT_COOLDOWN_MINUTES = 15;
export const MAX_ATTEMPTS_PER_HOUR = 5;

/**
 * Canonical concept/synonym groups (not fragile single-word matching).
 * Matching ANY phrase/synonym inside a group credits that engineering concept cleanly.
 */
export const ARCHITECTURE_CONCEPT_GROUPS = Object.freeze([
  {
    key: 'client_ui_layer',
    label: 'Client / UI interaction layer',
    synonyms: [
      'react', 'component', 'frontend', 'client', 'browser', 'form', 'ui', 'state',
      'view', 'page', 'hook', 'context', 'router', 'dom', 'interface', 'user clicks', 'submits',
    ],
  },
  {
    key: 'api_transport_layer',
    label: 'API / controller / HTTP boundary',
    synonyms: [
      'api', 'endpoint', 'route', 'router', 'express', 'controller', 'middleware', 'http',
      'rest', 'fetch', 'axios', 'request', 'response', 'post', 'get', 'put', 'patch', 'delete',
      'json', 'payload', 'graphql', 'server', 'backend', 'handler', 'service layer',
    ],
  },
  {
    key: 'data_persistence_layer',
    label: 'Database / persistence model',
    synonyms: [
      'database', 'mongodb', 'mongoose', 'schema', 'model', 'collection', 'document', 'index',
      'query', 'sql', 'postgres', 'postgresql', 'mysql', 'sqlite', 'prisma', 'drizzle', 'redis',
      'table', 'persist', 'storage', 'record', 'snapshot', 'transaction', 'upsert',
    ],
  },
  {
    key: 'validation_auth_layer',
    label: 'Validation / auth / access control',
    synonyms: [
      'auth', 'authentication', 'authorization', 'token', 'jwt', 'clerk', 'session', 'oauth',
      'middleware', 'zod', 'validate', 'validation', 'sanitize', 'permission', 'owner', 'scoped',
      'guard', 'protected', 'cors', 'rate limit', 'bcrypt', 'hash',
    ],
  },
]);

export const FAILURE_TRADEOFF_CONCEPT_GROUPS = Object.freeze([
  {
    key: 'failure_or_bug_mode',
    label: 'Concrete failure mode or bug scenario',
    synonyms: [
      'bug', 'error', 'fail', 'failure', 'crash', 'race condition', 'stale', 'timeout',
      'duplicate', 'overflow', 'leak', 'mismatch', 'edge case', 'null', 'undefined',
      '404', '401', '403', '429', '500', 'invalid', 'broken', 'bottleneck', 'latency', 'slow',
    ],
  },
  {
    key: 'root_cause_diagnosis',
    label: 'Root-cause or diagnostic reasoning',
    synonyms: [
      'because', 'caused by', 'root cause', 'diagnosed', 'traced', 'inspect', 'network tab',
      'log', 'logs', 'stack trace', 'reproduce', 'discovered', 'found that', 'turns out',
      'when', 'if', 'happened when', 'issue was',
    ],
  },
  {
    key: 'mitigation_or_tradeoff',
    label: 'Concrete fix, safeguard, or engineering tradeoff',
    synonyms: [
      'fixed', 'solved', 'mitigated', 'prevented', 'guard', 'fallback', 'retry', 'idempotency',
      'index', 'cache', 'abort', 'cleanup', 'transaction', 'rollback', 'debounce', 'throttle',
      'tradeoff', 'trade-off', 'instead of', 'chose', 'chosen over', 'compared to', 'simpler',
      'maintainable', 'deterministic', 'scalable', 'test', 'unit test', 'verified',
    ],
  },
]);

const STACK_SYNONYM_FAMILIES = Object.freeze({
  react: ['react', 'jsx', 'hooks', 'usestate', 'useeffect', 'component', 'vite', 'next', 'nextjs', 'react-router'],
  javascript: ['javascript', 'js', 'es6', 'async', 'await', 'promise', 'closure', 'ecmascript'],
  typescript: ['typescript', 'ts', 'interface', 'type safety', 'typed'],
  html: ['html', 'html5', 'semantic', 'accessibility', 'aria', 'dom'],
  css: ['css', 'css3', 'tailwind', 'tailwindcss', 'flexbox', 'grid', 'responsive', 'scss', 'sass'],
  tailwindcss: ['tailwind', 'tailwindcss', 'utility classes', 'css', 'responsive'],
  nodejs: ['node', 'nodejs', 'node.js', 'event loop', 'express', 'middleware', 'runtime', 'server'],
  express: ['express', 'expressjs', 'middleware', 'router', 'route', 'api', 'rest'],
  mongodb: ['mongodb', 'mongo', 'mongoose', 'schema', 'collection', 'document', 'bson', 'aggregation', 'atlas', 'nosql'],
  sql: ['sql', 'postgres', 'postgresql', 'mysql', 'sqlite', 'prisma', 'drizzle', 'relational', 'table', 'join'],
  auth: ['auth', 'clerk', 'jwt', 'oauth', 'session', 'token', 'bearer', 'rbac', 'login', 'password', 'bcrypt'],
  rest: ['rest', 'restful', 'api', 'http', 'endpoint', 'json', 'status code', 'fetch', 'axios'],
  testing: ['test', 'testing', 'jest', 'vitest', 'playwright', 'cypress', 'unit test', 'integration', 'assert'],
  git: ['git', 'github', 'commit', 'branch', 'pull request', 'ci', 'workflow'],
  python: ['python', 'fastapi', 'flask', 'django', 'pandas', 'pytest', 'pip'],
  docker: ['docker', 'container', 'dockerfile', 'compose', 'image'],
});

const GENERIC_FILLER_PHRASES = Object.freeze([
  'it works great',
  'very good project',
  'i built this project using modern technologies',
  'everything works as expected',
  'this is a full stack project',
  'lorem ipsum',
  'asdf',
  'test test test',
  'i learned a lot from this project',
]);

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9+#./\-\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function countWords(value) {
  const normalized = normalizeText(value);
  if (!normalized) return 0;
  return normalized.split(' ').filter((w) => w.length >= 2 || /\d/.test(w)).length;
}

function buildNgrams(text, n = 4) {
  const words = normalizeText(text).split(' ').filter(Boolean);
  const grams = new Set();
  if (words.length < n) return grams;
  for (let i = 0; i <= words.length - n; i += 1) {
    grams.add(words.slice(i, i + n).join(' '));
  }
  return grams;
}

export function computeTextOverlapRatio(textA, textB, ngramSize = 4) {
  const gramsA = buildNgrams(textA, ngramSize);
  const gramsB = buildNgrams(textB, ngramSize);
  if (gramsA.size === 0 || gramsB.size === 0) return 0;
  let shared = 0;
  for (const gram of gramsA) {
    if (gramsB.has(gram)) shared += 1;
  }
  return shared / Math.min(gramsA.size, gramsB.size);
}

function matchesSynonymGroup(normalizedText, synonyms = []) {
  if (!normalizedText) return false;
  for (const syn of synonyms) {
    const cleanSyn = normalizeText(syn);
    if (!cleanSyn) continue;
    if (cleanSyn.includes(' ')) {
      if (normalizedText.includes(cleanSyn)) return true;
    } else {
      // Word-boundary-safe check for short tokens like "js", "ts", "ui", "if"
      const escaped = cleanSyn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`(^|\\s|/|-)${escaped}($|\\s|/|-|\\.)`, 'i');
      if (regex.test(normalizedText)) return true;
    }
  }
  return false;
}

function seededPrng(seedStr) {
  const hash = crypto.createHash('sha256').update(String(seedStr || 'seed')).digest();
  let state = hash.readUInt32BE(0) || 1;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function shuffleWithRng(list, rng) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Deterministically selects `count` questions from a template pool (prioritizing unseen items
 * when retrying after a previous attempt) and shuffles answer options per item.
 */
export function selectAndShuffleQuestions({
  templateItems = [],
  count = 5,
  seed = '',
  excludeItemIds = [],
} = {}) {
  const rng = seededPrng(seed || crypto.randomUUID());
  const excludeSet = new Set(excludeItemIds.map(String));

  const freshItems = templateItems.filter((item) => !excludeSet.has(String(item.itemId)));
  const priorItems = templateItems.filter((item) => excludeSet.has(String(item.itemId)));

  const orderedPool = [
    ...shuffleWithRng(freshItems, rng),
    ...shuffleWithRng(priorItems, rng),
  ];

  const selected = orderedPool.slice(0, Math.min(count, orderedPool.length));

  const servedItems = [];
  const gradingKey = [];

  for (const item of selected) {
    const shuffledOptions = shuffleWithRng(item.options || [], rng).map((opt) => ({
      optionId: opt.optionId,
      text: opt.text,
    }));

    servedItems.push({
      itemId: item.itemId,
      itemKind: 'objective_mcq',
      prompt: item.prompt,
      guidance: 'Select the single best engineering answer.',
      codeSnippet: item.codeSnippet || '',
      options: shuffledOptions,
      conceptTag: item.conceptTag,
      conceptLabel: item.conceptLabel || item.conceptTag,
      minWords: 0,
    });

    gradingKey.push({
      itemId: item.itemId,
      correctOptionId: item.correctOptionId,
      explanation: item.explanation,
      conceptTag: item.conceptTag,
      conceptLabel: item.conceptLabel || item.conceptTag,
      expectedConceptGroups: [],
    });
  }

  return { servedItems, gradingKey };
}

/**
 * Generates 3 repo-anchored structured prompts for a Project-Explanation Check
 * using the verified GitHub metadata stored in Phase 8.
 */
export function buildProjectExplanationPrompts(evidenceItem = {}) {
  const github = evidenceItem.artifacts?.github || {};
  const repoFullName = github.owner && github.repo
    ? `${github.owner}/${github.repo}`
    : (evidenceItem.title || 'your submitted project');
  const languages = (github.detectedLanguages || []).filter(Boolean);
  const deps = (github.detectedDependencies || []).filter(Boolean);
  const linkedSkills = (evidenceItem.linkedSkillIds || []).filter(Boolean);

  const stackHighlight = [...new Set([...languages.slice(0, 3), ...deps.slice(0, 4)])];
  const stackSummary = stackHighlight.length > 0
    ? stackHighlight.join(', ')
    : (linkedSkills.length > 0 ? linkedSkills.slice(0, 4).join(', ') : 'your chosen frontend/backend stack');

  const servedItems = [
    {
      itemId: 'proj_architecture_flow',
      itemKind: 'structured_text',
      prompt: `Walk through the end-to-end architecture and data flow of "${repoFullName}". When a user triggers the core action in the UI, how does the request move through your client, API/routes, validation/auth, and database/storage layers?`,
      guidance: `Reference the real layers in ${repoFullName} (detected signals: ${stackSummary}). Aim for 30+ words explaining concrete responsibilities, not a copy of your README.`,
      codeSnippet: '',
      options: [],
      conceptTag: 'project_architecture_flow',
      conceptLabel: 'End-to-End Architecture & Data Flow',
      minWords: 25,
    },
    {
      itemId: 'proj_stack_tradeoff',
      itemKind: 'structured_text',
      prompt: `Your repository uses ${stackSummary}. Pick one key library, schema decision, or architectural choice you made in "${repoFullName}" and explain why you chose it over an alternative, plus one limitation or tradeoff it introduces.`,
      guidance: 'Name at least two real technologies/dependencies from your repository and explain the concrete tradeoff.',
      codeSnippet: '',
      options: [],
      conceptTag: 'project_stack_tradeoff',
      conceptLabel: 'Stack & Dependency Tradeoff Reasoning',
      minWords: 25,
    },
    {
      itemId: 'proj_failure_debugging',
      itemKind: 'structured_text',
      prompt: `Describe one real bug, security boundary, or failure mode you encountered (or guarded against) while building "${repoFullName}". What caused it, how did you diagnose or test it, and how does your code handle it safely now?`,
      guidance: 'Include the failure trigger, root cause, and specific fix/safeguard (e.g., validation, error handling, race condition, auth check, or query performance).',
      codeSnippet: '',
      options: [],
      conceptTag: 'project_failure_debugging',
      conceptLabel: 'Failure Modes, Security & Debugging',
      minWords: 25,
    },
  ];

  const gradingKey = [
    {
      itemId: 'proj_architecture_flow',
      correctOptionId: '',
      explanation: 'Strong project ownership traces how UI state, API/controller handlers, validation/auth, and data persistence collaborate end-to-end.',
      conceptTag: 'project_architecture_flow',
      conceptLabel: 'End-to-End Architecture & Data Flow',
      expectedConceptGroups: ARCHITECTURE_CONCEPT_GROUPS.map((g) => g.key),
    },
    {
      itemId: 'proj_stack_tradeoff',
      correctOptionId: '',
      explanation: 'Strong technical justification ties decisions directly to detected repository dependencies/languages and articulates concrete tradeoffs.',
      conceptTag: 'project_stack_tradeoff',
      conceptLabel: 'Stack & Dependency Tradeoff Reasoning',
      expectedConceptGroups: stackHighlight.map((s) => normalizeText(s)),
    },
    {
      itemId: 'proj_failure_debugging',
      correctOptionId: '',
      explanation: 'Strong debugging mastery explains the failure symptom, underlying root cause, and concrete code safeguard.',
      conceptTag: 'project_failure_debugging',
      conceptLabel: 'Failure Modes, Security & Debugging',
      expectedConceptGroups: FAILURE_TRADEOFF_CONCEPT_GROUPS.map((g) => g.key),
    },
  ];

  const repoContextSnapshot = {
    repoUrl: github.repoUrl || '',
    repoFullName,
    description: evidenceItem.description || github.description || '',
    roleContribution: evidenceItem.roleContribution || '',
    detectedLanguages: languages.slice(0, 12),
    detectedDependencies: deps.slice(0, 30),
    linkedSkillIds: linkedSkills.slice(0, 20),
    linkedNodeIds: (evidenceItem.linkedNodeIds || []).slice(0, 20),
    readmePresent: Boolean(github.readmePresent),
    isFork: Boolean(github.isFork),
    authorMatchedProfile: Boolean(github.authorMatchedProfile),
  };

  return { servedItems, gradingKey, repoContextSnapshot };
}

/**
 * Deterministic grading for objective Skill Self-Checks (5-7 items).
 */
export function gradeSkillSelfCheck({
  servedItems = [],
  gradingKey = [],
  responses = [],
  passThreshold = DEFAULT_PASS_THRESHOLD,
  recommendedNodeId = '',
  recommendedNodeTitle = '',
} = {}) {
  const keyByItemId = new Map(gradingKey.map((k) => [String(k.itemId), k]));
  const responseByItemId = new Map(responses.map((r) => [String(r.itemId), r]));

  const totalItems = servedItems.length;
  if (totalItems === 0) {
    return {
      score: 0,
      passed: false,
      rubricBreakdown: [],
      missedConcepts: [],
      antiGamingFlags: [],
      correctCount: 0,
      totalCount: 0,
    };
  }

  const basePointsPerItem = Math.floor(100 / totalItems);
  let remainder = 100 - basePointsPerItem * totalItems;

  let correctCount = 0;
  let earnedTotal = 0;
  const rubricBreakdown = [];
  const missedConceptMap = new Map();

  for (const item of servedItems) {
    const key = keyByItemId.get(String(item.itemId));
    const resp = responseByItemId.get(String(item.itemId));
    const selectedOptionId = String(resp?.selectedOptionId || '').trim();
    const correctOptionId = String(key?.correctOptionId || '').trim();
    const isCorrect = Boolean(selectedOptionId && correctOptionId && selectedOptionId === correctOptionId);

    const maxPoints = basePointsPerItem + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder -= 1;

    const earnedPoints = isCorrect ? maxPoints : 0;
    earnedTotal += earnedPoints;
    if (isCorrect) correctCount += 1;

    const correctOptionObj = (item.options || []).find((opt) => opt.optionId === correctOptionId);
    const feedback = isCorrect
      ? `Correct. ${key?.explanation || ''}`.trim()
      : `Missed (${item.conceptLabel}). Expected: "${correctOptionObj?.text || correctOptionId}". ${key?.explanation || ''}`.trim();

    rubricBreakdown.push({
      key: item.itemId,
      label: item.conceptLabel || item.conceptTag,
      maxPoints,
      earnedPoints,
      passed: isCorrect,
      feedback: feedback.slice(0, 800),
      selectedOptionId,
      correctOptionId,
      matchedConcepts: isCorrect ? [item.conceptLabel || item.conceptTag] : [],
    });

    if (!isCorrect && key) {
      const tag = key.conceptTag || item.conceptTag;
      if (!missedConceptMap.has(tag)) {
        missedConceptMap.set(tag, {
          conceptTag: tag,
          conceptLabel: key.conceptLabel || item.conceptLabel || tag,
          explanation: key.explanation || 'Review this concept in your roadmap before retrying.',
          recommendedNodeId: recommendedNodeId || '',
          recommendedNodeTitle: recommendedNodeTitle || '',
        });
      }
    }
  }

  const score = Math.max(0, Math.min(100, Math.round(earnedTotal)));
  return {
    score,
    passed: score >= passThreshold,
    rubricBreakdown,
    missedConcepts: [...missedConceptMap.values()],
    antiGamingFlags: [],
    correctCount,
    totalCount: totalItems,
  };
}

/**
 * Builds canonical expected stack tokens from the verified GitHub repo context
 * so any synonym in the user's answer (e.g., "Mongoose schema" for "mongodb",
 * "JSX hooks" for "react") earns full credit.
 */
function buildExpectedStackGroups(repoContext = {}) {
  const rawSignals = [
    ...(repoContext.detectedLanguages || []),
    ...(repoContext.detectedDependencies || []),
    ...(repoContext.linkedSkillIds || []),
  ]
    .map((s) => normalizeText(s))
    .filter((s) => s.length >= 2);

  const groups = new Map();
  for (const sig of rawSignals) {
    // Strip scoped npm prefix like @clerk/express -> clerk, express
    const parts = sig.replace(/^@/, '').split(/[/-]+/).filter((p) => p.length >= 2);
    const label = sig;
    const synonyms = new Set([sig, ...parts]);

    for (const [family, famSynonyms] of Object.entries(STACK_SYNONYM_FAMILIES)) {
      if (sig === family || parts.includes(family) || famSynonyms.includes(sig)) {
        for (const fs of famSynonyms) synonyms.add(fs);
      }
    }
    groups.set(sig, { key: sig, label, synonyms: [...synonyms] });
  }

  // Fallback if repo had very few detected signals
  if (groups.size === 0) {
    groups.set('web_stack', {
      key: 'web_stack',
      label: 'Core web stack',
      synonyms: ['javascript', 'react', 'node', 'express', 'api', 'database', 'html', 'css'],
    });
  }

  return [...groups.values()];
}

/**
 * Fair, deterministic structured rubric grader for 3-prompt Project-Explanation Checks.
 * Uses canonical concept/synonym groups + anti-boilerplate & anti-README-copy checks.
 */
export function gradeProjectExplanation({
  servedItems = [],
  repoContext = {},
  responses = [],
  passThreshold = DEFAULT_PASS_THRESHOLD,
  recommendedNodeId = '',
  recommendedNodeTitle = '',
} = {}) {
  const responseByItemId = new Map(responses.map((r) => [String(r.itemId), String(r.answerText || '').trim()]));
  const answerArch = responseByItemId.get('proj_architecture_flow') || responseByItemId.get(servedItems[0]?.itemId) || '';
  const answerStack = responseByItemId.get('proj_stack_tradeoff') || responseByItemId.get(servedItems[1]?.itemId) || '';
  const answerDebug = responseByItemId.get('proj_failure_debugging') || responseByItemId.get(servedItems[2]?.itemId) || '';

  const allAnswers = [answerArch, answerStack, answerDebug];
  const combinedText = normalizeText(allAnswers.join(' '));
  const normArch = normalizeText(answerArch);
  const normStack = normalizeText(answerStack);
  const normDebug = normalizeText(answerDebug);

  const antiGamingFlags = [];

  // Anti-gaming check 1: Cross-prompt duplicate pasting
  const dup01 = computeTextOverlapRatio(answerArch, answerStack, 4);
  const dup02 = computeTextOverlapRatio(answerArch, answerDebug, 4);
  const dup12 = computeTextOverlapRatio(answerStack, answerDebug, 4);
  const hasDuplicatePromptAnswers = Math.max(dup01, dup02, dup12) >= 0.65;
  if (hasDuplicatePromptAnswers) {
    antiGamingFlags.push('duplicate_prompt_answers');
  }

  // Anti-gaming check 2: Copying stored project description / README summary verbatim
  const referenceDescription = `${repoContext.description || ''} ${repoContext.roleContribution || ''}`.trim();
  const descriptionOverlap = referenceDescription.length >= 60
    ? Math.max(
      computeTextOverlapRatio(answerArch, referenceDescription, 4),
      computeTextOverlapRatio(answerStack, referenceDescription, 4),
      computeTextOverlapRatio(answerDebug, referenceDescription, 4),
    )
    : 0;
  const hasCopiedDescription = descriptionOverlap >= 0.72;
  if (hasCopiedDescription) {
    antiGamingFlags.push('copied_project_summary');
  }

  // Anti-gaming check 3: Generic filler / ultra-short spam
  const wordCounts = allAnswers.map(countWords);
  const totalWords = wordCounts.reduce((a, b) => a + b, 0);
  const hasFillerSpam = GENERIC_FILLER_PHRASES.some((phrase) => combinedText.includes(phrase)) && totalWords < 75;
  if (hasFillerSpam) {
    antiGamingFlags.push('generic_filler_detected');
  }

  // Anti-gaming check 4: Excessive word repetition (e.g., repeating the same word 15 times to hit word count)
  const allTokens = combinedText.split(' ').filter((w) => w.length >= 3);
  const uniqueTokenRatio = allTokens.length >= 20 ? new Set(allTokens).size / allTokens.length : 1;
  const hasRepetitivePadding = allTokens.length >= 20 && uniqueTokenRatio < 0.35;
  if (hasRepetitivePadding) {
    antiGamingFlags.push('repetitive_word_padding');
  }

  const missedConcepts = [];

  // Criterion 1: Architecture & Request/Data Flow (30 pts)
  const matchedArchGroups = ARCHITECTURE_CONCEPT_GROUPS.filter((g) =>
    matchesSynonymGroup(normArch, g.synonyms) || matchesSynonymGroup(combinedText, g.synonyms),
  );
  const archPrimaryMatches = ARCHITECTURE_CONCEPT_GROUPS.filter((g) =>
    matchesSynonymGroup(normArch, g.synonyms),
  );
  let archPoints = 0;
  if (wordCounts[0] >= 12) {
    // 3+ distinct layers -> full 30 pts; 2 layers -> 22 pts; 1 layer -> 12 pts
    if (archPrimaryMatches.length >= 3 || (archPrimaryMatches.length >= 2 && matchedArchGroups.length >= 3)) {
      archPoints = 30;
    } else if (archPrimaryMatches.length === 2) {
      archPoints = 22;
    } else if (archPrimaryMatches.length === 1 || matchedArchGroups.length >= 2) {
      archPoints = 12;
    } else {
      archPoints = 4;
    }
  }
  const archPassed = archPoints >= 22;
  const missingArchLabels = ARCHITECTURE_CONCEPT_GROUPS
    .filter((g) => !matchedArchGroups.some((m) => m.key === g.key))
    .map((g) => g.label);
  if (!archPassed) {
    missedConcepts.push({
      conceptTag: 'project_architecture_flow',
      conceptLabel: 'End-to-End Architecture & Data Flow',
      explanation: `Trace at least 3 layers concretely (e.g., ${missingArchLabels.slice(0, 2).join(' and ') || 'client UI, API route/controller, and database persistence'}).`,
      recommendedNodeId,
      recommendedNodeTitle,
    });
  }

  // Criterion 2: Stack & Dependency Alignment (25 pts)
  const expectedStackGroups = buildExpectedStackGroups(repoContext);
  const matchedStackGroups = expectedStackGroups.filter((g) =>
    matchesSynonymGroup(normStack, g.synonyms) || matchesSynonymGroup(combinedText, g.synonyms),
  );
  const hasTradeoffReasoning = matchesSynonymGroup(normStack, [
    'because', 'tradeoff', 'trade-off', 'instead of', 'over', 'alternative', 'pros', 'cons',
    'limitation', 'downside', 'chose', 'chosen', 'benefit', 'faster', 'simpler', 'strict', 'flexible',
  ]);
  const targetStackCount = Math.min(2, expectedStackGroups.length);
  let stackPoints = 0;
  if (wordCounts[1] >= 12) {
    const stackCoverageScore = targetStackCount > 0
      ? Math.round((Math.min(matchedStackGroups.length, targetStackCount) / targetStackCount) * 15)
      : 15;
    const tradeoffScore = hasTradeoffReasoning ? 10 : 4;
    stackPoints = Math.min(25, stackCoverageScore + tradeoffScore);
  }
  const stackPassed = stackPoints >= 18;
  if (!stackPassed) {
    const sampleExpected = expectedStackGroups.slice(0, 3).map((g) => g.label).join(', ');
    missedConcepts.push({
      conceptTag: 'project_stack_tradeoff',
      conceptLabel: 'Stack & Dependency Tradeoff Reasoning',
      explanation: `Ground your tradeoff explanation in your repository’s actual stack (${sampleExpected}) and explicitly state why you chose it over an alternative plus one limitation.`,
      recommendedNodeId,
      recommendedNodeTitle,
    });
  }

  // Criterion 3: Failure Modes, Security & Debugging (25 pts)
  const matchedFailureGroups = FAILURE_TRADEOFF_CONCEPT_GROUPS.filter((g) =>
    matchesSynonymGroup(normDebug, g.synonyms),
  );
  let debugPoints = 0;
  if (wordCounts[2] >= 12) {
    if (matchedFailureGroups.length >= 3) debugPoints = 25;
    else if (matchedFailureGroups.length === 2) debugPoints = 18;
    else if (matchedFailureGroups.length === 1) debugPoints = 10;
    else debugPoints = 4;
  }
  const debugPassed = debugPoints >= 18;
  if (!debugPassed) {
    const missingDebug = FAILURE_TRADEOFF_CONCEPT_GROUPS
      .filter((g) => !matchedFailureGroups.some((m) => m.key === g.key))
      .map((g) => g.label);
    missedConcepts.push({
      conceptTag: 'project_failure_debugging',
      conceptLabel: 'Failure Modes, Security & Debugging',
      explanation: `Explain a concrete bug or edge case clearly, including: ${missingDebug.join(', ') || 'failure symptom, root cause, and code safeguard'}.`,
      recommendedNodeId,
      recommendedNodeTitle,
    });
  }

  // Criterion 4: Substantive Depth & Ownership Authenticity (20 pts)
  const promptsMeetingDepth = wordCounts.filter((wc) => wc >= 20).length;
  let depthPoints = Math.round((promptsMeetingDepth / 3) * 14) + (totalWords >= 75 ? 6 : totalWords >= 45 ? 3 : 0);
  if (hasDuplicatePromptAnswers) depthPoints = Math.max(0, depthPoints - 14);
  if (hasCopiedDescription) depthPoints = Math.max(0, depthPoints - 12);
  if (hasFillerSpam || hasRepetitivePadding) depthPoints = Math.max(0, depthPoints - 12);
  depthPoints = Math.min(20, Math.max(0, depthPoints));
  const depthPassed = depthPoints >= 14 && antiGamingFlags.length === 0;

  if (!depthPassed) {
    const reasons = [];
    if (promptsMeetingDepth < 3) reasons.push('provide substantive answers (~25+ words) for all 3 prompts');
    if (hasDuplicatePromptAnswers) reasons.push('avoid pasting the same explanation across multiple prompts');
    if (hasCopiedDescription) reasons.push('explain the implementation in your own words rather than pasting your repository summary/README');
    if (hasFillerSpam || hasRepetitivePadding) reasons.push('replace generic filler or repetitive words with specific implementation details');
    missedConcepts.push({
      conceptTag: 'ownership_depth_authenticity',
      conceptLabel: 'Original Implementation Depth',
      explanation: `To strengthen ownership proof: ${reasons.join('; ')}.`,
      recommendedNodeId,
      recommendedNodeTitle,
    });
  }

  const rubricBreakdown = [
    {
      key: 'architecture_data_flow',
      label: 'Architecture & Request/Data Flow',
      maxPoints: 30,
      earnedPoints: archPoints,
      passed: archPassed,
      feedback: archPassed
        ? `Clearly traced ${matchedArchGroups.map((g) => g.label).slice(0, 3).join(', ')}.`
        : 'Add clearer end-to-end detail connecting client UI, API/controller boundary, and data persistence.',
      selectedOptionId: '',
      correctOptionId: '',
      matchedConcepts: matchedArchGroups.map((g) => g.label),
    },
    {
      key: 'stack_dependency_alignment',
      label: 'Stack & Dependency Alignment',
      maxPoints: 25,
      earnedPoints: stackPoints,
      passed: stackPassed,
      feedback: stackPassed
        ? `Connected engineering tradeoffs directly to detected stack signals (${matchedStackGroups.map((g) => g.label).slice(0, 4).join(', ')}).`
        : 'Tie your design tradeoff explicitly to the languages/dependencies inspected in this repository.',
      selectedOptionId: '',
      correctOptionId: '',
      matchedConcepts: matchedStackGroups.map((g) => g.label),
    },
    {
      key: 'failure_debugging_tradeoffs',
      label: 'Failure Modes, Security & Debugging',
      maxPoints: 25,
      earnedPoints: debugPoints,
      passed: debugPassed,
      feedback: debugPassed
        ? 'Articulated a concrete failure scenario, root cause, and code-level safeguard.'
        : 'Describe the specific failure symptom, why it occurred, and how your implementation mitigates it.',
      selectedOptionId: '',
      correctOptionId: '',
      matchedConcepts: matchedFailureGroups.map((g) => g.label),
    },
    {
      key: 'depth_authenticity',
      label: 'Substantive Depth & Ownership Authenticity',
      maxPoints: 20,
      earnedPoints: depthPoints,
      passed: depthPassed,
      feedback: depthPassed
        ? `Original multi-point explanations across all 3 prompts (${totalWords} words total).`
        : (antiGamingFlags.length > 0
          ? 'Detected low-originality signals (duplicate answers, copied summary, or repetitive filler). Write fresh explanations specific to your code.'
          : `Expand brief responses (${promptsMeetingDepth}/3 prompts reached target depth).`),
      selectedOptionId: '',
      correctOptionId: '',
      matchedConcepts: depthPassed ? ['Original multi-prompt depth'] : [],
    },
  ];

  // Hard anti-gaming cap: copied/duplicated/spam submissions cannot pass Tier 4
  let score = Math.max(0, Math.min(100, archPoints + stackPoints + debugPoints + depthPoints));
  if (hasDuplicatePromptAnswers || hasCopiedDescription || hasRepetitivePadding) {
    score = Math.min(score, Math.max(0, passThreshold - 15));
  }

  return {
    score,
    passed: score >= passThreshold && antiGamingFlags.length === 0,
    rubricBreakdown,
    missedConcepts,
    antiGamingFlags,
    totalWords,
  };
}

/**
 * Detects GitHub Fast-Track gaming/ownership signals on an active EvidenceItem.
 * Used by both Assessments catalog and Next Best Action Engine (Decision 3 Option A).
 */
export function detectFastTrackGamingSignals(evidenceItem = {}) {
  const tier = evidenceItem?.verification?.tier || 'self_reported';
  const github = evidenceItem?.artifacts?.github || null;
  if (!github?.repoUrl || tier === 'externally_validated') {
    return {
      needsOwnershipCheck: false,
      highPriorityForNba: false,
      reasons: [],
    };
  }

  const reasons = [];
  const creditedCount = evidenceItem?.fastTrack?.creditedNodeIds?.length || 0;

  if (github.isFork) {
    reasons.push('Repository is marked as a GitHub fork — complete a quick ownership check to confirm your contributions.');
  }
  if (!github.authorMatchedProfile) {
    reasons.push('Repository owner does not match a saved GitHub username on your profile.');
  }
  if (evidenceItem?.fastTrack?.applied && creditedCount >= 3) {
    reasons.push(`Fast-tracked ${creditedCount} roadmap nodes — verify project ownership to unlock Tier 4 Assessment Verified status.`);
  }

  const isSystemVerified = tier === 'system_verified';
  const highPriorityForNba = Boolean(
    isSystemVerified && (
      github.isFork
      || (evidenceItem?.fastTrack?.applied && (!github.authorMatchedProfile || creditedCount >= 3))
    ),
  );

  return {
    needsOwnershipCheck: isSystemVerified,
    highPriorityForNba,
    reasons,
  };
}

/**
 * Security boundary: strictly sanitizes an AssessmentAttempt before returning it to the client.
 * NEVER exposes `gradingKey`, `correctOptionId`, or `explanation` while `status === 'in_progress'`.
 */
export function sanitizeAttemptForClient(attemptDoc) {
  if (!attemptDoc) return null;
  const isGraded = attemptDoc.status === 'graded';

  const base = {
    id: String(attemptDoc._id || attemptDoc.id || ''),
    attemptType: attemptDoc.attemptType,
    templateKey: attemptDoc.templateKey,
    templateVersion: attemptDoc.templateVersion || 1,
    roleId: attemptDoc.roleId || '',
    targetNodeId: attemptDoc.targetNodeId || '',
    targetSkillId: attemptDoc.targetSkillId || '',
    targetSkillName: attemptDoc.targetSkillName || '',
    targetEvidenceItemId: attemptDoc.targetEvidenceItemId ? String(attemptDoc.targetEvidenceItemId) : null,
    targetTitle: attemptDoc.targetTitle,
    passThreshold: attemptDoc.passThreshold ?? DEFAULT_PASS_THRESHOLD,
    cooldownMinutes: attemptDoc.cooldownMinutes ?? DEFAULT_COOLDOWN_MINUTES,
    status: attemptDoc.status,
    servedItems: (attemptDoc.servedItems || []).map((item) => ({
      itemId: item.itemId,
      itemKind: item.itemKind,
      prompt: item.prompt,
      guidance: item.guidance || '',
      codeSnippet: item.codeSnippet || '',
      options: (item.options || []).map((opt) => ({
        optionId: opt.optionId,
        text: opt.text,
      })),
      conceptTag: item.conceptTag,
      conceptLabel: item.conceptLabel || item.conceptTag,
      minWords: item.minWords || 0,
    })),
    repoContext: attemptDoc.repoContextSnapshot
      ? {
        repoUrl: attemptDoc.repoContextSnapshot.repoUrl || '',
        repoFullName: attemptDoc.repoContextSnapshot.repoFullName || '',
        detectedLanguages: attemptDoc.repoContextSnapshot.detectedLanguages || [],
        detectedDependencies: attemptDoc.repoContextSnapshot.detectedDependencies || [],
        linkedSkillIds: attemptDoc.repoContextSnapshot.linkedSkillIds || [],
        readmePresent: Boolean(attemptDoc.repoContextSnapshot.readmePresent),
      }
      : null,
    startedAt: attemptDoc.startedAt instanceof Date
      ? attemptDoc.startedAt.toISOString()
      : attemptDoc.startedAt,
    submittedAt: attemptDoc.submittedAt instanceof Date
      ? attemptDoc.submittedAt.toISOString()
      : (attemptDoc.submittedAt || null),
    cooldownUntil: attemptDoc.cooldownUntil instanceof Date
      ? attemptDoc.cooldownUntil.toISOString()
      : (attemptDoc.cooldownUntil || null),
  };

  if (!isGraded) {
    // Explicitly guarantee zero answer-key or grading fields while in_progress
    return base;
  }

  return {
    ...base,
    responses: (attemptDoc.responses || []).map((r) => ({
      itemId: r.itemId,
      selectedOptionId: r.selectedOptionId || '',
      answerText: r.answerText || '',
    })),
    score: attemptDoc.score ?? 0,
    passed: Boolean(attemptDoc.passed),
    rubricBreakdown: (attemptDoc.rubricBreakdown || []).map((row) => ({
      key: row.key,
      label: row.label,
      maxPoints: row.maxPoints,
      earnedPoints: row.earnedPoints,
      passed: Boolean(row.passed),
      feedback: row.feedback,
      selectedOptionId: row.selectedOptionId || '',
      correctOptionId: row.correctOptionId || '',
      matchedConcepts: row.matchedConcepts || [],
    })),
    missedConcepts: (attemptDoc.missedConcepts || []).map((mc) => ({
      conceptTag: mc.conceptTag,
      conceptLabel: mc.conceptLabel,
      explanation: mc.explanation,
      recommendedNodeId: mc.recommendedNodeId || '',
      recommendedNodeTitle: mc.recommendedNodeTitle || '',
    })),
    antiGamingFlags: attemptDoc.antiGamingFlags || [],
    resultingEvidenceItemId: attemptDoc.resultingEvidenceItemId ? String(attemptDoc.resultingEvidenceItemId) : null,
    promotedNodeIds: attemptDoc.promotedNodeIds || [],
    verificationOutcome: attemptDoc.passed
      ? {
        tier: 'externally_validated',
        tierLabel: 'Assessment Verified',
        summary: 'Promoted to Tier 4 (Assessment Verified) and synced to your Role Tree, Skill Gaps, and Portfolio Readiness.',
      }
      : {
        tier: null,
        tierLabel: 'Not Yet Promoted',
        summary: `Scored ${attemptDoc.score ?? 0}% (target ${attemptDoc.passThreshold ?? DEFAULT_PASS_THRESHOLD}%). Existing progress is unaffected — review the missed concepts below and retry after the cooldown.`,
      },
  };
}
