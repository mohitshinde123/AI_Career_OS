export const EVIDENCE_VERIFIER_VERSION = 1;

export const VERIFICATION_LADDER_STEPS = Object.freeze([
  {
    tier: 'self_reported',
    step: 1,
    label: 'Completed',
    shortLabel: 'Completed',
    description: 'Activity recorded by the candidate with a learning summary.',
  },
  {
    tier: 'artifact_submitted',
    step: 2,
    label: 'Evidence Submitted',
    shortLabel: 'Evidence Submitted',
    description: 'Public link or repository attached and awaiting full verification checks.',
  },
  {
    tier: 'system_verified',
    step: 3,
    label: 'System Verified',
    shortLabel: 'System Verified',
    description: 'Repository structure, commit activity, README, and stack signals verified.',
  },
  {
    tier: 'externally_validated',
    step: 4,
    label: 'Assessment Verified',
    shortLabel: 'Assessment Verified',
    description: 'Validated through a deterministic Skill Self-Check or Project-Explanation Check.',
  },
]);

export const TIER_RANK = Object.freeze({
  none: 0,
  self_reported: 1,
  artifact_submitted: 2,
  system_verified: 3,
  externally_validated: 4,
});

export function getHigherTier(tierA = 'none', tierB = 'none') {
  const rankA = TIER_RANK[tierA] ?? 0;
  const rankB = TIER_RANK[tierB] ?? 0;
  return rankA >= rankB ? (tierA || 'none') : (tierB || 'none');
}

export function getTierLabel(tier) {
  const found = VERIFICATION_LADDER_STEPS.find((step) => step.tier === tier);
  return found ? found.label : 'Not Verified';
}

export function isSystemOrHigherTier(tier) {
  return (TIER_RANK[tier] ?? 0) >= TIER_RANK.system_verified;
}

const SIGNAL_TO_SKILL_ALIASES = Object.freeze({
  // Languages & Core Web
  javascript: ['javascript', 'js', 'es6', 'ecmascript'],
  typescript: ['typescript', 'ts'],
  html: ['html', 'html5', 'semantic html'],
  css: ['css', 'css3', 'scss', 'sass', 'tailwindcss', 'tailwind', 'styled-components', 'postcss'],
  tailwindcss: ['tailwindcss', 'tailwind', 'css'],
  // Frontend Frameworks
  react: ['react', 'react-dom', 'react-router', 'react-router-dom', 'next', 'vite', '@vitejs/plugin-react', 'preact'],
  nextjs: ['next', 'nextjs', 'next.js'],
  redux: ['redux', '@reduxjs/toolkit', 'zustand', 'recoil', 'jotai', 'state management'],
  // Backend & APIs
  nodejs: ['node', 'nodejs', 'node.js', 'express', 'fastify', 'koa', 'nestjs', '@nestjs/core', 'hono'],
  express: ['express', 'expressjs', 'express.js', 'cors', 'helmet', 'morgan'],
  rest: ['express', 'axios', 'fetch', 'swagger', 'openapi', 'rest', 'restful', 'rest api', 'rest apis'],
  graphql: ['graphql', '@apollo/client', 'apollo-server', 'urql'],
  auth: ['jsonwebtoken', 'jwt', 'passport', 'bcrypt', 'bcryptjs', '@clerk/express', '@clerk/react', 'next-auth', 'oauth'],
  // Databases
  mongodb: ['mongodb', 'mongoose', 'prisma', 'nosql'],
  sql: ['pg', 'postgres', 'postgresql', 'mysql', 'mysql2', 'sqlite', 'sqlite3', 'better-sqlite3', 'sequelize', 'typeorm', 'drizzle-orm', 'prisma', 'sql'],
  redis: ['redis', 'ioredis'],
  // Testing & Quality
  testing: ['jest', 'vitest', '@testing-library/react', 'playwright', 'cypress', 'supertest', 'mocha', 'chai', 'pytest'],
  // DevOps & Tooling
  git: ['git', 'github', 'husky', 'lint-staged'],
  docker: ['docker', 'dockerfile', 'docker-compose'],
  deployment: ['vercel', 'netlify', 'render', 'railway', 'fly', 'docker', 'ci', 'cd'],
  // Python / Data
  python: ['python', 'fastapi', 'flask', 'django', 'pandas', 'numpy', 'scikit-learn', 'pytest'],
});

function normalizeToken(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9+#.-]+/g, ' ')
    .trim();
}

function buildSkillMatchers(canonicalSkills = [], roleRequirements = []) {
  const byId = new Map();

  for (const skill of canonicalSkills) {
    const id = String(skill?.skillId || '').trim().toLowerCase();
    if (!id) continue;
    const tokens = new Set([
      normalizeToken(id.replace(/_/g, ' ')),
      normalizeToken(skill.name),
      ...(Array.isArray(skill.aliases) ? skill.aliases.map(normalizeToken) : []),
    ]);
    byId.set(id, {
      skillId: id,
      skillName: skill.name || id,
      tokens: [...tokens].filter(Boolean),
    });
  }

  for (const req of roleRequirements) {
    const id = String(req?.skillId || '').trim().toLowerCase();
    if (!id) continue;
    const existing = byId.get(id);
    const reqTokens = [
      normalizeToken(id.replace(/_/g, ' ')),
      normalizeToken(req.skillName || req.name || ''),
    ].filter(Boolean);
    if (existing) {
      existing.tokens = [...new Set([...existing.tokens, ...reqTokens])];
      if (!existing.skillName && req.skillName) existing.skillName = req.skillName;
    } else {
      byId.set(id, {
        skillId: id,
        skillName: req.skillName || req.name || id,
        tokens: [...new Set(reqTokens)],
      });
    }
  }

  return [...byId.values()];
}

export function extractDependencyNamesFromPackageJson(packageJsonObj) {
  if (!packageJsonObj || typeof packageJsonObj !== 'object') return [];
  const sections = [
    packageJsonObj.dependencies,
    packageJsonObj.devDependencies,
    packageJsonObj.peerDependencies,
  ];
  const deps = new Set();
  for (const section of sections) {
    if (!section || typeof section !== 'object') continue;
    for (const key of Object.keys(section)) {
      const cleaned = String(key || '').trim().toLowerCase();
      if (cleaned) deps.add(cleaned);
    }
  }
  return [...deps].sort();
}

export function extractDependencyNamesFromRequirementsTxt(rawText) {
  if (!rawText || typeof rawText !== 'string') return [];
  const deps = new Set();
  for (const line of rawText.split(/\r?\n/)) {
    const clean = line.split('#')[0].trim();
    if (!clean || clean.startsWith('-')) continue;
    const pkg = clean.split(/[=<>!~;[\s]/)[0]?.trim().toLowerCase();
    if (pkg) deps.add(pkg);
  }
  return [...deps].sort();
}

export function matchRepoSignalsToSkills({
  detectedLanguages = [],
  detectedDependencies = [],
  repoDescription = '',
  canonicalSkills = [],
  roleRequirements = [],
}) {
  const rawSignals = new Set();
  const signalSources = new Map();

  const addSignal = (raw, source) => {
    const norm = normalizeToken(raw);
    if (!norm) return;
    rawSignals.add(norm);
    if (!signalSources.has(norm)) signalSources.set(norm, source);
  };

  for (const lang of detectedLanguages) addSignal(lang, 'language');
  for (const dep of detectedDependencies) addSignal(dep, 'dependency');

  const descLower = normalizeToken(repoDescription);
  // Expand alias families detected from languages + dependencies
  const expandedTokens = new Set([...rawSignals]);
  for (const [family, aliases] of Object.entries(SIGNAL_TO_SKILL_ALIASES)) {
    const matchedAlias = aliases.find((alias) => {
      const normAlias = normalizeToken(alias);
      return rawSignals.has(normAlias) || [...rawSignals].some((sig) => sig === normAlias || sig.startsWith(`${normAlias}/`));
    });
    if (matchedAlias) {
      expandedTokens.add(family);
      for (const alias of aliases) {
        expandedTokens.add(normalizeToken(alias));
      }
    }
  }

  // GitHub repos always imply Git version control usage if commits exist
  if (detectedLanguages.length > 0 || detectedDependencies.length > 0) {
    expandedTokens.add('git');
    expandedTokens.add('github');
    expandedTokens.add('version control');
  }

  const roleSkillIdSet = new Set(
    roleRequirements.map((req) => String(req?.skillId || '').trim().toLowerCase()).filter(Boolean),
  );

  const matchers = buildSkillMatchers(canonicalSkills, roleRequirements);
  const matchedSkillIds = [];
  const matchedRoleSkillIds = [];
  const matchedDetails = [];

  for (const matcher of matchers) {
    let matchedVia = null;
    for (const token of matcher.tokens) {
      if (!token || token.length < 2) continue;
      if (expandedTokens.has(token)) {
        matchedVia = signalSources.get(token) || 'stack_signal';
        break;
      }
      // Handle multi-word canonical skill names like "react fundamentals", "rest apis", "git github"
      const parts = token.split(' ').filter((p) => p.length >= 2 && !['fundamentals', 'basics', 'core', 'advanced', 'and', 'with', 'development'].includes(p));
      if (parts.length > 0 && parts.every((part) => expandedTokens.has(part))) {
        matchedVia = 'stack_signal';
        break;
      }
      if (descLower && token.length >= 4 && descLower.includes(token) && (rawSignals.size > 0)) {
        matchedVia = 'description_corroborated';
        break;
      }
    }

    if (matchedVia) {
      matchedSkillIds.push(matcher.skillId);
      const isRoleSkill = roleSkillIdSet.has(matcher.skillId);
      if (isRoleSkill) {
        matchedRoleSkillIds.push(matcher.skillId);
      }
      matchedDetails.push({
        skillId: matcher.skillId,
        skillName: matcher.skillName,
        isRoleSkill,
        matchedVia,
      });
    }
  }

  return {
    matchedSkillIds: [...new Set(matchedSkillIds)].sort(),
    matchedRoleSkillIds: [...new Set(matchedRoleSkillIds)].sort(),
    matchedDetails: matchedDetails.sort((a, b) => Number(b.isRoleSkill) - Number(a.isRoleSkill) || a.skillName.localeCompare(b.skillName)),
  };
}

export function evaluateGitHubVerificationRubric({
  repoMetadata = {},
  matchedRoleSkillIds = [],
  matchedSkillIds = [],
  liveUrlProbe = null,
  profileGithubUsername = '',
}) {
  if (repoMetadata.inconclusive) {
    return {
      tier: 'artifact_submitted',
      status: 'inconclusive',
      score: 0,
      signals: [
        {
          key: 'repo_accessible',
          label: 'Public GitHub repository reachable',
          passed: false,
          weight: 25,
          earnedPoints: 0,
          detail: repoMetadata.inconclusiveReason || 'GitHub API rate limit reached. Retry verification in a few minutes.',
        },
      ],
      passedSignals: [],
      failureReasons: [
        repoMetadata.inconclusiveReason || 'GitHub API temporarily rate-limited; evidence saved as Evidence Submitted and can be re-verified.',
      ],
    };
  }

  const signals = [];
  const failureReasons = [];

  // 1. Public & Reachable (25 pts) — Required Gate
  const repoAccessible = Boolean(repoMetadata.accessible && !repoMetadata.isPrivate);
  signals.push({
    key: 'repo_accessible',
    label: 'Public GitHub repository reachable',
    passed: repoAccessible,
    weight: 25,
    earnedPoints: repoAccessible ? 25 : 0,
    detail: repoAccessible
      ? `Verified public repository ${repoMetadata.owner}/${repoMetadata.repo}.`
      : repoMetadata.error || 'Repository was not publicly accessible on GitHub.',
  });
  if (!repoAccessible) {
    failureReasons.push('Repository is not publicly accessible on GitHub.');
  }

  // 2. Commit Activity (20 pts) — Required Gate (>= 3 commits)
  const commits = Number(repoMetadata.commitCountChecked || 0);
  const commitsPassed = commits >= 3;
  const commitPoints = commits >= 3 ? 20 : commits >= 1 ? 10 : 0;
  signals.push({
    key: 'commit_activity',
    label: 'Meaningful commit history (3+ commits)',
    passed: commitsPassed,
    weight: 20,
    earnedPoints: commitPoints,
    detail: commitsPassed
      ? `${commits}+ commits detected on default branch.`
      : `Only ${commits} commit(s) detected; at least 3 commits are required for System Verification.`,
  });
  if (!commitsPassed) {
    failureReasons.push('At least 3 commits are required to confirm authentic project development.');
  }

  // 3. Documentation / README (15 pts)
  const readmeBytes = Number(repoMetadata.readmeBytes || 0);
  const readmePassed = Boolean(repoMetadata.readmePresent && readmeBytes >= 200);
  const readmePoints = readmePassed ? 15 : repoMetadata.readmePresent ? 7 : 0;
  signals.push({
    key: 'documentation_readme',
    label: 'Project README documentation (200+ bytes)',
    passed: readmePassed,
    weight: 15,
    earnedPoints: readmePoints,
    detail: readmePassed
      ? `README found (${readmeBytes} bytes).`
      : repoMetadata.readmePresent
        ? `README is too short (${readmeBytes} bytes); add project overview and setup details.`
        : 'No README found in repository root.',
  });
  if (!readmePassed) {
    failureReasons.push('Add a clear README (200+ bytes) explaining what you built and how it works.');
  }

  // 4. Canonical Stack Alignment (25 pts)
  const roleMatches = matchedRoleSkillIds.length;
  const anyMatches = matchedSkillIds.length;
  const langsCount = Array.isArray(repoMetadata.detectedLanguages) ? repoMetadata.detectedLanguages.length : 0;
  const stackPassed = roleMatches >= 1 || anyMatches >= 1;
  const stackPoints = roleMatches >= 1 ? 25 : anyMatches >= 1 ? 20 : langsCount >= 1 ? 10 : 0;
  signals.push({
    key: 'canonical_stack_alignment',
    label: 'Code stack matches target role skills',
    passed: stackPassed,
    weight: 25,
    earnedPoints: stackPoints,
    detail: roleMatches >= 1
      ? `Matched ${roleMatches} required role skill(s) from languages & dependencies.`
      : anyMatches >= 1
        ? `Matched ${anyMatches} canonical technical skill(s) from repository stack.`
        : 'Could not match repository languages or manifest files to canonical role skills.',
  });
  if (!stackPassed) {
    failureReasons.push('Repository languages or dependencies did not match canonical role skills.');
  }

  // 5. Deployment OR Authorship Corroboration (15 pts)
  const liveOk = Boolean(liveUrlProbe?.ok);
  const normalizedProfileGithub = String(profileGithubUsername || '').trim().toLowerCase();
  const ownerMatches = Boolean(
    normalizedProfileGithub &&
    (String(repoMetadata.owner || '').trim().toLowerCase() === normalizedProfileGithub || repoMetadata.authorMatchedProfile),
  );
  const bonusPassed = liveOk || ownerMatches;
  signals.push({
    key: 'deployment_or_authorship',
    label: 'Live deployment reachable or GitHub profile matched',
    passed: bonusPassed,
    weight: 15,
    earnedPoints: bonusPassed ? 15 : 0,
    detail: liveOk && ownerMatches
      ? 'Live deployment responded with HTTP 2xx–3xx and repository matches your GitHub profile.'
      : liveOk
        ? `Live deployment reachable (HTTP ${liveUrlProbe.statusCode}).`
        : ownerMatches
          ? `Repository authorship matches your GitHub profile (@${normalizedProfileGithub}).`
          : 'Add a reachable HTTPS live demo URL or link your GitHub username in Profile settings.',
  });
  if (!bonusPassed) {
    failureReasons.push('Optional boost: add a reachable HTTPS live URL or save your GitHub username in Profile.');
  }

  const score = signals.reduce((sum, item) => sum + item.earnedPoints, 0);
  const passedSignals = signals.filter((s) => s.passed).map((s) => s.label);
  const passesSystemVerification = repoAccessible && commitsPassed && score >= 70;

  return {
    tier: passesSystemVerification ? 'system_verified' : 'artifact_submitted',
    status: passesSystemVerification ? 'passed' : 'needs_attention',
    score,
    signals,
    passedSignals,
    failureReasons: passesSystemVerification ? [] : failureReasons,
  };
}

export function evaluateNonGitHubEvidence({
  evidenceType = 'learning_note',
  referenceUrl = '',
  liveUrl = '',
  liveUrlProbe = null,
}) {
  if (evidenceType === 'learning_note') {
    return {
      tier: 'self_reported',
      status: 'passed',
      score: 35,
      signals: [
        {
          key: 'self_report_recorded',
          label: 'Structured activity reflection recorded',
          passed: true,
          weight: 35,
          earnedPoints: 35,
          detail: 'Activity completion logged. Attach a public GitHub repository to upgrade to System Verified.',
        },
      ],
      passedSignals: ['Structured activity reflection recorded'],
      failureReasons: [],
    };
  }

  const targetUrl = liveUrl || referenceUrl;
  if (!targetUrl) {
    return {
      tier: 'self_reported',
      status: 'needs_attention',
      score: 25,
      signals: [],
      passedSignals: [],
      failureReasons: ['Attach a public HTTPS artifact or GitHub repository URL to advance up the verification ladder.'],
    };
  }

  if (liveUrlProbe?.inconclusive) {
    return {
      tier: 'artifact_submitted',
      status: 'inconclusive',
      score: 40,
      signals: [
        {
          key: 'artifact_url_probe',
          label: 'Public HTTPS artifact URL reachable',
          passed: false,
          weight: 55,
          earnedPoints: 40,
          detail: liveUrlProbe.error || 'Could not confirm URL availability right now; saved as Evidence Submitted.',
        },
      ],
      passedSignals: [],
      failureReasons: [liveUrlProbe.error || 'URL availability could not be confirmed; you can re-verify later.'],
    };
  }

  if (liveUrlProbe?.ok) {
    return {
      tier: 'artifact_submitted',
      status: 'passed',
      score: 55,
      signals: [
        {
          key: 'artifact_url_probe',
          label: 'Public HTTPS artifact URL reachable',
          passed: true,
          weight: 55,
          earnedPoints: 55,
          detail: `Public HTTPS artifact responded with HTTP ${liveUrlProbe.statusCode}.`,
        },
      ],
      passedSignals: ['Public HTTPS artifact URL reachable'],
      failureReasons: [],
    };
  }

  return {
    tier: 'artifact_submitted',
    status: 'needs_attention',
    score: 30,
    signals: [
      {
        key: 'artifact_url_probe',
        label: 'Public HTTPS artifact URL reachable',
        passed: false,
        weight: 55,
        earnedPoints: 30,
        detail: liveUrlProbe?.error || 'The submitted HTTPS URL did not respond with a healthy status code.',
      },
    ],
    passedSignals: [],
    failureReasons: [liveUrlProbe?.error || 'Submitted URL could not be reached cleanly. Check that it is publicly accessible.'],
  };
}
