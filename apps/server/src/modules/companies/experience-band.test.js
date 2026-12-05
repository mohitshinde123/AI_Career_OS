import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateExperienceFit,
  evaluateResumeStyleForTrack,
  inferCareerTrack,
  isRoleFresherEligible,
  mapBandToExperienceLevel,
  mapExperienceLevelToBand,
  mapYearsToExperienceBand,
  parseRoleExperienceBand,
} from './experience-band.js';

test('experience level and years mapping aligns cleanly across all 4 bands', () => {
  assert.equal(mapExperienceLevelToBand('none'), '0-1');
  assert.equal(mapExperienceLevelToBand('under_1_year'), '0-1');
  assert.equal(mapExperienceLevelToBand('1_to_3_years'), '1-3');
  assert.equal(mapExperienceLevelToBand('3_to_5_years'), '3-5');
  assert.equal(mapExperienceLevelToBand('5_plus_years'), '5+');
  assert.equal(mapExperienceLevelToBand('prefer_not_to_say'), '');

  assert.equal(mapBandToExperienceLevel('0-1'), 'under_1_year');
  assert.equal(mapBandToExperienceLevel('1-3'), '1_to_3_years');
  assert.equal(mapBandToExperienceLevel('3-5'), '3_to_5_years');
  assert.equal(mapBandToExperienceLevel('5+'), '5_plus_years');

  assert.equal(mapYearsToExperienceBand(0), '0-1');
  assert.equal(mapYearsToExperienceBand(0.8), '0-1');
  assert.equal(mapYearsToExperienceBand(2.5), '1-3');
  assert.equal(mapYearsToExperienceBand(4), '3-5');
  assert.equal(mapYearsToExperienceBand(7), '5+');
});

test('inferCareerTrack prioritizes explicit track, student/graduate signals, and years of experience', () => {
  assert.equal(inferCareerTrack({ careerTrack: 'switcher', experienceBand: '0-1' }), 'switcher');
  assert.equal(inferCareerTrack({ currentStatus: 'student', experienceBand: '1-3' }), 'fresher');
  assert.equal(inferCareerTrack({ currentStatus: 'career_switcher', experienceBand: '0-1' }), 'switcher');
  assert.equal(inferCareerTrack({ experienceBand: '0-1', yearsOfExperience: 0 }), 'fresher');
  assert.equal(inferCareerTrack({ experienceBand: '3-5', yearsOfExperience: 4 }), 'switcher');
});

test('parseRoleExperienceBand and isRoleFresherEligible classify open roles accurately', () => {
  assert.equal(parseRoleExperienceBand('0–1 yrs', 'University Graduate SDE'), '0-1');
  assert.equal(parseRoleExperienceBand('1–3 yrs', 'Software Engineer I'), '1-3');
  assert.equal(parseRoleExperienceBand('2+ yrs', 'Backend Engineer'), '1-3');
  assert.equal(parseRoleExperienceBand('3+ yrs', 'Platform Engineer'), '3-5');
  assert.equal(parseRoleExperienceBand('3–6 yrs', 'Backend Engineer II'), '3-5');
  assert.equal(parseRoleExperienceBand('5+ yrs', 'Staff Infrastructure Engineer'), '5+');

  assert.equal(isRoleFresherEligible('0–1 yrs', 'Graduate Engineer'), true);
  assert.equal(isRoleFresherEligible('0–2 yrs', 'Associate Engineer'), true);
  assert.equal(isRoleFresherEligible('3–5 yrs', 'Senior Engineer'), false);
});

test('evaluateExperienceFit returns Perfect, Stretch, and Overqualified classifications', () => {
  const perfect = evaluateExperienceFit('1-3', '1-3', '1–3 yrs');
  assert.equal(perfect.status, 'perfect');
  assert.equal(perfect.label, 'Perfect Experience Fit');
  assert.equal(perfect.score, 100);

  const stretch = evaluateExperienceFit('0-1', '3-5', '3–5 yrs');
  assert.equal(stretch.status, 'stretch');
  assert.equal(stretch.label, 'Stretch Opportunity');
  assert.ok(stretch.score < 50);

  const over = evaluateExperienceFit('5+', '1-3', '1–3 yrs');
  assert.equal(over.status, 'overqualified');
  assert.equal(over.label, 'Overqualified / Junior Role');
  assert.ok(over.score < 100);
});

test('evaluateResumeStyleForTrack applies distinct Fresher vs Switcher criteria', () => {
  const fresherFeedback = evaluateResumeStyleForTrack({
    careerTrack: 'fresher',
    experienceBand: '0-1',
    signals: {
      counts: { projects: 1, experience: 0, bullets: 2, education: 1 },
      links: { githubUrl: '' },
      education: [{ qualification: 'B.Tech' }],
    },
  });
  assert.equal(fresherFeedback.track, 'fresher');
  assert.match(fresherFeedback.summary, /Fresher criteria/i);
  assert.ok(fresherFeedback.adjustments.some((a) => /GitHub/i.test(a)));

  const switcherFeedback = evaluateResumeStyleForTrack({
    careerTrack: 'switcher',
    experienceBand: '3-5',
    signals: {
      counts: { projects: 1, experience: 2, bullets: 6, education: 1 },
      links: { githubUrl: 'https://github.com/dev' },
      education: [],
    },
  });
  assert.equal(switcherFeedback.track, 'switcher');
  assert.match(switcherFeedback.summary, /Job Switcher criteria/i);
  assert.ok(switcherFeedback.strengths.length >= 2);
});
