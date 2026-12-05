/**
 * Deterministic Commercial Fit Engine (`ctcFit` & `noticeFit`) for Verified Proof Job Applications.
 *
 * Pure JS module (zero DB/DOM dependencies) so it can be unit-tested hermetically under `node --test`.
 */

export const FIT_STATUSES = Object.freeze([
  'aligned',
  'stretch',
  'above_budget',
  'negotiable',
  'unspecified',
]);

/**
 * Parses human-written compensation strings such as:
 *   "12-18 LPA", "₹15–22 LPA", "18 LPA", "10 to 14 LPA"
 * Returns `{ minLpa, maxLpa }` or `{ minLpa: null, maxLpa: null }` if unparseable.
 */
export function parseCompensationRangeLpa(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return { minLpa: null, maxLpa: null };

  // Avoid misinterpreting hourly/monthly USD/stipend figures unless LPA / lakh is present or plain small range
  const hasLpaUnit = /\b(lpa|lakhs?|lacs?)\b/i.test(text);
  const hasForeignCurrency = /\$|\busd\b|\beur\b|\bgbp\b|\/hr|\/month|per month/i.test(text);
  if (hasForeignCurrency && !hasLpaUnit) {
    return { minLpa: null, maxLpa: null };
  }

  const rangeMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:-|–|—|to)\s*(\d+(?:\.\d+)?)/i);
  if (rangeMatch) {
    const a = Number(rangeMatch[1]);
    const b = Number(rangeMatch[2]);
    if (Number.isFinite(a) && Number.isFinite(b) && a >= 0 && b >= 0 && a <= 500 && b <= 500) {
      return {
        minLpa: Math.min(a, b),
        maxLpa: Math.max(a, b),
      };
    }
  }

  const singleMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:lpa|lakhs?|lacs?)/i);
  if (singleMatch) {
    const val = Number(singleMatch[1]);
    if (Number.isFinite(val) && val >= 0 && val <= 500) {
      return { minLpa: val, maxLpa: val };
    }
  }

  return { minLpa: null, maxLpa: null };
}

/**
 * Computes CTC fit between a job posting and a candidate's ProofDossier commercial profile.
 */
export function computeCtcFit(job, dossier) {
  const candidateExpected = Number(dossier?.commercialProfile?.expectedCtcLpa);
  const candidateMin = Number(dossier?.commercialProfile?.minCtcLpa);
  const hasCandidateCtc = Number.isFinite(candidateExpected) && candidateExpected > 0;

  let jobMin = Number.isFinite(Number(job?.minCtcLpa)) && job?.minCtcLpa !== null ? Number(job.minCtcLpa) : null;
  let jobMax = Number.isFinite(Number(job?.maxCtcLpa)) && job?.maxCtcLpa !== null ? Number(job.maxCtcLpa) : null;

  if (jobMin === null && jobMax === null && job?.compensationRange) {
    const parsed = parseCompensationRangeLpa(job.compensationRange);
    jobMin = parsed.minLpa;
    jobMax = parsed.maxLpa;
  }

  if (!hasCandidateCtc || (jobMin === null && jobMax === null)) {
    return {
      status: 'unspecified',
      label: 'Compensation not specified',
      candidateExpectedLpa: hasCandidateCtc ? candidateExpected : null,
      jobMinLpa: jobMin,
      jobMaxLpa: jobMax,
      deltaLpa: null,
    };
  }

  const upperBound = jobMax !== null ? jobMax : jobMin;
  const lowerBound = jobMin !== null ? jobMin : jobMax;

  if (candidateExpected <= upperBound) {
    return {
      status: 'aligned',
      label: candidateExpected >= lowerBound
        ? `Within budget (${candidateExpected} LPA vs ${lowerBound}–${upperBound} LPA)`
        : `Under budget (${candidateExpected} LPA vs up to ${upperBound} LPA)`,
      candidateExpectedLpa: candidateExpected,
      jobMinLpa: lowerBound,
      jobMaxLpa: upperBound,
      deltaLpa: Number((candidateExpected - upperBound).toFixed(1)),
    };
  }

  const stretchLimit = upperBound * 1.15;
  const minFitsBudget = Number.isFinite(candidateMin) && candidateMin > 0 && candidateMin <= upperBound;
  if (candidateExpected <= stretchLimit || minFitsBudget) {
    return {
      status: 'stretch',
      label: `Slight stretch (${candidateExpected} LPA vs ${upperBound} LPA max)`,
      candidateExpectedLpa: candidateExpected,
      jobMinLpa: lowerBound,
      jobMaxLpa: upperBound,
      deltaLpa: Number((candidateExpected - upperBound).toFixed(1)),
    };
  }

  return {
    status: 'above_budget',
    label: `Above budget (${candidateExpected} LPA vs ${upperBound} LPA max)`,
    candidateExpectedLpa: candidateExpected,
    jobMinLpa: lowerBound,
    jobMaxLpa: upperBound,
    deltaLpa: Number((candidateExpected - upperBound).toFixed(1)),
  };
}

/**
 * Computes notice-period fit between a job posting and a candidate's ProofDossier commercial profile.
 */
export function computeNoticeFit(job, dossier) {
  const rawNotice = dossier?.commercialProfile?.noticePeriodDays;
  const candidateNotice = rawNotice !== null && rawNotice !== undefined && rawNotice !== ''
    ? Number(rawNotice)
    : null;
  const hasCandidateNotice = Number.isFinite(candidateNotice) && candidateNotice >= 0;

  const rawMaxNotice = job?.maxNoticePeriodDays;
  const jobMaxNotice = rawMaxNotice !== null && rawMaxNotice !== undefined && rawMaxNotice !== ''
    ? Number(rawMaxNotice)
    : null;
  const hasJobMaxNotice = Number.isFinite(jobMaxNotice) && jobMaxNotice >= 0;

  if (!hasCandidateNotice) {
    return {
      status: 'unspecified',
      label: 'Notice period not specified',
      candidateNoticeDays: null,
      jobMaxNoticeDays: hasJobMaxNotice ? jobMaxNotice : null,
      deltaDays: null,
    };
  }

  // If the job did not specify a hard notice cap, classify immediate/short notice clearly.
  if (!hasJobMaxNotice) {
    if (candidateNotice <= 30) {
      return {
        status: 'aligned',
        label: candidateNotice === 0
          ? 'Immediate joiner (0 days)'
          : `Fast availability (${candidateNotice} days notice)`,
        candidateNoticeDays: candidateNotice,
        jobMaxNoticeDays: null,
        deltaDays: null,
      };
    }
    return {
      status: 'negotiable',
      label: `${candidateNotice} days notice (job cap not specified)`,
      candidateNoticeDays: candidateNotice,
      jobMaxNoticeDays: null,
      deltaDays: null,
    };
  }

  const deltaDays = candidateNotice - jobMaxNotice;
  if (candidateNotice <= jobMaxNotice) {
    return {
      status: 'aligned',
      label: candidateNotice === 0
        ? `Immediate joiner (<= ${jobMaxNotice}d cap)`
        : `Fits timeline (${candidateNotice}d vs ${jobMaxNotice}d max)`,
      candidateNoticeDays: candidateNotice,
      jobMaxNoticeDays: jobMaxNotice,
      deltaDays,
    };
  }

  if (deltaDays <= 15) {
    return {
      status: 'negotiable',
      label: `Negotiable (${candidateNotice}d vs ${jobMaxNotice}d max)`,
      candidateNoticeDays: candidateNotice,
      jobMaxNoticeDays: jobMaxNotice,
      deltaDays,
    };
  }

  return {
    status: 'above_budget',
    label: `Exceeds notice cap (${candidateNotice}d vs ${jobMaxNotice}d max)`,
    candidateNoticeDays: candidateNotice,
    jobMaxNoticeDays: jobMaxNotice,
    deltaDays,
  };
}

export function computeCommercialFit(job, dossier) {
  const ctcFit = computeCtcFit(job, dossier);
  const noticeFit = computeNoticeFit(job, dossier);
  return { ctcFit, noticeFit };
}
