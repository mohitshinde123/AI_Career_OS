import { z } from 'zod';

export const RESUME_TEMPLATE_IDS = Object.freeze([
  'classic-ats',
  'modern-engineering',
  'executive-minimal',
  'compact-tech',
  'graduate-fresher',
  'accent-sidebar-top',
]);

export const RESUME_TEMPLATE_METADATA = Object.freeze([
  Object.freeze({ id: 'classic-ats', label: 'Stockholm Classic', tagline: 'Timeless, clean ATS-first formatting.', recommendedFor: 'Traditional applications and all-purpose professional resumes', defaultAccent: 'navy' }),
  Object.freeze({ id: 'modern-engineering', label: 'Vienna Tech', tagline: 'A crisp technical layout with a subtle vertical accent.', recommendedFor: 'Software engineers and technical specialists', defaultAccent: 'teal' }),
  Object.freeze({ id: 'executive-minimal', label: 'New York Editorial', tagline: 'Refined typography with an understated editorial feel.', recommendedFor: 'Senior professionals, managers and executives', defaultAccent: 'charcoal' }),
  Object.freeze({ id: 'compact-tech', label: 'Berlin Compact', tagline: 'Space-efficient formatting for dense technical experience.', recommendedFor: 'Experienced developers with substantial project history', defaultAccent: 'slate' }),
  Object.freeze({ id: 'graduate-fresher', label: 'Dublin Graduate', tagline: 'Education and projects take priority.', recommendedFor: 'Students, graduates and entry-level applicants', defaultAccent: 'purple' }),
  Object.freeze({ id: 'accent-sidebar-top', label: 'Santiago Accent Header', tagline: 'A soft tinted header band with a clear content hierarchy.', recommendedFor: 'Modern general-purpose resumes', defaultAccent: 'teal' }),
]);

export const RESUME_TEMPLATE_METADATA_BY_ID = Object.freeze(Object.fromEntries(RESUME_TEMPLATE_METADATA.map((template) => [template.id, template])));

export const RESUME_SOURCE_KINDS = Object.freeze([
  'manual',
  'career_profile_strength',
  'roadmap',
]);

export const RESUME_PROGRESS_STATES = Object.freeze(['completed', 'verified']);

export const RESUME_SECTION_IDS = Object.freeze([
  'summary',
  'experience',
  'education',
  'skills',
  'projects',
  'certifications',
  'achievements',
  'customSections',
]);

export const RESUME_ACCENT_IDS = Object.freeze([
  'navy',
  'purple',
  'charcoal',
  'teal',
  'burgundy',
  'forest',
  'slate',
  'black',
]);

const DEFAULT_SECTION_VISIBILITY = Object.freeze({
  personalInfo: true,
  summary: true,
  experience: true,
  education: true,
  skills: true,
  projects: true,
  certifications: true,
  achievements: true,
  customSections: true,
});

const optionalText = (max) => z.string().trim().max(max).default('');
const monthValue = z.string()
  .trim()
  .regex(/^(?:|(?:19|20)\d{2}|(?:19|20)\d{2}-(?:0[1-9]|1[0-2]))$/, 'Use YYYY or YYYY-MM for dates.')
  .default('');
const safeUrl = (max = 500) => z.string()
  .trim()
  .max(max)
  .refine((value) => !value || /^https?:\/\//i.test(value), 'Enter a valid HTTP or HTTPS URL.')
  .default('');
const objectIdString = z.string().regex(/^[a-f\d]{24}$/i);
const nonEmptyLabel = (max = 160) => z.string().trim().min(1).max(max);

export const ResumeTemplateIdSchema = z.enum(RESUME_TEMPLATE_IDS);
export const ResumeSectionIdSchema = z.enum(RESUME_SECTION_IDS);
export const ResumeAccentSchema = z.enum(RESUME_ACCENT_IDS);

export const ResumeTargetRoleSchema = z.object({
  careerGoalId: objectIdString.nullable().default(null),
  roleId: z.string().trim().toLowerCase().min(1).max(100),
  rolePathVersionId: objectIdString,
  rolePathVersion: z.number().int().positive(),
  roleTitle: z.string().trim().min(1).max(120),
}).strict();

export const ResumeVisibleSectionsSchema = z.object({
  personalInfo: z.boolean().default(true),
  summary: z.boolean().default(true),
  experience: z.boolean().default(true),
  education: z.boolean().default(true),
  skills: z.boolean().default(true),
  projects: z.boolean().default(true),
  certifications: z.boolean().default(true),
  achievements: z.boolean().default(true),
  customSections: z.boolean().default(true),
}).strict().default(DEFAULT_SECTION_VISIBILITY);

export const ResumeLayoutSchema = z.object({
  fontFamily: z.enum(['sans', 'serif', 'mono-accent']).default('sans'),
  fontScale: z.enum(['compact', 'standard', 'large']).default('standard'),
  density: z.enum(['compact', 'standard', 'comfortable']).default('standard'),
  lineSpacing: z.enum(['tight', 'normal', 'relaxed']).default('normal'),
  pageMargins: z.enum(['narrow', 'standard', 'wide']).default('standard'),
  accent: ResumeAccentSchema.default('navy'),
  pageSize: z.literal('A4').default('A4'),
  sectionOrder: z.array(ResumeSectionIdSchema).max(RESUME_SECTION_IDS.length).default([])
    .refine((items) => new Set(items).size === items.length, 'Section order cannot contain duplicates.'),
  visibleSections: ResumeVisibleSectionsSchema,
}).strict();

export const ResumeProvenanceSchema = z.object({
  source: z.literal('roadmap'),
  roadmapId: objectIdString,
  roadmapVersionId: objectIdString,
  roadmapVersion: z.number().int().positive(),
  roleId: z.string().trim().min(1).max(100),
  rolePathVersionId: objectIdString,
  definitionId: objectIdString,
  graphVersion: z.number().int().positive(),
  nodeId: z.string().trim().min(1).max(100),
  nodeType: z.enum(['skill', 'project']),
  progressState: z.enum(RESUME_PROGRESS_STATES),
  evidenceRef: z.array(z.object({
    evidenceId: objectIdString,
    evidenceType: z.enum(['self_report', 'artifact_reference']),
    status: z.enum(['submitted', 'accepted', 'rejected']),
    referenceUrl: z.string().max(1000).nullable().default(null),
    submittedAt: z.string().datetime().nullable().default(null),
  }).strict()).max(20).default([]),
  importedAt: z.string().datetime(),
}).strict();

export const ResumePersonalInfoSchema = z.object({
  fullName: optionalText(100),
  email: z.string().trim().max(254)
    .refine((value) => !value || z.email().safeParse(value).success, 'Enter a valid email address.')
    .default(''),
  phone: optionalText(40),
  location: optionalText(120),
  website: safeUrl(),
  linkedinUrl: safeUrl(),
  githubUrl: safeUrl(),
  portfolioUrl: safeUrl(),
}).strict();

const EMPTY_PERSONAL_INFO = Object.freeze({
  fullName: '',
  email: '',
  phone: '',
  location: '',
  website: '',
  linkedinUrl: '',
  githubUrl: '',
  portfolioUrl: '',
});

export const ResumeExperienceEntrySchema = z.object({
  entryId: z.string().uuid(),
  jobTitle: optionalText(120),
  company: optionalText(120),
  employmentType: optionalText(60),
  location: optionalText(120),
  startDate: monthValue,
  endDate: monthValue,
  isCurrent: z.boolean().default(false),
  bullets: z.array(z.string().trim().min(1).max(400)).max(15).default([]),
}).strict();

export const ResumeEducationEntrySchema = z.object({
  entryId: z.string().uuid(),
  institution: optionalText(160),
  qualification: optionalText(120),
  fieldOfStudy: optionalText(120),
  location: optionalText(120),
  startDate: monthValue,
  endDate: monthValue,
  grade: optionalText(80),
  details: optionalText(800),
  sourceKind: z.enum(['manual', 'career_profile']).default('manual'),
}).strict();

export const ResumeSkillEntrySchema = z.object({
  entryId: z.string().uuid(),
  name: optionalText(80),
  category: optionalText(60),
  sourceKind: z.enum(RESUME_SOURCE_KINDS).default('manual'),
  provenance: ResumeProvenanceSchema.optional(),
}).strict().refine((value) => value.sourceKind !== 'roadmap' || value.provenance?.nodeType === 'skill', {
  message: 'Roadmap skills require skill provenance.',
  path: ['provenance'],
});

export const ResumeProjectEntrySchema = z.object({
  entryId: z.string().uuid(),
  name: optionalText(160),
  description: optionalText(1800),
  role: optionalText(120),
  technologies: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  projectUrl: safeUrl(1000),
  startDate: monthValue,
  endDate: monthValue,
  bullets: z.array(z.string().trim().min(1).max(400)).max(15).default([]),
  sourceKind: z.enum(['manual', 'roadmap']).default('manual'),
  provenance: ResumeProvenanceSchema.optional(),
}).strict().refine((value) => value.sourceKind !== 'roadmap' || value.provenance?.nodeType === 'project', {
  message: 'Roadmap projects require project provenance.',
  path: ['provenance'],
});

export const ResumeAchievementEntrySchema = z.object({
  entryId: z.string().uuid(),
  title: optionalText(160),
  issuer: optionalText(120),
  date: monthValue,
  description: optionalText(800),
  url: safeUrl(1000),
}).strict();

export const ResumeCertificationEntrySchema = z.object({
  entryId: z.string().uuid(),
  name: optionalText(160),
  title: optionalText(160),
  issuer: optionalText(120),
  organization: optionalText(120),
  issueDate: monthValue,
  date: monthValue,
  description: optionalText(800),
  url: safeUrl(1000),
}).strict().refine((value) => Boolean(value.name || value.title), {
  message: 'A certification name or title is required.',
  path: ['title'],
});

export const ResumeCustomSectionEntrySchema = z.object({
  entryId: z.string().uuid(),
  title: optionalText(160),
  subtitle: optionalText(160),
  date: monthValue,
  description: optionalText(1200),
  url: safeUrl(1000),
  bullets: z.array(z.string().trim().min(1).max(400)).max(12).default([]),
}).strict();

export const ResumeCustomSectionSchema = z.object({
  sectionId: z.string().uuid(),
  title: nonEmptyLabel(60),
  entries: z.array(ResumeCustomSectionEntrySchema).max(20).default([]),
}).strict();

export const ResumeContentSchema = z.object({
  personalInfo: ResumePersonalInfoSchema.default(EMPTY_PERSONAL_INFO),
  summary: optionalText(2000),
  experience: z.array(ResumeExperienceEntrySchema).max(20).default([]),
  education: z.array(ResumeEducationEntrySchema).max(15).default([]),
  skills: z.array(ResumeSkillEntrySchema).max(80).default([]),
  projects: z.array(ResumeProjectEntrySchema).max(20).default([]),
  achievements: z.array(ResumeAchievementEntrySchema).max(30).default([]),
  certifications: z.array(ResumeCertificationEntrySchema).max(30).default([]),
  customSections: z.array(ResumeCustomSectionSchema).max(8).default([]),
}).strict();

// Parsing old v1 documents through these helpers supplies defaults for sections
// introduced after the original schema without mutating the stored source object.
export function mergeResumeContentDefaults(content = {}) {
  const source = content && typeof content === 'object' && !Array.isArray(content) ? content : {};
  return ResumeContentSchema.parse({
    personalInfo: EMPTY_PERSONAL_INFO,
    summary: '',
    experience: [],
    education: [],
    skills: [],
    projects: [],
    achievements: [],
    certifications: [],
    customSections: [],
    ...source,
    personalInfo: { ...EMPTY_PERSONAL_INFO, ...(source.personalInfo || {}) },
  });
}

export function mergeResumeLayoutDefaults(layout = {}) {
  const source = layout && typeof layout === 'object' && !Array.isArray(layout) ? layout : {};
  const visibility = source.visibleSections && typeof source.visibleSections === 'object'
    ? source.visibleSections
    : {};
  return ResumeLayoutSchema.parse({
    fontFamily: 'sans', fontScale: 'standard', density: 'standard', lineSpacing: 'normal',
    pageMargins: 'standard', accent: 'navy', pageSize: 'A4', sectionOrder: [],
    ...source,
    visibleSections: { ...DEFAULT_SECTION_VISIBILITY, ...visibility },
  });
}

export const CreateResumeSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  templateId: ResumeTemplateIdSchema.default('classic-ats'),
  targetRole: z.object({
    roleId: z.string().trim().toLowerCase().min(1).max(100),
    rolePathVersionId: objectIdString,
  }).strict().optional(),
}).strict();

export const RenameResumeSchema = z.object({
  title: z.string().trim().min(1).max(120),
  expectedRecordVersion: z.number().int().nonnegative(),
}).strict();

export const UpdateResumeDraftSchema = z.object({
  expectedRecordVersion: z.number().int().nonnegative(),
  content: ResumeContentSchema,
  templateId: ResumeTemplateIdSchema,
  layout: ResumeLayoutSchema,
}).strict();

export const UpdateResumeTargetRoleSchema = z.object({
  expectedRecordVersion: z.number().int().nonnegative(),
  roleId: z.string().trim().toLowerCase().min(1).max(100),
  rolePathVersionId: objectIdString,
}).strict();

export const ProfileRefreshSchema = z.object({
  expectedRecordVersion: z.number().int().nonnegative(),
  applyFields: z.array(z.enum(['fullName', 'location', 'highestEducation', 'targetRole', 'skills'])).min(1).max(5),
}).strict().refine((value) => new Set(value.applyFields).size === value.applyFields.length, 'Refresh fields must not be duplicated.');

export const RoadmapImportOptionsQuerySchema = z.object({ section: z.enum(['skills', 'projects']) }).strict();

export const RoadmapImportSchema = z.object({
  expectedRecordVersion: z.number().int().nonnegative(),
  section: z.enum(['skills', 'projects']),
  nodeId: z.string().trim().min(1).max(100).toUpperCase(),
}).strict();

export const CreateResumeVersionSchema = z.object({ expectedRecordVersion: z.number().int().nonnegative() }).strict();
export const RestoreResumeVersionSchema = CreateResumeVersionSchema;

export const ResumeValidationReportSchema = z.object({
  errors: z.array(z.object({ code: z.string(), message: z.string(), path: z.string().default('') }).strict()),
  warnings: z.array(z.object({ code: z.string(), message: z.string(), path: z.string().default('') }).strict()),
  estimatedPages: z.number().int().positive(),
  exportAllowed: z.boolean(),
}).strict();

/* -------------------------------------------------------------------------- */
/* Phase 5 AI request / response contracts                                    */
/* -------------------------------------------------------------------------- */

export const ResumeImportModeSchema = z.enum(['merge', 'replace']);

export const ImportResumeFileFieldsSchema = z.object({
  expectedRecordVersion: z.coerce.number().int().nonnegative(),
  importMode: ResumeImportModeSchema.default('merge'),
  aiProcessingConsent: z.union([z.boolean(), z.enum(['true'])]).transform((value) => value === true || value === 'true').refine(Boolean, 'AI processing consent is required.'),
}).strict();

const ParsedText = (max) => z.string().trim().max(max).default('');
const ParsedMonth = z.string().trim().max(7).regex(/^(?:|(?:19|20)\d{2}|(?:19|20)\d{2}-(?:0[1-9]|1[0-2]))$/).default('');

export const ParsedResumeExperienceSchema = z.object({
  jobTitle: ParsedText(120),
  company: ParsedText(120),
  employmentType: ParsedText(60),
  location: ParsedText(120),
  startDate: ParsedMonth,
  endDate: ParsedMonth,
  isCurrent: z.boolean().default(false),
  bullets: z.array(z.string().trim().min(1).max(400)).max(15).default([]),
}).strict();

export const ParsedResumeEducationSchema = z.object({
  institution: ParsedText(160),
  qualification: ParsedText(120),
  fieldOfStudy: ParsedText(120),
  location: ParsedText(120),
  startDate: ParsedMonth,
  endDate: ParsedMonth,
  grade: ParsedText(80),
  details: ParsedText(800),
}).strict();

export const ParsedResumeSkillSchema = z.object({
  name: z.string().trim().min(1).max(80),
  category: ParsedText(60),
}).strict();

export const ParsedResumeProjectSchema = z.object({
  name: ParsedText(160),
  description: ParsedText(1800),
  role: ParsedText(120),
  technologies: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  projectUrl: safeUrl(1000),
  startDate: ParsedMonth,
  endDate: ParsedMonth,
  bullets: z.array(z.string().trim().min(1).max(400)).max(15).default([]),
}).strict();

export const ParsedResumeAchievementSchema = z.object({
  title: ParsedText(160),
  issuer: ParsedText(120),
  date: ParsedMonth,
  description: ParsedText(800),
  url: safeUrl(1000),
}).strict();

export const ParsedResumeCertificationSchema = z.object({
  name: ParsedText(160),
  title: ParsedText(160),
  issuer: ParsedText(120),
  organization: ParsedText(120),
  issueDate: ParsedMonth,
  date: ParsedMonth,
  description: ParsedText(800),
  url: safeUrl(1000),
}).strict().refine((value) => Boolean(value.name || value.title), {
  message: 'A certification name or title is required.',
});

export const ResumeParserOutputSchema = z.object({
  personalInfo: z.object({
    fullName: ParsedText(100),
    email: z.string().trim().max(254).default(''),
    phone: ParsedText(40),
    location: ParsedText(120),
    website: safeUrl(),
    linkedinUrl: safeUrl(),
    githubUrl: safeUrl(),
    portfolioUrl: safeUrl(),
  }).strict().default({}),
  summary: ParsedText(2000),
  experience: z.array(ParsedResumeExperienceSchema).max(20).default([]),
  education: z.array(ParsedResumeEducationSchema).max(15).default([]),
  skills: z.array(ParsedResumeSkillSchema).max(80).default([]),
  projects: z.array(ParsedResumeProjectSchema).max(20).default([]),
  achievements: z.array(ParsedResumeAchievementSchema).max(30).default([]),
  certifications: z.array(ParsedResumeCertificationSchema).max(30).default([]),
  warnings: z.array(z.string().trim().min(1).max(300)).max(30).default([]),
}).strict();

export const ResumeImportResponseSchema = z.object({
  resumeId: objectIdString,
  recordVersion: z.number().int().nonnegative(),
  draftRevision: z.number().int().nonnegative(),
  importMode: ResumeImportModeSchema,
  importedCounts: z.object({
    personalInfoFields: z.number().int().nonnegative(),
    experience: z.number().int().nonnegative(),
    education: z.number().int().nonnegative(),
    skills: z.number().int().nonnegative(),
    projects: z.number().int().nonnegative(),
    achievements: z.number().int().nonnegative(),
    certifications: z.number().int().nonnegative(),
  }).strict(),
  warnings: z.array(z.string().max(300)).max(50),
  content: ResumeContentSchema.optional(),
}).strict();

export const AnalyzeJdRequestSchema = z.object({
  expectedRecordVersion: z.number().int().nonnegative(),
  jobDescription: z.string().trim().min(50).max(30000),
  targetRoleTitle: z.string().trim().max(160).optional().default(''),
  aiProcessingConsent: z.literal(true),
}).strict();

export const ResumeJdKeywordSchema = z.object({
  keyword: z.string().trim().min(1).max(100),
  category: z.enum(['hard', 'soft']),
  context: z.string().trim().max(300).default(''),
}).strict();

export const ResumeMissingKeywordSchema = ResumeJdKeywordSchema.extend({
  roadmapEvidence: z.enum(['verified', 'not_verified', 'not_found']),
  evidenceRefs: z.array(objectIdString).max(20).default([]),
}).strict();

export const ResumeSkillInsertionSuggestionSchema = z.object({
  keyword: z.string().trim().min(1).max(100),
  resumeSection: z.enum(['skills', 'projects', 'experience']),
  source: z.enum(['verified_roadmap', 'existing_resume_fact']),
  sourceNodeIds: z.array(z.string().trim().min(1).max(100)).max(20).default([]),
  suggestedText: z.string().trim().min(1).max(500),
  requiresUserAcceptance: z.literal(true).default(true),
}).strict();

export const AnalyzeJdResponseSchema = z.object({
  atsScore: z.number().int().min(0).max(100),
  categoryScores: z.object({
    keywords: z.number().int().min(0).max(100),
    impact: z.number().int().min(0).max(100),
    formatting: z.number().int().min(0).max(100),
    roleFit: z.number().int().min(0).max(100),
  }).strict(),
  matchedKeywords: z.array(ResumeJdKeywordSchema).max(200),
  missingKeywords: z.array(ResumeMissingKeywordSchema).max(200),
  formattingRedFlags: z.array(z.object({
    code: z.string().trim().min(1).max(80),
    severity: z.enum(['low', 'medium', 'high']),
    message: z.string().trim().min(1).max(400),
    section: z.string().trim().max(60).default(''),
  }).strict()).max(50),
  skillInsertionSuggestions: z.array(ResumeSkillInsertionSuggestionSchema).max(50),
  scoreExplanation: z.array(z.string().trim().min(1).max(400)).max(12).default([]),
  analyzedRecordVersion: z.number().int().nonnegative(),
}).strict();

export const OptimizeBulletRequestSchema = z.object({
  operation: z.literal('rewrite_bullet'),
  section: z.enum(['experience', 'projects']),
  entryId: z.string().uuid(),
  bulletIndex: z.number().int().nonnegative().max(14),
  expectedRecordVersion: z.number().int().nonnegative(),
  aiProcessingConsent: z.literal(true),
}).strict();

export const GenerateSummaryRequestSchema = z.object({
  operation: z.literal('generate_summary'),
  expectedRecordVersion: z.number().int().nonnegative(),
  aiProcessingConsent: z.literal(true),
}).strict();

export const OptimizeContentRequestSchema = z.discriminatedUnion('operation', [
  OptimizeBulletRequestSchema,
  GenerateSummaryRequestSchema,
]);

export const OptimizeContentResponseSchema = z.discriminatedUnion('operation', [
  z.object({
    operation: z.literal('rewrite_bullet'),
    section: z.enum(['experience', 'projects']),
    entryId: z.string().uuid(),
    bulletIndex: z.number().int().nonnegative(),
    originalText: z.string().max(400),
    proposedText: z.string().trim().min(1).max(500),
    sourceFacts: z.array(z.string().trim().min(1).max(300)).max(30),
    unsupportedClaims: z.array(z.string().trim().min(1).max(300)).max(20),
    requiresUserAcceptance: z.literal(true),
  }).strict(),
  z.object({
    operation: z.literal('generate_summary'),
    options: z.array(z.object({
      text: z.string().trim().min(1).max(1200),
      sourceFacts: z.array(z.string().trim().min(1).max(300)).max(30),
      unsupportedClaims: z.array(z.string().trim().min(1).max(300)).max(20),
    }).strict()).length(2),
    requiresUserAcceptance: z.literal(true),
  }).strict(),
]);

export const GenerateCoverLetterRequestSchema = z.object({
  expectedCurrentVersionNumber: z.number().int().nonnegative().optional().default(0),
  companyName: z.string().trim().min(2).max(160),
  roleTitle: z.string().trim().min(2).max(160),
  jobDescription: z.string().trim().min(100).max(30000),
  hiringManagerName: z.string().trim().max(120).optional().default(''),
  tone: z.enum(['professional', 'concise']).default('professional'),
  aiProcessingConsent: z.literal(true),
}).strict();

export const CoverLetterResponseSchema = z.object({
  subject: z.string().trim().min(1).max(180),
  body: z.string().trim().min(100).max(8000),
  companyName: z.string().trim().min(2).max(160),
  roleTitle: z.string().trim().min(2).max(160),
  sourceVersionNumber: z.number().int().nonnegative(),
  verifiedProjectsUsed: z.array(z.object({
    nodeId: z.string().trim().min(1).max(100),
    projectName: z.string().trim().min(1).max(160),
    evidenceRefs: z.array(objectIdString).max(20),
  }).strict()).max(20),
  requiresUserReview: z.literal(true).default(true),
}).strict();

export const ExportCoverLetterPdfRequestSchema = z.object({
  companyName: z.string().trim().min(2).max(160),
  roleTitle: z.string().trim().min(2).max(160),
  subject: z.string().trim().min(1).max(180),
  body: z.string().trim().min(100).max(8000),
}).strict();

export const AiProviderErrorSchema = z.object({
  code: z.enum(['AI_PROVIDER_NOT_CONFIGURED', 'AI_PROVIDER_FAILED', 'AI_OUTPUT_INVALID']),
  message: z.string().trim().min(1).max(300),
  retryable: z.boolean(),
}).strict();

