import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractJobSkills,
  getCompanyMonogram,
  inferAtsSource,
  inferJobDepartment,
  inferJobRegion,
  scoreAndSortJobs,
} from './jobMatcher.js';

test('extractJobSkills extracts real technical skills and ignores department-only labels', () => {
  const skills = extractJobSkills(
    'Senior Full-Stack Engineer (React + Node.js)',
    'Build distributed APIs with TypeScript, PostgreSQL, Docker, and AWS.',
    ['Engineering', 'Sales', 'Redis'],
  );

  assert.ok(skills.includes('React'));
  assert.ok(skills.includes('Node.js'));
  assert.ok(skills.includes('TypeScript'));
  assert.ok(skills.includes('PostgreSQL'));
  assert.ok(skills.includes('Docker'));
  assert.ok(skills.includes('AWS'));
  assert.ok(skills.includes('Redis'));
  assert.equal(skills.includes('Engineering'), false);
  assert.equal(skills.includes('Sales'), false);
});

test('scoreAndSortJobs gives Engineering roles >0% match and ranks them above Sales roles and unsorted company dumps', () => {
  const jobs = [
    {
      id: 'sales-1',
      employerName: 'Vanta',
      title: 'Account Executive (Australia)',
      location: 'Sydney, Australia',
      workMode: 'hybrid',
      description: 'Own enterprise outbound quota across APAC.',
      requiredSkills: ['Sales'],
      publishedAt: '2026-12-04T10:00:00.000Z',
    },
    {
      id: 'eng-older',
      employerName: 'Vercel',
      title: 'Frontend Engineer',
      location: 'Remote - US',
      workMode: 'remote',
      description: 'Build fast interfaces with React, TypeScript, and Tailwind CSS.',
      requiredSkills: ['Engineering'],
      publishedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: 'eng-best',
      employerName: 'Linear',
      title: 'Full-Stack Software Engineer',
      location: 'San Francisco, US',
      workMode: 'remote',
      description: 'Ship TypeScript, React, Node.js, and PostgreSQL features.',
      requiredSkills: [],
      publishedAt: '2026-12-03T10:00:00.000Z',
    },
    {
      id: 'eng-zero-overlap',
      employerName: 'Vanta',
      title: 'Rust Systems Engineer',
      location: 'New York, US',
      workMode: 'onsite',
      description: 'Low-level Rust and Linux kernel tooling.',
      requiredSkills: ['Rust', 'Linux'],
      publishedAt: '2026-12-04T12:00:00.000Z',
    },
  ];

  const userSkills = ['TypeScript', 'React', 'Node.js', 'PostgreSQL'];
  const ranked = scoreAndSortJobs(jobs, userSkills, 'Engineering', 'best_match');

  // Linear matches 4/4 = 100%, Vercel matches 2/3 = 67%, Rust Eng is 0% but Engineering, Account Executive is 0% Sales
  assert.equal(ranked[0].id, 'eng-best');
  assert.equal(ranked[0].matchPercent, 100);
  assert.deepEqual(ranked[0].matchedSkills, ['TypeScript', 'React', 'Node.js', 'PostgreSQL']);
  assert.equal(ranked[1].id, 'eng-older');
  assert.ok(ranked[1].matchPercent > 0);
  assert.equal(ranked[2].id, 'eng-zero-overlap');
  assert.equal(ranked[2].department, 'Engineering');
  assert.equal(ranked[3].id, 'sales-1');
  assert.equal(ranked[3].department, 'Sales');
  assert.equal(ranked[3].matchPercent, 0);
});

test('inferJobDepartment, inferJobRegion, inferAtsSource, and getCompanyMonogram handle real job inputs', () => {
  assert.equal(inferJobDepartment('Account Executive (Australia)', 'Quota sales'), 'Sales');
  assert.equal(inferJobDepartment('Staff Backend Engineer', 'Go and PostgreSQL'), 'Engineering');
  assert.equal(inferJobDepartment('Senior Product Designer', 'Figma systems'), 'Design');
  assert.equal(inferJobRegion('Bengaluru, India', 'hybrid'), 'APAC');
  assert.equal(inferJobRegion('London, UK', 'hybrid'), 'Europe');
  assert.equal(inferJobRegion('San Francisco, CA', 'onsite'), 'US');
  assert.equal(inferAtsSource('https://boards.greenhouse.io/vercel/jobs/123'), 'Greenhouse');
  assert.equal(inferAtsSource('https://jobs.lever.co/stripe/456'), 'Lever');
  assert.equal(getCompanyMonogram('Linear Labs'), 'LL');
  assert.equal(getCompanyMonogram('Vercel'), 'VE');
});
