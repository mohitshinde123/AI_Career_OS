import crypto from 'node:crypto';
import { Company, COMPANY_SIZE_BUCKETS } from '../../models/Company.js';
import { CareerProfile } from '../../models/CareerProfile.js';
import { ensureCompaniesSeeded } from './companies.seed.js';
import { resolveCandidateResumeAndSignals } from '../resumes/resume-signal-extractor.js';
import { keywordMatchesText } from '../resumes/resume-content-facts.js';
import {
  CAREER_TRACK_VALUES,
  EXPERIENCE_BAND_VALUES,
  evaluateExperienceFit,
  inferCareerTrack,
  isRoleFresherEligible,
  mapExperienceLevelToBand,
  mapYearsToExperienceBand,
  parseRoleExperienceBand,
} from './experience-band.js';

export class CompanyDirectoryError extends Error {
  constructor(message, statusCode = 400, code = 'COMPANY_ERROR') {
    super(message);
    this.name = 'CompanyDirectoryError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function getFollowerId(user) {
  return user?._id ? String(user._id) : '';
}

const TECH_ALIASES = new Map([
  ['javascript', ['javascript', 'js', 'es6']],
  ['typescript', ['typescript', 'ts']],
  ['node.js', ['node.js', 'nodejs', 'node']],
  ['react', ['react', 'react.js', 'reactjs']],
  ['next.js', ['next.js', 'nextjs']],
  ['postgresql', ['postgresql', 'postgres', 'psql']],
  ['mongodb', ['mongodb', 'mongo', 'mongoose']],
  ['kubernetes', ['kubernetes', 'k8s']],
  ['go', ['go', 'golang']],
  ['c++', ['c++', 'cpp']],
  ['aws', ['aws', 'amazon web services']],
  ['gcp', ['gcp', 'google cloud']],
  ['tailwind css', ['tailwind css', 'tailwind', 'tailwindcss']],
  ['python', ['python', 'fastapi', 'django', 'flask']],
  ['java', ['java', 'spring boot']],
  ['graphql', ['graphql']],
  ['redis', ['redis']],
  ['docker', ['docker']],
  ['kafka', ['kafka']],
]);

const ROLE_SKILL_HINTS = [
  { roleRegex: /\b(front[- ]?end|ui|web|react|angular|vue)\b/i, skills: ['react', 'typescript', 'javascript', 'next.js', 'angular', 'tailwind css', 'html/css'] },
  { roleRegex: /\b(full[- ]?stack|product engineer|mern)\b/i, skills: ['react', 'node.js', 'typescript', 'javascript', 'next.js', 'express', 'postgresql', 'mongodb', 'sql'] },
  { roleRegex: /\b(back[- ]?end|api|platform|distributed|systems|storage|payments)\b/i, skills: ['node.js', 'go', 'java', 'python', 'rust', 'c++', 'postgresql', 'mysql', 'mongodb', 'redis', 'kafka', 'graphql', 'docker', 'kubernetes'] },
  { roleRegex: /\b(ai|ml|machine learning|llm|research|applied ai|generative)\b/i, skills: ['python', 'pytorch', 'tensorflow', 'llms & rag', 'machine learning', 'cuda'] },
  { roleRegex: /\b(data|analytics|bi|etl|pipeline)\b/i, skills: ['python', 'sql', 'postgresql', 'clickhouse', 'spark', 'airflow', 'pandas', 'data pipelines'] },
  { roleRegex: /\b(cloud|devops|sre|infra|infrastructure|reliability|security)\b/i, skills: ['aws', 'gcp', 'azure', 'docker', 'kubernetes', 'terraform', 'ci/cd', 'linux', 'go'] },
  { roleRegex: /\b(mobile|android|ios|flutter|react native)\b/i, skills: ['kotlin', 'swift', 'react native', 'flutter', 'android', 'ios'] },
  { roleRegex: /\b(design|ux|product designer)\b/i, skills: ['figma', 'design systems', 'ui/ux'] },
];

function clampScore(value) {
  return Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
}

function candidateMatchesTech(techLabel, candidateTokensSet, candidateCorpus) {
  const lower = String(techLabel || '').trim().toLowerCase();
  if (!lower) return false;
  if (candidateTokensSet.has(lower)) return true;

  const aliases = TECH_ALIASES.get(lower) || [];
  if (aliases.some((alias) => candidateTokensSet.has(alias))) return true;

  for (const [, group] of TECH_ALIASES.entries()) {
    if (group.includes(lower) && group.some((alias) => candidateTokensSet.has(alias))) {
      return true;
    }
  }

  return keywordMatchesText(techLabel, candidateCorpus);
}

function parseMinExperienceYears(expText = '') {
  const str = String(expText || '').trim().toLowerCase();
  if (!str) return 1;
  if (/\b(intern|fresher|new grad|graduate|entry)\b/.test(str)) return 0;
  const match = str.match(/(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : 1;
}

function tokenizeRoleWords(value = '') {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9+#/]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !['and', 'the', 'for', 'with', 'iii', 'ii', 'iv', 'sr', 'jr'].includes(w));
}

export function resolveCandidateBandAndTrack(signals = {}, profile = null) {
  const experienceBand = (
    (EXPERIENCE_BAND_VALUES.includes(signals?.experienceBand) && signals.experienceBand)
    || (EXPERIENCE_BAND_VALUES.includes(profile?.experienceBand) && profile.experienceBand)
    || mapExperienceLevelToBand(profile?.experienceLevel)
    || mapYearsToExperienceBand(signals?.yearsOfExperience ?? profile?.yearsOfExperience ?? 0)
  );
  const careerTrack = (
    (CAREER_TRACK_VALUES.includes(signals?.careerTrack) && signals.careerTrack)
    || inferCareerTrack({
      careerTrack: profile?.careerTrack,
      experienceBand,
      yearsOfExperience: signals?.yearsOfExperience ?? profile?.yearsOfExperience ?? 0,
      currentStatus: profile?.currentStatus,
      mainGoal: profile?.mainGoal,
    })
  );
  return { experienceBand, careerTrack };
}

function getNormalizedRoleBand(role) {
  return EXPERIENCE_BAND_VALUES.includes(role?.experienceBand)
    ? role.experienceBand
    : parseRoleExperienceBand(role?.experience, role?.title);
}

function getNormalizedRoleFresher(role, roleBand) {
  return typeof role?.fresherEligible === 'boolean'
    ? role.fresherEligible
    : isRoleFresherEligible(role?.experience, role?.title, roleBand);
}

function scoreRoleForCandidate(
  role,
  signals = {},
  candidateTokensSet,
  preferredLocation = '',
  preferredWorkMode = '',
  candidateBand = '0-1',
) {
  const titleText = `${role?.title || ''} ${role?.department || ''}`.trim();
  const titleLower = titleText.toLowerCase();
  const roleWords = new Set(tokenizeRoleWords(titleText));
  const targetRoles = Array.isArray(signals.targetRoles) ? signals.targetRoles : [];

  // 1. Role title relevance (0-42 pts)
  let titlePts = 0;
  if (targetRoles.length > 0) {
    for (const target of targetRoles) {
      const targetLower = String(target || '').toLowerCase();
      const targetWords = tokenizeRoleWords(targetLower);
      if (targetWords.length === 0) continue;

      let overlap = 0;
      for (const word of targetWords) {
        if (roleWords.has(word)) overlap += 1;
      }

      const ratio = overlap / targetWords.length;
      let candidateScore = Math.round(ratio * 42);
      if (
        /full[- ]?stack/.test(targetLower)
        && /\b(front[- ]?end|back[- ]?end|software|product|web)\b/.test(titleLower)
      ) {
        candidateScore = Math.max(candidateScore, 32);
      }
      if (
        /software/.test(targetLower)
        && /\b(software|engineer|developer|platform|systems|full[- ]?stack|backend|frontend)\b/.test(titleLower)
      ) {
        candidateScore = Math.max(candidateScore, 28);
      }
      titlePts = Math.max(titlePts, candidateScore);
    }
  } else if (candidateTokensSet.size > 0) {
    titlePts = 16;
  }

  // 2. Skill / domain hint alignment (0-28 pts)
  let hintPts = 0;
  for (const hint of ROLE_SKILL_HINTS) {
    if (hint.roleRegex.test(titleLower)) {
      const hits = hint.skills.filter(
        (sk) => candidateTokensSet.has(sk) || [...candidateTokensSet].some((tok) => tok.includes(sk) || sk.includes(tok)),
      );
      if (hits.length > 0) {
        hintPts = Math.max(hintPts, Math.min(28, 12 + hits.length * 5));
      }
    }
  }

  // 3. Experience band alignment (0-20 pts)
  const roleBand = getNormalizedRoleBand(role);
  const fresherEligible = getNormalizedRoleFresher(role, roleBand);
  const experienceFit = evaluateExperienceFit(candidateBand, roleBand, role?.experience);
  const expPts = Math.round((experienceFit.score / 100) * 20);

  // 4. Work mode & location fit (0-10 pts)
  let locPts = 4;
  const roleLoc = String(role?.location || '').toLowerCase();
  const roleMode = String(role?.workMode || '').toLowerCase();
  if (preferredWorkMode && roleMode === preferredWorkMode.toLowerCase()) {
    locPts = 10;
  } else if (roleMode === 'remote') {
    locPts = 9;
  } else if (preferredLocation) {
    const cityTokens = preferredLocation.toLowerCase().split(/[,·/\s]+/).filter((t) => t.length >= 3);
    if (cityTokens.some((city) => roleLoc.includes(city))) {
      locPts = 10;
    }
  }

  return {
    matchPercent: clampScore(titlePts + hintPts + expPts + locPts),
    experienceBand: roleBand,
    fresherEligible,
    experienceFit,
  };
}

/**
 * Pure deterministic matcher scoring a Company against normalized resume/profile signals.
 * Weights: Skills & Tech Stack Overlap (45%) + Experience Band Alignment (30%) + Role & Domain Fit (25%).
 */
export function scoreCompanyForCandidate(company, signals = {}, profile = null) {
  const techStack = Array.isArray(company?.techStack) ? company.techStack : [];
  const openRoles = Array.isArray(company?.openRoles) ? company.openRoles : [];
  const { experienceBand: candidateBand, careerTrack } = resolveCandidateBandAndTrack(signals, profile);

  const candidateSkillList = [
    ...(Array.isArray(signals?.skills) ? signals.skills : []),
    ...(Array.isArray(signals?.tools) ? signals.tools : []),
  ];
  const candidateTokensSet = new Set(
    candidateSkillList.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean),
  );
  const candidateCorpus = [
    ...candidateSkillList,
    signals?.summary || '',
    ...(Array.isArray(signals?.bulletPoints) ? signals.bulletPoints.map((b) => b.text) : []),
  ].join('\n');

  // 1. Tech stack & skill overlap (45%)
  const matchedSkills = [];
  const missingSkills = [];
  for (const tech of techStack) {
    if (candidateMatchesTech(tech, candidateTokensSet, candidateCorpus)) {
      matchedSkills.push(tech);
    } else {
      missingSkills.push(tech);
    }
  }

  let techSubscore = 0;
  if (techStack.length > 0 && matchedSkills.length > 0) {
    const denominator = Math.min(4, techStack.length);
    const depth = Math.min(100, (matchedSkills.length / denominator) * 80);
    const breadth = (matchedSkills.length / techStack.length) * 20;
    techSubscore = clampScore(depth + breadth);
  }

  // 2. Experience Band Alignment (30%) + Open Role Evaluation
  const preferredLocation = String(signals?.links?.location || profile?.location || '').trim();
  const preferredWorkMode = String(profile?.preferredWorkMode || profile?.workModePreference || '').trim();

  const scoredRoles = openRoles
    .map((role) => {
      const roleEval = scoreRoleForCandidate(
        role,
        signals,
        candidateTokensSet,
        preferredLocation,
        preferredWorkMode,
        candidateBand,
      );
      return {
        id: role.id,
        title: role.title,
        department: role.department,
        location: role.location,
        workMode: role.workMode,
        experience: role.experience,
        salaryRange: role.salaryRange,
        ...roleEval,
      };
    })
    .sort((a, b) => {
      const fitDiff = (b.experienceFit?.score || 0) - (a.experienceFit?.score || 0);
      const pctDiff = b.matchPercent - a.matchPercent;
      if (Math.abs(pctDiff) >= 12) return pctDiff;
      if (fitDiff !== 0) return fitDiff;
      return pctDiff;
    });

  const bandAlignedRoles = scoredRoles.filter(
    (r) => r.experienceFit?.status === 'perfect' || (candidateBand === '0-1' && r.fresherEligible),
  );
  const stretchRoles = scoredRoles.filter((r) => r.experienceFit?.status === 'stretch');
  const overqualifiedRoles = scoredRoles.filter((r) => r.experienceFit?.status === 'overqualified');
  const fresherFriendly = scoredRoles.some((r) => r.fresherEligible || r.experienceBand === '0-1');

  let experienceAlignmentSubscore = 45;
  if (scoredRoles.length > 0) {
    if (bandAlignedRoles.length > 0) {
      experienceAlignmentSubscore = Math.min(100, 88 + (bandAlignedRoles.length >= 2 ? 12 : 6));
    } else if (Array.isArray(company?.hiringExperienceBands) && company.hiringExperienceBands.includes(candidateBand)) {
      experienceAlignmentSubscore = 82;
    } else if (overqualifiedRoles.length > 0) {
      experienceAlignmentSubscore = Math.max(...overqualifiedRoles.map((r) => r.experienceFit?.score || 68));
    } else if (stretchRoles.length > 0) {
      experienceAlignmentSubscore = Math.max(...stretchRoles.map((r) => r.experienceFit?.score || 48));
    }
  }

  // 3. Role & Domain Fit + Employer Rating (25%)
  const bestFitRoles = scoredRoles.slice(0, 2);
  const matchingRoleCount = scoredRoles.filter((r) => r.matchPercent >= 45).length;
  const topRoleMatch = bestFitRoles[0]?.matchPercent ?? 0;

  const industryCorpus = `${company?.industry || ''} ${company?.tagline || ''}`.toLowerCase();
  const domainTokens = [
    ...(Array.isArray(signals?.projectDomains) ? signals.projectDomains : []),
    ...(Array.isArray(signals?.targetRoles) ? signals.targetRoles : []),
    ...candidateSkillList.slice(0, 6),
  ]
    .flatMap((entry) => tokenizeRoleWords(entry))
    .filter((tok) => tok.length >= 3);

  let domainHits = 0;
  for (const token of new Set(domainTokens)) {
    if (industryCorpus.includes(token)) domainHits += 1;
  }
  const domainPts = Math.min(65, domainHits > 0 ? 30 + domainHits * 12 : 18);
  const ratingPts = Math.round((Math.min(5, Math.max(0, Number(company?.rating || 4.0))) / 5) * 35);
  const domainRatingSubscore = clampScore(domainPts + ratingPts);
  const roleDomainSubscore = clampScore((topRoleMatch * 0.6) + (domainRatingSubscore * 0.4));

  const matchScore = clampScore(
    (techSubscore * 0.45) + (experienceAlignmentSubscore * 0.30) + (roleDomainSubscore * 0.25),
  );

  // Crisp 1-line grounded match reason
  let matchReason = '';
  const bestRoleLabel = bestFitRoles[0]?.department || bestFitRoles[0]?.title || company?.industry || 'engineering';
  if (matchedSkills.length > 0 && bandAlignedRoles.length > 0) {
    matchReason = `Matches ${matchedSkills.length} of your core skills (${matchedSkills.slice(0, 3).join(', ')}) with ${bandAlignedRoles.length} ${candidateBand} yr ${bandAlignedRoles.length === 1 ? 'role' : 'roles'}.`;
  } else if (matchedSkills.length > 0 && matchingRoleCount > 0) {
    matchReason = `Matches ${matchedSkills.length} of your core skills (${matchedSkills.slice(0, 3).join(', ')}) and has ${matchingRoleCount} open ${bestRoleLabel} ${matchingRoleCount === 1 ? 'role' : 'roles'}.`;
  } else if (matchedSkills.length > 0) {
    matchReason = `Matches ${matchedSkills.length} of your core skills (${matchedSkills.slice(0, 3).join(', ')}) in ${company?.industry}.`;
  } else if (bandAlignedRoles.length > 0 && bestFitRoles[0]) {
    matchReason = `Offers ${bandAlignedRoles.length} ${candidateBand} yr ${bandAlignedRoles.length === 1 ? 'role' : 'roles'} aligned with your ${careerTrack} profile.`;
  } else {
    matchReason = `Rated ${Number(company?.rating || 4.0).toFixed(1)}★ in ${company?.industry} with ${openRoles.length} active open roles.`;
  }

  return {
    matchScore,
    experienceBand: candidateBand,
    careerTrack,
    matchingRolesCount: bandAlignedRoles.length,
    fresherFriendly,
    scoreBreakdown: {
      techStack: techSubscore,
      experienceAlignment: experienceAlignmentSubscore,
      openRoles: roleDomainSubscore,
      industryAndRating: domainRatingSubscore,
    },
    matchedSkills,
    missingSkills: missingSkills.slice(0, 3),
    bestFitRoles,
    matchReason,
  };
}

export function serializeCompanySummary(company, followerId = '', candidateBand = '') {
  const followers = Array.isArray(company.followers) ? company.followers : [];
  const openRoles = Array.isArray(company.openRoles) ? company.openRoles : [];
  const normalizedRoles = openRoles.map((role) => {
    const band = getNormalizedRoleBand(role);
    return {
      ...role,
      experienceBand: band,
      fresherEligible: getNormalizedRoleFresher(role, band),
    };
  });

  const hiringBands = Array.isArray(company.hiringExperienceBands) && company.hiringExperienceBands.length > 0
    ? company.hiringExperienceBands
    : EXPERIENCE_BAND_VALUES.filter((b) => normalizedRoles.some((r) => r.experienceBand === b));

  const fresherFriendly = normalizedRoles.some((r) => r.fresherEligible || r.experienceBand === '0-1');
  const matchingRolesCount = candidateBand
    ? normalizedRoles.filter(
      (r) => r.experienceBand === candidateBand || (candidateBand === '0-1' && r.fresherEligible),
    ).length
    : normalizedRoles.length;

  return {
    slug: company.slug,
    name: company.name,
    verified: Boolean(company.verified),
    industry: company.industry,
    tagline: company.tagline,
    headquarters: company.headquarters,
    sizeLabel: company.sizeLabel,
    sizeBucket: company.sizeBucket,
    foundedYear: company.foundedYear,
    websiteUrl: company.websiteUrl,
    logoText: company.logoText,
    logoAccent: company.logoAccent,
    rating: Number(company.rating ?? 0),
    reviewCount: Number(company.reviewCount ?? 0),
    techStack: Array.isArray(company.techStack) ? company.techStack : [],
    hiringExperienceBands: hiringBands,
    interviewStyle: company.interviewStyle || '',
    fresherFriendly,
    matchingRolesCount,
    openRolesCount: openRoles.length,
    followerCount: followers.length,
    isFollowing: followerId ? followers.includes(followerId) : false,
  };
}

export function serializeCompanyDetail(company, followerId = '', candidateBand = '') {
  const summary = serializeCompanySummary(company, followerId, candidateBand);
  const reviews = (Array.isArray(company.reviews) ? company.reviews : [])
    .map((review) => ({
      id: review.id,
      authorName: review.authorName,
      authorRole: review.authorRole,
      location: review.location || '',
      rating: Number(review.rating || 5),
      title: review.title,
      pros: review.pros,
      cons: review.cons,
      createdAt: review.createdAt ? new Date(review.createdAt).toISOString() : null,
    }))
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

  const ratings = company.cultureRatings || {};
  const openRoles = (Array.isArray(company.openRoles) ? company.openRoles : []).map((role) => {
    const roleBand = getNormalizedRoleBand(role);
    const fresherEligible = getNormalizedRoleFresher(role, roleBand);
    return {
      ...role,
      experienceBand: roleBand,
      fresherEligible,
      experienceFit: candidateBand
        ? evaluateExperienceFit(candidateBand, roleBand, role.experience)
        : null,
    };
  });

  return {
    ...summary,
    about: company.about,
    benefits: Array.isArray(company.benefits) ? company.benefits : [],
    cultureRatings: {
      workLifeBalance: Number(ratings.workLifeBalance ?? 4.0),
      compensation: Number(ratings.compensation ?? 4.0),
      careerGrowth: Number(ratings.careerGrowth ?? 4.0),
      diversityInclusion: Number(ratings.diversityInclusion ?? 4.0),
      management: Number(ratings.management ?? 4.0),
    },
    openRoles,
    reviews,
    salaryInsights: Array.isArray(company.salaryInsights) ? company.salaryInsights : [],
  };
}

export function filterAndSortCompanies(
  companies = [],
  { search = '', industry = '', size = '', experienceBand = '', fresherOnly = false, sort = 'top_rated' } = {},
) {
  const normalizedSearch = String(search || '').trim().toLowerCase();
  const normalizedIndustry = String(industry || '').trim();
  const normalizedSize = String(size || '').trim();
  const normalizedBand = String(experienceBand || '').trim() === 'all' ? '' : String(experienceBand || '').trim();
  const requireFresher = fresherOnly === true || fresherOnly === 'true';

  const filtered = companies.filter((company) => {
    if (normalizedIndustry && company.industry !== normalizedIndustry) {
      return false;
    }
    if (normalizedSize && company.sizeBucket !== normalizedSize) {
      return false;
    }
    if (normalizedBand) {
      const roles = Array.isArray(company.openRoles) ? company.openRoles : [];
      const hasRoleInBand = roles.some((role) => getNormalizedRoleBand(role) === normalizedBand);
      const hasCompanyBand = Array.isArray(company.hiringExperienceBands)
        && company.hiringExperienceBands.includes(normalizedBand);
      if (!hasRoleInBand && !hasCompanyBand) {
        return false;
      }
    }
    if (requireFresher) {
      const roles = Array.isArray(company.openRoles) ? company.openRoles : [];
      const hasFresherRole = roles.some(
        (role) => getNormalizedRoleFresher(role, getNormalizedRoleBand(role)) || getNormalizedRoleBand(role) === '0-1',
      );
      if (!hasFresherRole) {
        return false;
      }
    }
    if (normalizedSearch) {
      const haystack = [
        company.name,
        company.industry,
        company.tagline,
        company.headquarters,
        company.interviewStyle || '',
        ...(Array.isArray(company.techStack) ? company.techStack : []),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(normalizedSearch)) {
        return false;
      }
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (sort === 'best_match') {
      const matchDiff = Number(b.matchScore ?? 0) - Number(a.matchScore ?? 0);
      if (matchDiff !== 0) return matchDiff;
      const ratingDiff = Number(b.rating || 0) - Number(a.rating || 0);
      if (ratingDiff !== 0) return ratingDiff;
    } else if (sort === 'most_roles') {
      const roleDiff = (b.openRoles?.length || 0) - (a.openRoles?.length || 0);
      if (roleDiff !== 0) return roleDiff;
    } else if (sort === 'most_reviewed') {
      const reviewDiff = Number(b.reviewCount || 0) - Number(a.reviewCount || 0);
      if (reviewDiff !== 0) return reviewDiff;
    } else if (sort === 'name_asc') {
      return String(a.name || '').localeCompare(String(b.name || ''));
    } else {
      const ratingDiff = Number(b.rating || 0) - Number(a.rating || 0);
      if (ratingDiff !== 0) return ratingDiff;
      const reviewDiff = Number(b.reviewCount || 0) - Number(a.reviewCount || 0);
      if (reviewDiff !== 0) return reviewDiff;
    }
    return String(a.name || '').localeCompare(String(b.name || ''));
  });
}

export function computeUpdatedReviewMetrics(currentRating, currentReviewCount, newReviewRating) {
  const safeCount = Math.max(0, Number(currentReviewCount) || 0);
  const safeRating = Math.min(5, Math.max(0, Number(currentRating) || 0));
  const safeNewRating = Math.min(5, Math.max(1, Number(newReviewRating) || 5));

  const nextCount = safeCount + 1;
  const weighted = (safeRating * safeCount + safeNewRating) / nextCount;
  const rounded = Math.round(weighted * 10) / 10;

  return {
    rating: Math.min(5, Math.max(1, rounded)),
    reviewCount: nextCount,
  };
}

export async function listCompanies(query = {}, user = null) {
  await ensureCompaniesSeeded();
  const allCompanies = await Company.find().lean();
  const followerId = getFollowerId(user);

  const industries = [...new Set(allCompanies.map((c) => c.industry).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b),
  );

  let scoredMap = null;
  let resumeUsed = null;
  let candidateExperienceBand = query.experienceBand || '';
  let candidateCareerTrack = '';

  if (user?._id) {
    const resolved = await resolveCandidateResumeAndSignals(user, query.resumeId || 'active');
    const resolvedMeta = resolveCandidateBandAndTrack(resolved.signals, resolved.profile);
    candidateExperienceBand = resolvedMeta.experienceBand;
    candidateCareerTrack = resolvedMeta.careerTrack;
    resumeUsed = resolved.resume
      ? { id: String(resolved.resume._id), title: resolved.resume.title }
      : null;

    if (query.sort === 'best_match') {
      scoredMap = new Map();
      for (const company of allCompanies) {
        scoredMap.set(
          company.slug,
          scoreCompanyForCandidate(company, resolved.signals, resolved.profile),
        );
      }
    }
  }

  const enrichedCompanies = scoredMap
    ? allCompanies.map((company) => ({
        ...company,
        matchScore: scoredMap.get(company.slug)?.matchScore ?? 0,
      }))
    : allCompanies;

  const activeBandForCounts = query.experienceBand || candidateExperienceBand;
  const filtered = filterAndSortCompanies(enrichedCompanies, query);
  const companies = filtered.map((company) => {
    const summary = serializeCompanySummary(company, followerId, activeBandForCounts);
    if (scoredMap) {
      const match = scoredMap.get(company.slug);
      return {
        ...summary,
        matchScore: match?.matchScore ?? 0,
        matchedSkills: match?.matchedSkills ?? [],
        matchingRolesCount: query.experienceBand
          ? summary.matchingRolesCount
          : (match?.matchingRolesCount ?? summary.matchingRolesCount),
        experienceBand: match?.experienceBand || candidateExperienceBand,
        careerTrack: match?.careerTrack || candidateCareerTrack,
      };
    }
    return summary;
  });

  return {
    companies,
    total: companies.length,
    resumeUsed,
    candidateExperienceBand: candidateExperienceBand || '0-1',
    candidateCareerTrack: candidateCareerTrack || 'fresher',
    filters: {
      industries,
      sizes: [...COMPANY_SIZE_BUCKETS],
      experienceBands: [...EXPERIENCE_BAND_VALUES],
    },
  };
}

export async function getCompanyRecommendations(query = {}, user = null) {
  if (!user?._id) {
    throw new CompanyDirectoryError('Authentication is required for company recommendations.', 401, 'UNAUTHORIZED');
  }

  await ensureCompaniesSeeded();
  const limit = Math.max(1, Math.min(30, Number(query.limit) || 6));
  const followerId = getFollowerId(user);

  const [allCompanies, resolved] = await Promise.all([
    Company.find().lean(),
    resolveCandidateResumeAndSignals(user, query.resumeId || 'active'),
  ]);

  const { experienceBand, careerTrack } = resolveCandidateBandAndTrack(resolved.signals, resolved.profile);
  const hasResume = Boolean(resolved.resume);
  const resumeUsed = resolved.resume
    ? { id: String(resolved.resume._id), title: resolved.resume.title }
    : null;

  const scored = allCompanies.map((company) => {
    const match = scoreCompanyForCandidate(company, resolved.signals, resolved.profile);
    return {
      ...serializeCompanySummary(company, followerId, experienceBand),
      ...match,
    };
  });

  scored.sort((a, b) => {
    const scoreDiff = b.matchScore - a.matchScore;
    if (scoreDiff !== 0) return scoreDiff;
    const skillDiff = b.matchedSkills.length - a.matchedSkills.length;
    if (skillDiff !== 0) return skillDiff;
    const ratingDiff = Number(b.rating || 0) - Number(a.rating || 0);
    if (ratingDiff !== 0) return ratingDiff;
    return Number(b.reviewCount || 0) - Number(a.reviewCount || 0);
  });

  return {
    recommendations: scored.slice(0, limit),
    totalEvaluated: scored.length,
    hasResume,
    resumeUsed,
    candidateExperienceBand: experienceBand,
    candidateCareerTrack: careerTrack,
    signalsSummary: {
      source: resolved.signals.source,
      skillsCount: resolved.signals.skills.length,
      targetRoles: resolved.signals.targetRoles.slice(0, 3),
      experienceBand,
      careerTrack,
    },
  };
}

export async function getCompanyBySlug(slug, user = null) {
  await ensureCompaniesSeeded();
  const company = await Company.findOne({ slug }).lean();
  if (!company) {
    throw new CompanyDirectoryError('Company not found in directory.', 404, 'COMPANY_NOT_FOUND');
  }
  const followerId = getFollowerId(user);
  let candidateExperienceBand = '';
  let candidateCareerTrack = '';

  if (user?._id) {
    const resolved = await resolveCandidateResumeAndSignals(user, 'active');
    const resolvedMeta = resolveCandidateBandAndTrack(resolved.signals, resolved.profile);
    candidateExperienceBand = resolvedMeta.experienceBand;
    candidateCareerTrack = resolvedMeta.careerTrack;
  }

  return {
    company: serializeCompanyDetail(company, followerId, candidateExperienceBand),
    candidateExperienceBand: candidateExperienceBand || '0-1',
    candidateCareerTrack: candidateCareerTrack || 'fresher',
  };
}

export async function toggleFollowCompany(slug, user) {
  await ensureCompaniesSeeded();
  const followerId = getFollowerId(user);
  if (!followerId) {
    throw new CompanyDirectoryError('Authentication is required to follow companies.', 401, 'UNAUTHORIZED');
  }

  const existing = await Company.findOne({ slug }).select('slug followers').lean();
  if (!existing) {
    throw new CompanyDirectoryError('Company not found in directory.', 404, 'COMPANY_NOT_FOUND');
  }

  const alreadyFollowing = Array.isArray(existing.followers) && existing.followers.includes(followerId);
  const update = alreadyFollowing
    ? { $pull: { followers: followerId } }
    : { $addToSet: { followers: followerId } };

  const updated = await Company.findOneAndUpdate(
    { slug },
    update,
    { returnDocument: 'after', projection: { slug: 1, followers: 1 } },
  ).lean();

  const updatedFollowers = Array.isArray(updated?.followers) ? updated.followers : [];
  return {
    slug,
    isFollowing: updatedFollowers.includes(followerId),
    followerCount: updatedFollowers.length,
  };
}

export async function addCompanyReview(slug, user, validatedInput) {
  await ensureCompaniesSeeded();
  const followerId = getFollowerId(user);
  if (!followerId) {
    throw new CompanyDirectoryError('Authentication is required to submit a review.', 401, 'UNAUTHORIZED');
  }

  const company = await Company.findOne({ slug });
  if (!company) {
    throw new CompanyDirectoryError('Company not found in directory.', 404, 'COMPANY_NOT_FOUND');
  }

  const profile = await CareerProfile.findOne({
    ownerUserId: user._id,
    clerkUserId: user.clerkUserId,
  })
    .select('preferredName location')
    .lean();

  const authorName = String(profile?.preferredName || '').trim() || 'TalentBridge Member';
  const resolvedLocation = validatedInput.location || String(profile?.location || '').trim();

  const reviewDoc = {
    id: `${slug}-rev-${crypto.randomUUID().slice(0, 8)}`,
    authorUserId: followerId,
    authorName,
    authorRole: validatedInput.authorRole,
    location: resolvedLocation,
    rating: validatedInput.rating,
    title: validatedInput.title,
    pros: validatedInput.pros,
    cons: validatedInput.cons,
    createdAt: new Date(),
  };

  const nextMetrics = computeUpdatedReviewMetrics(
    company.rating,
    company.reviewCount,
    validatedInput.rating,
  );

  company.reviews.unshift(reviewDoc);
  company.rating = nextMetrics.rating;
  company.reviewCount = nextMetrics.reviewCount;
  await company.save();

  const serializedDetail = serializeCompanyDetail(company.toObject(), followerId);
  return {
    company: serializedDetail,
    review: serializedDetail.reviews.find((r) => r.id === reviewDoc.id) || null,
  };
}
