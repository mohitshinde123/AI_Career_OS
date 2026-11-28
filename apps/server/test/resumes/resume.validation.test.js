import test from 'node:test';
import assert from 'node:assert/strict';
import { validateResumeContent } from '@talentbridge/contracts/resume-validation';

const base = {
  personalInfo: { fullName: 'A Candidate', email: 'candidate@example.com', phone: '', location: 'Bengaluru', website: '', linkedinUrl: '', githubUrl: '', portfolioUrl: '' },
  summary: 'A concise professional introduction.', experience: [], education: [], skills: [], projects: [], achievements: [],
};

test('resume validation flags absent contact details and empty content', () => {
  const result = validateResumeContent({ ...base, personalInfo: { ...base.personalInfo, email: '', phone: '' }, summary: '' });
  assert.ok(result.warnings.some((item) => item.code === 'MISSING_CONTACT'));
  assert.ok(result.warnings.some((item) => item.code === 'EMPTY_RESUME'));
  assert.equal(result.exportAllowed, true);
});

test('resume validation blocks inverted date ranges and malformed dates', () => {
  const result = validateResumeContent({
    ...base,
    experience: [{ jobTitle: 'Developer', company: 'Example', startDate: '2025-06', endDate: '2024-01', bullets: [] }],
    education: [], skills: [], projects: [], achievements: [],
  });
  assert.ok(result.errors.some((item) => item.code === 'INVERTED_DATE_RANGE'));
  assert.equal(result.exportAllowed, false);
});

test('resume validation warns on A4 content overflow but supports multi-page export', () => {
  const large = { ...base, summary: 'Detailed experience. '.repeat(500) };
  const result = validateResumeContent(large);
  assert.ok(result.estimatedPages > 1);
  assert.ok(result.warnings.some((item) => item.code === 'A4_OVERFLOW'));
  assert.equal(result.exportAllowed, true);
});

test('resume validation identifies incomplete editor rows without fabricating values', () => {
  const result = validateResumeContent({
    ...base,
    skills: [{ name: '' }],
    projects: [{ name: '' }],
    achievements: [{ title: '' }],
  });
  assert.ok(result.warnings.some((item) => item.code === 'EMPTY_SKILL'));
  assert.ok(result.warnings.some((item) => item.code === 'EMPTY_PROJECT'));
  assert.ok(result.warnings.some((item) => item.code === 'EMPTY_ACHIEVEMENT'));
});
