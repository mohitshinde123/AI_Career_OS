import mongoose from 'mongoose';

const { Schema } = mongoose;

const DATE_PATTERN = /^(?:|(?:19|20)\d{2}(?:-(?:0[1-9]|1[0-2]))?)$/;
const NODE_ID_PATTERN = /^[A-Z0-9][A-Z0-9_-]{2,79}$/;
const SKILL_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{1,99}$/;
const ROLE_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,99}$/;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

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

function uniqueRoadmapNodeLinks(links) {
  const items = Array.isArray(links) ? links : [];
  const seen = new Set();
  for (const item of items) {
    const key = `${String(item?.roadmapId || '')}:${String(item?.roadmapVersionId || '')}:${String(item?.nodeId || '').toUpperCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
  }
  return true;
}

function optionalHttpsUrl(maxLength = 1000) {
  return {
    type: String,
    trim: true,
    maxlength: maxLength,
    default: null,
    validate: {
      validator(value) {
        if (value === null || value === '') return true;
        try {
          const parsed = new URL(value);
          return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
        } catch {
          return false;
        }
      },
      message: 'Only valid HTTPS URLs without embedded credentials are allowed.',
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

const linkedRoadmapNodeSchema = new Schema({
  roadmapId: {
    type: Schema.Types.ObjectId,
    ref: 'Roadmap',
    required: true,
  },
  roadmapVersionId: {
    type: Schema.Types.ObjectId,
    ref: 'RoadmapVersion',
    required: true,
  },
  nodeId: {
    type: String,
    required: true,
    trim: true,
    uppercase: true,
    match: NODE_ID_PATTERN,
  },
}, {
  _id: false,
  strict: 'throw',
});

const projectSchema = new Schema({
  ownerUserId: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    immutable: true,
  },
  clerkUserId: {
    type: String,
    required: true,
    trim: true,
    immutable: true,
  },
  title: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 160,
  },
  slug: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    minlength: 2,
    maxlength: 180,
    match: SLUG_PATTERN,
  },
  tagline: {
    type: String,
    trim: true,
    maxlength: 240,
    default: '',
  },
  description: {
    type: String,
    required: true,
    trim: true,
    minlength: 10,
    maxlength: 3000,
  },
  problemStatement: {
    type: String,
    trim: true,
    maxlength: 1500,
    default: '',
  },
  architectureNotes: {
    type: String,
    trim: true,
    maxlength: 2000,
    default: '',
  },
  roleInProject: {
    type: String,
    trim: true,
    maxlength: 120,
    default: '',
  },
  contributions: {
    type: [{
      type: String,
      trim: true,
      minlength: 1,
      maxlength: 500,
    }],
    default: [],
    validate: maxItems(20, 'Contributions'),
  },
  techStack: {
    type: [{
      type: String,
      trim: true,
      minlength: 1,
      maxlength: 60,
    }],
    default: [],
    validate: [
      maxItems(30, 'Tech stack items'),
      uniqueItems('Tech stack items'),
    ],
  },
  canonicalSkillIds: {
    type: [{
      type: String,
      trim: true,
      lowercase: true,
      match: SKILL_ID_PATTERN,
    }],
    default: [],
    validate: [
      maxItems(30, 'Canonical skill IDs'),
      uniqueItems('Canonical skill IDs'),
    ],
  },
  targetRoleIds: {
    type: [{
      type: String,
      trim: true,
      lowercase: true,
      match: ROLE_ID_PATTERN,
    }],
    default: [],
    validate: [
      maxItems(15, 'Target role IDs'),
      uniqueItems('Target role IDs'),
    ],
  },
  repoUrl: optionalHttpsUrl(1000),
  liveUrl: optionalHttpsUrl(1000),
  demoVideoUrl: optionalHttpsUrl(1000),
  docUrl: optionalHttpsUrl(1000),
  linkedRoadmapNodes: {
    type: [linkedRoadmapNodeSchema],
    default: [],
    validate: [
      maxItems(25, 'Linked roadmap nodes'),
      {
        validator: uniqueRoadmapNodeLinks,
        message: 'Linked roadmap nodes must be unique per roadmap, version, and node ID.',
      },
    ],
  },
  startDate: dateField(),
  endDate: dateField(),
  isOngoing: {
    type: Boolean,
    default: false,
  },
  visibility: {
    type: String,
    enum: ['private', 'workspace', 'portfolio'],
    required: true,
    default: 'private',
  },
  status: {
    type: String,
    enum: ['draft', 'published', 'archived'],
    required: true,
    default: 'draft',
  },
  publishedAt: {
    type: Date,
    default: null,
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
});

projectSchema.pre('validate', function syncLifecycleAndUrls() {
  for (const field of ['repoUrl', 'liveUrl', 'demoVideoUrl', 'docUrl']) {
    if (this[field] === '') {
      this[field] = null;
    }
  }
  if (this.status === 'published' && !this.publishedAt) {
    this.publishedAt = new Date();
  }
  if (this.status === 'archived') {
    if (!this.archivedAt) {
      this.archivedAt = new Date();
    }
  } else {
    this.archivedAt = null;
  }
});

projectSchema.index(
  { ownerUserId: 1, clerkUserId: 1, slug: 1 },
  { unique: true },
);
projectSchema.index({
  ownerUserId: 1,
  clerkUserId: 1,
  status: 1,
  updatedAt: -1,
});
projectSchema.index({
  ownerUserId: 1,
  clerkUserId: 1,
  'linkedRoadmapNodes.roadmapId': 1,
  'linkedRoadmapNodes.roadmapVersionId': 1,
  'linkedRoadmapNodes.nodeId': 1,
});

export const Project = mongoose.model('Project', projectSchema, 'projects');