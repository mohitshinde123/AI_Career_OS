import { z } from 'zod';
import { Company } from '../../models/Company.js';
import { CompanyPrepPlan } from '../../models/CompanyPrepPlan.js';
import { generateStructuredJson } from '../resumes/resume-gemini.service.js';
import { resolveCandidateResumeAndSignals } from '../resumes/resume-signal-extractor.js';
import { ensureCompaniesSeeded } from './companies.seed.js';
import {
  CompanyDirectoryError,
  resolveCandidateBandAndTrack,
  scoreCompanyForCandidate,
} from './companies.service.js';
import {
  CAREER_TRACK_VALUES,
  EXPERIENCE_BAND_LABELS,
  EXPERIENCE_BAND_VALUES,
} from './experience-band.js';

const clip = (value, maxLen) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, maxLen);

const AiPrepPlanSchema = z.object({
  readinessScore: z.number().min(0).max(100).optional(),
  interviewRounds: z.array(z.object({
    roundNumber: z.number().int().min(1).max(10),
    name: z.string().trim().min(2).max(140),
    focus: z.string().trim().min(5).max(360),
    tips: z.string().trim().min(5).max(360),
  })).min(2).max(6).optional(),
  skillGapFocus: z.array(z.object({
    skill: z.string().trim().min(1).max(80),
    priority: z.enum(['Must-Have', 'Good-to-Have']),
    status: z.enum(['Matched', 'Missing', 'Strengthen']),
    actionTip: z.string().trim().min(5).max(360),
  })).min(2).max(10).optional(),
  weeklyPlan: z.array(z.object({
    weekNumber: z.number().int().min(1).max(12),
    theme: z.string().trim().min(2).max(140),
    milestone: z.string().trim().min(4).max(240),
    tasks: z.array(z.object({
      id: z.string().trim().min(1).max(60).optional(),
      title: z.string().trim().min(3).max(220),
      category: z.string().trim().min(2).max(60),
      resourceHint: z.string().trim().min(3).max(220),
    })).min(2).max(5),
  })).min(2).max(6).optional(),
  resumeTweaks: z.array(z.string().trim().min(5).max(360)).min(2).max(6).optional(),
  switcherOrFresherStrategy: z.string().trim().min(10).max(800).optional(),
}).passthrough();

const AI_PREP_PLAN_JSON_SCHEMA = {
  type: 'object',
  properties: {
    readinessScore: { type: 'integer', minimum: 0, maximum: 100 },
    interviewRounds: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          roundNumber: { type: 'integer', minimum: 1, maximum: 6 },
          name: { type: 'string' },
          focus: { type: 'string' },
          tips: { type: 'string' },
        },
        required: ['roundNumber', 'name', 'focus', 'tips'],
      },
    },
    skillGapFocus: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          skill: { type: 'string' },
          priority: { type: 'string', enum: ['Must-Have', 'Good-to-Have'] },
          status: { type: 'string', enum: ['Matched', 'Missing', 'Strengthen'] },
          actionTip: { type: 'string' },
        },
        required: ['skill', 'priority', 'status', 'actionTip'],
      },
    },
    weeklyPlan: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          weekNumber: { type: 'integer', minimum: 1, maximum: 6 },
          theme: { type: 'string' },
          milestone: { type: 'string' },
          tasks: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                category: { type: 'string' },
                resourceHint: { type: 'string' },
              },
              required: ['title', 'category', 'resourceHint'],
            },
          },
        },
        required: ['weekNumber', 'theme', 'milestone', 'tasks'],
      },
    },
    resumeTweaks: { type: 'array', items: { type: 'string' } },
    switcherOrFresherStrategy: { type: 'string' },
  },
  required: [
    'readinessScore',
    'interviewRounds',
    'skillGapFocus',
    'weeklyPlan',
    'resumeTweaks',
    'switcherOrFresherStrategy',
  ],
};

function buildInterviewRounds(company, targetRole, careerTrack) {
  const style = String(company?.interviewStyle || 'Coding + System Design + Behavioral');
  const styleLower = style.toLowerCase();
  const companyName = company?.name || 'Company';
  const isFresher = careerTrack === 'fresher';
  const topTech = (company?.techStack || []).slice(0, 3).join(', ') || 'core stack';

  const rounds = [
    {
      roundNumber: 1,
      name: styleLower.includes('aptitude')
        ? 'Online Assessment & CS Fundamentals'
        : 'Online Coding / Practical Screening',
      focus: isFresher
        ? `Timed problem-solving on arrays, strings, hashing, recursion, and core ${topTech} fundamentals tailored for ${targetRole}.`
        : `Timed coding or real-world ${topTech} refactoring problem evaluating clean modularity, edge cases, and throughput.`,
      tips: isFresher
        ? `Practice 2 timed 45-minute assessments focusing on clean brute-to-optimal transitions and dry-running edge cases.`
        : `Prioritize readable production structure, clear naming, and upfront time/space complexity tradeoffs.`,
    },
    {
      roundNumber: 2,
      name: styleLower.includes('machine coding')
        ? 'Machine Coding & Low-Level Implementation'
        : styleLower.includes('take-home') || styleLower.includes('open-source')
          ? 'Practical Engineering / Work-Sample Round'
          : 'Technical Problem Solving & Core Craft',
      focus: isFresher
        ? `Implementing a working feature or API module cleanly while discussing data structures, DB queries, and ${topTech} patterns.`
        : `Building an extensible service/UI module with clean abstractions, concurrency/state safety, and unit tests.`,
      tips: `Talk through interfaces before coding; keep functions focused and validate failure paths explicitly.`,
    },
  ];

  if (isFresher) {
    rounds.push({
      roundNumber: 3,
      name: 'Projects Deep Dive & CS Architecture',
      focus: `Deep walkthrough of your top 2 resume projects, database schema decisions, API design, and OS/DBMS/networking basics.`,
      tips: `Be ready to draw your project request lifecycle end-to-end and explain one bug or bottleneck you personally resolved.`,
    });
  } else {
    rounds.push({
      roundNumber: 3,
      name: styleLower.includes('system design') || styleLower.includes('architecture')
        ? 'System Design & Production Architecture'
        : 'Architecture & Domain Deep Dive',
      focus: `Designing scalable ${companyName}-relevant workflows covering caching, queues, schema modeling, latency SLAs, and observability.`,
      tips: `Anchor every design choice in read/write ratio, failure modes, and how you evolved systems in prior production roles.`,
    });
  }

  rounds.push({
    roundNumber: 4,
    name: styleLower.includes('leadership') || styleLower.includes('values') || styleLower.includes('bar raiser')
      ? `${companyName} Values & Behavioral Loop`
      : 'Hiring Manager & Culture Fit',
    focus: isFresher
      ? `Ownership mindset, teamwork under deadlines, curiosity for ${companyName}'s products, and learning agility.`
      : `Cross-team ownership, technical conflict resolution, mentorship, and why switching to ${companyName} fits your trajectory.`,
    tips: `Prepare 4 STAR stories with concrete metrics; explicitly connect your interest to ${companyName}'s ${company?.industry || 'engineering'} challenges.`,
  });

  return rounds.map((r) => ({
    roundNumber: r.roundNumber,
    name: clip(r.name, 140),
    focus: clip(r.focus, 360),
    tips: clip(r.tips, 360),
  }));
}

function buildSkillGapFocus(company, matchedSkills = [], missingSkills = [], careerTrack = 'fresher') {
  const techStack = Array.isArray(company?.techStack) ? company.techStack : [];
  const matchedSet = new Set(matchedSkills.map((s) => s.toLowerCase()));
  const items = [];

  for (let i = 0; i < techStack.length && items.length < 7; i += 1) {
    const skill = techStack[i];
    const isMatched = matchedSet.has(skill.toLowerCase());
    const priority = i < 4 ? 'Must-Have' : 'Good-to-Have';
    let status = isMatched ? 'Matched' : (priority === 'Must-Have' ? 'Missing' : 'Strengthen');

    let actionTip = '';
    if (status === 'Matched') {
      actionTip = careerTrack === 'fresher'
        ? `Keep ${skill} crisp by pairing a live project demo with 10–15 interview questions on internals.`
        : `Prepare a production war-story demonstrating scale, reliability, or performance wins using ${skill}.`;
    } else if (status === 'Missing') {
      actionTip = careerTrack === 'fresher'
        ? `Build a focused mini-module or API endpoint using ${skill} and deploy it with a clear README.`
        : `Bridge your existing stack to ${skill} by shipping one migration/prototype and studying ${company?.name}'s production tradeoffs.`;
    } else {
      actionTip = `Review core ${skill} idioms and system tradeoffs so you can discuss architecture choices confidently.`;
    }

    items.push({
      skill: clip(skill, 80),
      priority,
      status,
      actionTip: clip(actionTip, 360),
    });
  }

  for (const gap of missingSkills) {
    if (items.some((i) => i.skill.toLowerCase() === gap.toLowerCase()) || items.length >= 8) continue;
    items.push({
      skill: clip(gap, 80),
      priority: 'Must-Have',
      status: 'Missing',
      actionTip: clip(`Practice ${gap} fundamentals and connect it to a verifiable project bullet.`, 360),
    });
  }

  return items;
}

function buildWeeklyPlan({
  company,
  targetRole,
  careerTrack,
  durationWeeks,
  matchedSkills,
  missingSkills,
}) {
  const companyName = company?.name || 'Target Company';
  const topMissing = missingSkills.slice(0, 2);
  const stackPreview = (company?.techStack || []).slice(0, 4).join(', ') || 'core stack';
  const isFresher = careerTrack === 'fresher';
  const style = company?.interviewStyle || 'Coding + Architecture + Behavioral';

  const makeTask = (weekNum, idx, title, category, resourceHint) => ({
    id: `w${weekNum}-t${idx + 1}`,
    title: clip(title, 220),
    category: clip(category, 60),
    resourceHint: clip(resourceHint, 220),
    completed: false,
  });

  const weekBlueprints = isFresher
    ? [
        {
          theme: `Foundations & ${companyName} Stack Alignment`,
          milestone: `Close priority stack gaps (${topMissing.join(', ') || stackPreview}) and map ${targetRole} fundamentals.`,
          tasks: [
            [`Audit your top 2 resume projects against ${companyName}'s ${stackPreview} stack`, 'Resume & Proof', `Focus on live URLs, GitHub READMEs, and architecture diagrams`],
            [`Solve 12 core DSA problems (Arrays, Hashing, Trees, Graphs) under 35-min timer`, 'Coding & DSA', `Emphasize clean complexity analysis and edge-case tests`],
            [topMissing[0]
              ? `Complete hands-on sprint building a working mini-feature with ${topMissing[0]}`
              : `Build and test an end-to-end feature using ${company?.techStack?.[0] || 'your core stack'}`, 'Skill Gap', `Publish clean code & document API/UI decisions`],
          ],
        },
        {
          theme: `Project Architecture & Practical Coding Drills`,
          milestone: `Explain every project tradeoff clearly and complete timed ${style.split('+')[0]?.trim() || 'coding'} drills.`,
          tasks: [
            [`Write a 1-page architecture walkthrough for your strongest project`, 'Projects Deep Dive', `Cover schema design, auth/security, and 1 bottleneck solved`],
            [`Complete 2 full-length timed coding assessments mimicking ${companyName}'s Round 1`, 'Mock Assessment', `Review failed edge cases & refactor into clean helpers`],
            [`Revise OS, DBMS indexing/transactions, and HTTP/REST fundamentals`, 'CS Core', `Connect theory directly to how your projects persist data`],
          ],
        },
        {
          theme: `${companyName} Role-Specific Depth & System Basics`,
          milestone: `Align portfolio proof with ${targetRole} workflows at ${companyName}.`,
          tasks: [
            [topMissing[1]
              ? `Add a small verifiable proof or test suite using ${topMissing[1]} to your GitHub`
              : `Write unit + integration tests for your primary portfolio repository`, 'Skill Gap', `Employers value tested, maintainable code over toy demos`],
            [`Study ${companyName}'s product domain (${company?.industry || 'core platform'}) and sketch 1 feature architecture`, 'Company Domain', `Practice designing APIs & data models for ${companyName} scale`],
            [`Draft 4 STAR behavioral stories (ownership, bug debugged, team conflict, rapid learning)`, 'Behavioral', `Keep each story under 90 seconds with measurable results`],
          ],
        },
        {
          theme: `Mock Interviews, Resume Polish & Application Loop`,
          milestone: `Pass full mock loop ready for ${companyName} ${targetRole} interviews.`,
          tasks: [
            [`Tailor resume header, skills, and project bullets for ${companyName} ${targetRole}`, 'Resume Polish', `Mirror ${stackPreview} keywords truthfully with quantified metrics`],
            [`Run 1 full simulated technical + behavioral interview loop`, 'Mock Interview', `Record self-feedback on pacing, clarity, and whiteboarding`],
            [`Prepare 4 thoughtful questions about ${companyName}'s engineering culture & roadmap`, 'Final Readiness', `Reference ${company?.interviewStyle || 'team workflows'} naturally`],
          ],
        },
        {
          theme: `Concurrency, Debugging & Edge-Case Mastery`,
          milestone: `Eliminate careless coding errors and strengthen backend/UI state fluency.`,
          tasks: [
            [`Practice 8 medium coding problems focused on recursion, sliding window, and DP basics`, 'Coding & DSA', `Write bug-free dry runs before running code`],
            [`Implement rate limiting, pagination, or optimistic UI updates in a sample repo`, 'Practical Craft', `Mirrors real ${companyName} machine-coding expectations`],
            [`Review SQL joins, indexing, and N+1 query elimination patterns`, 'Databases', `Verify explain plans on realistic datasets`],
          ],
        },
        {
          theme: `Final Sprint & Outreach Execution`,
          milestone: `Ship polished application package and execute calibrated daily mocks.`,
          tasks: [
            [`Do final GitHub cleanup: pin top 3 repos, verify live links, refresh screenshots`, 'Portfolio Proof', `Zero broken links or placeholder READMEs`],
            [`Complete 2 back-to-back 60-minute mock interviews (coding + project deep dive)`, 'Mock Interview', `Simulate real interview energy and concise communication`],
            [`Submit targeted application / referral note highlighting ${matchedSkills.slice(0, 3).join(', ') || stackPreview} proof`, 'Application', `Reference a concrete ${companyName} engineering blog or product insight`],
          ],
        },
      ]
    : [
        {
          theme: `Transition Narrative & ${companyName} Stack Gap Audit`,
          milestone: `Frame prior production impact for ${targetRole} and bridge ${topMissing.join(', ') || stackPreview}.`,
          tasks: [
            [`Rewrite top resume summary & recent role bullets with quantified scale, latency, or revenue metrics`, 'Resume & Narrative', `Bridge prior experience smoothly into ${companyName}'s ${company?.industry || 'domain'}`],
            [topMissing[0]
              ? `Build a production-grade proof-of-concept service/UI integrating ${topMissing[0]}`
              : `Benchmark and refine your fluency in ${company?.techStack?.[0] || 'target stack'}`, 'Skill Gap', `Focus on failure handling, observability, and clean testing`],
            [`Solve 8–10 practical coding/machine-coding problems emphasizing clean abstractions`, 'Coding Craft', `Practice modular SOLID design under 60-minute limits`],
          ],
        },
        {
          theme: `System Design & ${companyName} Architecture Patterns`,
          milestone: `Master HLD/LLD tradeoffs relevant to ${company?.industry || 'scale engineering'}.`,
          tasks: [
            [`Design 2 end-to-end distributed systems aligned with ${companyName} (${company?.industry || 'platform'})`, 'System Design', `Cover partitioning, caching, idempotency, and backpressure`],
            [`Practice 2 LLD / machine-coding prompts with clean interfaces and unit tests`, 'LLD & Coding', `Directly targets ${style}`],
            [`Prepare 2 deep architecture war-stories from your past production roles`, 'Production Proof', `Include metrics before/after, bottlenecks, and tradeoffs chosen`],
          ],
        },
        {
          theme: `Domain Depth & Cross-Functional Ownership`,
          milestone: `Demonstrate senior/mid-level judgment across ${stackPreview} and incident reliability.`,
          tasks: [
            [topMissing[1]
              ? `Deep-dive ${topMissing[1]} internals and failure modes with a small working benchmark`
              : `Review distributed consistency, queues, and database indexing tradeoffs`, 'Architecture Gap', `Prepare crisp comparisons with technologies you already shipped`],
            [`Craft 5 high-ownership STAR stories (ambiguity, outage postmortem, mentorship, stakeholder alignment)`, 'Behavioral & Bar Raiser', `Highlight measurable business and engineering outcomes`],
            [`Audit resume keywords against ${companyName} ${targetRole} JDs without diluting past impact`, 'Resume Polish', `Ensure ATS and hiring manager skimmability in 10 seconds`],
          ],
        },
        {
          theme: `Full Loop Simulation & Offer Readiness`,
          milestone: `Validate end-to-end readiness across coding, system design, and leadership rounds.`,
          tasks: [
            [`Run 1 timed System Design + Coding paired mock simulation`, 'Mock Interview', `Focus on driving the conversation and scoping requirements early`],
            [`Run 1 Hiring Manager / Values mock focused on your career switch rationale`, 'Leadership Loop', `Articulate clear "Why ${companyName} & Why now" narrative`],
            [`Finalize target company application & warm referral outreach with concise impact pitch`, 'Outreach', `Lead with matched ${matchedSkills.slice(0, 3).join(', ') || 'stack'} production wins`],
          ],
        },
        {
          theme: `Reliability, Observability & Edge Architecture`,
          milestone: `Sharpen production hardening knowledge for bar-raiser questioning.`,
          tasks: [
            [`Practice designing observability, alerting SLIs/SLOs, and zero-downtime migrations`, 'Reliability', `Connect to real deployments you have owned`],
            [`Complete 6 timed refactoring / debugging exercises in your primary interview language`, 'Coding Craft', `Focus on concurrency, memory, and API contract safety`],
            [`Review security & auth patterns (RBAC, rate-limiting, idempotent retries)`, 'Security & Scale', `Essential for fintech/SaaS/cloud loops at ${companyName}`],
          ],
        },
        {
          theme: `Final Calibration & Execution Sprint`,
          milestone: `Enter ${companyName} interview loop calm, sharp, and well-calibrated.`,
          tasks: [
            [`Do a 45-minute rapid-fire review of your 2 architecture deep-dives and 5 STAR stories`, 'Final Calibration', `Ensure crisp 2-minute openers and deep follow-up answers`],
            [`Complete 1 final full-length mock interview targeting your weakest round`, 'Mock Interview', `Verify steady pacing and confident tradeoff communication`],
            [`Prepare thoughtful engineering & roadmap questions for ${companyName} interviewers`, 'Closing Strategy', `Show genuine curiosity about ${companyName}'s architecture`],
          ],
        },
      ];

  let selectedIndices;
  if (durationWeeks === 2) {
    selectedIndices = [0, 3];
  } else if (durationWeeks === 4) {
    selectedIndices = [0, 1, 2, 3];
  } else {
    selectedIndices = [0, 1, 2, 3, 4, 5];
  }

  return selectedIndices.map((blueprintIdx, idx) => {
    const weekNumber = idx + 1;
    const bp = weekBlueprints[blueprintIdx];
    return {
      weekNumber,
      theme: clip(bp.theme, 140),
      milestone: clip(bp.milestone, 240),
      tasks: bp.tasks.map((t, tIdx) => makeTask(weekNumber, tIdx, t[0], t[1], t[2])),
    };
  });
}

export function buildDeterministicPrepPlan({
  company,
  targetRole,
  experienceBand,
  careerTrack,
  durationWeeks = 4,
  signals = {},
  profile = null,
}) {
  const companyMatch = scoreCompanyForCandidate(company, signals, profile);
  const safeDuration = [2, 4, 6].includes(Number(durationWeeks)) ? Number(durationWeeks) : 4;
  const safeBand = EXPERIENCE_BAND_VALUES.includes(experienceBand) ? experienceBand : companyMatch.experienceBand;
  const safeTrack = CAREER_TRACK_VALUES.includes(careerTrack) ? careerTrack : companyMatch.careerTrack;
  const resolvedRole = clip(
    targetRole
      || companyMatch.bestFitRoles?.[0]?.title
      || company?.openRoles?.[0]?.title
      || signals?.targetRoles?.[0]
      || 'Software Engineer',
    160,
  );

  const matchedSkills = companyMatch.matchedSkills || [];
  const missingSkills = companyMatch.missingSkills || [];
  const readinessScore = Math.max(20, Math.min(98, companyMatch.matchScore || 55));

  const interviewRounds = buildInterviewRounds(company, resolvedRole, safeTrack);
  const skillGapFocus = buildSkillGapFocus(company, matchedSkills, missingSkills, safeTrack);
  const weeklyPlan = buildWeeklyPlan({
    company,
    targetRole: resolvedRole,
    careerTrack: safeTrack,
    durationWeeks: safeDuration,
    matchedSkills,
    missingSkills,
  });

  const isFresher = safeTrack === 'fresher';
  const stackStr = (company?.techStack || []).slice(0, 4).join(', ');
  const resumeTweaks = [
    isFresher
      ? `Feature 2–3 deployed projects using ${matchedSkills.slice(0, 2).join(', ') || stackStr} with live demo + GitHub links right below Education/Skills.`
      : `Open your resume with a 2-line transition summary positioning your prior production impact directly for ${company.name}'s ${resolvedRole}.`,
    missingSkills.length > 0
      ? `Only add ${missingSkills.slice(0, 2).join(' and ')} after shipping a small verified module or test suite so every keyword survives deep technical questioning.`
      : `Highlight your strongest ${matchedSkills.slice(0, 3).join(', ')} bullets with measurable latency, throughput, or reliability numbers.`,
    isFresher
      ? `Quantify scale or effort in student/intern bullets (e.g., API latency, test coverage, active users, or dataset size) to pass ${company.name} early-career screening.`
      : `Replace generic responsibility lines with architectural ownership metrics (traffic handled, SLA improvements, or cross-team delivery impact).`,
    `Mirror ${company.name} role terminology ("${resolvedRole}") cleanly across your Summary and top project/role headers.`,
  ].map((t) => clip(t, 360));

  const switcherOrFresherStrategy = clip(
    isFresher
      ? `Fresher Strategy (${EXPERIENCE_BAND_LABELS[safeBand]}): For ${company.name}, focus 50% on clean coding/DSA + CS fundamentals (${company.interviewStyle || 'core problem solving'}) and 50% on deep, verifiable project ownership with live proof.`
      : `Job Switcher Strategy (${EXPERIENCE_BAND_LABELS[safeBand]}): For ${company.name}, lead with production architecture judgment, quantified system ownership, and rapid upskilling on ${missingSkills.slice(0, 2).join(' & ') || stackStr} so interviewers see immediate Day-1 impact.`,
    800,
  );

  return {
    companySlug: company.slug,
    companyName: clip(company.name, 140),
    targetRole: resolvedRole,
    experienceBand: safeBand,
    careerTrack: safeTrack,
    durationWeeks: safeDuration,
    readinessScore,
    interviewRounds,
    skillGapFocus,
    weeklyPlan,
    resumeTweaks,
    switcherOrFresherStrategy,
    analysisProvider: 'deterministic_fallback',
  };
}

export function serializePrepPlan(doc) {
  if (!doc) return null;
  const weeklyPlan = (Array.isArray(doc.weeklyPlan) ? doc.weeklyPlan : []).map((w) => ({
    weekNumber: w.weekNumber,
    theme: w.theme,
    milestone: w.milestone,
    tasks: (Array.isArray(w.tasks) ? w.tasks : []).map((t) => ({
      id: t.id,
      title: t.title,
      category: t.category,
      resourceHint: t.resourceHint,
      completed: Boolean(t.completed),
    })),
  }));

  const totalTasks = weeklyPlan.reduce((sum, w) => sum + w.tasks.length, 0);
  const completedTasks = weeklyPlan.reduce(
    (sum, w) => sum + w.tasks.filter((t) => t.completed).length,
    0,
  );

  return {
    id: doc._id ? String(doc._id) : null,
    companySlug: doc.companySlug,
    companyName: doc.companyName,
    targetRole: doc.targetRole,
    experienceBand: doc.experienceBand,
    careerTrack: doc.careerTrack,
    durationWeeks: doc.durationWeeks,
    readinessScore: doc.readinessScore,
    interviewRounds: doc.interviewRounds || [],
    skillGapFocus: doc.skillGapFocus || [],
    weeklyPlan,
    resumeTweaks: doc.resumeTweaks || [],
    switcherOrFresherStrategy: doc.switcherOrFresherStrategy || '',
    analysisProvider: doc.analysisProvider || 'deterministic_fallback',
    progress: {
      completedTasks,
      totalTasks,
      percent: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
    },
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
    createdAt: doc.createdAt ? new Date(doc.createdAt).toISOString() : null,
  };
}

export async function getCompanyPrepPlan(slug, user) {
  if (!user?._id) {
    throw new CompanyDirectoryError('Authentication is required to access preparation plans.', 401, 'UNAUTHORIZED');
  }
  await ensureCompaniesSeeded();
  const companyExists = await Company.exists({ slug });
  if (!companyExists) {
    throw new CompanyDirectoryError('Company not found in directory.', 404, 'COMPANY_NOT_FOUND');
  }

  const plan = await CompanyPrepPlan.findOne({
    ownerUserId: user._id,
    clerkUserId: user.clerkUserId,
    companySlug: slug,
  }).lean();

  return { plan: plan ? serializePrepPlan(plan) : null };
}

export async function generateCompanyPrepPlan(slug, user, input = {}) {
  if (!user?._id) {
    throw new CompanyDirectoryError('Authentication is required to generate preparation plans.', 401, 'UNAUTHORIZED');
  }

  await ensureCompaniesSeeded();
  const company = await Company.findOne({ slug }).lean();
  if (!company) {
    throw new CompanyDirectoryError('Company not found in directory.', 404, 'COMPANY_NOT_FOUND');
  }

  const resolved = await resolveCandidateResumeAndSignals(user, input.resumeId || 'active');
  const resolvedMeta = resolveCandidateBandAndTrack(resolved.signals, resolved.profile);
  const experienceBand = input.experienceBand || resolvedMeta.experienceBand;
  const careerTrack = input.careerTrack || resolvedMeta.careerTrack;
  const durationWeeks = [2, 4, 6].includes(Number(input.durationWeeks)) ? Number(input.durationWeeks) : 4;

  const baseline = buildDeterministicPrepPlan({
    company,
    targetRole: input.targetRole,
    experienceBand,
    careerTrack,
    durationWeeks,
    signals: resolved.signals,
    profile: resolved.profile,
  });

  let finalPlan = baseline;

  try {
    const prompt = [
      `Company: ${company.name} (${company.industry})`,
      `Company Tech Stack: ${(company.techStack || []).join(', ')}`,
      `Interview Style: ${company.interviewStyle || 'Coding + System Design + Behavioral'}`,
      `Target Role: ${baseline.targetRole}`,
      `Candidate Experience Band: ${experienceBand} years`,
      `Candidate Career Track: ${careerTrack === 'fresher' ? 'Fresher / First Job' : 'Experienced / Job Switcher'}`,
      `Requested Duration: ${durationWeeks} weeks (return exactly ${durationWeeks} weeks in weeklyPlan)`,
      `Candidate Skills: ${(resolved.signals.skills || []).join(', ') || 'none listed'}`,
      `Candidate Tools: ${(resolved.signals.tools || []).join(', ') || 'none listed'}`,
      `Projects Count: ${resolved.signals.counts?.projects ?? 0} | Experience Entries: ${resolved.signals.counts?.experience ?? 0}`,
      `Candidate Summary: ${resolved.signals.summary || 'Not provided'}`,
      `\nTailor the rounds, skillGapFocus, ${durationWeeks}-week checklist, resumeTweaks, and switcherOrFresherStrategy specifically to ${company.name}, ${baseline.targetRole}, and the ${careerTrack} track.`,
    ].join('\n');

    const aiRaw = await generateStructuredJson({
      systemInstruction:
        'You are a principal engineering hiring coach. Generate a crisp, realistic, company-specific preparation roadmap grounded ONLY in the provided candidate signals and company metadata. Do not fabricate candidate experience. For fresher track, emphasize fundamentals, projects, and practical coding; for switcher track, emphasize system architecture, production metrics, and bridging stack gaps. Return strict JSON matching the schema.',
      prompt,
      responseJsonSchema: AI_PREP_PLAN_JSON_SCHEMA,
      temperature: 0.2,
      maxOutputTokens: 3500,
    });

    const parsed = AiPrepPlanSchema.safeParse(aiRaw);
    if (parsed.success) {
      const ai = parsed.data;
      const rounds = ai.interviewRounds?.length
        ? ai.interviewRounds.map((r, i) => ({
            roundNumber: i + 1,
            name: clip(r.name, 140),
            focus: clip(r.focus, 360),
            tips: clip(r.tips, 360),
          }))
        : baseline.interviewRounds;

      const gaps = ai.skillGapFocus?.length
        ? ai.skillGapFocus.map((g) => ({
            skill: clip(g.skill, 80),
            priority: g.priority,
            status: g.status,
            actionTip: clip(g.actionTip, 360),
          }))
        : baseline.skillGapFocus;

      const weeks = ai.weeklyPlan?.length === durationWeeks
        ? ai.weeklyPlan.map((w, wIdx) => ({
            weekNumber: wIdx + 1,
            theme: clip(w.theme, 140),
            milestone: clip(w.milestone, 240),
            tasks: (w.tasks || []).slice(0, 4).map((t, tIdx) => ({
              id: `w${wIdx + 1}-t${tIdx + 1}`,
              title: clip(t.title, 220),
              category: clip(t.category, 60),
              resourceHint: clip(t.resourceHint, 220),
              completed: false,
            })),
          }))
        : baseline.weeklyPlan;

      finalPlan = {
        ...baseline,
        readinessScore: typeof ai.readinessScore === 'number'
          ? Math.max(10, Math.min(99, Math.round((baseline.readinessScore * 0.5) + (ai.readinessScore * 0.5))))
          : baseline.readinessScore,
        interviewRounds: rounds,
        skillGapFocus: gaps,
        weeklyPlan: weeks,
        resumeTweaks: ai.resumeTweaks?.length
          ? ai.resumeTweaks.slice(0, 5).map((t) => clip(t, 360))
          : baseline.resumeTweaks,
        switcherOrFresherStrategy: ai.switcherOrFresherStrategy
          ? clip(ai.switcherOrFresherStrategy, 800)
          : baseline.switcherOrFresherStrategy,
        analysisProvider: 'gemini',
      };
    }
  } catch (error) {
    console.warn('[CompanyPrepPlan] Falling back to deterministic prep plan:', error?.message || error);
  }

  const saved = await CompanyPrepPlan.findOneAndUpdate(
    {
      ownerUserId: user._id,
      clerkUserId: user.clerkUserId,
      companySlug: slug,
    },
    {
      $set: finalPlan,
      $setOnInsert: {
        ownerUserId: user._id,
        clerkUserId: user.clerkUserId,
      },
    },
    {
      upsert: true,
      returnDocument: 'after',
      runValidators: true,
      setDefaultsOnInsert: true,
    },
  ).lean();

  return {
    plan: serializePrepPlan(saved),
  };
}

export async function toggleCompanyPrepPlanTask(slug, taskId, completed, user) {
  if (!user?._id) {
    throw new CompanyDirectoryError('Authentication is required to update prep tasks.', 401, 'UNAUTHORIZED');
  }

  const planDoc = await CompanyPrepPlan.findOne({
    ownerUserId: user._id,
    clerkUserId: user.clerkUserId,
    companySlug: slug,
  });

  if (!planDoc) {
    throw new CompanyDirectoryError('No saved prep plan found for this company.', 404, 'PREP_PLAN_NOT_FOUND');
  }

  let matchedTask = null;
  for (const week of planDoc.weeklyPlan || []) {
    const found = (week.tasks || []).find((t) => t.id === taskId);
    if (found) {
      found.completed = Boolean(completed);
      matchedTask = found;
      break;
    }
  }

  if (!matchedTask) {
    throw new CompanyDirectoryError('Prep plan task not found.', 404, 'PREP_TASK_NOT_FOUND');
  }

  planDoc.markModified('weeklyPlan');
  await planDoc.save();

  return {
    plan: serializePrepPlan(planDoc.toObject()),
  };
}
