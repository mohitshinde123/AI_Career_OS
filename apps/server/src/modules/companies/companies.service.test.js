import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COMPANY_SEED_DATA,
  mergeSeedRolesWithExisting,
} from './companies.seed.js';
import {
  companyRecommendationsQuerySchema,
  companySlugParamSchema,
  createCompanyReviewSchema,
  generateCompanyPrepPlanSchema,
  listCompaniesQuerySchema,
  togglePrepTaskSchema,
} from './companies.schemas.js';
import {
  computeUpdatedReviewMetrics,
  filterAndSortCompanies,
  scoreCompanyForCandidate,
  serializeCompanyDetail,
  serializeCompanySummary,
} from './companies.service.js';
import { buildDeterministicPrepPlan } from './companies.prep-plan.service.js';
import {
  companiesRouter,
  companyPrepPlanAiRateLimiter,
  createCompanyPrepPlanRateLimiter,
} from './companies.routes.js';

test('company prep-plan AI limiter is wired before generation, isolates users, and returns Retry-After', async () => {
  const bucketHits = new Map();
  const testStore = {
    localKeys: false,
    prefix: 'company-test:',
    init() {},
    async increment(key) {
      const totalHits = (bucketHits.get(key) || 0) + 1;
      bucketHits.set(key, totalHits);
      return { totalHits, resetTime: new Date(Date.now() + 60_000) };
    },
    async decrement() {},
    async resetKey() {},
  };
  const limiter = createCompanyPrepPlanRateLimiter({
    limit: 1,
    windowMs: 60_000,
    store: testStore,
  });
  const registeredRoute = companiesRouter.stack.find(
    (layer) => layer.route?.path === '/:slug/prep-plan' && layer.route.methods.post,
  )?.route;
  assert.ok(registeredRoute);
  const registeredHandlers = registeredRoute.stack.map((layer) => layer.handle);
  assert.ok(registeredHandlers.indexOf(companyPrepPlanAiRateLimiter) >= 0);
  assert.ok(
    registeredHandlers.indexOf(companyPrepPlanAiRateLimiter) < registeredHandlers.length - 1,
    'AI rate limiter must run before the prep-plan handler',
  );

  let generationCalls = 0;
  async function send(userId) {
    const req = {
      app: { get: () => 0 },
      baseUrl: '/api/v1/companies',
      headers: {},
      ip: '192.0.2.10',
      method: 'POST',
      originalUrl: '/api/v1/companies/acme/prep-plan',
      path: '/acme/prep-plan',
      requestId: 'req-company-limit',
      talentBridgeUser: { _id: userId },
      url: '/acme/prep-plan',
    };
    return new Promise((resolve, reject) => {
      const res = {
        headers: {},
        setHeader(name, value) { this.headers[name] = value; },
        status(code) { this.statusCode = code; return this; },
        json(body) {
          this.body = body;
          return resolve(this);
        },
      };
      limiter(req, res, (error) => {
        if (error) return reject(error);
        generationCalls += 1;
        return resolve(res);
      });
    });
  }

  await send('user-1');
  const blocked = await send('user-1');
  await send('user-2');

  assert.equal(generationCalls, 2);
  assert.equal(blocked.statusCode, 429);
  assert.equal(blocked.body.error.code, 'COMPANY_PREP_PLAN_RATE_LIMITED');
  assert.ok(Number(blocked.headers['Retry-After']) > 0);
  assert.equal(bucketHits.size, 2, 'different authenticated users use different buckets');
});

test('COMPANY_SEED_DATA has 24-30 unique companies with hiringExperienceBands, interviewStyle, and fresher roles', () => {
  assert.ok(COMPANY_SEED_DATA.length >= 24 && COMPANY_SEED_DATA.length <= 30);
  const slugs = new Set(COMPANY_SEED_DATA.map((c) => c.slug));
  assert.equal(slugs.size, COMPANY_SEED_DATA.length);

  for (const name of ['Google', 'Microsoft', 'Stripe', 'TCS', 'Infosys', 'Razorpay', 'Zerodha', 'Swiggy', 'Zoho']) {
    assert.ok(COMPANY_SEED_DATA.some((c) => c.name === name), `Missing seeded employer: ${name}`);
  }

  let fresherCompanyCount = 0;
  for (const company of COMPANY_SEED_DATA) {
    assert.ok(company.techStack.length >= 3);
    assert.ok(company.benefits.length >= 4);
    assert.ok(company.openRoles.length >= 2);
    assert.ok(company.reviews.length >= 1);
    assert.ok(company.salaryInsights.length >= 2);
    assert.ok(Array.isArray(company.hiringExperienceBands) && company.hiringExperienceBands.length >= 1);
    assert.ok(typeof company.interviewStyle === 'string' && company.interviewStyle.length > 5);
    if (company.openRoles.some((r) => r.fresherEligible || r.experienceBand === '0-1')) {
      fresherCompanyCount += 1;
    }
  }
  assert.ok(fresherCompanyCount >= 18 && fresherCompanyCount <= 26);
});

test('mergeSeedRolesWithExisting backfills missing roles and experience metadata idempotently without removing existing roles', () => {
  const seedCompany = COMPANY_SEED_DATA.find((c) => c.slug === 'google');
  const legacyRoles = [
    { ...seedCompany.openRoles[0], experienceBand: undefined, fresherEligible: undefined },
    { id: 'custom-role-99', title: 'Custom Legacy Role', department: 'Core', location: 'Remote', workMode: 'Remote', experience: '1–3 yrs', salaryRange: '₹20L', postedAt: 'today', applyUrl: 'https://careers.google.com' },
  ];

  const mergedOnce = mergeSeedRolesWithExisting(legacyRoles, seedCompany.openRoles);
  assert.ok(mergedOnce.some((r) => r.id === 'custom-role-99'));
  assert.ok(mergedOnce.some((r) => r.fresherEligible === true));
  assert.equal(mergedOnce[0].experienceBand, seedCompany.openRoles[0].experienceBand);

  const mergedTwice = mergeSeedRolesWithExisting(mergedOnce, seedCompany.openRoles);
  assert.deepEqual(mergedTwice, mergedOnce);
});

test('filterAndSortCompanies filters by search, industry, size bucket, experienceBand, fresherOnly, and best_match sort', () => {
  const goSearch = filterAndSortCompanies(COMPANY_SEED_DATA, { search: 'ClickHouse' });
  assert.ok(goSearch.some((c) => c.slug === 'zerodha'));

  const fintech = filterAndSortCompanies(COMPANY_SEED_DATA, { industry: 'Fintech & Payments' });
  assert.ok(fintech.length >= 3);
  assert.ok(fintech.every((c) => c.industry === 'Fintech & Payments'));

  const startups = filterAndSortCompanies(COMPANY_SEED_DATA, { size: 'Startup (1-200)' });
  assert.ok(startups.length >= 2);
  assert.ok(startups.every((c) => c.sizeBucket === 'Startup (1-200)'));

  const fresherCompanies = filterAndSortCompanies(COMPANY_SEED_DATA, { fresherOnly: true });
  assert.ok(fresherCompanies.length >= 18);
  assert.ok(fresherCompanies.every((c) => c.openRoles.some((r) => r.fresherEligible || r.experienceBand === '0-1')));
  assert.equal(fresherCompanies.some((c) => c.slug === 'netflix'), false);

  const zeroToOne = filterAndSortCompanies(COMPANY_SEED_DATA, { experienceBand: '0-1' });
  assert.ok(zeroToOne.length >= 18);

  const sortedByName = filterAndSortCompanies(COMPANY_SEED_DATA, { sort: 'name_asc' });
  assert.equal(sortedByName[0].name.localeCompare(sortedByName[1].name) <= 0, true);

  const scoredSample = [
    { ...COMPANY_SEED_DATA[0], matchScore: 42 },
    { ...COMPANY_SEED_DATA[1], matchScore: 91 },
  ];
  const sortedByBestMatch = filterAndSortCompanies(scoredSample, { sort: 'best_match' });
  assert.equal(sortedByBestMatch[0].matchScore, 91);
});

test('computeUpdatedReviewMetrics recalculates weighted rating and increments count cleanly', () => {
  const updated = computeUpdatedReviewMetrics(4.0, 9, 5);
  assert.equal(updated.reviewCount, 10);
  assert.equal(updated.rating, 4.1);
});

test('serializeCompanySummary and serializeCompanyDetail expose experience metadata without leaking private IDs', () => {
  const sample = {
    ...COMPANY_SEED_DATA[0],
    followers: ['user-1', 'user-2'],
    reviews: [
      {
        ...COMPANY_SEED_DATA[0].reviews[0],
        authorUserId: 'secret-user-1',
      },
    ],
  };

  const summary = serializeCompanySummary(sample, 'user-2', '0-1');
  assert.equal(summary.isFollowing, true);
  assert.equal(summary.followerCount, 2);
  assert.equal(summary.fresherFriendly, true);
  assert.ok(summary.matchingRolesCount >= 1);
  assert.equal('followers' in summary, false);

  const detail = serializeCompanyDetail(sample, 'user-99', '0-1');
  assert.equal(detail.isFollowing, false);
  assert.equal(detail.followerCount, 2);
  assert.equal('followers' in detail, false);
  assert.equal('authorUserId' in detail.reviews[0], false);
  assert.ok(detail.openRoles.every((r) => Boolean(r.experienceFit?.label)));
});

test('company Zod schemas validate filters, reviews, and prep plan payloads strictly', () => {
  assert.equal(companySlugParamSchema.parse({ slug: 'google' }).slug, 'google');
  assert.throws(() => companySlugParamSchema.parse({ slug: 'Invalid Slug!' }));

  const q = listCompaniesQuerySchema.parse({ search: 'react', sort: '', experienceBand: '0-1', fresherOnly: 'true' });
  assert.equal(q.sort, 'top_rated');
  assert.equal(q.experienceBand, '0-1');
  assert.equal(q.fresherOnly, true);
  assert.equal(listCompaniesQuerySchema.parse({ sort: 'best_match' }).sort, 'best_match');
  assert.throws(() => listCompaniesQuerySchema.parse({ sort: 'invalid_sort' }));

  const recQ = companyRecommendationsQuerySchema.parse({ resumeId: 'active', limit: '6' });
  assert.equal(recQ.limit, 6);
  assert.throws(() => companyRecommendationsQuerySchema.parse({ limit: 50 }));

  const rev = createCompanyReviewSchema.parse({
    rating: 5,
    title: 'Great engineering culture',
    authorRole: 'Software Engineer',
    location: 'Bengaluru',
    pros: 'Strong mentorship and reliable systems.',
    cons: 'Code reviews take extra care.',
  });
  assert.equal(rev.rating, 5);
  assert.throws(() => createCompanyReviewSchema.parse({ rating: 6, title: 'Bad', authorRole: 'Dev', pros: 'Good', cons: 'None' }));

  const prepPayload = generateCompanyPrepPlanSchema.parse({
    targetRole: 'Software Engineer',
    experienceBand: '0-1',
    careerTrack: 'fresher',
    durationWeeks: '4',
  });
  assert.equal(prepPayload.durationWeeks, 4);
  assert.throws(() => generateCompanyPrepPlanSchema.parse({ durationWeeks: 8 }));
  assert.throws(() => generateCompanyPrepPlanSchema.parse({ careerTrack: 'unknown' }));
  assert.equal(togglePrepTaskSchema.parse({ completed: true }).completed, true);
});

test('scoreCompanyForCandidate applies 45/30/25 weights and differentiates fresher vs senior-skewed fit', () => {
  const razorpay = COMPANY_SEED_DATA.find((c) => c.slug === 'razorpay');
  const netflix = COMPANY_SEED_DATA.find((c) => c.slug === 'netflix');

  const fresherSignals = {
    skills: ['React', 'TypeScript', 'Node.js', 'Go', 'PostgreSQL', 'Java'],
    tools: ['Docker', 'Redis'],
    targetRoles: ['Software Engineer', 'Backend Engineer'],
    experienceBand: '0-1',
    careerTrack: 'fresher',
    yearsOfExperience: 0.5,
    projectDomains: ['Backend & APIs', 'Fintech'],
    summary: 'Built full-stack fintech apps.',
    bulletPoints: [],
    links: { location: 'Bengaluru, India' },
  };

  const razorpayMatch = scoreCompanyForCandidate(razorpay, fresherSignals);
  const netflixMatch = scoreCompanyForCandidate(netflix, fresherSignals);
  assert.ok(razorpayMatch.matchScore >= 60 && razorpayMatch.matchScore <= 100);
  assert.equal(razorpayMatch.fresherFriendly, true);
  assert.ok(razorpayMatch.matchingRolesCount >= 1);
  assert.equal(netflixMatch.fresherFriendly, false);
  assert.ok(razorpayMatch.scoreBreakdown.experienceAlignment > netflixMatch.scoreBreakdown.experienceAlignment);
});

test('buildDeterministicPrepPlan builds 2/4/6-week roadmaps tailored for fresher vs switcher tracks', () => {
  const google = COMPANY_SEED_DATA.find((c) => c.slug === 'google');

  const fresherPlan = buildDeterministicPrepPlan({
    company: google,
    targetRole: 'Software Engineer, University Graduate (L3)',
    experienceBand: '0-1',
    careerTrack: 'fresher',
    durationWeeks: 2,
    signals: { skills: ['Python', 'C++'], tools: ['Docker'], targetRoles: ['Software Engineer'] },
  });
  assert.equal(fresherPlan.weeklyPlan.length, 2);
  assert.equal(fresherPlan.careerTrack, 'fresher');
  assert.match(fresherPlan.switcherOrFresherStrategy, /Fresher Strategy/i);
  assert.ok(fresherPlan.interviewRounds.some((r) => /Projects Deep Dive/i.test(r.name)));

  const switcherPlan = buildDeterministicPrepPlan({
    company: google,
    targetRole: 'Software Engineer III, Cloud Storage',
    experienceBand: '3-5',
    careerTrack: 'switcher',
    durationWeeks: 6,
    signals: { skills: ['Go', 'Kubernetes'], tools: ['Docker'], targetRoles: ['Backend Engineer'] },
  });
  assert.equal(switcherPlan.weeklyPlan.length, 6);
  assert.equal(switcherPlan.careerTrack, 'switcher');
  assert.match(switcherPlan.switcherOrFresherStrategy, /Job Switcher Strategy/i);
  assert.ok(switcherPlan.interviewRounds.some((r) => /System Design/i.test(r.name)));
});

test('companiesRouter mounts GET /recommendations before /:slug and mounts prep-plan endpoints', () => {
  const routePaths = companiesRouter.stack
    .filter((layer) => layer.route)
    .map((layer) => `${Object.keys(layer.route.methods).join(',').toUpperCase()} ${layer.route.path}`);

  const recIndex = routePaths.indexOf('GET /recommendations');
  const slugIndex = routePaths.indexOf('GET /:slug');
  assert.ok(recIndex >= 0, 'Missing GET /recommendations route');
  assert.ok(slugIndex > recIndex, 'GET /recommendations must be registered before GET /:slug');
  assert.ok(routePaths.includes('GET /:slug/prep-plan'));
  assert.ok(routePaths.includes('POST /:slug/prep-plan'));
  assert.ok(routePaths.includes('PATCH /:slug/prep-plan/tasks/:taskId'));
});
