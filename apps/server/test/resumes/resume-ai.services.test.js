import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { ResumeParserOutputSchema, ResumeContentSchema } from '@talentbridge/contracts/resume';
import { mergeParsedResumeContent } from '../../src/modules/resumes/resume-import.service.js';
import { validateResumeFileSignature } from '../../src/modules/resumes/resume-document-extraction.service.js';
import { scoreJdMatch } from '../../src/modules/resumes/resume-jd-analysis.service.js';
import { findUnsupportedNumbers, keywordMatchesText } from '../../src/modules/resumes/resume-content-facts.js';
import { getVerifiedProjectProofs, getVerifiedRoadmapClaims } from '../../src/modules/resumes/resume-verified-roadmap-evidence.service.js';
import {
  assertCoverLetterVersionFreshness,
  assertCoverLetterDraftUnchanged,
  prepareCoverLetterPdfExport,
} from '../../src/modules/resumes/resume-cover-letter.service.js';
import { parseResumeTextDeterministically } from '../../src/modules/resumes/resume-import.service.js';

function parserOutput(overrides = {}) {
  return {
    personalInfo: { fullName: 'Asha Candidate', email: 'asha@example.com', phone: '', location: 'Pune', website: '', linkedinUrl: '', githubUrl: '', portfolioUrl: '' },
    summary: 'Software developer',
    experience: [{ jobTitle: 'Developer', company: 'Acme', employmentType: '', location: '', startDate: '2022-01', endDate: '', isCurrent: true, bullets: ['Built API endpoints'] }],
    education: [{ institution: 'Example University', qualification: 'MCA', fieldOfStudy: 'Computer Applications', location: '', startDate: '', endDate: '', grade: '', details: '' }],
    skills: [{ name: 'JavaScript', category: 'Programming' }],
    projects: [{ name: 'TalentBridge', description: 'Career platform', role: '', technologies: ['React'], projectUrl: '', startDate: '', endDate: '', bullets: [] }],
    achievements: [],
    warnings: [],
    ...overrides,
  };
}

test('ResumeParserOutputSchema accepts bounded structured facts and safe blanks', () => {
  const parsed = ResumeParserOutputSchema.parse(parserOutput());
  assert.equal(parsed.experience[0].endDate, '');
  assert.equal(parsed.experience[0].isCurrent, true);
  assert.throws(() => ResumeParserOutputSchema.parse({ ...parserOutput(), employerSecrets: 'unknown' }));
});

test('resume import merge preserves manual data and adds only non-duplicate extracted entries', () => {
  const existing = ResumeContentSchema.parse({
    summary: 'My own summary',
    skills: [{ entryId: randomUUID(), name: 'JavaScript', category: '', sourceKind: 'manual' }],
    projects: [{ entryId: randomUUID(), name: 'Existing Project', description: '', role: '', technologies: [], projectUrl: '', startDate: '', endDate: '', bullets: [], sourceKind: 'manual' }],
    customSections: [{ sectionId: randomUUID(), title: 'Certifications', entries: [] }],
  });
  const result = mergeParsedResumeContent(existing, parserOutput(), 'merge');
  assert.equal(result.content.summary, 'My own summary');
  assert.equal(result.content.skills.length, 1, 'duplicate skill should not be added');
  assert.equal(result.content.experience.length, 1);
  assert.equal(result.content.projects.length, 2);
  assert.equal(result.content.customSections[0].title, 'Certifications');
  assert.equal(result.importedCounts.experience, 1);
});

test('resume import replace replaces supported imported sections but preserves custom sections', () => {
  const customSection = { sectionId: randomUUID(), title: 'Open Source', entries: [] };
  const existing = ResumeContentSchema.parse({ summary: 'Old', customSections: [customSection] });
  const result = mergeParsedResumeContent(existing, parserOutput({ summary: 'New summary' }), 'replace');
  assert.equal(result.content.summary, 'New summary');
  assert.equal(result.content.customSections[0].title, 'Open Source');
  assert.equal(result.importedCounts.skills, 1);
});

test('resume upload signature validation rejects mismatched MIME, extension and magic bytes', () => {
  assert.equal(validateResumeFileSignature({ originalname: 'candidate.pdf', mimetype: 'application/pdf', buffer: Buffer.from('%PDF-1.7') }), 'pdf');
  assert.equal(validateResumeFileSignature({ originalname: 'candidate.docx', mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00]) }), 'docx');
  assert.throws(() => validateResumeFileSignature({ originalname: 'candidate.pdf', mimetype: 'application/pdf', buffer: Buffer.from('not pdf') }), { code: 'UNSUPPORTED_RESUME_FILE' });
  assert.throws(() => validateResumeFileSignature({ originalname: 'candidate.exe', mimetype: 'application/pdf', buffer: Buffer.from('%PDF-') }), { code: 'UNSUPPORTED_RESUME_FILE' });
});

test('keyword matcher distinguishes phrase presence from unrelated substrings', () => {
  assert.equal(keywordMatchesText('React', 'Built a React application.'), true);
  assert.equal(keywordMatchesText('Java', 'JavaScript developer'), false);
  assert.equal(keywordMatchesText('REST API', 'Designed REST APIs'), true);
});

test('unsupported numeric claim detection rejects new figures and accepts source-backed figures', () => {
  assert.deepEqual(findUnsupportedNumbers('Improved response time by 40%.', ['Reduced latency by 20%.']), ['40%']);
  assert.deepEqual(findUnsupportedNumbers('Reduced latency by 20%.', ['Reduced latency by 20%.']), []);
});

test('JD scoring distinguishes verified roadmap evidence from non-verified roadmap nodes', () => {
  const result = scoreJdMatch({
    requirements: [
      { keyword: 'React', category: 'hard', context: 'React experience required' },
      { keyword: 'Docker', category: 'hard', context: 'Containerization experience' },
      { keyword: 'Communication', category: 'soft', context: 'Clear communication' },
    ],
    resumeContent: { personalInfo: {}, summary: '', skills: [{ name: 'React' }], experience: [], education: [], projects: [], achievements: [] },
    roadmapItems: [
      { nodeId: 'NODE_DOCKER', nodeType: 'skill', title: 'Docker', description: 'Containers', state: 'verified', evidenceRefs: [{ evidenceId: '507f1f77bcf86cd799439011' }] },
      { nodeId: 'NODE_COMMUNICATION', nodeType: 'skill', title: 'Communication', description: '', state: 'completed', evidenceRefs: [] },
    ],
    formattingFlags: [], layout: { pageSize: 'A4' }, templateId: 'classic-ats', impactScore: 70, roleFitScore: 80, analyzedRecordVersion: 4,
  });
  assert.equal(result.matchedKeywords.length, 1);
  assert.equal(result.missingKeywords.find((item) => item.keyword === 'Docker').roadmapEvidence, 'verified');
  assert.equal(result.missingKeywords.find((item) => item.keyword === 'Communication').roadmapEvidence, 'not_verified');
  assert.equal(result.skillInsertionSuggestions[0].sourceNodeIds[0], 'NODE_DOCKER');
  assert.equal(result.atsScore, Math.round(33.333 * 0.35 + 70 * 0.2 + 100 * 0.2 + 80 * 0.25));
});

test('verified roadmap project helper excludes completed-only projects and unaccepted evidence', () => {
  const roadmap = { items: [
    { nodeId: 'P1', nodeType: 'project', title: 'Verified Project', state: 'verified', acceptedEvidenceRefs: [{ evidenceId: 'e1', status: 'accepted' }] },
    { nodeId: 'P2', nodeType: 'project', title: 'Completed Project', state: 'completed', acceptedEvidenceRefs: [{ evidenceId: 'e2', status: 'accepted' }] },
    { nodeId: 'P3', nodeType: 'project', title: 'No Accepted Evidence', state: 'verified', acceptedEvidenceRefs: [] },
    { nodeId: 'S1', nodeType: 'skill', title: 'Verified Skill', state: 'verified', acceptedEvidenceRefs: [] },
  ] };
  assert.deepEqual(getVerifiedRoadmapClaims(roadmap).map((item) => item.nodeId), ['P1', 'P3', 'S1']);
  assert.deepEqual(getVerifiedProjectProofs(roadmap).map((item) => item.nodeId), ['P1']);
});

test('cover-letter freshness helpers reject stale versions before and after generation with 409 RESUME_VERSION_CONFLICT', () => {
  assert.equal(
    assertCoverLetterVersionFreshness({ status: 'active', currentVersionNumber: 3 }, 3),
    3,
  );
  assert.throws(
    () => assertCoverLetterVersionFreshness({ status: 'active', currentVersionNumber: 4 }, 3),
    { statusCode: 409, code: 'RESUME_VERSION_CONFLICT' },
  );
  assert.doesNotThrow(() =>
    assertCoverLetterDraftUnchanged(
      { versionNumber: 3, recordVersion: 5, draftRevision: 2 },
      { status: 'active', currentVersionNumber: 3, recordVersion: 5, draftRevision: 2 },
    ),
  );
  assert.throws(
    () => assertCoverLetterDraftUnchanged(
      { versionNumber: 3, recordVersion: 5, draftRevision: 2 },
      { status: 'active', currentVersionNumber: 3, recordVersion: 6, draftRevision: 3 },
    ),
    { statusCode: 409, code: 'RESUME_VERSION_CONFLICT' },
  );
});

test('prepareCoverLetterPdfExport rejects invalid payloads and malformed resume IDs', async () => {
  await assert.rejects(
    () => prepareCoverLetterPdfExport(
      { _id: '507f1f77bcf86cd799439011', clerkUserId: 'user_1' },
      'not-an-object-id',
      {
        companyName: 'Acme Corp',
        roleTitle: 'Software Engineer',
        subject: 'Application for Software Engineer',
        body: 'I am excited to apply for the Software Engineer role at Acme Corp. My background building resilient APIs and accessible web applications aligns directly with your engineering team.',
      },
    ),
    { statusCode: 404, code: 'RESUME_NOT_FOUND' },
  );
  await assert.rejects(
    () => prepareCoverLetterPdfExport(
      { _id: '507f1f77bcf86cd799439011', clerkUserId: 'user_1' },
      '507f1f77bcf86cd799439011',
      { companyName: 'A', roleTitle: 'S', subject: '', body: 'too short' },
    ),
    { name: 'ZodError' },
  );
});

test('deterministic resume parser handles Unicode dashes, bullets, middle-dots and apostrophes cleanly', () => {
  const sampleText = [
    'Maya O\u2019Connor',
    'maya@example.com \u00b7 Bengaluru, India',
    '',
    'Experience',
    'Software Engineer \u2014 Acme Systems | Jan 2023 \u2013 Present',
    '\u2022 Built REST APIs with Node.js and Express',
    '\u2022 Reduced query latency on MongoDB collections',
    '',
    'Education',
    'B.Tech in Computer Science \u2013 National Institute of Technology (2019 \u2013 2023)',
    '',
    'Skills',
    'Backend & Databases: Node.js \u2022 Express \u00b7 MongoDB',
  ].join('\n');

  const parsed = parseResumeTextDeterministically(sampleText);
  assert.equal(parsed.personalInfo.fullName, 'Maya O\u2019Connor');
  assert.equal(parsed.experience.length, 1);
  assert.equal(parsed.experience[0].startDate, '2023-01');
  assert.equal(parsed.experience[0].isCurrent, true);
  assert.equal(parsed.experience[0].bullets.length, 2);
  assert.equal(parsed.education.length, 1);
  assert.equal(parsed.education[0].startDate, '2019');
  assert.equal(parsed.education[0].endDate, '2023');
  assert.ok(parsed.skills.some((item) => item.name === 'Node.js'));
  assert.ok(parsed.skills.some((item) => item.name === 'MongoDB'));
});

test('resume-gemini service uses active Gemini models, sanitizes env keys, strips deprecated Gemini 4 params, and surfaces clear API_KEY_INVALID guidance', async () => {
  const {
    GEMINI_MODEL_CANDIDATES,
    normalizeEnvSecret,
    buildGeminiModelRequest,
    isApiKeyOrPermissionError,
    createPermanentProviderError,
  } = await import('../../src/modules/resumes/resume-gemini.service.js');

  assert.ok(GEMINI_MODEL_CANDIDATES.includes('gemini-4-hydrogen'));
  assert.ok(GEMINI_MODEL_CANDIDATES.includes('gemini-3.1-flash-lite'));

  assert.equal(normalizeEnvSecret('  "AIzaTestKey123"  '), 'AIzaTestKey123');
  assert.equal(normalizeEnvSecret("'gsk_abc123'"), 'gsk_abc123');
  assert.equal(normalizeEnvSecret('your_gemini_api_key'), '');
  assert.equal(normalizeEnvSecret('placeholder'), '');

  const gemini4Req = buildGeminiModelRequest(
    {
      contents: [{ role: 'user', parts: [{ text: 'hello' }] }],
      config: {
        responseMimeType: 'application/json',
        temperature: 0.15,
        maxOutputTokens: 5000,
        systemInstruction: 'Return JSON',
      },
    },
    'gemini-4-hydrogen',
  );
  assert.equal(gemini4Req.model, 'gemini-4-hydrogen');
  assert.equal('temperature' in gemini4Req.config, false);
  assert.equal('maxOutputTokens' in gemini4Req.config, false);
  assert.equal(gemini4Req.config.responseMimeType, 'application/json');

  const invalidKeyInfo = {
    status: 400,
    providerStatus: 'INVALID_ARGUMENT',
    message: 'API key not valid. Please pass a valid API key.',
    sdkMessage: '{"error":{"code":400,"status":"INVALID_ARGUMENT","details":[{"reason":"API_KEY_INVALID"}]}}',
    errorDetails: [{ reason: 'API_KEY_INVALID' }],
  };
  assert.equal(isApiKeyOrPermissionError(invalidKeyInfo), true);
  const err = createPermanentProviderError(invalidKeyInfo, 'gemini-4-hydrogen', 'AIzaFakeKey123456789012345');
  assert.equal(err.statusCode, 503);
  assert.equal(err.code, 'AI_API_KEY_INVALID');
  assert.match(err.message, /Settings > Secrets/i);
});

test('resume-gemini service clamps Groq max_tokens, excludes non-chat Groq models, detects json_validate_failed, and tracks auth cooldown', async () => {
  const {
    clampGroqMaxTokens,
    isGeneralGroqChatModel,
    isGroqJsonValidationError,
    isGroqAuthCooldownActive,
    markGroqAuthFailed,
    resetGroqAuthFailureCache,
  } = await import('../../src/modules/resumes/resume-gemini.service.js');

  assert.equal(clampGroqMaxTokens(6500), 4096);
  assert.equal(clampGroqMaxTokens(1800), 1800);
  assert.equal(clampGroqMaxTokens(50), 256);

  assert.equal(isGeneralGroqChatModel('llama-3.3-70b-versatile'), true);
  assert.equal(isGeneralGroqChatModel('llama-3.1-8b-instant'), true);
  assert.equal(isGeneralGroqChatModel('meta-llama/llama-prompt-guard-2-86m'), false);
  assert.equal(isGeneralGroqChatModel('canopylabs/orpheus-v1-english'), false);
  assert.equal(isGeneralGroqChatModel('groq/compound'), false);
  assert.equal(isGeneralGroqChatModel('whisper-large-v3'), false);

  assert.equal(
    isGroqJsonValidationError({
      status: 400,
      providerStatus: 'json_validate_failed',
      message: 'Failed to generate JSON.',
    }),
    true,
  );
  assert.equal(
    isGroqJsonValidationError({ status: 401, providerStatus: 'invalid_api_key', message: 'Invalid API Key' }),
    false,
  );

  resetGroqAuthFailureCache();
  assert.equal(isGroqAuthCooldownActive('gsk_test_123'), false);
  markGroqAuthFailed('gsk_test_123');
  assert.equal(isGroqAuthCooldownActive('gsk_test_123'), true);
  assert.equal(isGroqAuthCooldownActive('gsk_other_456'), false);
  resetGroqAuthFailureCache();
  assert.equal(isGroqAuthCooldownActive('gsk_test_123'), false);
});



