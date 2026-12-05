import { z } from 'zod';
import { JobMatchHistory } from '../../models/JobMatchHistory.js';
import { listVerifiedJobs } from '../employer/employer.service.js';
import { generateStructuredJson } from './resume-gemini.service.js';
import { keywordMatchesText } from './resume-content-facts.js';
import { resolveCandidateResumeAndSignals } from './resume-signal-extractor.js';
import {
  CAREER_TRACK_VALUES,
  EXPERIENCE_BAND_VALUES,
  evaluateExperienceFit,
  evaluateResumeStyleForTrack,
  inferCareerTrack,
  mapYearsToExperienceBand,
  parseRoleExperienceBand,
} from '../companies/experience-band.js';

const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

const SKILL_BANK = [
  { label: 'TypeScript', pattern: /\btypescript\b|(?<![.])\bts\b(?=\s*[,/&)]|\s+react|\s+node)/i },
  { label: 'JavaScript', pattern: /\bjavascript\b|\bes6\+?\b/i },
  { label: 'React', pattern: /\breact(?:\.js|js)?\b/i },
  { label: 'Next.js', pattern: /\bnext(?:\.js|js)\b/i },
  { label: 'Node.js', pattern: /\bnode(?:\.js|js)?\b/i },
  { label: 'Express', pattern: /\bexpress(?:\.js|js)?\b/i },
  { label: 'PostgreSQL', pattern: /\bpostgres(?:ql)?\b/i },
  { label: 'MongoDB', pattern: /\bmongodb\b|\bmongoose\b/i },
  { label: 'SQL', pattern: /\bsql\b|\bmysql\b|\bsqlite\b/i },
  { label: 'Redis', pattern: /\bredis\b/i },
  { label: 'GraphQL', pattern: /\bgraphql\b/i },
  { label: 'REST APIs', pattern: /\brest(?:ful)?\s*apis?\b|\bapi\s+design\b/i },
  { label: 'Python', pattern: /\bpython\b|\bfastapi\b|\bdjango\b|\bflask\b/i },
  { label: 'Go', pattern: /\bgolang\b|\bgo\s+(?:services|backend|microservices|developer|engineer)\b/i },
  { label: 'Java', pattern: /\bjava\b(?!script)|\bspring\s*boot\b/i },
  { label: 'Rust', pattern: /\brust\b/i },
  { label: 'Docker', pattern: /\bdocker\b|\bcontainers?\b/i },
  { label: 'Kubernetes', pattern: /\bkubernetes\b|\bk8s\b/i },
  { label: 'AWS', pattern: /\baws\b|\bamazon\s+web\s+services\b|\bec2\b|\blambda\b/i },
  { label: 'GCP', pattern: /\bgcp\b|\bgoogle\s+cloud\b/i },
  { label: 'Azure', pattern: /\bazure\b/i },
  { label: 'Terraform', pattern: /\bterraform\b|\biac\b/i },
  { label: 'CI/CD', pattern: /\bci\/?cd\b|\bgithub\s+actions\b/i },
  { label: 'Tailwind CSS', pattern: /\btailwind(?:\s*css)?\b/i },
  { label: 'HTML/CSS', pattern: /\bhtml5?\b|\bcss3?\b/i },
  { label: 'System Design', pattern: /\bsystem\s+design\b|\bdistributed\s+systems?\b|\bmicroservices?\b/i },
  { label: 'Testing', pattern: /\bjest\b|\bplaywright\b|\bcypress\b|\bvitest\b|\bunit\s+test(?:ing|s)?\b/i },
  { label: 'Git', pattern: /\bgit\b(?!hub)|\bgithub\b/i },
  { label: 'Kafka', pattern: /\bkafka\b|\bevent-driven\b/i },
  { label: 'Machine Learning', pattern: /\bmachine\s+learning\b|\bml\s+models?\b/i },
  { label: 'PyTorch', pattern: /\bpytorch\b|\btensorflow\b/i },
  { label: 'LLMs & RAG', pattern: /\bllms?\b|\brag\b|\bgenerative\s+ai\b|\bembeddings?\b/i },
  { label: 'Data Pipelines', pattern: /\bspark\b|\bairflow\b|\bdbt\b|\betl\b|\bpandas\b/i },
  { label: 'Figma', pattern: /\bfigma\b|\bdesign\s+systems?\b/i },
  { label: 'AppSec & OWASP', pattern: /\bowasp\b|\bappsec\b|\bcybersecurity\b/i },
  { label: 'Linux', pattern: /\blinux\b|\bbash\b/i },
];

const NON_SKILL_LABELS = new Set([
  'engineering', 'sales', 'support', 'marketing', 'operations',
  'general', 'finance', 'hr', 'people', 'legal', 'product', 'design', 'data',
  'remote', 'hybrid', 'onsite', 'on-site', 'full-time', 'full time',
]);

const DOMAIN_HINTS = [
  { label: 'Full-Stack Web Apps', pattern: /\b(react|next\.js|node\.js|express|full[- ]stack|web\s+app|frontend|backend)\b/i },
  { label: 'Backend & APIs', pattern: /\b(rest|graphql|api|microservice|express|fastapi|django|spring|webhook|auth)\b/i },
  { label: 'Data & Analytics', pattern: /\b(sql|postgres|analytics|etl|pipeline|airflow|spark|tableau|dashboard)\b/i },
  { label: 'AI / ML & LLMs', pattern: /\b(llm|rag|gemini|openai|ai|machine\s+learning|pytorch|tensorflow|embedding)\b/i },
  { label: 'Cloud & DevOps', pattern: /\b(aws|gcp|azure|docker|kubernetes|terraform|ci\/cd|cloud|deploy)\b/i },
  { label: 'SaaS & Developer Tools', pattern: /\b(saas|multi[- ]tenant|cli|sdk|workflow|platform|portal)\b/i },
  { label: 'E-Commerce & Payments', pattern: /\b(e[- ]commerce|checkout|stripe|razorpay|payment|marketplace)\b/i },
  { label: 'Product Design & UX', pattern: /\b(figma|wireframe|design\s+system|ui\/ux|prototype)\b/i },
  { label: 'Security & Auth', pattern: /\b(oauth|jwt|rbac|owasp|appsec|security|clerk)\b/i },
];

export const AnalyzeJobMatcherJdSchema = z.object({
  resumeId: z.string().trim().max(100).optional().default('active'),
  jobTitle: z.string().trim().max(160).optional().default(''),
  companyName: z.string().trim().max(160).optional().default(''),
  targetRoleTitle: z.string().trim().max(160).optional().default(''),
  jobDescription: z.string().trim().min(30, 'Paste a job description of at least 30 characters.').max(30000),
}).strict();

const AiJobMatchEnrichmentSchema = z.object({
  breakdown: z.object({
    skillsMatch: z.number().min(0).max(100).optional(),
    experienceMatch: z.number().min(0).max(100).optional(),
    projectDomainMatch: z.number().min(0).max(100).optional(),
  }).optional(),
  mustHaveSkills: z.array(z.string().trim().min(1).max(80)).max(25).optional(),
  niceToHaveSkills: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
  whyYouFit: z.array(z.string().trim().min(1).max(320)).max(5).optional(),
  tailoringTips: z.array(z.string().trim().min(1).max(320)).max(6).optional(),
}).passthrough();

const AI_JOB_MATCH_SCHEMA = {
  type: 'object',
  properties: {
    breakdown: {
      type: 'object',
      properties: {
        skillsMatch: { type: 'integer', minimum: 0, maximum: 100 },
        experienceMatch: { type: 'integer', minimum: 0, maximum: 100 },
        projectDomainMatch: { type: 'integer', minimum: 0, maximum: 100 },
      },
      required: ['skillsMatch', 'experienceMatch', 'projectDomainMatch'],
    },
    mustHaveSkills: { type: 'array', items: { type: 'string' } },
    niceToHaveSkills: { type: 'array', items: { type: 'string' } },
    whyYouFit: { type: 'array', items: { type: 'string' } },
    tailoringTips: { type: 'array', items: { type: 'string' } },
  },
  required: ['breakdown', 'mustHaveSkills', 'niceToHaveSkills', 'whyYouFit', 'tailoringTips'],
};

function clamp(value) {
  return Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
}

function parseRequiredYearsFromJd(jdText = '', title = '') {
  const combined = `${title}\n${jdText}`;
  const rangeMatch = combined.match(/(\d+)\s*(?:-|to|–)\s*(\d+)\s*\+?\s*years?/i);
  if (rangeMatch) return Number(rangeMatch[1]);
  const plusMatch = combined.match(/(\d+)\s*\+?\s*years?\s+(?:of\s+)?(?:experience|building|software|engineering|work)/i);
  if (plusMatch) return Number(plusMatch[1]);
  if (/\b(senior|staff|principal|lead)\b/i.test(title)) return 4;
  if (/\b(mid[- ]level|ii|sde[- ]?2)\b/i.test(title)) return 2;
  if (/\b(intern|fresher|entry[- ]level|graduate|junior|associate)\b/i.test(title)) return 0;
  return 1;
}

function splitJdSkillsIntoTiers(jobDescription = '', title = '', explicitRequiredSkills = []) {
  const mustHave = [];
  const niceToHave = [];
  const seen = new Set();

  const pushUnique = (target, label) => {
    const cleaned = clean(label);
    if (!cleaned) return;
    const key = cleaned.toLowerCase();
    if (NON_SKILL_LABELS.has(key) || seen.has(key)) return;
    seen.add(key);
    target.push(cleaned);
  };

  for (const raw of explicitRequiredSkills || []) {
    const matchedBank = SKILL_BANK.find((s) => s.pattern.test(clean(raw)));
    pushUnique(mustHave, matchedBank ? matchedBank.label : raw);
  }

  const lines = String(jobDescription || '').split(/\r?\n/);
  const niceLines = [];
  const mustLines = [];

  let inNiceSection = false;
  for (const line of lines) {
    const trimmed = clean(line);
    if (!trimmed) continue;
    if (/\b(nice to have|preferred|bonus|good to have|plus|optional)\b/i.test(trimmed)) {
      inNiceSection = true;
      niceLines.push(trimmed);
      continue;
    }
    if (/\b(requirements?|must have|qualifications?|responsibilities|what you bring|core skills|skills required)\b/i.test(trimmed)) {
      inNiceSection = false;
    }
    if (inNiceSection) niceLines.push(trimmed);
    else mustLines.push(trimmed);
  }

  const mustCorpus = `${title}\n${mustLines.join('\n')}`;
  const niceCorpus = niceLines.join('\n');

  for (const entry of SKILL_BANK) {
    if (entry.pattern.test(mustCorpus)) {
      pushUnique(mustHave, entry.label);
    } else if (entry.pattern.test(niceCorpus)) {
      pushUnique(niceToHave, entry.label);
    }
  }

  // Ensure every JD has a balanced nice-to-have list if everything fell into mustHave
  if (niceToHave.length === 0 && mustHave.length > 5) {
    const moved = mustHave.splice(Math.ceil(mustHave.length * 0.7));
    niceToHave.push(...moved);
  }

  return { mustHave, niceToHave };
}

function candidateHasSkill(skill, signals) {
  const candidateCorpus = [
    ...(signals?.skills || []),
    ...(signals?.tools || []),
    signals?.summary || '',
    ...(signals?.bulletPoints || []).map((b) => b.text),
  ].join('\n');
  return keywordMatchesText(skill, candidateCorpus);
}

export function determineReadinessLevel(overallScore, missingMustHaveCount = 0) {
  if (overallScore >= 75 && missingMustHaveCount <= 1) return 'Ready to Apply';
  if (overallScore >= 50) return 'Strong with Minor Tweaks';
  return 'Upskill First';
}

export function computeDeterministicJobMatch({
  signals,
  jobDescription = '',
  targetRoleTitle = '',
  jobMeta = {},
}) {
  const title = clean(targetRoleTitle || jobMeta?.title || 'Target Role');
  const explicitRequired = Array.isArray(jobMeta?.requiredSkills) ? jobMeta.requiredSkills : [];
  const { mustHave, niceToHave } = splitJdSkillsIntoTiers(jobDescription, title, explicitRequired);

  const matchedMust = [];
  const missingMust = [];
  for (const skill of mustHave) {
    if (candidateHasSkill(skill, signals)) matchedMust.push(skill);
    else missingMust.push(skill);
  }

  const matchedNice = [];
  const missingNice = [];
  for (const skill of niceToHave) {
    if (candidateHasSkill(skill, signals)) matchedNice.push(skill);
    else missingNice.push(skill);
  }

  const matchedSkills = [...matchedMust, ...matchedNice];

  // 1. Skills Match (0-100): 75% weight on mustHave, 25% on niceToHave
  let skillsMatch = 0;
  if (mustHave.length > 0 && niceToHave.length > 0) {
    const mustPct = (matchedMust.length / mustHave.length) * 100;
    const nicePct = (matchedNice.length / niceToHave.length) * 100;
    skillsMatch = clamp((mustPct * 0.75) + (nicePct * 0.25));
  } else if (mustHave.length > 0) {
    skillsMatch = clamp((matchedMust.length / mustHave.length) * 100);
  } else if (niceToHave.length > 0) {
    skillsMatch = clamp((matchedNice.length / niceToHave.length) * 100);
  } else {
    skillsMatch = (signals?.skills || []).length > 0 ? 58 : 25;
  }

  // 2. Experience Band Match (0-100)
  const requiredYears = parseRequiredYearsFromJd(jobDescription, title);
  const candidateYears = Number(signals?.yearsOfExperience ?? 0);
  const candidateBand = EXPERIENCE_BAND_VALUES.includes(signals?.experienceBand)
    ? signals.experienceBand
    : mapYearsToExperienceBand(candidateYears);
  const careerTrack = CAREER_TRACK_VALUES.includes(signals?.careerTrack)
    ? signals.careerTrack
    : inferCareerTrack({ experienceBand: candidateBand, yearsOfExperience: candidateYears });
  const roleBand = parseRoleExperienceBand(
    jobMeta?.experience || (requiredYears <= 0 ? '0-1 yrs' : `${requiredYears}+ yrs`),
    title,
  );
  const experienceFit = evaluateExperienceFit(candidateBand, roleBand, jobMeta?.experience || '');

  let experienceMatch = experienceFit.score;
  if (requiredYears <= 0) {
    experienceMatch = Math.max(experienceMatch, candidateYears >= 0.5 ? 92 : 84);
  } else if (candidateYears >= requiredYears) {
    experienceMatch = Math.max(experienceMatch, 90);
  } else if (candidateYears > 0) {
    experienceMatch = Math.round((experienceFit.score * 0.6) + clamp(42 + (candidateYears / requiredYears) * 48) * 0.4);
  }

  // Role title overlap boost
  const roleMatched = (signals?.targetRoles || []).some((r) => {
    const rLow = r.toLowerCase();
    const tLow = title.toLowerCase();
    return rLow.includes(tLow) || tLow.includes(rLow)
      || rLow.split(/\s+/).some((w) => w.length > 3 && tLow.includes(w));
  });
  if (roleMatched) {
    experienceMatch = clamp(experienceMatch + 6);
  }

  const resumeStyleFeedback = evaluateResumeStyleForTrack({
    careerTrack,
    experienceBand: candidateBand,
    signals,
  });

  // 3. Project & Domain Match (0-100)
  const jdCorpus = `${title}\n${jobDescription}`;
  const jdDomains = DOMAIN_HINTS.filter((d) => d.pattern.test(jdCorpus)).map((d) => d.label);
  const candidateDomains = new Set((signals?.projectDomains || []).map((d) => d.toLowerCase()));
  const matchedDomains = jdDomains.filter((d) => candidateDomains.has(d.toLowerCase()));

  let projectDomainMatch = 55;
  if (jdDomains.length > 0) {
    const domainRatio = matchedDomains.length / jdDomains.length;
    const projectDepthBonus = Math.min(20, (signals?.counts?.projects || 0) * 8);
    projectDomainMatch = clamp(25 + (domainRatio * 55) + projectDepthBonus);
  } else if ((signals?.counts?.projects || 0) > 0) {
    projectDomainMatch = 72;
  }

  const overallMatchScore = clamp(
    (skillsMatch * 0.55) + (experienceMatch * 0.20) + (projectDomainMatch * 0.25),
  );
  const readinessLevel = determineReadinessLevel(overallMatchScore, missingMust.length);

  // Resume-grounded Why You Fit (2-3 reasons)
  const whyYouFit = [];
  if (matchedMust.length > 0) {
    whyYouFit.push(
      `Your ${signals?.source === 'resume' ? 'resume' : 'profile'} demonstrates ${matchedMust.slice(0, 4).join(', ')}, covering ${matchedMust.length} of ${mustHave.length || matchedMust.length} core requirements.`,
    );
  }
  if (matchedDomains.length > 0) {
    whyYouFit.push(
      `Project and build history aligns with ${matchedDomains.slice(0, 2).join(' & ')} (${signals?.counts?.projects || 0} project(s) documented).`,
    );
  }
  if (candidateYears >= requiredYears && requiredYears > 0) {
    whyYouFit.push(
      `Estimated ${candidateYears} yr(s) of hands-on experience satisfies the ${requiredYears}+ yr expectation for ${title}.`,
    );
  } else if (roleMatched) {
    whyYouFit.push(
      `Target role focus (${signals.targetRoles[0]}) aligns directly with this ${title} opportunity.`,
    );
  }
  if (whyYouFit.length === 0) {
    whyYouFit.push(
      `You bring transferable foundation skills (${(signals?.skills || []).slice(0, 3).join(', ') || 'technical fundamentals'}) that map toward ${title}.`,
    );
  }

  // Actionable Tailoring Tips
  const tailoringTips = [];
  if (missingMust.length > 0) {
    tailoringTips.push(
      `If you have practiced ${missingMust.slice(0, 3).join(', ')}, add them to your Skills section and show where you used them in a Project or Experience bullet.`,
    );
  }
  if (missingNice.length > 0) {
    tailoringTips.push(
      `Boost differentiation by highlighting experience or mini-proofs with ${missingNice.slice(0, 2).join(', ')}.`,
    );
  }
  if ((signals?.bulletPoints || []).length === 0) {
    tailoringTips.push(
      `Add 2–3 quantified action bullets to your Projects or Experience tailored to "${title}".`,
    );
  } else {
    tailoringTips.push(
      `Mirror exact role terminology from this JD ("${title}") in your top 2-line Summary and strongest project bullet.`,
    );
  }

  return {
    jobTitle: title,
    companyName: clean(jobMeta?.employerName || jobMeta?.companyName),
    overallMatchScore,
    readinessLevel,
    experienceBand: candidateBand,
    careerTrack,
    experienceFit,
    resumeStyleFeedback,
    breakdown: {
      skillsMatch,
      experienceMatch,
      projectDomainMatch,
    },
    matchedSkills,
    missingSkills: {
      mustHave: missingMust,
      niceToHave: missingNice,
    },
    matchedDomains,
    whyYouFit: whyYouFit.slice(0, 3),
    tailoringTips: tailoringTips.slice(0, 4),
    analysisProvider: 'deterministic_fallback',
  };
}

function formatHistoryItem(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    mode: doc.mode,
    resumeId: doc.resumeId ? String(doc.resumeId) : null,
    resumeTitle: doc.resumeTitle || 'Career Profile',
    targetRoleTitle: doc.targetRoleTitle || '',
    jobTitle: doc.jobTitle || '',
    companyName: doc.companyName || '',
    jobDescriptionSnippet: doc.jobDescriptionSnippet || '',
    overallMatchScore: doc.overallMatchScore,
    readinessLevel: doc.readinessLevel,
    experienceBand: doc.experienceBand || '0-1',
    careerTrack: doc.careerTrack || 'fresher',
    experienceFit: doc.experienceFit || null,
    resumeStyleFeedback: doc.resumeStyleFeedback || null,
    breakdown: doc.breakdown,
    matchedSkills: doc.matchedSkills || [],
    missingSkills: {
      mustHave: doc.missingSkills?.mustHave || [],
      niceToHave: doc.missingSkills?.niceToHave || [],
    },
    whyYouFit: doc.whyYouFit || [],
    tailoringTips: doc.tailoringTips || [],
    analysisProvider: doc.analysisProvider || 'deterministic_fallback',
    createdAt: doc.createdAt,
  };
}

export async function getJobMatcherContext(user, requestedResumeId = 'active') {
  const owner = { ownerUserId: user._id, clerkUserId: user.clerkUserId };
  const [resolved, historyDocs] = await Promise.all([
    resolveCandidateResumeAndSignals(user, requestedResumeId),
    JobMatchHistory.find(owner).sort({ createdAt: -1 }).limit(12).lean(),
  ]);

  return {
    resumes: resolved.resumesList,
    selectedResumeId: resolved.resume ? String(resolved.resume._id) : 'profile',
    signals: resolved.signals,
    history: (historyDocs || []).map(formatHistoryItem),
  };
}

export async function analyzeJobDescriptionMatch(user, rawBody = {}) {
  const input = AnalyzeJobMatcherJdSchema.parse(rawBody || {});
  const resolved = await resolveCandidateResumeAndSignals(user, input.resumeId || 'active', {
    targetRoleTitle: input.targetRoleTitle,
  });

  const targetTitle = clean(input.jobTitle) || clean(input.targetRoleTitle) || resolved.signals.targetRoles[0] || 'Target Role';
  const baseline = computeDeterministicJobMatch({
    signals: resolved.signals,
    jobDescription: input.jobDescription,
    targetRoleTitle: targetTitle,
    jobMeta: { companyName: input.companyName },
  });

  let finalMatch = baseline;

  // Attempt Gemini structured enrichment with deterministic fallback
  try {
    const prompt = [
      `Target Role: ${targetTitle}`,
      input.companyName ? `Company: ${input.companyName}` : '',
      `Candidate Signals (${resolved.signals.source}):`,
      `- Experience Band: ${baseline.experienceBand} yrs (${baseline.careerTrack === 'switcher' ? 'Experienced / Job Switcher' : 'Fresher / First Job'})`,
      `- Skills: ${resolved.signals.skills.join(', ') || 'none listed'}`,
      `- Tools: ${resolved.signals.tools.join(', ') || 'none listed'}`,
      `- Estimated Experience: ${resolved.signals.yearsOfExperience} year(s)`,
      `- Project Domains: ${resolved.signals.projectDomains.join(', ') || 'none detected'}`,
      `- Target Roles: ${resolved.signals.targetRoles.join(', ') || 'not specified'}`,
      `- Top Bullets:\n${resolved.signals.bulletPoints.slice(0, 8).map((b) => `  • [${b.entryTitle}] ${b.text}`).join('\n') || '  • none'}`,
      `\nJOB DESCRIPTION:\n${input.jobDescription.slice(0, 12000)}`,
    ].filter(Boolean).join('\n');

    const aiRaw = await generateStructuredJson({
      systemInstruction:
        'You are a candid technical hiring advisor. Evaluate the candidate ONLY against the supplied candidate signals and job description. Do not invent skills or experience the candidate lacks. Classify requirements into mustHaveSkills and niceToHaveSkills, compute 0-100 sub-scores, provide 2-3 specific resume-grounded whyYouFit reasons, and provide 3-4 actionable tailoringTips. Return strict JSON matching the schema.',
      prompt,
      responseJsonSchema: AI_JOB_MATCH_SCHEMA,
      temperature: 0.15,
      maxOutputTokens: 3000,
    });

    const parsed = AiJobMatchEnrichmentSchema.safeParse(aiRaw);
    if (parsed.success) {
      const ai = parsed.data;
      const mergedMust = ai.mustHaveSkills?.length ? ai.mustHaveSkills : [
        ...baseline.matchedSkills,
        ...baseline.missingSkills.mustHave,
      ];
      const mergedNice = ai.niceToHaveSkills?.length ? ai.niceToHaveSkills : baseline.missingSkills.niceToHave;

      const matchedSkills = [];
      const missingMust = [];
      const missingNice = [];
      const seen = new Set();

      for (const skill of mergedMust) {
        const key = skill.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        if (candidateHasSkill(skill, resolved.signals)) matchedSkills.push(skill);
        else missingMust.push(skill);
      }
      for (const skill of mergedNice) {
        const key = skill.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        if (candidateHasSkill(skill, resolved.signals)) matchedSkills.push(skill);
        else missingNice.push(skill);
      }

      const breakdown = {
        skillsMatch: clamp(
          ai.breakdown?.skillsMatch !== undefined
            ? (baseline.breakdown.skillsMatch * 0.55 + ai.breakdown.skillsMatch * 0.45)
            : baseline.breakdown.skillsMatch,
        ),
        experienceMatch: clamp(
          ai.breakdown?.experienceMatch !== undefined
            ? (baseline.breakdown.experienceMatch * 0.55 + ai.breakdown.experienceMatch * 0.45)
            : baseline.breakdown.experienceMatch,
        ),
        projectDomainMatch: clamp(
          ai.breakdown?.projectDomainMatch !== undefined
            ? (baseline.breakdown.projectDomainMatch * 0.55 + ai.breakdown.projectDomainMatch * 0.45)
            : baseline.breakdown.projectDomainMatch,
        ),
      };

      const overallMatchScore = clamp(
        (breakdown.skillsMatch * 0.55)
        + (breakdown.experienceMatch * 0.20)
        + (breakdown.projectDomainMatch * 0.25),
      );

      finalMatch = {
        ...baseline,
        overallMatchScore,
        readinessLevel: determineReadinessLevel(overallMatchScore, missingMust.length),
        breakdown,
        matchedSkills,
        missingSkills: {
          mustHave: missingMust,
          niceToHave: missingNice,
        },
        whyYouFit: ai.whyYouFit?.length ? ai.whyYouFit.slice(0, 3) : baseline.whyYouFit,
        tailoringTips: ai.tailoringTips?.length ? ai.tailoringTips.slice(0, 4) : baseline.tailoringTips,
        analysisProvider: 'gemini',
      };
    }
  } catch (error) {
    console.warn('[JobMatcher] Falling back to deterministic JD match:', error?.message || error);
  }

  const historyDoc = await JobMatchHistory.create({
    ownerUserId: user._id,
    clerkUserId: user.clerkUserId,
    mode: 'jd_paste',
    resumeId: resolved.resume?._id || null,
    resumeTitle: resolved.signals.resumeTitle,
    targetRoleTitle: clean(input.targetRoleTitle) || targetTitle,
    jobTitle: finalMatch.jobTitle,
    companyName: finalMatch.companyName,
    jobDescriptionSnippet: clean(input.jobDescription).slice(0, 500),
    overallMatchScore: finalMatch.overallMatchScore,
    readinessLevel: finalMatch.readinessLevel,
    experienceBand: finalMatch.experienceBand,
    careerTrack: finalMatch.careerTrack,
    experienceFit: finalMatch.experienceFit,
    resumeStyleFeedback: finalMatch.resumeStyleFeedback,
    breakdown: finalMatch.breakdown,
    matchedSkills: finalMatch.matchedSkills,
    missingSkills: finalMatch.missingSkills,
    whyYouFit: finalMatch.whyYouFit,
    tailoringTips: finalMatch.tailoringTips,
    analysisProvider: finalMatch.analysisProvider,
  });

  return {
    selectedResumeId: resolved.resume ? String(resolved.resume._id) : 'profile',
    signals: resolved.signals,
    match: finalMatch,
    historyItem: formatHistoryItem(historyDoc),
  };
}

export async function matchVerifiedOpportunities(user, { resumeId = 'active', search = '', workMode = '' } = {}) {
  const [resolved, verifiedResult] = await Promise.all([
    resolveCandidateResumeAndSignals(user, resumeId),
    listVerifiedJobs({ search, workMode }),
  ]);

  const rawJobs = Array.isArray(verifiedResult?.items) ? verifiedResult.items : [];
  const items = rawJobs.map((job) => {
    const match = computeDeterministicJobMatch({
      signals: resolved.signals,
      jobDescription: job.description || '',
      targetRoleTitle: job.title || '',
      jobMeta: {
        title: job.title,
        employerName: job.employerName,
        requiredSkills: job.requiredSkills,
      },
    });

    return {
      ...job,
      matchAnalysis: match,
    };
  });

  items.sort((a, b) => (b.matchAnalysis?.overallMatchScore ?? 0) - (a.matchAnalysis?.overallMatchScore ?? 0));

  return {
    selectedResumeId: resolved.resume ? String(resolved.resume._id) : 'profile',
    resumes: resolved.resumesList,
    signals: resolved.signals,
    items,
    totalCount: items.length,
  };
}
