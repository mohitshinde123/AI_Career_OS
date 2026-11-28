import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { ResumeParserOutputSchema, ResumeContentSchema } from '@talentbridge/contracts/resume';
import { mergeParsedResumeContent } from '../../src/modules/resumes/resume-import.service.js';
import { validateResumeFileSignature } from '../../src/modules/resumes/resume-document-extraction.service.js';
import { scoreJdMatch } from '../../src/modules/resumes/resume-jd-analysis.service.js';
import { findUnsupportedNumbers, keywordMatchesText } from '../../src/modules/resumes/resume-content-facts.js';
import { getVerifiedProjectProofs, getVerifiedRoadmapClaims } from '../../src/modules/resumes/resume-verified-roadmap-evidence.service.js';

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
