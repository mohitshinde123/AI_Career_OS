export const EXPERIENCE_BAND_VALUES = Object.freeze(['0-1', '1-3', '3-5', '5+']);
export const CAREER_TRACK_VALUES = Object.freeze(['fresher', 'switcher']);

export const EXPERIENCE_BAND_LABELS = Object.freeze({
  '0-1': '0–1 yrs (Fresher)',
  '1-3': '1–3 yrs',
  '3-5': '3–5 yrs',
  '5+': '5+ yrs',
});

export const CAREER_TRACK_LABELS = Object.freeze({
  fresher: 'Fresher / First Job',
  switcher: 'Experienced / Job Switch',
});

const BAND_ORDER = Object.freeze({
  '0-1': 0,
  '1-3': 1,
  '3-5': 2,
  '5+': 3,
});

export function mapExperienceLevelToBand(experienceLevel = '') {
  const normalized = String(experienceLevel || '').trim().toLowerCase();
  if (!normalized || normalized === 'prefer_not_to_say') return '';
  if (normalized === 'none' || normalized === 'under_1_year') return '0-1';
  if (normalized === '1_to_3_years') return '1-3';
  if (normalized === '3_to_5_years') return '3-5';
  if (normalized === '5_plus_years') return '5+';
  if (/(0[-– ]1|fresher|intern|student|entry|new grad|none|under_1)/i.test(normalized)) return '0-1';
  if (/(1[-– ]3|1[-– ]2|junior|early)/i.test(normalized)) return '1-3';
  if (/(3[-– ]5|2[-– ]4|2[-– ]5|mid)/i.test(normalized)) return '3-5';
  if (/(5\+|6\+|senior|staff|principal|lead)/i.test(normalized)) return '5+';
  return '';
}

export function mapBandToExperienceLevel(band = '') {
  switch (band) {
    case '0-1':
      return 'under_1_year';
    case '1-3':
      return '1_to_3_years';
    case '3-5':
      return '3_to_5_years';
    case '5+':
      return '5_plus_years';
    default:
      return undefined;
  }
}

export function mapBandToDefaultYears(band = '') {
  switch (band) {
    case '0-1':
      return 0.5;
    case '1-3':
      return 2;
    case '3-5':
      return 4;
    case '5+':
      return 6;
    default:
      return 0;
  }
}

export function mapYearsToExperienceBand(years = 0) {
  const num = Number(years);
  if (!Number.isFinite(num) || num <= 1) return '0-1';
  if (num <= 3) return '1-3';
  if (num <= 5) return '3-5';
  return '5+';
}

export function inferCareerTrack({
  careerTrack = '',
  experienceBand = '',
  yearsOfExperience = 0,
  currentStatus = '',
  mainGoal = '',
} = {}) {
  if (CAREER_TRACK_VALUES.includes(careerTrack)) {
    return careerTrack;
  }
  if (currentStatus === 'student' || currentStatus === 'recent_graduate') {
    return 'fresher';
  }
  if (currentStatus === 'career_switcher') {
    return 'switcher';
  }
  if (experienceBand === '0-1') {
    return 'fresher';
  }
  if (Number(yearsOfExperience) > 1 || experienceBand === '1-3' || experienceBand === '3-5' || experienceBand === '5+') {
    return 'switcher';
  }
  if (mainGoal === 'senior_growth' && currentStatus === 'employed') {
    return 'switcher';
  }
  return 'fresher';
}

export function parseRoleExperienceNumbers(experienceText = '', roleTitle = '') {
  const combined = `${experienceText || ''} ${roleTitle || ''}`.toLowerCase();
  const expOnly = String(experienceText || '').trim().toLowerCase();

  if (/\b(intern|fresher|new grad|graduate|campus|entry[- ]?level)\b/i.test(expOnly)) {
    return { minYears: 0, maxYears: 1 };
  }

  const rangeMatch = expOnly.match(/(\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(\d+(?:\.\d+)?)/i);
  if (rangeMatch) {
    return {
      minYears: Number(rangeMatch[1]),
      maxYears: Number(rangeMatch[2]),
    };
  }

  const plusMatch = expOnly.match(/(\d+(?:\.\d+)?)\s*\+/i);
  if (plusMatch) {
    const min = Number(plusMatch[1]);
    const max = min <= 1 ? 2 : min <= 2 ? 3 : min <= 4 ? 5 : Math.max(min + 3, 8);
    return { minYears: min, maxYears: max };
  }

  const singleMatch = expOnly.match(/(\d+(?:\.\d+)?)/);
  if (singleMatch) {
    const val = Number(singleMatch[1]);
    return { minYears: val, maxYears: val + 1 };
  }

  if (/\b(intern|fresher|new grad|graduate|entry)\b/i.test(combined)) {
    return { minYears: 0, maxYears: 1 };
  }
  if (/\b(staff|principal|architect|lead)\b/i.test(combined)) {
    return { minYears: 5, maxYears: 10 };
  }
  if (/\b(senior|sr\.?|iii|l5)\b/i.test(combined)) {
    return { minYears: 4, maxYears: 7 };
  }
  return { minYears: 1, maxYears: 3 };
}

export function parseRoleExperienceBand(experienceText = '', roleTitle = '') {
  const { minYears, maxYears } = parseRoleExperienceNumbers(experienceText, roleTitle);
  if (minYears <= 0 || (minYears <= 1 && maxYears <= 1.5)) return '0-1';
  if (minYears <= 2 && maxYears <= 4) return '1-3';
  if (minYears <= 4 && maxYears <= 6) return '3-5';
  if (minYears >= 5 || maxYears >= 7) return '5+';
  if (minYears >= 3) return '3-5';
  return '1-3';
}

export function isRoleFresherEligible(experienceText = '', roleTitle = '', parsedBand = '') {
  const band = parsedBand || parseRoleExperienceBand(experienceText, roleTitle);
  if (band === '0-1') return true;
  const { minYears } = parseRoleExperienceNumbers(experienceText, roleTitle);
  return minYears === 0;
}

export function evaluateExperienceFit(candidateBand = '0-1', roleBand = '1-3', roleExperienceText = '') {
  const safeCandBand = EXPERIENCE_BAND_VALUES.includes(candidateBand) ? candidateBand : '0-1';
  const safeRoleBand = EXPERIENCE_BAND_VALUES.includes(roleBand) ? roleBand : '1-3';
  const candIdx = BAND_ORDER[safeCandBand];
  const roleIdx = BAND_ORDER[safeRoleBand];
  const { minYears } = parseRoleExperienceNumbers(roleExperienceText, '');

  if (candIdx === roleIdx || (candIdx === 0 && minYears === 0)) {
    return {
      label: 'Perfect Experience Fit',
      status: 'perfect',
      score: 100,
      candidateBand: safeCandBand,
      roleBand: safeRoleBand,
    };
  }

  if (roleIdx > candIdx) {
    const gap = roleIdx - candIdx;
    return {
      label: 'Stretch Opportunity',
      status: 'stretch',
      score: gap === 1 ? 68 : 38,
      candidateBand: safeCandBand,
      roleBand: safeRoleBand,
    };
  }

  const overGap = candIdx - roleIdx;
  return {
    label: 'Overqualified / Junior Role',
    status: 'overqualified',
    score: overGap === 1 ? 74 : 50,
    candidateBand: safeCandBand,
    roleBand: safeRoleBand,
  };
}

export function evaluateResumeStyleForTrack({
  careerTrack = 'fresher',
  experienceBand = '0-1',
  signals = {},
} = {}) {
  const track = CAREER_TRACK_VALUES.includes(careerTrack) ? careerTrack : 'fresher';
  const band = EXPERIENCE_BAND_VALUES.includes(experienceBand) ? experienceBand : '0-1';
  const projectCount = Number(signals?.counts?.projects ?? 0);
  const expCount = Number(signals?.counts?.experience ?? 0);
  const bulletCount = Number(signals?.counts?.bullets ?? 0);
  const hasGithub = Boolean(signals?.links?.githubUrl || signals?.links?.portfolioUrl);
  const hasEducation = Number(signals?.counts?.education ?? 0) > 0;
  const hasGrade = Array.isArray(signals?.education) && signals.education.some((e) => Boolean(e?.grade));

  const strengths = [];
  const adjustments = [];

  if (track === 'fresher') {
    if (projectCount >= 2) {
      strengths.push(`${projectCount} hands-on projects build strong practical proof for ${EXPERIENCE_BAND_LABELS[band]} screening.`);
    } else {
      adjustments.push('Add at least 2–3 deployed capstone or full-stack projects with clear problem-solution-impact bullets.');
    }

    if (hasGithub) {
      strengths.push('GitHub/portfolio link is visible for rapid engineering recruiter verification.');
    } else {
      adjustments.push('Include clickable GitHub and live demo URLs at the top of your resume and project headers.');
    }

    if (hasEducation) {
      if (!hasGrade) {
        adjustments.push('For fresher screening, include your graduation year and CGPA/percentage if ≥ 7.0 / 70%.');
      } else {
        strengths.push('Education and academic score are clearly surfaced for campus/off-campus filters.');
      }
    } else {
      adjustments.push('Add your degree, institution, and graduation year prominently near the top or education section.');
    }

    if (expCount === 0) {
      adjustments.push('Frame internships, open-source PRs, or hackathon builds under Experience/Projects with measurable outcomes.');
    }

    return {
      track: 'fresher',
      trackLabel: CAREER_TRACK_LABELS.fresher,
      band,
      summary:
        'Evaluated with Fresher criteria: projects depth, internships/hackathons, core CS fundamentals, and verifiable GitHub/live proof.',
      strengths: strengths.slice(0, 3),
      adjustments: adjustments.slice(0, 3),
    };
  }

  // Switcher / Experienced track
  if (expCount >= 1) {
    strengths.push(`Experience section (${expCount} role${expCount === 1 ? '' : 's'}) establishes real production delivery context.`);
  } else {
    adjustments.push('Surface prior production roles or client ownership clearly so hiring managers see lateral readiness.');
  }

  if (bulletCount >= 4) {
    strengths.push('Structured work bullets give interviewers concrete scope and execution signals.');
  } else {
    adjustments.push('Expand your recent role with 3–5 quantified bullets showing latency, scale, revenue, or reliability impact.');
  }

  adjustments.push(
    'Highlight architectural ownership, cross-team collaboration, and a concise 2-line transition summary bridging your past stack to the target role.',
  );

  return {
    track: 'switcher',
    trackLabel: CAREER_TRACK_LABELS.switcher,
    band,
    summary:
      'Evaluated with Experienced / Job Switcher criteria: quantified production impact, system ownership, scale metrics, and transition narrative.',
    strengths: strengths.slice(0, 3),
    adjustments: adjustments.slice(0, 3),
  };
}
