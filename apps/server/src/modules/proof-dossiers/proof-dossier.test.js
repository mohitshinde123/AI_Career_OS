import test from 'node:test';
import assert from 'node:assert/strict';
import { ProofDossier } from '../../models/ProofDossier.js';
import { VerifiedJobApplication } from '../../models/VerifiedJobApplication.js';
import { EmployerJobPosting } from '../../models/EmployerJobPosting.js';
import { EmployerShortlist } from '../../models/EmployerShortlist.js';
import {
  computeCommercialFit,
  computeCtcFit,
  computeNoticeFit,
  parseCompensationRangeLpa,
} from './proof-fit.engine.js';
import {
  applyToVerifiedJobWithProof,
  getPublicDossierByHandle,
  listEmployerJobApplications,
  toPublicDossier,
  upsertProofDossierForUser,
} from './proof-dossier.service.js';

function createSampleDossierDoc(overrides = {}) {
  return {
    _id: '675000000000000000000010',
    userId: '675000000000000000000001',
    ownerUserId: '675000000000000000000001',
    clerkUserId: 'clerk_candidate_1',
    handle: 'aarav-builds',
    displayName: 'Aarav Sharma',
    headline: 'Full-Stack Engineer building resilient MERN systems',
    targetRole: 'Full-Stack Developer',
    summary: 'Built multi-tenant SaaS APIs and React frontends.',
    email: 'private-secret@example.com',
    githubUrl: 'https://github.com/aarav-builds',
    linkedinUrl: 'javascript:alert(1)',
    portfolioUrl: 'http://127.0.0.1:8080/internal',
    verifiedSkills: ['Node.js', 'React', 'MongoDB'],
    repoReceipts: [
      {
        repoUrl: 'https://github.com/aarav-builds/payments-engine',
        owner: 'aarav-builds',
        repoName: 'payments-engine',
        title: 'Idempotent Payments Engine',
        summary: 'Transactional payment service with webhook replay guard.',
        architectureHighlight: 'Enforced idempotency keys using MongoDB unique partial indexes.',
        liveDemoUrl: 'https://payments.aarav.dev',
        liveDemoStatus: 200,
        primaryLanguage: 'JavaScript',
        languages: ['JavaScript'],
        stars: 42,
        forks: 7,
        defaultBranch: 'main',
        hasReadme: true,
        hasTests: true,
        recentCommitCount: 10,
        verificationMode: 'github_live',
      },
    ],
    commercialProfile: {
      expectedCtcLpa: 18,
      minCtcLpa: 15,
      currency: 'INR',
      noticePeriodDays: 30,
      location: 'Bengaluru',
      preferredWorkModes: ['remote', 'hybrid'],
      openToRelocation: true,
    },
    defenseQAs: [
      {
        questionId: 'q1',
        category: 'Architecture',
        question: 'What breaks first at 10x traffic in your flagship repo?',
        answer: 'Write contention on the ledger index; mitigated via sharded idempotency keys and async worker queues.',
      },
      {
        questionId: 'q2',
        category: 'Reliability',
        question: 'Describe a production bug you diagnosed from logs.',
        answer: 'Fixed duplicate webhook retries causing double ledger entries by introducing strict unique constraints.',
      },
      {
        questionId: 'q3',
        category: 'Ownership',
        question: 'Which module did you ship end-to-end with tests?',
        answer: 'Built the SSRF-protected verifier and commercial fit engine with 100% deterministic node:test coverage.',
      },
    ],
    founderInquiries: [
      {
        founderName: 'Maya',
        companyName: 'Stealth AI',
        founderEmail: 'maya@stealth.ai',
        message: 'Let us chat this week.',
      },
    ],
    status: 'published',
    publishedAt: new Date('2026-12-01T10:00:00.000Z'),
    ...overrides,
  };
}

test('Schema security & backward-compatibility invariants hold across ProofDossier, VerifiedJobApplication, EmployerJobPosting, and EmployerShortlist', () => {
  assert.equal(ProofDossier.schema.get('strict'), 'throw');
  assert.equal(ProofDossier.schema.get('versionKey'), 'recordVersion');
  assert.equal(ProofDossier.schema.path('email').options.select, false);
  assert.equal(ProofDossier.schema.path('founderInquiries').options.select, false);

  assert.equal(VerifiedJobApplication.schema.get('strict'), 'throw');
  assert.equal(VerifiedJobApplication.schema.get('versionKey'), 'recordVersion');
  assert.equal(VerifiedJobApplication.schema.path('dossierId').options.default, null);

  assert.equal(EmployerJobPosting.schema.path('proofRequired').options.default, false);
  assert.equal(EmployerJobPosting.schema.path('minCtcLpa').options.default, null);
  assert.equal(EmployerJobPosting.schema.path('maxCtcLpa').options.default, null);
  assert.equal(EmployerJobPosting.schema.path('maxNoticePeriodDays').options.default, null);

  assert.equal(EmployerShortlist.schema.path('dossierId').options.default, null);
});

test('toPublicDossier allowlist strictly excludes private email, internal IDs, founderInquiries, and strips unsafe links', () => {
  const raw = createSampleDossierDoc();
  const publicView = toPublicDossier(raw);

  assert.equal('email' in publicView, false);
  assert.equal('userId' in publicView, false);
  assert.equal('ownerUserId' in publicView, false);
  assert.equal('clerkUserId' in publicView, false);
  assert.equal('founderInquiries' in publicView, false);
  assert.equal(JSON.stringify(publicView).includes('private-secret@example.com'), false);
  assert.equal(JSON.stringify(publicView).includes('maya@stealth.ai'), false);

  // Safe links preserved; unsafe javascript: and localhost links stripped to ''
  assert.equal(publicView.githubUrl, 'https://github.com/aarav-builds');
  assert.equal(publicView.linkedinUrl, '');
  assert.equal(publicView.portfolioUrl, '');
  assert.equal(publicView.repoReceipts.length, 1);
  assert.equal(publicView.defenseQAs.length, 3);
});

test('Commercial fit engine accurately parses compensation ranges and computes ctcFit and noticeFit', () => {
  assert.deepEqual(parseCompensationRangeLpa('14-20 LPA'), { minLpa: 14, maxLpa: 20 });
  assert.deepEqual(parseCompensationRangeLpa('₹18 LPA'), { minLpa: 18, maxLpa: 18 });
  assert.deepEqual(parseCompensationRangeLpa(''), { minLpa: null, maxLpa: null });

  const aligned = computeCtcFit({ minCtcLpa: 15, maxCtcLpa: 22 }, { commercialProfile: { expectedCtcLpa: 18, minCtcLpa: 15 } });
  assert.equal(aligned.status, 'aligned');

  const stretch = computeCtcFit({ minCtcLpa: 12, maxCtcLpa: 16 }, { commercialProfile: { expectedCtcLpa: 18, minCtcLpa: 15 } });
  assert.equal(stretch.status, 'stretch');

  const above = computeCtcFit({ minCtcLpa: 10, maxCtcLpa: 14 }, { commercialProfile: { expectedCtcLpa: 24, minCtcLpa: 22 } });
  assert.equal(above.status, 'above_budget');

  assert.equal(computeNoticeFit({ maxNoticePeriodDays: 30 }, { commercialProfile: { noticePeriodDays: 30 } }).status, 'aligned');
  assert.equal(computeNoticeFit({ maxNoticePeriodDays: 30 }, { commercialProfile: { noticePeriodDays: 45 } }).status, 'negotiable');
  assert.equal(computeNoticeFit({ maxNoticePeriodDays: 15 }, { commercialProfile: { noticePeriodDays: 90 } }).status, 'above_budget');

  const combined = computeCommercialFit(
    { compensationRange: '15–22 LPA', maxNoticePeriodDays: 30 },
    createSampleDossierDoc(),
  );
  assert.equal(combined.ctcFit.status, 'aligned');
  assert.equal(combined.noticeFit.status, 'aligned');
});

test('upsertProofDossierForUser attaches userId/ownerUserId/clerkUserId on publish and public lookup never returns email', async () => {
  const savedDocs = [];
  const mockDossierModel = {
    async findOne(filter) {
      return savedDocs.find((d) => (
        (filter.handle ? d.handle === filter.handle : true)
        && (filter.ownerUserId ? String(d.ownerUserId) === String(filter.ownerUserId) : true)
        && (filter.status ? d.status === filter.status : true)
      )) || null;
    },
    async create(doc) {
      const created = { _id: '675000000000000000000099', ...doc };
      savedDocs.push(created);
      return created;
    },
  };

  const user = { _id: '675000000000000000000001', clerkUserId: 'clerk_candidate_1' };
  const sample = createSampleDossierDoc();

  const published = await upsertProofDossierForUser(
    user,
    {
      handle: 'aarav-builds',
      displayName: sample.displayName,
      headline: sample.headline,
      targetRole: sample.targetRole,
      summary: sample.summary,
      email: 'private-secret@example.com',
      githubUrl: 'https://github.com/aarav-builds',
      linkedinUrl: '',
      portfolioUrl: '',
      verifiedSkills: sample.verifiedSkills,
      repoReceipts: sample.repoReceipts,
      commercialProfile: sample.commercialProfile,
      defenseQAs: sample.defenseQAs,
      status: 'published',
    },
    { models: { ProofDossier: mockDossierModel } },
  );

  assert.equal(published.publicPath, '/p/aarav-builds');
  assert.equal(String(savedDocs[0].userId), String(user._id));
  assert.equal(String(savedDocs[0].ownerUserId), String(user._id));
  assert.equal(savedDocs[0].clerkUserId, user.clerkUserId);

  const publicLookup = await getPublicDossierByHandle('aarav-builds', {
    models: { ProofDossier: mockDossierModel },
  });
  assert.equal(publicLookup.dossier.handle, 'aarav-builds');
  assert.equal('email' in publicLookup.dossier, false);
});

test('applyToVerifiedJobWithProof redirects with 409 PROOF_DOSSIER_REQUIRED when missing dossier, and succeeds with auto-computed fit when published', async () => {
  const job = {
    _id: '675000000000000000000555',
    employerId: '675000000000000000000777',
    title: 'Full-Stack Engineer',
    compensationRange: '16–22 LPA',
    maxNoticePeriodDays: 30,
    approvalStatus: 'published',
  };
  const org = {
    _id: '675000000000000000000777',
    name: 'Acme Engineering',
    verificationStatus: 'verified',
  };
  const user = { _id: '675000000000000000000001', clerkUserId: 'clerk_candidate_1' };

  const applications = [];
  let publishedDossier = null;

  const mockModels = {
    EmployerJobPosting: {
      async findOne(filter) {
        return String(filter._id) === String(job._id) ? job : null;
      },
      async find() {
        return [job];
      },
    },
    EmployerOrganization: {
      async findOne(filter) {
        return String(filter._id) === String(org._id) ? org : null;
      },
    },
    EmployerMembership: {
      async findOne() {
        return { employerId: org._id, role: 'employer_recruiter', status: 'active' };
      },
    },
    ProofDossier: {
      async findOne() {
        return publishedDossier;
      },
    },
    VerifiedJobApplication: {
      async findOne(filter) {
        return applications.find((a) => (
          String(a.jobPostingId) === String(filter.jobPostingId)
          && String(a.candidateUserId) === String(filter.candidateUserId)
        )) || null;
      },
      async create(doc) {
        const created = { _id: '675000000000000000000888', createdAt: new Date(), ...doc };
        applications.push(created);
        return created;
      },
      find(filter) {
        const matched = applications.filter((a) => String(a.employerId) === String(filter.employerId));
        return {
          sort() {
            return {
              async lean() {
                return matched;
              },
            };
          },
        };
      },
    },
  };

  // 1. Without a published ProofDossier -> 409 PROOF_DOSSIER_REQUIRED with returnJobId redirect
  await assert.rejects(
    () => applyToVerifiedJobWithProof(user, job._id, {}, { models: mockModels }),
    (err) => (
      err.statusCode === 409
      && err.code === 'PROOF_DOSSIER_REQUIRED'
      && err.details?.redirectTo === `/proof/create?returnJobId=${job._id}`
    ),
  );

  // 2. With a published ProofDossier -> succeeds, attaches dossierId, auto-computes ctcFit & noticeFit, excludes email
  publishedDossier = createSampleDossierDoc();
  const applied = await applyToVerifiedJobWithProof(user, job._id, {}, { models: mockModels });
  assert.equal(applied.alreadyApplied, false);
  assert.equal(applied.application.dossierId, publishedDossier._id);
  assert.equal(applied.application.ctcFit.status, 'aligned');
  assert.equal(applied.application.noticeFit.status, 'aligned');
  assert.equal('email' in applied.application.dossierSnapshot, false);
  assert.equal(applied.application.dossierSnapshot.repoReceipts.length, 1);
  assert.equal(applied.application.dossierSnapshot.defenseQAs.length, 3);

  // 3. Employer review query receives live repo receipts, commercial fit, and 3 defense Q&As without email
  const recruiterUser = {
    _id: '675000000000000000000099',
    clerkUserId: 'clerk_recruiter_1',
    roles: ['employer_recruiter'],
  };
  const review = await listEmployerJobApplications(recruiterUser, {}, { models: mockModels });
  assert.equal(review.totalCount, 1);
  assert.equal(review.items[0].ctcFit.status, 'aligned');
  assert.equal(review.items[0].noticeFit.status, 'aligned');
  assert.equal(review.items[0].dossierSnapshot.repoReceipts[0].repoName, 'payments-engine');
  assert.equal(review.items[0].dossierSnapshot.defenseQAs.length, 3);
  assert.equal('email' in review.items[0].dossierSnapshot, false);
});
