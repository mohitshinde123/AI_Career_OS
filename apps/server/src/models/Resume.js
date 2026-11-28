import mongoose from 'mongoose';
import {
  RESUME_ACCENT_IDS,
  RESUME_PROGRESS_STATES,
  RESUME_SECTION_IDS,
  RESUME_SOURCE_KINDS,
  RESUME_TEMPLATE_IDS,
} from '@talentbridge/contracts/resume';

const { Schema } = mongoose;

const DATE_PATTERN =
  /^(?:|(?:19|20)\d{2}(?:-(?:0[1-9]|1[0-2]))?)$/;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const HTTP_URL_PATTERN = /^https?:\/\//i;

function maxItems(max, label) {
  return {
    validator(value) {
      return !Array.isArray(value) || value.length <= max;
    },
    message: `${label} cannot contain more than ${max} items.`,
  };
}

function uniqueItems(label) {
  return {
    validator(value) {
      const items = Array.isArray(value) ? value : [];
      return new Set(items).size === items.length;
    },
    message: `${label} cannot contain duplicate values.`,
  };
}

function optionalHttpUrl(maxLength = 500) {
  return {
    type: String,
    trim: true,
    maxlength: maxLength,
    default: '',
    validate: {
      validator(value) {
        return !value || HTTP_URL_PATTERN.test(value);
      },
      message: 'Enter a valid HTTP or HTTPS URL.',
    },
  };
}

function dateField() {
  return {
    type: String,
    trim: true,
    maxlength: 7,
    match: DATE_PATTERN,
    default: '',
  };
}

function uuidField() {
  return {
    type: String,
    required: true,
    immutable: true,
    match: UUID_PATTERN,
  };
}

const provenanceEvidenceSchema = new Schema({
  evidenceId: {
    type: Schema.Types.ObjectId,
    required: true,
  },
  evidenceType: {
    type: String,
    enum: ['self_report', 'artifact_reference'],
    required: true,
  },
  status: {
    type: String,
    enum: ['submitted', 'accepted', 'rejected'],
    required: true,
  },
  referenceUrl: {
    type: String,
    maxlength: 1000,
    default: null,
  },
  submittedAt: {
    type: Date,
    default: null,
  },
}, {
  _id: false,
  strict: 'throw',
});

const provenanceSchema = new Schema({
  source: {
    type: String,
    enum: ['roadmap'],
    required: true,
  },
  roadmapId: {
    type: Schema.Types.ObjectId,
    required: true,
  },
  roadmapVersionId: {
    type: Schema.Types.ObjectId,
    required: true,
  },
  roadmapVersion: {
    type: Number,
    required: true,
    min: 1,
  },
  roleId: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100,
  },
  rolePathVersionId: {
    type: Schema.Types.ObjectId,
    required: true,
  },
  definitionId: {
    type: Schema.Types.ObjectId,
    required: true,
  },
  graphVersion: {
    type: Number,
    required: true,
    min: 1,
  },
  nodeId: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100,
  },
  nodeType: {
    type: String,
    enum: ['skill', 'project'],
    required: true,
  },
  progressState: {
    type: String,
    enum: RESUME_PROGRESS_STATES,
    required: true,
  },
  evidenceRef: {
    type: [provenanceEvidenceSchema],
    default: [],
    validate: maxItems(20, 'Evidence references'),
  },
  importedAt: {
    type: Date,
    required: true,
  },
}, {
  _id: false,
  strict: 'throw',
});

export const resumeTargetRoleSchema = new Schema({
  careerGoalId: {
    type: Schema.Types.ObjectId,
    ref: 'CareerGoal',
    default: null,
  },
  roleId: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    minlength: 1,
    maxlength: 100,
  },
  rolePathVersionId: {
    type: Schema.Types.ObjectId,
    ref: 'RolePathVersion',
    required: true,
  },
  rolePathVersion: {
    type: Number,
    required: true,
    min: 1,
  },
  roleTitle: {
    type: String,
    required: true,
    trim: true,
    minlength: 1,
    maxlength: 120,
  },
}, {
  _id: false,
  strict: 'throw',
});

const personalInfoSchema = new Schema({
  fullName: {
    type: String,
    trim: true,
    maxlength: 100,
    default: '',
  },
  email: {
    type: String,
    trim: true,
    lowercase: true,
    maxlength: 254,
    default: '',
  },
  phone: {
    type: String,
    trim: true,
    maxlength: 40,
    default: '',
  },
  location: {
    type: String,
    trim: true,
    maxlength: 120,
    default: '',
  },
  website: optionalHttpUrl(500),
  linkedinUrl: optionalHttpUrl(500),
  githubUrl: optionalHttpUrl(500),
  portfolioUrl: optionalHttpUrl(500),
}, {
  _id: false,
  strict: 'throw',
});

const experienceSchema = new Schema({
  entryId: uuidField(),
  jobTitle: {
    type: String,
    trim: true,
    maxlength: 120,
    default: '',
  },
  company: {
    type: String,
    trim: true,
    maxlength: 120,
    default: '',
  },
  employmentType: {
    type: String,
    trim: true,
    maxlength: 60,
    default: '',
  },
  location: {
    type: String,
    trim: true,
    maxlength: 120,
    default: '',
  },
  startDate: dateField(),
  endDate: dateField(),
  isCurrent: {
    type: Boolean,
    default: false,
  },
  bullets: {
    type: [{
      type: String,
      trim: true,
      minlength: 1,
      maxlength: 400,
    }],
    default: [],
    validate: maxItems(15, 'Experience bullets'),
  },
}, {
  _id: false,
  strict: 'throw',
});

const educationSchema = new Schema({
  entryId: uuidField(),
  institution: {
    type: String,
    trim: true,
    maxlength: 160,
    default: '',
  },
  qualification: {
    type: String,
    trim: true,
    maxlength: 120,
    default: '',
  },
  fieldOfStudy: {
    type: String,
    trim: true,
    maxlength: 120,
    default: '',
  },
  location: {
    type: String,
    trim: true,
    maxlength: 120,
    default: '',
  },
  startDate: dateField(),
  endDate: dateField(),
  grade: {
    type: String,
    trim: true,
    maxlength: 80,
    default: '',
  },
  details: {
    type: String,
    trim: true,
    maxlength: 800,
    default: '',
  },
  sourceKind: {
    type: String,
    enum: ['manual', 'career_profile'],
    required: true,
    default: 'manual',
  },
}, {
  _id: false,
  strict: 'throw',
});

const skillSchema = new Schema({
  entryId: uuidField(),
  name: {
    type: String,
    trim: true,
    maxlength: 80,
    default: '',
  },
  category: {
    type: String,
    trim: true,
    maxlength: 60,
    default: '',
  },
  sourceKind: {
    type: String,
    enum: RESUME_SOURCE_KINDS,
    required: true,
    default: 'manual',
  },
  provenance: {
    type: provenanceSchema,
    default: undefined,
  },
}, {
  _id: false,
  strict: 'throw',
});

const projectSchema = new Schema({
  entryId: uuidField(),
  name: {
    type: String,
    trim: true,
    maxlength: 160,
    default: '',
  },
  description: {
    type: String,
    trim: true,
    maxlength: 1800,
    default: '',
  },
  role: {
    type: String,
    trim: true,
    maxlength: 120,
    default: '',
  },
  technologies: {
    type: [{
      type: String,
      trim: true,
      minlength: 1,
      maxlength: 60,
    }],
    default: [],
    validate: maxItems(30, 'Project technologies'),
  },
  projectUrl: optionalHttpUrl(1000),
  startDate: dateField(),
  endDate: dateField(),
  bullets: {
    type: [{
      type: String,
      trim: true,
      minlength: 1,
      maxlength: 400,
    }],
    default: [],
    validate: maxItems(15, 'Project bullets'),
  },
  sourceKind: {
    type: String,
    enum: ['manual', 'roadmap'],
    required: true,
    default: 'manual',
  },
  provenance: {
    type: provenanceSchema,
    default: undefined,
  },
}, {
  _id: false,
  strict: 'throw',
});

const achievementSchema = new Schema({
  entryId: uuidField(),
  title: {
    type: String,
    trim: true,
    maxlength: 160,
    default: '',
  },
  issuer: {
    type: String,
    trim: true,
    maxlength: 120,
    default: '',
  },
  date: dateField(),
  description: {
    type: String,
    trim: true,
    maxlength: 800,
    default: '',
  },
  url: optionalHttpUrl(1000),
}, {
  _id: false,
  strict: 'throw',
});

const certificationSchema = new Schema({
  entryId: uuidField(),
  name: {
    type: String,
    trim: true,
    maxlength: 160,
    default: '',
  },
  title: {
    type: String,
    trim: true,
    maxlength: 160,
    default: '',
    validate: {
      validator(value) {
        return Boolean(value || this.name);
      },
      message: 'A certification name or title is required.',
    },
  },
  issuer: {
    type: String,
    trim: true,
    maxlength: 120,
    default: '',
  },
  organization: {
    type: String,
    trim: true,
    maxlength: 120,
    default: '',
  },
  issueDate: dateField(),
  date: dateField(),
  description: {
    type: String,
    trim: true,
    maxlength: 800,
    default: '',
  },
  url: optionalHttpUrl(1000),
}, {
  _id: false,
  strict: 'throw',
});

const customSectionEntrySchema = new Schema({
  entryId: uuidField(),
  title: {
    type: String,
    trim: true,
    maxlength: 160,
    default: '',
  },
  subtitle: {
    type: String,
    trim: true,
    maxlength: 160,
    default: '',
  },
  date: dateField(),
  description: {
    type: String,
    trim: true,
    maxlength: 1200,
    default: '',
  },
  url: optionalHttpUrl(1000),
  bullets: {
    type: [{
      type: String,
      trim: true,
      minlength: 1,
      maxlength: 400,
    }],
    default: [],
    validate: maxItems(12, 'Custom section bullets'),
  },
}, {
  _id: false,
  strict: 'throw',
});

const customSectionSchema = new Schema({
  sectionId: {
    type: String,
    required: true,
    immutable: true,
    match: UUID_PATTERN,
  },
  title: {
    type: String,
    required: true,
    trim: true,
    minlength: 1,
    maxlength: 60,
  },
  entries: {
    type: [customSectionEntrySchema],
    default: [],
    validate: maxItems(20, 'Custom section entries'),
  },
}, {
  _id: false,
  strict: 'throw',
});

export const resumeContentSchema = new Schema({
  personalInfo: {
    type: personalInfoSchema,
    default: () => ({}),
  },
  summary: {
    type: String,
    trim: true,
    maxlength: 2000,
    default: '',
  },
  experience: {
    type: [experienceSchema],
    default: [],
    validate: maxItems(20, 'Experience entries'),
  },
  education: {
    type: [educationSchema],
    default: [],
    validate: maxItems(15, 'Education entries'),
  },
  skills: {
    type: [skillSchema],
    default: [],
    validate: maxItems(80, 'Skills'),
  },
  projects: {
    type: [projectSchema],
    default: [],
    validate: maxItems(20, 'Projects'),
  },
  achievements: {
    type: [achievementSchema],
    default: [],
    validate: maxItems(30, 'Achievements'),
  },
  certifications: {
    type: [certificationSchema],
    default: [],
    validate: maxItems(30, 'Certifications'),
  },
  customSections: {
    type: [customSectionSchema],
    default: [],
    validate: maxItems(8, 'Custom sections'),
  },
}, {
  _id: false,
  strict: 'throw',
});

const visibleSectionsSchema = new Schema({
  personalInfo: {
    type: Boolean,
    default: true,
  },
  summary: {
    type: Boolean,
    default: true,
  },
  experience: {
    type: Boolean,
    default: true,
  },
  education: {
    type: Boolean,
    default: true,
  },
  skills: {
    type: Boolean,
    default: true,
  },
  projects: {
    type: Boolean,
    default: true,
  },
  certifications: {
    type: Boolean,
    default: true,
  },
  achievements: {
    type: Boolean,
    default: true,
  },
  customSections: {
    type: Boolean,
    default: true,
  },
}, {
  _id: false,
  strict: 'throw',
});

export const resumeLayoutSchema = new Schema({
  fontFamily: {
    type: String,
    enum: ['sans', 'serif', 'mono-accent'],
    default: 'sans',
  },
  fontScale: {
    type: String,
    enum: ['compact', 'standard', 'large'],
    default: 'standard',
  },
  density: { type: String, enum: ['compact', 'standard', 'comfortable'], default: 'standard' },
  lineSpacing: {
    type: String,
    enum: ['tight', 'normal', 'relaxed'],
    default: 'normal',
  },
  pageMargins: {
    type: String,
    enum: ['narrow', 'standard', 'wide'],
    default: 'standard',
  },
  accent: {
    type: String,
    enum: RESUME_ACCENT_IDS,
    default: 'navy',
  },
  pageSize: {
    type: String,
    enum: ['A4'],
    default: 'A4',
  },
  sectionOrder: {
    type: [{
      type: String,
      enum: RESUME_SECTION_IDS,
    }],
    default: [],
    validate: [
      maxItems(RESUME_SECTION_IDS.length, 'Section order'),
      uniqueItems('Section order'),
    ],
  },
  visibleSections: {
    type: visibleSectionsSchema,
    default: () => ({}),
  },
}, {
  _id: false,
  strict: 'throw',
});

const resumeSchema = new Schema({
  ownerUserId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    immutable: true,
  },
  clerkUserId: {
    type: String,
    required: true,
    immutable: true,
  },
  title: {
    type: String,
    required: true,
    trim: true,
    minlength: 1,
    maxlength: 120,
  },
  status: {
    type: String,
    enum: ['active', 'archived'],
    required: true,
    default: 'active',
  },
  targetRole: {
    type: resumeTargetRoleSchema,
    required: true,
  },
  draftContent: {
    type: resumeContentSchema,
    required: true,
    default: () => ({}),
  },
  draftTemplateId: {
    type: String,
    enum: RESUME_TEMPLATE_IDS,
    required: true,
    default: 'classic-ats',
  },
  draftLayout: {
    type: resumeLayoutSchema,
    required: true,
    default: () => ({}),
  },
  draftRevision: {
    type: Number,
    required: true,
    min: 0,
    default: 0,
  },
  draftSavedAt: {
    type: Date,
    default: null,
  },
  currentVersionId: {
    type: Schema.Types.ObjectId,
    ref: 'ResumeVersion',
    default: null,
  },
  currentVersionNumber: {
    type: Number,
    required: true,
    min: 0,
    default: 0,
  },
  archivedAt: {
    type: Date,
    default: null,
  },
}, {
  timestamps: true,
  strict: 'throw',
  versionKey: 'recordVersion',
  optimisticConcurrency: true,
  minimize: false,
});

resumeSchema.index({
  ownerUserId: 1,
  clerkUserId: 1,
  status: 1,
  updatedAt: -1,
});

resumeSchema.index({
  ownerUserId: 1,
  clerkUserId: 1,
  'targetRole.roleId': 1,
  status: 1,
  updatedAt: -1,
});

export const Resume = mongoose.model(
  'Resume',
  resumeSchema,
  'resumes',
);
