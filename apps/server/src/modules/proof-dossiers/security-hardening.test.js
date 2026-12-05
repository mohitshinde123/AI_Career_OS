import test from 'node:test';
import assert from 'node:assert/strict';
import { founderInquirySchema } from './proof-dossier.schemas.js';
import {
  createInterviewScheduleSchema,
  createJobPostingSchema,
  employerApplicationsQuerySchema,
} from '../employer/employer.schemas.js';
import { createResumeSchema } from '../resumes/resume.schemas.js';
import { probePublicHttpsUrl } from '../evidence/github-evidence-verifier.service.js';

test('founderInquirySchema accepts fast_track, clarify, and defaults actionType to interview', () => {
  const base = {
    founderName: 'Riya Shah',
    companyName: 'VectorLabs',
    founderEmail: 'riya@vectorlabs.io',
    roleTitle: 'Founding Full-Stack Engineer',
    message: 'Loved the repository architecture and test suite. Open to a 20 min chat this week?',
  };

  const defaultParsed = founderInquirySchema.parse(base);
  assert.equal(defaultParsed.actionType, 'interview');

  const fastTrackParsed = founderInquirySchema.parse({ ...base, actionType: 'fast_track' });
  assert.equal(fastTrackParsed.actionType, 'fast_track');

  const clarifyParsed = founderInquirySchema.parse({ ...base, actionType: 'clarify' });
  assert.equal(clarifyParsed.actionType, 'clarify');

  assert.throws(() => founderInquirySchema.parse({ ...base, actionType: 'spam_blast' }));
});

test('employer schemas block localhost and private IP URLs and validate employerApplicationsQuerySchema', () => {
  const validJob = {
    title: 'Backend Engineer',
    description: 'Build distributed Node.js APIs and resilient MongoDB pipelines.',
    applicationUrl: 'https://careers.acme.dev/jobs/backend',
  };
  assert.equal(createJobPostingSchema.parse(validJob).applicationUrl, validJob.applicationUrl);

  assert.throws(() => createJobPostingSchema.parse({
    ...validJob,
    applicationUrl: 'http://127.0.0.1:8080/internal',
  }));
  assert.throws(() => createJobPostingSchema.parse({
    ...validJob,
    applicationUrl: 'http://localhost:3000/apply',
  }));
  assert.throws(() => createJobPostingSchema.parse({
    ...validJob,
    applicationUrl: 'http://169.254.169.254/latest/meta-data/',
  }));

  assert.throws(() => createInterviewScheduleSchema.parse({
    candidateHandle: 'aarav-builds',
    title: 'Architecture Screen',
    scheduledFor: '2026-12-20T10:00:00.000Z',
    meetingLink: 'http://192.168.1.50/meet',
  }));

  assert.equal(employerApplicationsQuerySchema.parse({}).jobId, '');
  assert.equal(
    employerApplicationsQuerySchema.parse({ jobId: '65f1234567890abcdef12345' }).jobId,
    '65f1234567890abcdef12345',
  );
  assert.throws(() => employerApplicationsQuerySchema.parse({ jobId: 'not-an-object-id' }));
  assert.throws(() => employerApplicationsQuerySchema.parse({ extra: 'rejected' }));
});

test('createResumeSchema strictly validates optional content/layout and rejects unknown keys', () => {
  const minimal = createResumeSchema.parse({ title: 'Backend Resume' });
  assert.equal(minimal.title, 'Backend Resume');

  assert.throws(() => createResumeSchema.parse({
    title: 'Injected Resume',
    content: { personalInfo: { fullName: 'Aarav', hackedField: true } },
  }));
});

test('probePublicHttpsUrl fails closed when 3xx redirect chain exceeds maxRedirects', async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => new Response(null, {
    status: 302,
    headers: { location: 'https://example.com/loop' },
  });

  try {
    const result = await probePublicHttpsUrl('https://example.com/start');
    assert.equal(result.ok, false);
    assert.equal(result.statusCode, 302);
    assert.match(result.error, /Too many redirects/i);
  } finally {
    global.fetch = originalFetch;
  }
});
