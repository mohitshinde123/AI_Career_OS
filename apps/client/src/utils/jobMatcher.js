/**
 * Pure Verified Jobs Skill Extraction, Department Classification, and Ranking Engine.
 * DOM-free ES module compatible with `node --test`.
 */

const SKILL_DICTIONARY = [
  { label: 'TypeScript', patterns: [/\btypescript\b/i, /(?<![.])\bts\b(?=\s*[,/&)]|\s+react|\s+node)/i] },
  { label: 'JavaScript', patterns: [/\bjavascript\b/i, /\bes6\+?\b/i, /(?<![.])\bjs\b(?=\s*[,/&)]|\s+react|\s+node)/i] },
  { label: 'React', patterns: [/\breact(?:\.js|js)?\b/i] },
  { label: 'Next.js', patterns: [/\bnext(?:\.js|js)\b/i] },
  { label: 'Node.js', patterns: [/\bnode(?:\.js|js)?\b/i] },
  { label: 'Express', patterns: [/\bexpress(?:\.js|js)?\b/i] },
  { label: 'PostgreSQL', patterns: [/\bpostgres(?:ql)?\b/i] },
  { label: 'MongoDB', patterns: [/\bmongodb\b/i, /\bmongoose\b/i] },
  { label: 'SQL', patterns: [/\bsql\b/i, /\bmysql\b/i, /\bsqlite\b/i] },
  { label: 'Redis', patterns: [/\bredis\b/i] },
  { label: 'GraphQL', patterns: [/\bgraphql\b/i] },
  { label: 'REST APIs', patterns: [/\brest(?:ful)?\s*apis?\b/i, /\bapi\s+design\b/i] },
  { label: 'Python', patterns: [/\bpython\b/i, /\bfastapi\b/i, /\bdjango\b/i, /\bflask\b/i] },
  { label: 'Go', patterns: [/\bgolang\b/i, /\bgo\s+(?:services|backend|microservices|developer|engineer)\b/i] },
  { label: 'Java', patterns: [/\bjava\b(?!script)/i, /\bspring\s*boot\b/i] },
  { label: 'Rust', patterns: [/\brust\b/i] },
  { label: 'Docker', patterns: [/\bdocker\b/i, /\bcontainers?\b/i] },
  { label: 'Kubernetes', patterns: [/\bkubernetes\b/i, /\bk8s\b/i] },
  { label: 'AWS', patterns: [/\baws\b/i, /\bamazon\s+web\s+services\b/i, /\bec2\b/i, /\blambda\b/i] },
  { label: 'GCP', patterns: [/\bgcp\b/i, /\bgoogle\s+cloud\b/i] },
  { label: 'Azure', patterns: [/\bazure\b/i] },
  { label: 'Terraform', patterns: [/\bterraform\b/i, /\biac\b/i] },
  { label: 'CI/CD', patterns: [/\bci\/?cd\b/i, /\bgithub\s+actions\b/i] },
  { label: 'Tailwind CSS', patterns: [/\btailwind(?:\s*css)?\b/i] },
  { label: 'HTML/CSS', patterns: [/\bhtml5?\b/i, /\bcss3?\b/i] },
  { label: 'System Design', patterns: [/\bsystem\s+design\b/i, /\bdistributed\s+systems?\b/i, /\bmicroservices?\b/i] },
  { label: 'Testing', patterns: [/\bjest\b/i, /\bplaywright\b/i, /\bcypress\b/i, /\bunit\s+test(?:ing|s)?\b/i, /\bautomated\s+test(?:ing|s)?\b/i] },
  { label: 'Git', patterns: [/\bgit\b(?!hub)/i, /\bgithub\b/i] },
  { label: 'Kafka', patterns: [/\bkafka\b/i, /\bevent-driven\b/i] },
  { label: 'Machine Learning', patterns: [/\bmachine\s+learning\b/i, /\bml\s+models?\b/i, /\bscikit-learn\b/i] },
  { label: 'PyTorch', patterns: [/\bpytorch\b/i, /\btensorflow\b/i] },
  { label: 'LLMs & RAG', patterns: [/\bllms?\b/i, /\brag\b/i, /\bgenerative\s+ai\b/i, /\bembeddings?\b/i] },
  { label: 'Data Pipelines', patterns: [/\bspark\b/i, /\bairflow\b/i, /\bdbt\b/i, /\betl\b/i, /\bpandas\b/i] },
  { label: 'Data Visualization', patterns: [/\btableau\b/i, /\bpower\s*bi\b/i, /\blooker\b/i] },
  { label: 'Figma', patterns: [/\bfigma\b/i, /\bdesign\s+systems?\b/i] },
  { label: 'UX Research', patterns: [/\bux\s+research\b/i, /\busability\s+testing\b/i, /\bwirefram(?:e|ing)\b/i] },
  { label: 'Product Strategy', patterns: [/\bproduct\s+strategy\b/i, /\bprd\b/i, /\broadmap\s+prioritization\b/i] },
  { label: 'AppSec & OWASP', patterns: [/\bowasp\b/i, /\bappsec\b/i, /\bsiem\b/i, /\bthreat\s+model(?:ing)?\b/i, /\bcybersecurity\b/i] },
  { label: 'Linux', patterns: [/\blinux\b/i, /\bbash\b/i] },
];

const NON_SKILL_DEPARTMENT_LABELS = new Set([
  'engineering',
  'sales',
  'support',
  'customer support',
  'customer success',
  'marketing',
  'operations',
  'general',
  'finance',
  'hr',
  'people',
  'legal',
  'full-time',
  'full time',
  'part-time',
  'remote',
  'hybrid',
  'onsite',
  'on-site',
  'product',
  'design',
  'data',
]);

const SKILL_ALIASES = new Map([
  ['ts', 'typescript'],
  ['typescript', 'typescript'],
  ['js', 'javascript'],
  ['javascript', 'javascript'],
  ['reactjs', 'react'],
  ['react.js', 'react'],
  ['react', 'react'],
  ['nextjs', 'next.js'],
  ['next.js', 'next.js'],
  ['nodejs', 'node.js'],
  ['node.js', 'node.js'],
  ['node', 'node.js'],
  ['expressjs', 'express'],
  ['express.js', 'express'],
  ['express', 'express'],
  ['postgres', 'postgresql'],
  ['postgresql', 'postgresql'],
  ['mongo', 'mongodb'],
  ['mongodb', 'mongodb'],
  ['rest', 'rest apis'],
  ['rest api', 'rest apis'],
  ['rest apis', 'rest apis'],
  ['restful apis', 'rest apis'],
  ['tailwind', 'tailwind css'],
  ['tailwind css', 'tailwind css'],
  ['k8s', 'kubernetes'],
  ['kubernetes', 'kubernetes'],
  ['cicd', 'ci/cd'],
  ['ci/cd', 'ci/cd'],
  ['html', 'html/css'],
  ['css', 'html/css'],
  ['html/css', 'html/css'],
  ['ml', 'machine learning'],
  ['machine learning', 'machine learning'],
  ['rag', 'llms & rag'],
  ['llm', 'llms & rag'],
  ['llms & rag', 'llms & rag'],
  ['owasp', 'appsec & owasp'],
  ['appsec', 'appsec & owasp'],
]);

export function canonicalizeSkillName(raw) {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  if (!cleaned) return '';
  return SKILL_ALIASES.get(cleaned) || cleaned;
}

/**
 * Extracts concrete technical/domain skills from a job's title, description, and optional requiredSkills.
 * Strips bare department tags like "Engineering" or "Sales" so skill matching is genuine.
 */
export function extractJobSkills(title = '', description = '', explicitRequiredSkills = []) {
  const seenCanonical = new Set();
  const skills = [];

  function pushSkill(label) {
    const trimmed = String(label || '').trim();
    if (!trimmed) return;
    const lower = trimmed.toLowerCase();
    if (NON_SKILL_DEPARTMENT_LABELS.has(lower)) return;
    const canonical = canonicalizeSkillName(trimmed);
    if (!canonical || NON_SKILL_DEPARTMENT_LABELS.has(canonical)) return;
    if (seenCanonical.has(canonical)) return;
    seenCanonical.add(canonical);
    skills.push(trimmed);
  }

  // 1. Scan explicit requiredSkills first (filtering department-only junk)
  if (Array.isArray(explicitRequiredSkills)) {
    for (const rawSkill of explicitRequiredSkills) {
      const text = String(rawSkill || '').trim();
      if (!text) continue;
      // Check if an explicit skill maps cleanly to a dictionary entry
      const matchedDict = SKILL_DICTIONARY.find((entry) =>
        entry.patterns.some((regex) => regex.test(text)),
      );
      if (matchedDict) {
        pushSkill(matchedDict.label);
      } else {
        pushSkill(text);
      }
    }
  }

  // 2. Extract technical skills from title + description
  const haystack = `${title || ''}\n${description || ''}`;
  for (const entry of SKILL_DICTIONARY) {
    if (entry.patterns.some((regex) => regex.test(haystack))) {
      pushSkill(entry.label);
    }
  }

  return skills;
}

/**
 * Infers canonical department for filtering and target-department tiebreaking.
 */
export function inferJobDepartment(title = '', description = '', explicitDepartment = '') {
  const explicit = String(explicitDepartment || '').trim().toLowerCase();
  const titleText = String(title || '').trim();
  const combined = `${titleText} ${description || ''}`;

  if (/\b(account\s+executive|sales|bdr|sdr|business\s+development|revenue\s+ops|partnerships)\b/i.test(titleText) || explicit === 'sales') {
    return 'Sales';
  }
  if (/\b(customer\s+support|support\s+specialist|customer\s+success|technical\s+support|helpdesk)\b/i.test(titleText) || explicit === 'support') {
    return 'Support';
  }
  if (/\b(ui\/?ux|product\s+designer|ux\s+designer|visual\s+designer|brand\s+designer|design\s+lead)\b/i.test(titleText) || explicit === 'design') {
    return 'Design';
  }
  if (/\b(product\s+manager|group\s+pm|technical\s+pm|product\s+lead|product\s+owner)\b/i.test(titleText) || explicit === 'product') {
    return 'Product';
  }
  if (/\b(data\s+scientist|data\s+analyst|machine\s+learning|ai\s+engineer|ml\s+engineer|analytics\s+engineer|data\s+engineer)\b/i.test(titleText) || explicit === 'data') {
    return 'Data';
  }
  if (/\b(security\s+engineer|cybersecurity|soc\s+analyst|appsec|infosec)\b/i.test(titleText) || explicit === 'security') {
    return 'Security';
  }
  if (/\b(engineer|developer|full-?stack|front-?end|back-?end|devops|sre|cloud|software|platform|mobile|ios|android|web\s+dev)\b/i.test(titleText) || explicit === 'engineering') {
    return 'Engineering';
  }
  if (/\b(react|node\.js|typescript|kubernetes|terraform|postgresql|microservices)\b/i.test(combined)) {
    return 'Engineering';
  }
  return 'Operations';
}

export function inferTargetDepartmentFromRole(roleTitle = '', industryName = '') {
  const text = `${roleTitle || ''} ${industryName || ''}`.trim();
  if (!text) return 'Engineering';
  if (/\b(design|ui\/?ux|figma)\b/i.test(text)) return 'Design';
  if (/\b(product\s+manager|product\s+management)\b/i.test(text)) return 'Product';
  if (/\b(data|machine\s+learning|ai\s*\/\s*ml|analytics)\b/i.test(text)) return 'Data';
  if (/\b(cybersecurity|security)\b/i.test(text)) return 'Security';
  return 'Engineering';
}

export function inferJobRegion(location = '', workMode = '') {
  const loc = String(location || '').trim();
  if (/\b(india|bengaluru|bangalore|mumbai|hyderabad|pune|delhi|noida|gurgaon|chennai|singapore|australia|sydney|melbourne|tokyo|apac)\b/i.test(loc)) {
    return 'APAC';
  }
  if (/\b(uk|london|europe|eu|berlin|germany|france|paris|amsterdam|dublin|spain|emea)\b/i.test(loc)) {
    return 'Europe';
  }
  if (/\b(us|usa|united\s+states|san\s+francisco|new\s+york|seattle|austin|boston|chicago|california|ny|sf|nyc|canada|toronto|north\s+america)\b/i.test(loc)) {
    return 'US';
  }
  if (workMode === 'remote' || /\b(remote|global|worldwide|anywhere)\b/i.test(loc)) {
    return 'Global';
  }
  return 'Global';
}

export function inferAtsSource(applicationUrl = '', explicitSource = '') {
  if (explicitSource && String(explicitSource).trim()) {
    return String(explicitSource).trim();
  }
  const url = String(applicationUrl || '').toLowerCase();
  if (url.includes('greenhouse.io')) return 'Greenhouse';
  if (url.includes('lever.co')) return 'Lever';
  if (url.includes('ashbyhq.com')) return 'Ashby';
  if (url.includes('workday')) return 'Workday';
  if (url.includes('smartrecruiters')) return 'SmartRecruiters';
  return 'TalentBridge ATS';
}

export function getCompanyMonogram(companyName = '') {
  const words = String(companyName || '')
    .trim()
    .split(/[\s\-_&/.]+/)
    .filter(Boolean);
  if (words.length === 0) return 'TB';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function toTimestamp(dateValue) {
  if (!dateValue) return 0;
  const ms = new Date(dateValue).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * Scores every job against userVerifiedSkills using extracted technical skills
 * and sorts by Highest Match % -> Target Department Match -> Most Recently Posted.
 */
export function scoreAndSortJobs(
  jobs = [],
  userVerifiedSkills = [],
  targetDepartment = 'Engineering',
  sortBy = 'best_match',
) {
  if (!Array.isArray(jobs)) return [];

  const userSkillSet = new Set(
    (Array.isArray(userVerifiedSkills) ? userVerifiedSkills : [])
      .map((skill) => canonicalizeSkillName(typeof skill === 'string' ? skill : (skill?.skillName || skill?.name || '')))
      .filter(Boolean),
  );

  const normalizedTargetDept = String(targetDepartment || 'Engineering').trim().toLowerCase();

  const scored = jobs.map((job) => {
    const extractedSkills = extractJobSkills(job?.title, job?.description, job?.requiredSkills);
    const matchedSkills = [];
    const missingSkills = [];

    for (const skill of extractedSkills) {
      const canonical = canonicalizeSkillName(skill);
      if (userSkillSet.has(canonical)) {
        matchedSkills.push(skill);
      } else {
        missingSkills.push(skill);
      }
    }

    const matchPercent = extractedSkills.length > 0
      ? Math.round((matchedSkills.length / extractedSkills.length) * 100)
      : 0;

    const department = inferJobDepartment(job?.title, job?.description, job?.department);
    const isTargetDepartment = department.toLowerCase() === normalizedTargetDept;
    const region = inferJobRegion(job?.location, job?.workMode);
    const sourceLabel = inferAtsSource(job?.applicationUrl, job?.atsSource);
    const companyName = job?.employerName || job?.companyName || 'Verified Employer';
    const monogram = getCompanyMonogram(companyName);
    const postedAt = job?.publishedAt || job?.postedAt || job?.createdAt || null;
    const postedTimestamp = toTimestamp(postedAt);

    return {
      ...job,
      employerName: companyName,
      extractedSkills,
      matchedSkills,
      missingSkills,
      matchPercent,
      department,
      isTargetDepartment,
      region,
      sourceLabel,
      monogram,
      postedAt,
      postedTimestamp,
    };
  });

  scored.sort((a, b) => {
    if (sortBy === 'most_recent') {
      if (b.postedTimestamp !== a.postedTimestamp) return b.postedTimestamp - a.postedTimestamp;
      if (b.matchPercent !== a.matchPercent) return b.matchPercent - a.matchPercent;
      return String(a.title || '').localeCompare(String(b.title || ''));
    }

    if (sortBy === 'lowest_min_readiness') {
      const minA = Number(a.minReadinessScore ?? 100);
      const minB = Number(b.minReadinessScore ?? 100);
      if (minA !== minB) return minA - minB;
      if (b.matchPercent !== a.matchPercent) return b.matchPercent - a.matchPercent;
      return b.postedTimestamp - a.postedTimestamp;
    }

    // Default: Highest Match % -> Target Department Match -> Most Recently Posted
    if (b.matchPercent !== a.matchPercent) return b.matchPercent - a.matchPercent;
    if (a.isTargetDepartment !== b.isTargetDepartment) return a.isTargetDepartment ? -1 : 1;
    if (b.matchedSkills.length !== a.matchedSkills.length) return b.matchedSkills.length - a.matchedSkills.length;
    if (b.postedTimestamp !== a.postedTimestamp) return b.postedTimestamp - a.postedTimestamp;
    return String(a.title || '').localeCompare(String(b.title || ''));
  });

  return scored;
}
