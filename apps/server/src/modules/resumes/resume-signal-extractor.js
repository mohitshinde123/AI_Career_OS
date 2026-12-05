import mongoose from 'mongoose';
import { Resume } from '../../models/Resume.js';
import { CareerProfile } from '../../models/CareerProfile.js';
import { CareerGoal } from '../../models/CareerGoal.js';
import { Role } from '../../models/Role.js';
import {
  EXPERIENCE_BAND_VALUES,
  inferCareerTrack,
  mapBandToDefaultYears,
  mapExperienceLevelToBand,
  mapYearsToExperienceBand,
} from '../companies/experience-band.js';

const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

const TOOL_PATTERNS = [
  { label: 'React', pattern: /\breact(?:\.js|js)?\b/i },
  { label: 'Next.js', pattern: /\bnext(?:\.js|js)\b/i },
  { label: 'TypeScript', pattern: /\btypescript\b/i },
  { label: 'JavaScript', pattern: /\bjavascript\b|\bes6\+?\b/i },
  { label: 'Node.js', pattern: /\bnode(?:\.js|js)?\b/i },
  { label: 'Express', pattern: /\bexpress(?:\.js|js)?\b/i },
  { label: 'Python', pattern: /\bpython\b|\bfastapi\b|\bdjango\b|\bflask\b/i },
  { label: 'Java', pattern: /\bjava\b(?!script)|\bspring\s*boot\b/i },
  { label: 'Go', pattern: /\bgolang\b|\bgo\s+(?:services|backend|microservices)\b/i },
  { label: 'Rust', pattern: /\brust\b/i },
  { label: 'PostgreSQL', pattern: /\bpostgres(?:ql)?\b/i },
  { label: 'MongoDB', pattern: /\bmongodb\b|\bmongoose\b/i },
  { label: 'MySQL', pattern: /\bmysql\b/i },
  { label: 'SQL', pattern: /\bsql\b|\bsqlite\b/i },
  { label: 'Redis', pattern: /\bredis\b/i },
  { label: 'GraphQL', pattern: /\bgraphql\b/i },
  { label: 'REST APIs', pattern: /\brest(?:ful)?\s*apis?\b/i },
  { label: 'Docker', pattern: /\bdocker\b|\bcontainers?\b/i },
  { label: 'Kubernetes', pattern: /\bkubernetes\b|\bk8s\b/i },
  { label: 'AWS', pattern: /\baws\b|\bamazon\s+web\s+services\b|\bec2\b|\bs3\b|\blambda\b/i },
  { label: 'GCP', pattern: /\bgcp\b|\bgoogle\s+cloud\b/i },
  { label: 'Azure', pattern: /\bazure\b/i },
  { label: 'Terraform', pattern: /\bterraform\b/i },
  { label: 'CI/CD', pattern: /\bci\/?cd\b|\bgithub\s+actions\b/i },
  { label: 'Git', pattern: /\bgit\b(?!hub)|\bgithub\b/i },
  { label: 'Tailwind CSS', pattern: /\btailwind(?:\s*css)?\b/i },
  { label: 'HTML/CSS', pattern: /\bhtml5?\b|\bcss3?\b/i },
  { label: 'Playwright', pattern: /\bplaywright\b/i },
  { label: 'Jest', pattern: /\bjest\b|\bvitest\b/i },
  { label: 'Kafka', pattern: /\bkafka\b/i },
  { label: 'Linux', pattern: /\blinux\b|\bbash\b/i },
  { label: 'Figma', pattern: /\bfigma\b/i },
  { label: 'PyTorch', pattern: /\bpytorch\b|\btensorflow\b/i },
  { label: 'Pandas', pattern: /\bpandas\b|\bnumpy\b/i },
  { label: 'Postman', pattern: /\bpostman\b/i },
  { label: 'Prisma', pattern: /\bprisma\b/i },
];

const TOOL_SET = new Set([
  'react', 'next.js', 'node.js', 'express', 'postgresql', 'mongodb', 'mysql',
  'redis', 'graphql', 'docker', 'kubernetes', 'aws', 'gcp', 'azure',
  'terraform', 'ci/cd', 'git', 'github', 'tailwind css', 'playwright', 'jest',
  'vitest', 'kafka', 'linux', 'figma', 'pytorch', 'tensorflow', 'pandas',
  'postman', 'prisma', 'fastapi', 'django', 'flask', 'spring boot',
]);

const DOMAIN_RULES = [
  { label: 'Full-Stack Web Apps', pattern: /\b(react|next\.js|node\.js|express|full[- ]stack|web\s+app|frontend|backend)\b/i },
  { label: 'Backend & APIs', pattern: /\b(rest|graphql|apis?|microservices?|express|fastapi|django|spring|webhook|auth|backend)\b/i },
  { label: 'Data & Analytics', pattern: /\b(sql|postgres|analytics|etl|pipeline|airflow|spark|tableau|dashboard|bi)\b/i },
  { label: 'AI / ML & LLMs', pattern: /\b(llm|rag|gemini|openai|ai|machine\s+learning|pytorch|tensorflow|embedding|nlp)\b/i },
  { label: 'Cloud & DevOps', pattern: /\b(aws|gcp|azure|docker|kubernetes|terraform|ci\/cd|cloud|deploy|infra)\b/i },
  { label: 'SaaS & Developer Tools', pattern: /\b(saas|multi[- ]tenant|cli|sdk|workflow|platform|portal|admin)\b/i },
  { label: 'E-Commerce & Payments', pattern: /\b(e[- ]commerce|checkout|stripe|razorpay|payment|cart|marketplace)\b/i },
  { label: 'Product Design & UX', pattern: /\b(figma|wireframe|design\s+system|ui\/ux|prototype|usability)\b/i },
  { label: 'Security & Auth', pattern: /\b(oauth|jwt|rbac|owasp|appsec|security|encryption|clerk)\b/i },
];

function parseMonthYear(value, fallbackEnd = false) {
  const raw = clean(value);
  if (!raw) return null;
  const match = raw.match(/^((?:19|20)\d{2})(?:-(0[1-9]|1[0-2]))?$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = match[2] ? Number(match[2]) : (fallbackEnd ? 12 : 1);
  return year + (month - 1) / 12;
}

function mapExperienceLevelToYears(level) {
  const normalized = clean(level).toLowerCase();
  if (!normalized) return 0;
  if (/(student|fresher|entry|intern|0[- ]1)/i.test(normalized)) return 0.5;
  if (/(junior|early|1[- ]2)/i.test(normalized)) return 1.5;
  if (/(mid|intermediate|2[- ]4|3[- ]5)/i.test(normalized)) return 3;
  if (/(senior|lead|5\+)/i.test(normalized)) return 5;
  if (/(staff|principal|architect|8\+)/i.test(normalized)) return 8;
  return 1;
}

export function inferYearsOfExperience(resumeOrProfile = {}) {
  const content = resumeOrProfile?.draftContent || resumeOrProfile?.content || resumeOrProfile || {};
  const experience = Array.isArray(content.experience) ? content.experience : [];

  if (experience.length > 0) {
    const now = new Date();
    const currentDecimal = now.getFullYear() + now.getMonth() / 12;
    let totalYears = 0;

    for (const item of experience) {
      const start = parseMonthYear(item?.startDate, false);
      const end = item?.isCurrent
        ? currentDecimal
        : (parseMonthYear(item?.endDate, true) ?? (start !== null ? start + 0.5 : null));

      if (start !== null && end !== null && end >= start) {
        totalYears += Math.max(0.25, end - start);
      } else if (clean(item?.jobTitle) || clean(item?.company)) {
        totalYears += 0.75;
      }
    }

    if (totalYears > 0) {
      return Number(Math.min(25, totalYears).toFixed(1));
    }
  }

  const profileLevel = resumeOrProfile?.profile?.experienceLevel || resumeOrProfile?.experienceLevel || '';
  return mapExperienceLevelToYears(profileLevel);
}

function pushUnique(list, seen, value) {
  const cleaned = clean(value);
  if (!cleaned) return;
  const key = cleaned.toLowerCase();
  if (seen.has(key)) return;
  seen.add(key);
  list.push(cleaned);
}

/**
 * Pure signal extractor converting either a Resume document (or draft object)
 * or a CareerProfile fallback into normalized structured career signals.
 */
export function extractResumeSignals(resumeOrProfile = {}, options = {}) {
  const isResumeDoc = Boolean(
    resumeOrProfile?.draftContent
    || resumeOrProfile?.content
    || resumeOrProfile?.personalInfo
    || resumeOrProfile?.experience
    || resumeOrProfile?.skills
    || resumeOrProfile?.projects,
  );

  const resumeContent = isResumeDoc
    ? (resumeOrProfile?.draftContent || resumeOrProfile?.content || resumeOrProfile)
    : {};
  const profile = options.profile || (!isResumeDoc ? resumeOrProfile : null);
  const careerGoal = options.careerGoal || null;

  const hasResumeContent = Boolean(
    clean(resumeContent?.personalInfo?.fullName)
    || clean(resumeContent?.summary)
    || (Array.isArray(resumeContent?.skills) && resumeContent.skills.length > 0)
    || (Array.isArray(resumeContent?.experience) && resumeContent.experience.length > 0)
    || (Array.isArray(resumeContent?.projects) && resumeContent.projects.length > 0)
    || (Array.isArray(resumeContent?.education) && resumeContent.education.length > 0),
  );

  const skills = [];
  const skillsSeen = new Set();
  const tools = [];
  const toolsSeen = new Set();
  const targetRoles = [];
  const rolesSeen = new Set();
  const projectDomains = [];
  const domainsSeen = new Set();
  const bulletPoints = [];

  // 1. Target roles
  if (options.targetRoleTitle) pushUnique(targetRoles, rolesSeen, options.targetRoleTitle);
  if (resumeOrProfile?.targetRole?.roleTitle) pushUnique(targetRoles, rolesSeen, resumeOrProfile.targetRole.roleTitle);
  if (careerGoal?.roleTitle) pushUnique(targetRoles, rolesSeen, careerGoal.roleTitle);
  if (profile?.targetRole) pushUnique(targetRoles, rolesSeen, profile.targetRole);
  for (const exp of resumeContent?.experience || []) {
    if (exp?.jobTitle) pushUnique(targetRoles, rolesSeen, exp.jobTitle);
  }

  // 2. Explicit skills from resume + profile fallback
  for (const item of resumeContent?.skills || []) {
    const name = typeof item === 'string' ? item : item?.name;
    if (!clean(name)) continue;
    pushUnique(skills, skillsSeen, name);
    if (TOOL_SET.has(clean(name).toLowerCase())) {
      pushUnique(tools, toolsSeen, name);
    }
  }

  for (const item of resumeContent?.projects || []) {
    for (const tech of item?.technologies || []) {
      pushUnique(skills, skillsSeen, tech);
      pushUnique(tools, toolsSeen, tech);
    }
  }

  const profileSkills = [
    ...(Array.isArray(profile?.skills) ? profile.skills : []),
    ...(Array.isArray(profile?.strengths) ? profile.strengths : []),
  ];
  if (profileSkills.length) {
    for (const rawSkill of profileSkills) {
      const name = typeof rawSkill === 'string' ? rawSkill : rawSkill?.name;
      if (!clean(name)) continue;
      if (!hasResumeContent || skills.length < 4) {
        pushUnique(skills, skillsSeen, name);
        if (TOOL_SET.has(clean(name).toLowerCase())) {
          pushUnique(tools, toolsSeen, name);
        }
      }
    }
  }

  // 3. Extract bullets cleanly with coordinates for before/after rewriting
  for (const exp of resumeContent?.experience || []) {
    const entryTitle = [clean(exp?.jobTitle), clean(exp?.company)].filter(Boolean).join(' @ ') || 'Experience entry';
    (exp?.bullets || []).forEach((text, bulletIndex) => {
      const cleaned = clean(text);
      if (cleaned) {
        bulletPoints.push({
          section: 'experience',
          entryId: String(exp?.entryId || ''),
          entryTitle,
          bulletIndex,
          text: cleaned,
        });
      }
    });
  }

  for (const proj of resumeContent?.projects || []) {
    const entryTitle = clean(proj?.name) || 'Project entry';
    (proj?.bullets || []).forEach((text, bulletIndex) => {
      const cleaned = clean(text);
      if (cleaned) {
        bulletPoints.push({
          section: 'projects',
          entryId: String(proj?.entryId || ''),
          entryTitle,
          bulletIndex,
          text: cleaned,
        });
      }
    });
  }

  // 4. Scan narrative corpus for additional tools & domains
  const corpusParts = [
    clean(resumeContent?.summary),
    ...bulletPoints.map((b) => b.text),
    ...(resumeContent?.projects || []).map((p) => `${clean(p?.name)} ${clean(p?.description)} ${(p?.technologies || []).join(' ')}`),
    ...(resumeContent?.experience || []).map((e) => `${clean(e?.jobTitle)} ${clean(e?.company)}`),
    clean(profile?.headline),
    clean(profile?.bio),
    clean(profile?.targetInterest),
    clean(profile?.strengthsNotes),
  ].filter(Boolean);
  const corpus = corpusParts.join('\n');

  for (const toolEntry of TOOL_PATTERNS) {
    if (toolEntry.pattern.test(corpus)) {
      pushUnique(tools, toolsSeen, toolEntry.label);
      pushUnique(skills, skillsSeen, toolEntry.label);
    }
  }

  for (const domainRule of DOMAIN_RULES) {
    if (domainRule.pattern.test(corpus)) {
      pushUnique(projectDomains, domainsSeen, domainRule.label);
    }
  }

  // 5. Education
  const education = (resumeContent?.education || [])
    .map((edu) => ({
      institution: clean(edu?.institution),
      qualification: clean(edu?.qualification),
      fieldOfStudy: clean(edu?.fieldOfStudy),
      startDate: clean(edu?.startDate),
      endDate: clean(edu?.endDate),
      grade: clean(edu?.grade),
    }))
    .filter((edu) => edu.institution || edu.qualification || edu.fieldOfStudy);

  if (education.length === 0 && clean(profile?.highestEducation)) {
    education.push({
      institution: '',
      qualification: clean(profile.highestEducation),
      fieldOfStudy: '',
      startDate: '',
      endDate: '',
      grade: '',
    });
  }

  const inferredYears = inferYearsOfExperience({
    draftContent: resumeContent,
    profile,
  });

  const explicitProfileBand = EXPERIENCE_BAND_VALUES.includes(profile?.experienceBand)
    ? profile.experienceBand
    : '';
  const profileLevelBand = mapExperienceLevelToBand(profile?.experienceLevel);
  const yearsOfExperience = typeof profile?.yearsOfExperience === 'number' && profile.yearsOfExperience > 0
    ? Number(profile.yearsOfExperience)
    : (inferredYears > 0 ? inferredYears : (explicitProfileBand ? mapBandToDefaultYears(explicitProfileBand) : 0));

  const experienceBand = explicitProfileBand
    || profileLevelBand
    || mapYearsToExperienceBand(yearsOfExperience);

  const careerTrack = inferCareerTrack({
    careerTrack: profile?.careerTrack,
    experienceBand,
    yearsOfExperience,
    currentStatus: profile?.currentStatus,
    mainGoal: profile?.mainGoal,
  });

  return {
    source: hasResumeContent ? 'resume' : 'profile',
    resumeId: resumeOrProfile?._id ? String(resumeOrProfile._id) : (resumeOrProfile?.id || null),
    resumeTitle: clean(resumeOrProfile?.title) || (hasResumeContent ? 'Active Resume' : 'Career Profile'),
    skills,
    tools,
    targetRoles,
    yearsOfExperience,
    experienceBand,
    careerTrack,
    projectDomains,
    education,
    bulletPoints,
    summary: clean(resumeContent?.summary) || clean(profile?.targetInterest),
    links: {
      email: clean(resumeContent?.personalInfo?.email),
      phone: clean(resumeContent?.personalInfo?.phone),
      location: clean(resumeContent?.personalInfo?.location) || clean(profile?.location),
      linkedinUrl: clean(resumeContent?.personalInfo?.linkedinUrl),
      githubUrl: clean(resumeContent?.personalInfo?.githubUrl)
        || (clean(profile?.githubUsername) ? `https://github.com/${clean(profile.githubUsername)}` : ''),
      portfolioUrl: clean(resumeContent?.personalInfo?.portfolioUrl),
      website: clean(resumeContent?.personalInfo?.website),
    },
    counts: {
      experience: (resumeContent?.experience || []).length,
      projects: (resumeContent?.projects || []).length,
      skills: skills.length,
      education: education.length,
      bullets: bulletPoints.length,
    },
  };
}

/**
 * Resolves the candidate's selected/latest active resume, list of active resumes,
 * profile, career goal, and normalized signals — always strictly owner-scoped.
 */
export async function resolveCandidateResumeAndSignals(user, requestedResumeId = 'active', options = {}) {
  const owner = { ownerUserId: user._id, clerkUserId: user.clerkUserId };

  const [resumesDocs, profile, activeGoal] = await Promise.all([
    Resume.find({ ...owner, status: 'active' }).sort({ updatedAt: -1 }).lean(),
    CareerProfile.findOne(owner).lean(),
    CareerGoal.findOne({ ...owner, status: 'active' }).lean(),
  ]);

  let goalWithTitle = activeGoal;
  if (activeGoal?.roleId) {
    const roleDoc = await Role.findOne({ roleId: activeGoal.roleId }).select('title').lean();
    if (roleDoc?.title) {
      goalWithTitle = { ...activeGoal, roleTitle: roleDoc.title };
    }
  }

  const resumesList = (resumesDocs || []).map((doc) => ({
    id: String(doc._id),
    title: doc.title,
    targetRoleTitle: doc.targetRole?.roleTitle || '',
    updatedAt: doc.updatedAt || null,
    currentVersionNumber: doc.currentVersionNumber ?? 0,
    recordVersion: doc.recordVersion ?? 0,
  }));

  const trimmedId = clean(requestedResumeId);
  let selectedResume = null;

  if (trimmedId === 'profile') {
    selectedResume = null;
  } else if (!trimmedId || trimmedId === 'active' || trimmedId === 'latest') {
    selectedResume = resumesDocs[0] || null;
  } else if (trimmedId !== 'new') {
    if (!mongoose.isValidObjectId(trimmedId)) {
      selectedResume = null;
    } else {
      selectedResume = resumesDocs.find((doc) => String(doc._id) === trimmedId) || null;
    }
  }

  const signals = extractResumeSignals(selectedResume || profile || {}, {
    profile,
    careerGoal: goalWithTitle,
    targetRoleTitle: options.targetRoleTitle,
  });

  return {
    resume: selectedResume,
    resumesList,
    profile,
    careerGoal: goalWithTitle,
    signals,
  };
}
