import mongoose from 'mongoose';
import { z } from 'zod';
import { Resume } from '../../models/Resume.js';
import { CareerProfile } from '../../models/CareerProfile.js';
import { CareerGoal } from '../../models/CareerGoal.js';
import { Role } from '../../models/Role.js';
import { validateResumeContent } from './resume-validation.service.js';
import { generateStructuredJson } from './resume-gemini.service.js';
import { ResumeAIError } from './resume-ai.errors.js';
import { extractResumeSignals } from './resume-signal-extractor.js';
import { keywordMatchesText, resumeTextForMatching } from './resume-content-facts.js';

const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

const STRONG_ACTION_VERBS = [
  'architected', 'automated', 'built', 'created', 'decreased', 'delivered',
  'designed', 'developed', 'drove', 'engineered', 'established', 'executed',
  'expanded', 'implemented', 'improved', 'increased', 'launched', 'led',
  'migrated', 'optimized', 'orchestrated', 'reduced', 'refactored', 'resolved',
  'scaled', 'shipped', 'spearheaded', 'streamlined',
];

const WEAK_OPENER_PATTERNS = [
  { regex: /^(?:worked on|helped with|assisted with|assisted in)\s+/i, replacement: 'Engineered ' },
  { regex: /^(?:responsible for|tasked with|handled)\s+/i, replacement: 'Delivered ' },
  { regex: /^(?:made|did|created some|built some)\s+/i, replacement: 'Built ' },
  { regex: /^(?:participated in|involved in)\s+/i, replacement: 'Contributed to ' },
];

const ROLE_KEYWORD_BANK = [
  {
    rolePattern: /\b(full[- ]?stack|software|web|mern)\b/i,
    criticalSkills: ['TypeScript', 'JavaScript', 'React', 'Node.js', 'REST APIs', 'SQL'],
    toolsAndTech: ['PostgreSQL', 'MongoDB', 'Docker', 'Git', 'CI/CD', 'Tailwind CSS'],
    roleKeywords: ['System Design', 'Automated Testing', 'Authentication', 'API Security', 'Responsive UI'],
  },
  {
    rolePattern: /\b(front[- ]?end|ui|react)\b/i,
    criticalSkills: ['TypeScript', 'JavaScript', 'React', 'HTML/CSS', 'Accessibility', 'State Management'],
    toolsAndTech: ['Next.js', 'Tailwind CSS', 'Vite', 'Playwright', 'Jest', 'Figma'],
    roleKeywords: ['Core Web Vitals', 'Component Architecture', 'Responsive Design', 'Cross-browser QA'],
  },
  {
    rolePattern: /\b(back[- ]?end|api|platform|distributed)\b/i,
    criticalSkills: ['Node.js', 'Python', 'SQL', 'PostgreSQL', 'REST APIs', 'System Design'],
    toolsAndTech: ['Redis', 'Docker', 'Kubernetes', 'AWS', 'Kafka', 'CI/CD'],
    roleKeywords: ['Database Indexing', 'Caching', 'Observability', 'Rate Limiting', 'Microservices'],
  },
  {
    rolePattern: /\b(data|analytics|ml|ai|machine learning)\b/i,
    criticalSkills: ['Python', 'SQL', 'Data Pipelines', 'Machine Learning', 'Statistics'],
    toolsAndTech: ['Pandas', 'PostgreSQL', 'PyTorch', 'Airflow', 'Tableau', 'Docker'],
    roleKeywords: ['Feature Engineering', 'Model Evaluation', 'ETL Workflows', 'A/B Testing'],
  },
  {
    rolePattern: /\b(devops|cloud|sre|infra)\b/i,
    criticalSkills: ['Linux', 'Docker', 'Kubernetes', 'CI/CD', 'Terraform', 'AWS'],
    toolsAndTech: ['GitHub Actions', 'Prometheus', 'Grafana', 'Nginx', 'Bash'],
    roleKeywords: ['Infrastructure as Code', 'Zero-Downtime Deployment', 'Incident Response', 'Monitoring'],
  },
];

const DEFAULT_KEYWORD_BANK = ROLE_KEYWORD_BANK[0];

const METRIC_REGEX = /\b\d+(?:[.,]\d+)?\s*(?:%|x|k|m|ms|s|hrs?|hours?|days?|weeks?|months?|users?|requests?|req\/s)?\b/i;

export const DeepAnalysisRequestSchema = z.object({
  targetRoleTitle: z.string().trim().max(160).optional().default(''),
  jobDescription: z.string().trim().max(25000).optional().default(''),
  draftContent: z.record(z.string(), z.unknown()).optional(),
  templateId: z.string().trim().max(60).optional(),
  layout: z.record(z.string(), z.unknown()).optional(),
}).strict();

const AiAnalysisEnrichmentSchema = z.object({
  subScores: z.object({
    atsCompatibility: z.number().min(0).max(100).optional(),
    impactAndMetrics: z.number().min(0).max(100).optional(),
    keywordRelevance: z.number().min(0).max(100).optional(),
    clarityAndStructure: z.number().min(0).max(100).optional(),
  }).optional(),
  bulletRewrites: z.array(z.object({
    before: z.string().trim().min(1).max(500),
    after: z.string().trim().min(1).max(500),
    explanation: z.string().trim().min(1).max(300),
  })).max(5).optional(),
  missingKeywords: z.object({
    criticalSkills: z.array(z.string().trim().min(1).max(80)).max(12).optional(),
    toolsAndTech: z.array(z.string().trim().min(1).max(80)).max(12).optional(),
    roleKeywords: z.array(z.string().trim().min(1).max(80)).max(12).optional(),
  }).optional(),
  atsRedFlags: z.array(z.object({
    code: z.string().trim().max(80).optional(),
    severity: z.enum(['high', 'medium', 'low']).optional(),
    title: z.string().trim().min(1).max(120),
    message: z.string().trim().min(1).max(300),
    section: z.string().trim().max(60).optional(),
  })).max(8).optional(),
  priorityActionPlan: z.array(z.object({
    title: z.string().trim().min(1).max(140),
    impactPoints: z.number().int().min(1).max(25).optional(),
    section: z.string().trim().max(60).optional(),
    actionTip: z.string().trim().min(1).max(300),
  })).max(5).optional(),
}).passthrough();

const AI_RESUME_ANALYSIS_JSON_SCHEMA = {
  type: 'object',
  properties: {
    subScores: {
      type: 'object',
      properties: {
        atsCompatibility: { type: 'integer', minimum: 0, maximum: 100 },
        impactAndMetrics: { type: 'integer', minimum: 0, maximum: 100 },
        keywordRelevance: { type: 'integer', minimum: 0, maximum: 100 },
        clarityAndStructure: { type: 'integer', minimum: 0, maximum: 100 },
      },
      required: ['atsCompatibility', 'impactAndMetrics', 'keywordRelevance', 'clarityAndStructure'],
    },
    bulletRewrites: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          before: { type: 'string' },
          after: { type: 'string' },
          explanation: { type: 'string' },
        },
        required: ['before', 'after', 'explanation'],
      },
    },
    missingKeywords: {
      type: 'object',
      properties: {
        criticalSkills: { type: 'array', items: { type: 'string' } },
        toolsAndTech: { type: 'array', items: { type: 'string' } },
        roleKeywords: { type: 'array', items: { type: 'string' } },
      },
      required: ['criticalSkills', 'toolsAndTech', 'roleKeywords'],
    },
    atsRedFlags: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          severity: { type: 'string', enum: ['high', 'medium', 'low'] },
          title: { type: 'string' },
          message: { type: 'string' },
          section: { type: 'string' },
        },
        required: ['severity', 'title', 'message', 'section'],
      },
    },
    priorityActionPlan: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          impactPoints: { type: 'integer', minimum: 1, maximum: 20 },
          section: { type: 'string' },
          actionTip: { type: 'string' },
        },
        required: ['title', 'impactPoints', 'section', 'actionTip'],
      },
    },
  },
  required: ['subScores', 'bulletRewrites', 'missingKeywords', 'atsRedFlags', 'priorityActionPlan'],
};

function clampScore(value) {
  return Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
}

function pickKeywordBank(roleTitle = '') {
  const matched = ROLE_KEYWORD_BANK.find((entry) => entry.rolePattern.test(roleTitle));
  return matched || DEFAULT_KEYWORD_BANK;
}

function rewriteBulletDeterministically(bulletObj) {
  const original = clean(bulletObj?.text);
  let improved = original;
  const reasons = [];

  let replacedWeakOpener = false;
  for (const rule of WEAK_OPENER_PATTERNS) {
    if (rule.regex.test(improved)) {
      improved = improved.replace(rule.regex, rule.replacement);
      replacedWeakOpener = true;
      break;
    }
  }

  const firstWord = improved.split(/\s+/)[0]?.toLowerCase() || '';
  if (!replacedWeakOpener && !STRONG_ACTION_VERBS.includes(firstWord)) {
    const lowerFirst = improved.charAt(0).toLowerCase() + improved.slice(1);
    improved = `Engineered and delivered ${lowerFirst}`;
    reasons.push('starts with a strong ownership verb');
  } else if (replacedWeakOpener) {
    reasons.push('replaces passive opener with strong action verb');
  }

  improved = improved.replace(/\.+$/, '');
  const hasMetric = METRIC_REGEX.test(original);
  if (!hasMetric) {
    improved = `${improved}, reducing latency/manual effort by [X%] across [target scope].`;
    reasons.push('adds a measurable impact slot ([X%])');
  } else {
    improved = `${improved}.`;
    reasons.push('tightens outcome framing around existing metrics');
  }

  if (original.split(/\s+/).length < 8) {
    reasons.push('expands thin context into STAR-ready scope');
  }

  return {
    section: bulletObj.section,
    entryId: bulletObj.entryId,
    bulletIndex: bulletObj.bulletIndex,
    entryTitle: bulletObj.entryTitle,
    before: original,
    after: improved,
    explanation: reasons.length
      ? `Stronger because it ${reasons.join(' and ')}.`
      : 'Tightens phrasing and highlights measurable engineering impact.',
  };
}

function scoreBulletWeakness(bulletText = '') {
  const text = clean(bulletText);
  if (!text) return 0;
  let weakness = 0;
  const firstWord = text.split(/\s+/)[0]?.toLowerCase() || '';
  if (WEAK_OPENER_PATTERNS.some((r) => r.regex.test(text))) weakness += 4;
  if (!STRONG_ACTION_VERBS.includes(firstWord)) weakness += 2;
  if (!METRIC_REGEX.test(text)) weakness += 3;
  if (text.split(/\s+/).length < 8) weakness += 2;
  if (text.split(/\s+/).length > 36) weakness += 1;
  return weakness;
}

export function computeDeterministicResumeAnalysis({
  signals,
  resumeContent = {},
  layout = { pageSize: 'A4' },
  templateId = 'classic-ats',
  targetRoleTitle = '',
  validationReport = null,
  jobDescription = '',
}) {
  const resolvedSignals = signals || extractResumeSignals({ draftContent: resumeContent });
  const content = resumeContent && typeof resumeContent === 'object' ? resumeContent : {};
  const report = validationReport || validateResumeContent(content);
  const effectiveRoleTitle = clean(targetRoleTitle) || resolvedSignals.targetRoles[0] || 'Full-Stack Software Engineer';

  // 1. ATS Compatibility (0-100)
  let atsScore = 100;
  const info = content.personalInfo || {};
  if (!clean(info.fullName)) atsScore -= 18;
  if (!clean(info.email)) atsScore -= 16;
  if (!clean(info.phone) && !clean(info.location)) atsScore -= 6;
  if (!clean(info.githubUrl) && !clean(info.linkedinUrl) && !resolvedSignals.links.githubUrl) atsScore -= 6;
  if ((report.errors || []).length) atsScore -= Math.min(30, report.errors.length * 10);
  if ((report.warnings || []).length) atsScore -= Math.min(20, report.warnings.length * 4);
  if (layout?.pageSize && layout.pageSize !== 'A4') atsScore -= 6;
  if (templateId && !['classic-ats', 'modern-engineering', 'executive-minimal', 'compact-tech', 'graduate-fresher', 'accent-sidebar-top'].includes(templateId)) {
    atsScore -= 10;
  }
  if ((report.estimatedPages || 1) > 2) atsScore -= 10;
  const atsCompatibility = clampScore(atsScore);

  // 2. Impact & Metrics (0-100)
  const bullets = resolvedSignals.bulletPoints || [];
  let impactAndMetrics = 35;
  let quantifiedCount = 0;
  let actionVerbCount = 0;

  if (bullets.length > 0) {
    for (const bullet of bullets) {
      if (METRIC_REGEX.test(bullet.text)) quantifiedCount += 1;
      const firstWord = bullet.text.split(/\s+/)[0]?.toLowerCase() || '';
      if (STRONG_ACTION_VERBS.includes(firstWord)) actionVerbCount += 1;
    }
    const metricRatio = quantifiedCount / bullets.length;
    const verbRatio = actionVerbCount / bullets.length;
    const volumeBonus = Math.min(20, bullets.length * 3);
    impactAndMetrics = clampScore(25 + (metricRatio * 40) + (verbRatio * 20) + volumeBonus);
  } else if ((content.projects || []).some((p) => clean(p.description))) {
    impactAndMetrics = 42;
  }

  // 3. Keyword Relevance (0-100)
  const resumeText = `${resumeTextForMatching(content)}\n${resolvedSignals.skills.join(' ')}`;
  const bank = pickKeywordBank(effectiveRoleTitle);

  // If a JD is pasted, extract extra tech keywords from it too
  const extraBank = { criticalSkills: [], toolsAndTech: [], roleKeywords: [] };
  if (clean(jobDescription)) {
    const jdSignals = extractResumeSignals({ summary: jobDescription });
    for (const tool of jdSignals.tools) {
      if (!bank.criticalSkills.includes(tool) && !bank.toolsAndTech.includes(tool)) {
        extraBank.toolsAndTech.push(tool);
      }
    }
  }

  const candidateCritical = [...new Set([...bank.criticalSkills, ...extraBank.criticalSkills])];
  const candidateTools = [...new Set([...bank.toolsAndTech, ...extraBank.toolsAndTech])];
  const candidateRoleKws = [...new Set([...bank.roleKeywords, ...extraBank.roleKeywords])];

  const matchedKeywords = [];
  const missingCritical = [];
  const missingTools = [];
  const missingRoleKws = [];

  for (const kw of candidateCritical) {
    if (keywordMatchesText(kw, resumeText)) matchedKeywords.push(kw);
    else missingCritical.push(kw);
  }
  for (const kw of candidateTools) {
    if (keywordMatchesText(kw, resumeText)) matchedKeywords.push(kw);
    else missingTools.push(kw);
  }
  for (const kw of candidateRoleKws) {
    if (keywordMatchesText(kw, resumeText)) matchedKeywords.push(kw);
    else missingRoleKws.push(kw);
  }

  const totalChecked = candidateCritical.length + candidateTools.length + candidateRoleKws.length;
  const keywordCoverage = totalChecked > 0 ? (matchedKeywords.length / totalChecked) : 0;
  const skillDepthBonus = Math.min(20, resolvedSignals.skills.length * 2);
  const keywordRelevance = clampScore(20 + (keywordCoverage * 65) + skillDepthBonus);

  // 4. Clarity & Structure (0-100)
  let clarity = 20;
  const summaryLen = clean(content.summary).length;
  if (summaryLen >= 100 && summaryLen <= 550) clarity += 22;
  else if (summaryLen > 0) clarity += 12;

  if ((content.experience || []).length > 0) clarity += 18;
  if ((content.projects || []).length > 0) clarity += 15;
  if ((content.education || []).length > 0) clarity += 10;
  if ((content.skills || []).length >= 6) clarity += 10;
  else if ((content.skills || []).length > 0) clarity += 5;

  const avgWords = bullets.length
    ? bullets.reduce((sum, b) => sum + b.text.split(/\s+/).length, 0) / bullets.length
    : 0;
  if (avgWords >= 8 && avgWords <= 28) clarity += 10;
  const clarityAndStructure = clampScore(clarity);

  const overallScore = clampScore(
    (atsCompatibility * 0.25)
    + (impactAndMetrics * 0.25)
    + (keywordRelevance * 0.30)
    + (clarityAndStructure * 0.20),
  );

  // Section-by-section audit
  const expEntries = content.experience || [];
  const projEntries = content.projects || [];
  const skillEntries = content.skills || [];
  const eduEntries = content.education || [];

  const sectionAudit = [
    {
      section: 'Summary',
      status: summaryLen >= 100 ? 'strong' : summaryLen > 0 ? 'needs_work' : 'missing',
      summary: summaryLen > 0 ? `${summaryLen} characters` : 'No summary added',
      feedback: summaryLen === 0
        ? `Add a concise 2-3 sentence summary tailored to ${effectiveRoleTitle} highlighting core stack and outcomes.`
        : summaryLen < 100
          ? 'Summary is too brief. Include your target role, primary technologies, and 1 measurable achievement.'
          : summaryLen > 550
            ? 'Summary is slightly long. Tighten to 2-3 crisp lines for faster 6-second recruiter scans.'
            : 'Clear, well-scoped professional summary.',
    },
    {
      section: 'Experience',
      status: expEntries.length > 0 && bullets.filter((b) => b.section === 'experience').length >= 2 && quantifiedCount > 0
        ? 'strong'
        : expEntries.length > 0
          ? 'needs_work'
          : 'missing',
      summary: expEntries.length ? `${expEntries.length} role(s)` : 'No work experience entries',
      feedback: expEntries.length === 0
        ? 'No formal work experience listed. Ensure internships, freelance builds, or high-impact projects fill this proof gap.'
        : quantifiedCount === 0
          ? 'Experience entries lack quantifiable metrics (% faster, latency saved, users served). Add numbers to bullets.'
          : 'Good experience structure. Keep bullets focused on action + measurable result.',
    },
    {
      section: 'Projects',
      status: projEntries.length >= 2 && projEntries.some((p) => (p.technologies || []).length >= 2)
        ? 'strong'
        : projEntries.length > 0
          ? 'needs_work'
          : 'missing',
      summary: projEntries.length ? `${projEntries.length} project(s)` : 'No projects listed',
      feedback: projEntries.length === 0
        ? 'Add 2-3 technical projects with tech stack tags, GitHub/live URLs, and 2 impact bullets each.'
        : projEntries.some((p) => !(p.technologies || []).length || !(p.bullets || []).length)
          ? 'Some projects are missing technology tags or bullet points explaining technical decisions and outcomes.'
          : 'Projects include stack details and concrete execution bullets.',
    },
    {
      section: 'Skills',
      status: skillEntries.length >= 8 ? 'strong' : skillEntries.length > 0 ? 'needs_work' : 'missing',
      summary: skillEntries.length ? `${skillEntries.length} skill(s)` : 'No skills listed',
      feedback: skillEntries.length === 0
        ? `Add core ${effectiveRoleTitle} skills (languages, frameworks, databases, tools) for ATS keyword parsing.`
        : skillEntries.length < 8
          ? `Add missing role-critical tools (${missingCritical.slice(0, 3).join(', ') || 'databases & testing'}) you actually know.`
          : 'Strong skill inventory for ATS indexing.',
    },
    {
      section: 'Education',
      status: eduEntries.length > 0 && eduEntries.some((e) => clean(e.institution) && clean(e.qualification))
        ? 'strong'
        : eduEntries.length > 0
          ? 'needs_work'
          : 'missing',
      summary: eduEntries.length ? `${eduEntries.length} entry(s)` : 'No education listed',
      feedback: eduEntries.length === 0
        ? 'Add your degree/diploma, institution, and graduation year (or expected date).'
        : eduEntries.some((e) => !clean(e.institution) || !clean(e.qualification))
          ? 'Complete missing institution or qualification details on your education entry.'
          : 'Education section is complete and ATS-readable.',
    },
  ];

  // Bullet Rewrites (3-5 weakest bullets)
  const rankedBullets = [...bullets]
    .map((b) => ({ ...b, weakness: scoreBulletWeakness(b.text) }))
    .sort((a, b) => b.weakness - a.weakness);
  const bulletRewrites = rankedBullets.slice(0, 4).map(rewriteBulletDeterministically);

  // ATS Red Flags
  const atsRedFlags = [];
  if (!clean(info.fullName) || !clean(info.email)) {
    atsRedFlags.push({
      code: 'MISSING_CONTACT',
      severity: 'high',
      title: 'Missing essential contact details',
      message: 'ATS parsers require your full name and email address at the top of the document.',
      section: 'Personal Info',
    });
  }
  if (bullets.length > 0 && quantifiedCount === 0) {
    atsRedFlags.push({
      code: 'ZERO_METRICS',
      severity: 'high',
      title: 'No measurable metrics in bullets',
      message: 'None of your bullet points contain numbers, percentages, or scale indicators. Add concrete impact where truthful.',
      section: 'Experience / Projects',
    });
  }
  const weakBulletsCount = bullets.filter((b) => WEAK_OPENER_PATTERNS.some((r) => r.regex.test(b.text))).length;
  if (weakBulletsCount > 0) {
    atsRedFlags.push({
      code: 'PASSIVE_VERBS',
      severity: 'medium',
      title: `${weakBulletsCount} bullet(s) start with passive phrasing`,
      message: 'Replace "Worked on" or "Responsible for" with strong ownership verbs like Built, Engineered, or Reduced.',
      section: 'Experience / Projects',
    });
  }
  if (!clean(info.githubUrl) && !clean(info.linkedinUrl) && !clean(info.portfolioUrl)) {
    atsRedFlags.push({
      code: 'NO_PROOF_LINKS',
      severity: 'medium',
      title: 'No GitHub, LinkedIn, or Portfolio link',
      message: 'Recruiters verify engineering claims via GitHub or portfolio URLs in the header.',
      section: 'Personal Info',
    });
  }
  if (!clean(content.summary)) {
    atsRedFlags.push({
      code: 'MISSING_SUMMARY',
      severity: 'medium',
      title: 'Missing professional summary',
      message: 'A 2-3 line summary anchors your target role and top keywords right below your header.',
      section: 'Summary',
    });
  }
  if ((report.estimatedPages || 1) > 2) {
    atsRedFlags.push({
      code: 'PAGE_OVERFLOW',
      severity: 'medium',
      title: `Estimated ${report.estimatedPages} pages`,
      message: 'Keep your resume concise (1–2 pages) so ATS ranking and recruiter skimming stay sharp.',
      section: 'Layout',
    });
  }
  for (const err of (report.errors || []).slice(0, 3)) {
    atsRedFlags.push({
      code: err.code || 'VALIDATION_ERROR',
      severity: 'high',
      title: 'Formatting or date issue',
      message: err.message,
      section: err.path || 'Content',
    });
  }

  // Priority Action Plan (Top 3-5 ranked quick wins)
  const priorityActionPlan = [];
  if (quantifiedCount < Math.max(1, Math.ceil(bullets.length * 0.5)) && bullets.length > 0) {
    priorityActionPlan.push({
      id: 'add-metrics',
      title: 'Quantify impact in top Experience & Project bullets',
      impactPoints: 10,
      section: 'Experience',
      actionTip: 'Add real scale, latency, test coverage, or time-saved numbers to at least 3 bullets.',
    });
  }
  if (missingCritical.length > 0) {
    priorityActionPlan.push({
      id: 'fill-critical-keywords',
      title: `Highlight verified ${effectiveRoleTitle} keywords`,
      impactPoints: Math.min(12, missingCritical.length * 3),
      section: 'Skills',
      actionTip: `Add truthful skills you have practiced: ${missingCritical.slice(0, 4).join(', ')}.`,
    });
  }
  if (summaryLen < 100) {
    priorityActionPlan.push({
      id: 'upgrade-summary',
      title: 'Craft a role-targeted 3-line professional summary',
      impactPoints: 7,
      section: 'Summary',
      actionTip: `Lead with "${effectiveRoleTitle}", your core stack (${resolvedSignals.skills.slice(0, 3).join(', ') || 'primary tools'}), and your strongest proof.`,
    });
  }
  if (projEntries.length < 2) {
    priorityActionPlan.push({
      id: 'add-projects',
      title: 'Add 2 proof-backed projects with tech stack tags',
      impactPoints: 8,
      section: 'Projects',
      actionTip: 'Include architecture summary, technologies array, live/GitHub link, and 2 result bullets per project.',
    });
  }
  if (!clean(info.githubUrl) || !clean(info.linkedinUrl)) {
    priorityActionPlan.push({
      id: 'add-header-links',
      title: 'Add GitHub and LinkedIn URLs to header',
      impactPoints: 4,
      section: 'Personal Info',
      actionTip: 'Include clickable HTTPS links in Personal Info so hiring teams can inspect code fast.',
    });
  }

  priorityActionPlan.sort((a, b) => b.impactPoints - a.impactPoints);

  return {
    targetRoleTitle: effectiveRoleTitle,
    source: resolvedSignals.source,
    overallScore,
    subScores: {
      atsCompatibility,
      impactAndMetrics,
      keywordRelevance,
      clarityAndStructure,
    },
    sectionAudit,
    bulletRewrites,
    matchedKeywords: matchedKeywords.slice(0, 30),
    missingKeywords: {
      criticalSkills: missingCritical.slice(0, 10),
      toolsAndTech: missingTools.slice(0, 10),
      roleKeywords: missingRoleKws.slice(0, 10),
    },
    atsRedFlags: atsRedFlags.slice(0, 8),
    priorityActionPlan: priorityActionPlan.slice(0, 5),
    analysisProvider: 'deterministic_fallback',
    analyzedAt: new Date().toISOString(),
  };
}

export async function analyzeResumeDeeply(user, resumeId = 'active', rawBody = {}) {
  const input = DeepAnalysisRequestSchema.parse(rawBody || {});
  const owner = { ownerUserId: user._id, clerkUserId: user.clerkUserId };

  let resumeDoc = null;
  if (resumeId && resumeId !== 'new' && resumeId !== 'active' && resumeId !== 'latest') {
    if (!mongoose.isValidObjectId(resumeId)) {
      throw new ResumeAIError('The resume could not be found.', 404, 'RESUME_NOT_FOUND');
    }
    resumeDoc = await Resume.findOne({ _id: resumeId, ...owner }).lean();
    if (!resumeDoc) {
      throw new ResumeAIError('The resume could not be found.', 404, 'RESUME_NOT_FOUND');
    }
  } else if (resumeId === 'active' || resumeId === 'latest') {
    resumeDoc = await Resume.findOne({ ...owner, status: 'active' }).sort({ updatedAt: -1 }).lean();
  }

  const [profile, activeGoal] = await Promise.all([
    CareerProfile.findOne(owner).lean(),
    CareerGoal.findOne({ ...owner, status: 'active' }).lean(),
  ]);

  let goalRoleTitle = '';
  if (activeGoal?.roleId) {
    const roleDoc = await Role.findOne({ roleId: activeGoal.roleId }).select('title').lean();
    goalRoleTitle = roleDoc?.title || '';
  }

  const effectiveContent = input.draftContent || resumeDoc?.draftContent || {
    personalInfo: {
      fullName: profile?.preferredName || '',
      location: profile?.location || '',
      githubUrl: profile?.githubUsername ? `https://github.com/${profile.githubUsername}` : '',
    },
    summary: profile?.targetInterest || '',
    skills: (profile?.strengths || []).map((name, idx) => ({ entryId: `profile-${idx}`, name })),
    education: profile?.highestEducation ? [{ entryId: 'profile-edu', qualification: profile.highestEducation }] : [],
    experience: [],
    projects: [],
  };

  const effectiveLayout = input.layout || resumeDoc?.draftLayout || { pageSize: 'A4' };
  const effectiveTemplateId = input.templateId || resumeDoc?.draftTemplateId || 'classic-ats';
  const effectiveTargetRole = clean(input.targetRoleTitle)
    || resumeDoc?.targetRole?.roleTitle
    || goalRoleTitle
    || profile?.targetRole
    || 'Full-Stack Software Engineer';

  const signals = extractResumeSignals(
    resumeDoc ? { ...resumeDoc, draftContent: effectiveContent } : effectiveContent,
    { profile, careerGoal: activeGoal ? { ...activeGoal, roleTitle: goalRoleTitle } : null, targetRoleTitle: effectiveTargetRole },
  );

  const baseline = computeDeterministicResumeAnalysis({
    signals,
    resumeContent: effectiveContent,
    layout: effectiveLayout,
    templateId: effectiveTemplateId,
    targetRoleTitle: effectiveTargetRole,
    jobDescription: input.jobDescription,
  });

  // Attempt Gemini structured enrichment with seamless deterministic fallback
  const facts = resumeTextForMatching(effectiveContent);
  if (!facts.trim() && !(signals.skills || []).length) {
    return baseline;
  }

  try {
    const promptLines = [
      `Target Role: ${effectiveTargetRole}`,
      `Resume Signals: skills=${signals.skills.join(', ') || 'none'}; yearsOfExperience=${signals.yearsOfExperience}; domains=${signals.projectDomains.join(', ') || 'none'}`,
      input.jobDescription ? `Optional Target Job Description:\n${input.jobDescription.slice(0, 5000)}` : '',
      `Resume Facts:\n${facts || 'Profile-only fallback'}`,
      signals.bulletPoints.length
        ? `Verbatim Bullets:\n${signals.bulletPoints.slice(0, 12).map((b, i) => `${i + 1}. [${b.entryTitle}] ${b.text}`).join('\n')}`
        : 'No bullets provided yet.',
    ].filter(Boolean).join('\n\n');

    const aiRaw = await generateStructuredJson({
      systemInstruction:
        'You are a senior technical recruiter and ATS resume architect. Analyze ONLY the provided resume facts and optional JD. Never invent fake employers, degrees, or numbers; if a bullet lacks a metric, use an explicit [X%] or [N users] placeholder in the rewrite. Return strict JSON matching the schema.',
      prompt: promptLines,
      responseJsonSchema: AI_RESUME_ANALYSIS_JSON_SCHEMA,
      temperature: 0.15,
      maxOutputTokens: 3500,
    });

    const parsed = AiAnalysisEnrichmentSchema.safeParse(aiRaw);
    if (!parsed.success) {
      return baseline;
    }

    const ai = parsed.data;
    const mergedSubScores = {
      atsCompatibility: clampScore(
        ai.subScores?.atsCompatibility !== undefined
          ? (baseline.subScores.atsCompatibility * 0.65 + ai.subScores.atsCompatibility * 0.35)
          : baseline.subScores.atsCompatibility,
      ),
      impactAndMetrics: clampScore(
        ai.subScores?.impactAndMetrics !== undefined
          ? (baseline.subScores.impactAndMetrics * 0.5 + ai.subScores.impactAndMetrics * 0.5)
          : baseline.subScores.impactAndMetrics,
      ),
      keywordRelevance: clampScore(
        ai.subScores?.keywordRelevance !== undefined
          ? (baseline.subScores.keywordRelevance * 0.5 + ai.subScores.keywordRelevance * 0.5)
          : baseline.subScores.keywordRelevance,
      ),
      clarityAndStructure: clampScore(
        ai.subScores?.clarityAndStructure !== undefined
          ? (baseline.subScores.clarityAndStructure * 0.55 + ai.subScores.clarityAndStructure * 0.45)
          : baseline.subScores.clarityAndStructure,
      ),
    };

    const overallScore = clampScore(
      (mergedSubScores.atsCompatibility * 0.25)
      + (mergedSubScores.impactAndMetrics * 0.25)
      + (mergedSubScores.keywordRelevance * 0.30)
      + (mergedSubScores.clarityAndStructure * 0.20),
    );

    // Map AI bullet rewrites back onto verbatim coordinates when possible
    const mergedRewrites = (ai.bulletRewrites && ai.bulletRewrites.length > 0)
      ? ai.bulletRewrites.map((rw) => {
          const match = signals.bulletPoints.find(
            (bp) => bp.text.toLowerCase() === rw.before.toLowerCase()
              || bp.text.toLowerCase().includes(rw.before.toLowerCase().slice(0, 35)),
          );
          return {
            section: match?.section || 'experience',
            entryId: match?.entryId || '',
            bulletIndex: match?.bulletIndex ?? -1,
            entryTitle: match?.entryTitle || 'Resume bullet',
            before: match?.text || rw.before,
            after: rw.after,
            explanation: rw.explanation,
          };
        })
      : baseline.bulletRewrites;

    const mergedMissing = {
      criticalSkills: (ai.missingKeywords?.criticalSkills?.length ? ai.missingKeywords.criticalSkills : baseline.missingKeywords.criticalSkills)
        .filter((kw) => !keywordMatchesText(kw, facts)).slice(0, 10),
      toolsAndTech: (ai.missingKeywords?.toolsAndTech?.length ? ai.missingKeywords.toolsAndTech : baseline.missingKeywords.toolsAndTech)
        .filter((kw) => !keywordMatchesText(kw, facts)).slice(0, 10),
      roleKeywords: (ai.missingKeywords?.roleKeywords?.length ? ai.missingKeywords.roleKeywords : baseline.missingKeywords.roleKeywords)
        .filter((kw) => !keywordMatchesText(kw, facts)).slice(0, 10),
    };

    const mergedRedFlags = ai.atsRedFlags?.length
      ? ai.atsRedFlags.map((flag, idx) => ({
          code: flag.code || `AI_FLAG_${idx + 1}`,
          severity: flag.severity || 'medium',
          title: flag.title,
          message: flag.message,
          section: flag.section || 'Content',
        }))
      : baseline.atsRedFlags;

    const mergedActionPlan = ai.priorityActionPlan?.length
      ? ai.priorityActionPlan.map((step, idx) => ({
          id: `action-${idx + 1}`,
          title: step.title,
          impactPoints: step.impactPoints || 5,
          section: step.section || 'Content',
          actionTip: step.actionTip,
        }))
      : baseline.priorityActionPlan;

    return {
      ...baseline,
      overallScore,
      subScores: mergedSubScores,
      bulletRewrites: mergedRewrites,
      missingKeywords: mergedMissing,
      atsRedFlags: mergedRedFlags,
      priorityActionPlan: mergedActionPlan,
      analysisProvider: 'gemini',
      analyzedAt: new Date().toISOString(),
    };
  } catch (error) {
    console.warn('[ResumeAnalysis] Falling back to deterministic analysis:', error?.message || error);
    return baseline;
  }
}
