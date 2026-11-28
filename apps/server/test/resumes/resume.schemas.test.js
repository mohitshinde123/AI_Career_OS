import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  ResumeContentSchema,
  CreateResumeSchema,
  UpdateResumeDraftSchema,
  RoadmapImportSchema,
} from '@talentbridge/contracts/resume';

const id = '507f1f77bcf86cd799439011';

function emptyContent() {
  return {
    personalInfo: {}, summary: '', experience: [], education: [], skills: [], projects: [], achievements: [],
  };
}

test('ResumeContentSchema supplies safe defaults and rejects unknown fields', () => {
  const parsed = ResumeContentSchema.parse({});
  assert.deepEqual(parsed.experience, []);
  assert.deepEqual(parsed.personalInfo, { fullName: '', email: '', phone: '', location: '', website: '', linkedinUrl: '', githubUrl: '', portfolioUrl: '' });
  assert.throws(() => ResumeContentSchema.parse({ invented: true }));
});

test('CreateResumeSchema accepts only published-catalogue references as input identifiers', () => {
  assert.deepEqual(CreateResumeSchema.parse({ templateId: 'classic-ats' }), { templateId: 'classic-ats' });
  assert.throws(() => CreateResumeSchema.parse({ templateId: 'fancy-template' }));
  assert.throws(() => CreateResumeSchema.parse({ targetRole: { roleId: 'dev', rolePathVersionId: 'not-an-object-id', ownerUserId: id } }));
});

test('UpdateResumeDraftSchema accepts intentionally incomplete editor entries but constrains shape', () => {
  const parsed = UpdateResumeDraftSchema.parse({
    expectedRecordVersion: 0,
    content: {
      ...emptyContent(),
      skills: [{ entryId: randomUUID(), name: '', sourceKind: 'manual' }],
      projects: [{ entryId: randomUUID(), name: '', sourceKind: 'manual' }],
      achievements: [{ entryId: randomUUID(), title: '' }],
    },
    templateId: 'modern-engineering',
    layout: {},
  });
  assert.equal(parsed.templateId, 'modern-engineering');
  assert.equal(parsed.content.skills[0].name, '');
  assert.throws(() => UpdateResumeDraftSchema.parse({ expectedRecordVersion: 0, content: emptyContent(), templateId: 'modern-engineering', layout: {}, clerkUserId: 'forged' }));
});

test('RoadmapImportSchema only accepts a skills or projects section and stable node ID', () => {
  assert.equal(RoadmapImportSchema.parse({ expectedRecordVersion: 2, section: 'skills', nodeId: 'node_skill' }).nodeId, 'NODE_SKILL');
  assert.throws(() => RoadmapImportSchema.parse({ expectedRecordVersion: 2, section: 'experience', nodeId: 'NODE_SKILL' }));
});
