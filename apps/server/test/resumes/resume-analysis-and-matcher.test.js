import test from 'node:test';
import assert from 'node:assert/strict';

import {
  extractResumeSignals,
  inferYearsOfExperience,
} from '../../src/modules/resumes/resume-signal-extractor.js';
import {
  DeepAnalysisRequestSchema,
  computeDeterministicResumeAnalysis,
} from '../../src/modules/resumes/resume-analysis.service.js';
import {
  AnalyzeJobMatcherJdSchema,
  computeDeterministicJobMatch,
  determineReadinessLevel,
} from '../../src/modules/resumes/job-matcher.service.js';

const SAMPLE_RESUME = {
  _id: '507f1f77bcf86cd799439011',
  title: 'Backend Engineer Resume',
  targetRole: {
    roleTitle: 'Backend Software Engineer',
  },
  draftContent: {
    personalInfo: {
      fullName: 'Aarav Sharma',
      email: 'aarav@example.com',
      phone: '+91 9876543210',
      location: 'Bengaluru, IN',
      githubUrl: 'https://github.com/aarav',
      linkedinUrl: 'https://linkedin.com/in/aarav',
    },
    summary: 'Backend software engineer focused on Node.js APIs, PostgreSQL query optimization, and Redis caching for fintech platforms.',
    experience: [
      {
        entryId: 'exp-1',
        jobTitle: 'Software Engineer',
        company: 'FinStack',
        startDate: '2023-01',
        endDate: '2025-01',
        bullets: [
          'Worked on payment APIs and backend services for checkout flows.',
          'Reduced database p95 query latency by 42% using PostgreSQL composite indexes and Redis caching.',
        ],
      },
    ],
    projects: [
      {
        entryId: 'proj-1',
        name: 'Distributed Task Queue',
        technologies: ['Node.js', 'Redis', 'Docker'],
        bullets: ['Built retry workers handling 5k jobs/min using Node.js and Redis streams.'],
      },
    ],
    skills: [
      { name: 'Node.js' },
      { name: 'Express' },
      { name: 'PostgreSQL' },
      { name: 'Redis' },
      { name: 'Docker' },
      { name: 'REST APIs' },
    ],
    education: [
      {
        entryId: 'edu-1',
        institution: 'NIT Karnataka',
        qualification: 'B.Tech Computer Science',
        endDate: '2022-05',
      },
    ],
  },
};

test('extractResumeSignals pulls skills, years, domains, and bullet pointers from active resume', () => {
  const signals = extractResumeSignals(SAMPLE_RESUME);
  assert.equal(signals.source, 'resume');
  assert.ok(signals.skills.includes('Node.js'));
  assert.ok(signals.skills.includes('PostgreSQL'));
  assert.ok(signals.yearsOfExperience >= 1.9);
  assert.ok(signals.projectDomains.includes('Backend & APIs'));
  assert.equal(signals.bulletPoints.length, 3);
  assert.equal(signals.bulletPoints[0].section, 'experience');
  assert.equal(signals.bulletPoints[0].entryId, 'exp-1');
  assert.equal(signals.bulletPoints[0].bulletIndex, 0);
});

test('extractResumeSignals falls back cleanly to CareerProfile when no resume exists', () => {
  const signals = extractResumeSignals(null, {
    profile: {
      fullName: 'Meera Nair',
      targetRole: 'Full-Stack Developer',
      experienceLevel: '1-2 years',
      skills: ['React', 'JavaScript', 'MongoDB'],
      headline: 'Built React SaaS dashboard and REST APIs',
      bio: 'Shipping MERN applications',
    },
    careerGoal: {
      roleTitle: 'Full-Stack Developer',
    },
  });
  assert.equal(signals.source, 'profile');
  assert.ok(signals.skills.includes('React'));
  assert.ok(signals.skills.includes('MongoDB'));
  assert.equal(signals.yearsOfExperience, 1.5);
  assert.ok(signals.targetRoles.includes('Full-Stack Developer'));
  assert.equal(inferYearsOfExperience({ experienceLevel: 'senior' }), 5);
});

test('computeDeterministicResumeAnalysis scores, audits sections, and rewrites weak bullets without inventing fake metrics', () => {
  const signals = extractResumeSignals(SAMPLE_RESUME);
  const analysis = computeDeterministicResumeAnalysis({
    signals,
    resumeContent: SAMPLE_RESUME.draftContent,
    targetRoleTitle: 'Backend Software Engineer',
  });

  assert.ok(analysis.overallScore >= 0 && analysis.overallScore <= 100);
  assert.equal(Object.keys(analysis.subScores).length, 4);
  assert.equal(analysis.sectionAudit.length, 5);
  assert.ok(analysis.bulletRewrites.length >= 1);

  const weakRewrite = analysis.bulletRewrites.find((rw) => rw.before.startsWith('Worked on payment APIs'));
  assert.ok(weakRewrite, 'Weak opener bullet should be targeted for rewrite');
  assert.match(weakRewrite.after, /^Engineered /);
  assert.ok(weakRewrite.after.includes('[X%]'), 'Should use [X%] placeholder instead of fabricating numbers');

  assert.ok(Array.isArray(analysis.missingKeywords.criticalSkills));
  assert.ok(Array.isArray(analysis.priorityActionPlan));
  for (let i = 1; i < analysis.priorityActionPlan.length; i += 1) {
    assert.ok(analysis.priorityActionPlan[i - 1].impactPoints >= analysis.priorityActionPlan[i].impactPoints);
  }
});

test('computeDeterministicJobMatch computes 3-factor breakdown, mustHave vs niceToHave, and readiness thresholds', () => {
  const signals = extractResumeSignals(SAMPLE_RESUME);
  const jd = `
    We are hiring a Backend Software Engineer (2+ years experience).
    Requirements:
    - Strong experience with Node.js, PostgreSQL, Redis, REST APIs, and System Design.
    - Production experience with Kubernetes and Kafka.
    Nice to have:
    - Docker and CI/CD automation.
  `;

  const match = computeDeterministicJobMatch({
    signals,
    jobDescription: jd,
    targetRoleTitle: 'Backend Software Engineer',
    jobMeta: { employerName: 'Razorpay' },
  });

  assert.ok(match.overallMatchScore >= 0 && match.overallMatchScore <= 100);
  assert.ok(match.breakdown.skillsMatch >= 0 && match.breakdown.skillsMatch <= 100);
  assert.ok(match.breakdown.experienceMatch >= 0 && match.breakdown.experienceMatch <= 100);
  assert.ok(match.breakdown.projectDomainMatch >= 0 && match.breakdown.projectDomainMatch <= 100);
  assert.ok(match.matchedSkills.includes('Node.js'));
  assert.ok(match.missingSkills.mustHave.includes('Kubernetes'));
  assert.ok(match.whyYouFit.length >= 1);
  assert.ok(match.tailoringTips.length >= 1);
  assert.equal(match.experienceBand, '1-3');
  assert.equal(match.careerTrack, 'switcher');
  assert.equal(match.experienceFit?.status, 'perfect');
  assert.equal(match.resumeStyleFeedback?.track, 'switcher');

  assert.equal(determineReadinessLevel(80, 1), 'Ready to Apply');
  assert.equal(determineReadinessLevel(82, 2), 'Strong with Minor Tweaks');
  assert.equal(determineReadinessLevel(60, 3), 'Strong with Minor Tweaks');
  assert.equal(determineReadinessLevel(40, 4), 'Upskill First');
});

test('extractResumeSignals prioritizes saved profile experienceBand/careerTrack and evaluates fresher resume style', () => {
  const fresherSignals = extractResumeSignals(null, {
    profile: {
      fullName: 'Riya Verma',
      targetRole: 'Frontend Engineer',
      experienceBand: '0-1',
      careerTrack: 'fresher',
      skills: ['React', 'JavaScript'],
      headline: 'CS graduate building web apps',
    },
  });
  assert.equal(fresherSignals.experienceBand, '0-1');
  assert.equal(fresherSignals.careerTrack, 'fresher');

  const fresherMatch = computeDeterministicJobMatch({
    signals: fresherSignals,
    jobDescription: 'Hiring Senior Frontend Engineer (4+ years) with React, TypeScript, and Next.js.',
    targetRoleTitle: 'Frontend Engineer',
    jobMeta: { employerName: 'Google' },
  });
  assert.equal(fresherMatch.experienceBand, '0-1');
  assert.equal(fresherMatch.careerTrack, 'fresher');
  assert.equal(fresherMatch.experienceFit?.status, 'stretch');
  assert.equal(fresherMatch.resumeStyleFeedback?.track, 'fresher');
  assert.match(fresherMatch.resumeStyleFeedback?.summary, /Fresher criteria/i);
});

test('Zod request schemas reject malformed payloads cleanly', () => {
  assert.throws(() => AnalyzeJobMatcherJdSchema.parse({ jobDescription: 'too short' }));
  const validJd = AnalyzeJobMatcherJdSchema.parse({
    jobTitle: 'Full-Stack Developer',
    jobDescription: 'Looking for a Full-Stack Developer skilled in React, Node.js, Express, and MongoDB.',
  });
  assert.equal(validJd.resumeId, 'active');

  assert.throws(() => DeepAnalysisRequestSchema.parse({ unexpectedField: true }));
});
