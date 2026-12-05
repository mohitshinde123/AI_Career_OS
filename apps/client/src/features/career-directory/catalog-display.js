/**
 * Pure display, skill-matching, and sorting helpers for TalentBridge Industry Library,
 * Role Marketplace, and Onboarding. Kept DOM-free so they run directly under `node --test`.
 */

import { canonicalizeSkillName } from '../../utils/jobMatcher.js';

export const SENIORITY_OPTIONS = Object.freeze([
  { value: 'all', label: 'All Levels' },
  { value: 'junior', label: 'Junior' },
  { value: 'mid_senior', label: 'Mid-Senior' },
  { value: 'senior_plus', label: 'Senior+' },
]);

export const ROLE_SORT_OPTIONS = Object.freeze([
  { value: 'best_match', label: 'Best Match' },
  { value: 'highest_salary', label: 'Highest Salary' },
  { value: 'fewest_gaps', label: 'Fewest Gaps' },
]);

const REQUIREMENT_WEIGHTS = Object.freeze({
  core: 3,
  important: 2,
  optional: 1,
});

export const ROLE_MARKETPLACE_META = Object.freeze({
  'full-stack-developer': {
    seniority: 'mid_senior',
    seniorityLabel: 'Mid-Senior',
    salaryRange: '$115k–$165k · ₹18–32 LPA',
    salaryMidUsd: 140000,
    fallbackSkills: ['JavaScript', 'TypeScript', 'React', 'Node.js', 'Express', 'PostgreSQL', 'MongoDB', 'REST APIs', 'Git', 'Testing'],
  },
  'backend-engineer': {
    seniority: 'mid_senior',
    seniorityLabel: 'Mid-Senior',
    salaryRange: '$125k–$175k · ₹20–36 LPA',
    salaryMidUsd: 150000,
    fallbackSkills: ['Node.js', 'PostgreSQL', 'REST APIs', 'Redis', 'Docker', 'System Design', 'SQL', 'Testing', 'CI/CD'],
  },
  'frontend-engineer': {
    seniority: 'mid_senior',
    seniorityLabel: 'Mid-Senior',
    salaryRange: '$110k–$155k · ₹16–28 LPA',
    salaryMidUsd: 132000,
    fallbackSkills: ['JavaScript', 'TypeScript', 'React', 'HTML/CSS', 'Tailwind CSS', 'REST APIs', 'Testing', 'Git'],
  },
  'data-scientist': {
    seniority: 'mid_senior',
    seniorityLabel: 'Mid-Senior',
    salaryRange: '$125k–$180k · ₹20–38 LPA',
    salaryMidUsd: 152000,
    fallbackSkills: ['Python', 'SQL', 'Machine Learning', 'Data Pipelines', 'Data Visualization', 'PostgreSQL'],
  },
  'data-analyst': {
    seniority: 'junior',
    seniorityLabel: 'Junior',
    salaryRange: '$75k–$110k · ₹8–16 LPA',
    salaryMidUsd: 92000,
    fallbackSkills: ['SQL', 'Python', 'Data Visualization', 'PostgreSQL', 'Data Pipelines'],
  },
  'ai-ml-engineer': {
    seniority: 'senior_plus',
    seniorityLabel: 'Senior+',
    salaryRange: '$155k–$230k · ₹30–55 LPA',
    salaryMidUsd: 192000,
    fallbackSkills: ['Python', 'PyTorch', 'Machine Learning', 'LLMs & RAG', 'Docker', 'AWS', 'System Design'],
  },
  'cybersecurity-analyst': {
    seniority: 'mid_senior',
    seniorityLabel: 'Mid-Senior',
    salaryRange: '$105k–$155k · ₹15–28 LPA',
    salaryMidUsd: 130000,
    fallbackSkills: ['AppSec & OWASP', 'Linux', 'AWS', 'CI/CD', 'Python'],
  },
  'cloud-engineer': {
    seniority: 'senior_plus',
    seniorityLabel: 'Senior+',
    salaryRange: '$135k–$190k · ₹24–42 LPA',
    salaryMidUsd: 162000,
    fallbackSkills: ['AWS', 'Terraform', 'Docker', 'Kubernetes', 'Linux', 'CI/CD', 'System Design'],
  },
  'devops-engineer': {
    seniority: 'senior_plus',
    seniorityLabel: 'Senior+',
    salaryRange: '$130k–$185k · ₹22–40 LPA',
    salaryMidUsd: 158000,
    fallbackSkills: ['Docker', 'Kubernetes', 'CI/CD', 'Terraform', 'Linux', 'AWS'],
  },
  'product-manager': {
    seniority: 'mid_senior',
    seniorityLabel: 'Mid-Senior',
    salaryRange: '$125k–$180k · ₹22–40 LPA',
    salaryMidUsd: 152000,
    fallbackSkills: ['Product Strategy', 'SQL', 'UX Research', 'Data Visualization'],
  },
  'ui-ux-designer': {
    seniority: 'mid_senior',
    seniorityLabel: 'Mid-Senior',
    salaryRange: '$100k–$148k · ₹14–26 LPA',
    salaryMidUsd: 124000,
    fallbackSkills: ['Figma', 'UX Research', 'HTML/CSS', 'Tailwind CSS'],
  },
  'junior-full-stack-developer': {
    seniority: 'junior',
    seniorityLabel: 'Junior',
    salaryRange: '$75k–$105k · ₹8–15 LPA',
    salaryMidUsd: 90000,
    fallbackSkills: ['HTML/CSS', 'JavaScript', 'React', 'Node.js', 'REST APIs', 'Git', 'SQL'],
  },
  'junior-frontend-engineer': {
    seniority: 'junior',
    seniorityLabel: 'Junior',
    salaryRange: '$70k–$98k · ₹7–14 LPA',
    salaryMidUsd: 84000,
    fallbackSkills: ['HTML/CSS', 'JavaScript', 'React', 'Tailwind CSS', 'TypeScript', 'Git'],
  },
});

/**
 * Supplemental Entry / Junior tracks mapped cleanly to canonical published tracks
 * so early-career candidates always have Junior-level tracks to filter and start from.
 */
export const SUPPLEMENTAL_JUNIOR_TRACKS = Object.freeze([
  {
    roleId: 'junior-full-stack-developer',
    canonicalRoleId: 'full-stack-developer',
    title: 'Junior Full-Stack Developer',
    summary:
      'Entry-level web engineering track focused on shipping your first production React + Node.js application, database CRUD, and clean Git workflow.',
    industryIds: ['software-engineering'],
    industries: [{ industryId: 'software-engineering', name: 'Software Engineering' }],
    seniority: 'junior',
    seniorityLabel: 'Junior',
    salaryRange: '$75k–$105k · ₹8–15 LPA',
    salaryMidUsd: 90000,
    skills: [
      { skillId: 'html-css', name: 'HTML/CSS', requirementType: 'core', priority: 1 },
      { skillId: 'javascript', name: 'JavaScript', requirementType: 'core', priority: 2 },
      { skillId: 'react', name: 'React', requirementType: 'core', priority: 3 },
      { skillId: 'node-js', name: 'Node.js', requirementType: 'core', priority: 4 },
      { skillId: 'rest-apis', name: 'REST APIs', requirementType: 'important', priority: 5 },
      { skillId: 'sql', name: 'SQL', requirementType: 'important', priority: 6 },
      { skillId: 'git', name: 'Git', requirementType: 'optional', priority: 7 },
    ],
  },
  {
    roleId: 'junior-frontend-engineer',
    canonicalRoleId: 'frontend-engineer',
    title: 'Junior Frontend Engineer',
    summary:
      'Entry-level UI engineering track covering responsive layouts, modern React components, TypeScript fundamentals, and accessible state management.',
    industryIds: ['software-engineering'],
    industries: [{ industryId: 'software-engineering', name: 'Software Engineering' }],
    seniority: 'junior',
    seniorityLabel: 'Junior',
    salaryRange: '$70k–$98k · ₹7–14 LPA',
    salaryMidUsd: 84000,
    skills: [
      { skillId: 'html-css', name: 'HTML/CSS', requirementType: 'core', priority: 1 },
      { skillId: 'javascript', name: 'JavaScript', requirementType: 'core', priority: 2 },
      { skillId: 'react', name: 'React', requirementType: 'core', priority: 3 },
      { skillId: 'tailwind-css', name: 'Tailwind CSS', requirementType: 'important', priority: 4 },
      { skillId: 'typescript', name: 'TypeScript', requirementType: 'important', priority: 5 },
      { skillId: 'git', name: 'Git', requirementType: 'optional', priority: 6 },
    ],
  },
]);

export function getPublishedRoleCount(industry) {
  const value = industry?.publishedRoleCount ?? industry?.roleCount ?? 0;
  return Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0;
}

export function getUpcomingIndustries(industries) {
  if (!Array.isArray(industries)) return [];
  return industries.filter((industry) => getPublishedRoleCount(industry) === 0);
}

export function getLiveIndustryCount(industries) {
  if (!Array.isArray(industries)) return 0;
  return industries.filter((industry) => getPublishedRoleCount(industry) > 0).length;
}

export function extractRequirementSkillLabel(item) {
  if (!item) return '';
  if (typeof item === 'string') return item.trim();
  return String(
    item?.skill?.name
      || item?.name
      || item?.skillName
      || item?.skill?.skillId
      || item?.skillId
      || '',
  ).trim();
}

export function extractRequirementSkillKey(item, index = 0) {
  return String(
    item?.skill?.skillId
      || item?.skillId
      || item?.skill?.name
      || item?.name
      || item?.skillName
      || index,
  );
}

/**
 * Collects a normalized Set of the user's verified / evidenced skill keys & names.
 */
export function collectUserSkillSet({ controlCenter = null, skillGapState = null, account = null } = {}) {
  const set = new Set();

  function addToken(raw) {
    const val = String(raw || '').trim();
    if (!val) return;
    set.add(val.toLowerCase());
    const canonical = canonicalizeSkillName(val);
    if (canonical) set.add(canonical);
  }

  const evidenced =
    skillGapState?.evidencedSkills
    || controlCenter?.skillGaps?.evidencedSkills
    || [];
  for (const item of evidenced) {
    addToken(item?.skillId);
    addToken(item?.skillName);
    addToken(item?.name);
  }

  const claimedMatched =
    skillGapState?.claimedSkills?.matched
    || controlCenter?.skillGaps?.claimedSkills?.matched
    || [];
  for (const item of claimedMatched) {
    addToken(typeof item === 'string' ? item : (item?.skillName || item?.skillId || item?.name));
  }

  const profileStrengths = account?.profile?.strengths || [];
  for (const item of profileStrengths) {
    addToken(item);
  }

  return set;
}

function isSkillMatched(skillItem, userSkillSet) {
  if (!userSkillSet || userSkillSet.size === 0) return false;
  const label = extractRequirementSkillLabel(skillItem);
  const id = String(skillItem?.skill?.skillId || skillItem?.skillId || '').trim().toLowerCase();
  const labelLower = label.toLowerCase();
  const canonical = canonicalizeSkillName(label);

  if (id && userSkillSet.has(id)) return true;
  if (labelLower && userSkillSet.has(labelLower)) return true;
  if (canonical && userSkillSet.has(canonical)) return true;

  // Substring token match for compound names like "React State & Hooks" vs "React"
  for (const token of userSkillSet) {
    if (token.length >= 3 && (labelLower.includes(token) || token.includes(labelLower))) {
      return true;
    }
  }
  return false;
}

/**
 * Computes matched-first ordered skills and weighted vs raw match percentages for a role card.
 * Guarantees matched skills ALWAYS appear first so `2/12 skills` visibly displays 2 green pills.
 */
export function computeRoleSkillBreakdown(rawSkills = [], userSkillSet = new Set()) {
  const normalized = (Array.isArray(rawSkills) ? rawSkills : [])
    .map((item, idx) => {
      const label = extractRequirementSkillLabel(item);
      if (!label) return null;
      const requirementType = String(item?.requirementType || 'core').toLowerCase();
      const weight = REQUIREMENT_WEIGHTS[requirementType] || 2;
      const priority = Number.isFinite(Number(item?.priority)) ? Number(item.priority) : idx + 1;
      const matched = isSkillMatched(item, userSkillSet);
      return {
        key: extractRequirementSkillKey(item, idx),
        label,
        requirementType,
        weight,
        priority,
        matched,
        evidenceExpectation: item?.evidenceExpectation || '',
      };
    })
    .filter(Boolean);

  // CRITICAL: matched skills FIRST, then missing skills, preserving priority within each group
  const matchedFirst = [...normalized].sort((a, b) => {
    if (a.matched !== b.matched) return a.matched ? -1 : 1;
    if (b.weight !== a.weight) return b.weight - a.weight;
    return a.priority - b.priority;
  });

  const totalCount = matchedFirst.length;
  const matchedCount = matchedFirst.filter((s) => s.matched).length;
  const gapsLeft = Math.max(0, totalCount - matchedCount);

  const totalWeight = matchedFirst.reduce((sum, s) => sum + s.weight, 0);
  const matchedWeight = matchedFirst.reduce((sum, s) => sum + (s.matched ? s.weight : 0), 0);

  const rawMatchPercent = totalCount > 0 ? Math.round((matchedCount / totalCount) * 100) : 0;
  const weightedMatchPercent = totalWeight > 0 ? Math.round((matchedWeight / totalWeight) * 100) : 0;

  return {
    skills: matchedFirst,
    matchedCount,
    totalCount,
    gapsLeft,
    rawMatchPercent,
    weightedMatchPercent,
  };
}

/**
 * Eliminates the "Sea of Red" on 0% roles.
 * 0% -> neutral muted slate; 1–34% -> amber; 35–69% -> primary sage/leaf; 70%+ -> rich success green.
 */
export function getMatchScoreTone(matchPercent = 0) {
  const score = Number(matchPercent) || 0;
  if (score <= 0) {
    return {
      tier: 'neutral',
      textClass: 'text-[var(--text-muted)]',
      badgeClass: 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-muted)]',
    };
  }
  if (score <= 34) {
    return {
      tier: 'amber',
      textClass: 'text-[var(--warning)]',
      badgeClass: 'border-[var(--color-accent)]/45 bg-[var(--color-secondary-soft)] text-[var(--warning)]',
    };
  }
  if (score <= 69) {
    return {
      tier: 'mid',
      textClass: 'text-[var(--color-primary)]',
      badgeClass: 'border-[var(--color-soft-green)]/70 bg-[var(--bg-active-nav)] text-[var(--color-primary)]',
    };
  }
  return {
    tier: 'high',
    textClass: 'text-[var(--success)]',
    badgeClass: 'border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] text-[var(--success)]',
  };
}

export function buildMarketplaceRoles({
  serverRoles = [],
  userSkillSet = new Set(),
  activeRoleId = '',
  activeIndustryId = '',
}) {
  const existingIds = new Set((Array.isArray(serverRoles) ? serverRoles : []).map((r) => r.roleId));
  const combined = [...(Array.isArray(serverRoles) ? serverRoles : [])];

  // Append supplemental Entry/Junior tracks when matching industry filter (or all industries)
  for (const juniorTrack of SUPPLEMENTAL_JUNIOR_TRACKS) {
    if (existingIds.has(juniorTrack.roleId)) continue;
    if (activeIndustryId && !juniorTrack.industryIds.includes(activeIndustryId)) continue;
    combined.push(juniorTrack);
  }

  return combined.map((role) => {
    const meta = ROLE_MARKETPLACE_META[role.roleId] || {
      seniority: 'mid_senior',
      seniorityLabel: 'Mid-Senior',
      salaryRange: '$105k–$150k',
      salaryMidUsd: 128000,
      fallbackSkills: [],
    };
    const rawSkills = Array.isArray(role.skills) && role.skills.length > 0
      ? role.skills
      : (meta.fallbackSkills || []).map((name, idx) => ({
        skillId: `${role.roleId}-skill-${idx}`,
        name,
        requirementType: idx < 4 ? 'core' : idx < 7 ? 'important' : 'optional',
        priority: idx + 1,
      }));

    const breakdown = computeRoleSkillBreakdown(rawSkills, userSkillSet);
    const isActiveRole = Boolean(
      activeRoleId
      && (activeRoleId === role.roleId || (role.canonicalRoleId && activeRoleId === role.canonicalRoleId && false)),
    );

    return {
      ...role,
      seniority: role.seniority || meta.seniority,
      seniorityLabel: role.seniorityLabel || meta.seniorityLabel,
      salaryRange: role.salaryRange || meta.salaryRange,
      salaryMidUsd: role.salaryMidUsd || meta.salaryMidUsd,
      isActiveRole,
      breakdown,
    };
  });
}

export function sortAndFilterMarketplaceRoles(
  enrichedRoles = [],
  { seniority = 'all', sortBy = 'best_match', query = '' } = {},
) {
  const q = String(query || '').trim().toLowerCase();

  const filtered = (Array.isArray(enrichedRoles) ? enrichedRoles : []).filter((role) => {
    if (seniority && seniority !== 'all' && role.seniority !== seniority) {
      return false;
    }
    if (q) {
      const skillText = (role.breakdown?.skills || []).map((s) => s.label).join(' ');
      const haystack = `${role.title || ''} ${role.summary || ''} ${skillText}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    // Always pin Active Target role first
    if (a.isActiveRole !== b.isActiveRole) return a.isActiveRole ? -1 : 1;

    if (sortBy === 'highest_salary') {
      if ((b.salaryMidUsd || 0) !== (a.salaryMidUsd || 0)) {
        return (b.salaryMidUsd || 0) - (a.salaryMidUsd || 0);
      }
      return (b.breakdown?.weightedMatchPercent || 0) - (a.breakdown?.weightedMatchPercent || 0);
    }

    if (sortBy === 'fewest_gaps') {
      const gapsA = a.breakdown?.gapsLeft ?? 99;
      const gapsB = b.breakdown?.gapsLeft ?? 99;
      if (gapsA !== gapsB) return gapsA - gapsB;
      return (b.breakdown?.weightedMatchPercent || 0) - (a.breakdown?.weightedMatchPercent || 0);
    }

    // Default: Best Match % descending
    const matchDiff = (b.breakdown?.weightedMatchPercent || 0) - (a.breakdown?.weightedMatchPercent || 0);
    if (matchDiff !== 0) return matchDiff;
    const countDiff = (b.breakdown?.matchedCount || 0) - (a.breakdown?.matchedCount || 0);
    if (countDiff !== 0) return countDiff;
    return String(a.title || '').localeCompare(String(b.title || ''));
  });
}
