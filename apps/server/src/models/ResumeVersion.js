import mongoose from 'mongoose';
import { RESUME_TEMPLATE_IDS } from '@talentbridge/contracts/resume';
import {
  resumeContentSchema,
  resumeLayoutSchema,
  resumeTargetRoleSchema,
} from './Resume.js';

const { Schema } = mongoose;

const resumeVersionSchema = new Schema({
  resumeId: {
    type: Schema.Types.ObjectId,
    ref: 'Resume',
    required: true,
    immutable: true,
  },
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
  versionNumber: {
    type: Number,
    required: true,
    min: 1,
    immutable: true,
  },
  targetRole: {
    type: resumeTargetRoleSchema,
    required: true,
    immutable: true,
  },
  content: {
    type: resumeContentSchema,
    required: true,
    immutable: true,
  },
  templateId: {
    type: String,
    enum: RESUME_TEMPLATE_IDS,
    required: true,
    immutable: true,
  },
  layout: {
    type: resumeLayoutSchema,
    required: true,
    immutable: true,
  },
  changeType: {
    type: String,
    enum: ['initial', 'save', 'restore', 'duplicate'],
    required: true,
    immutable: true,
  },
  restoredFromVersionId: {
    type: Schema.Types.ObjectId,
    ref: 'ResumeVersion',
    default: null,
    immutable: true,
  },
  duplicatedFromResumeId: {
    type: Schema.Types.ObjectId,
    ref: 'Resume',
    default: null,
    immutable: true,
  },
  duplicatedFromVersionId: {
    type: Schema.Types.ObjectId,
    ref: 'ResumeVersion',
    default: null,
    immutable: true,
  },
  profileSource: {
    fields: {
      type: [String],
      default: [],
      immutable: true,
    },
    refreshedAt: {
      type: Date,
      default: null,
      immutable: true,
    },
  },
  contentHash: {
    type: String,
    required: true,
    immutable: true,
    match: /^[a-f0-9]{64}$/,
  },
  createdByClerkUserId: {
    type: String,
    required: true,
    immutable: true,
  },
}, {
  timestamps: {
    createdAt: true,
    updatedAt: false,
  },
  strict: 'throw',
  versionKey: false,
  minimize: false,
});

resumeVersionSchema.index(
  {
    resumeId: 1,
    versionNumber: 1,
  },
  {
    unique: true,
  },
);

resumeVersionSchema.index({
  ownerUserId: 1,
  clerkUserId: 1,
  resumeId: 1,
  createdAt: -1,
});

resumeVersionSchema.pre('save', function preventSnapshotUpdate() {
  if (!this.isNew) {
    throw new Error(
      'ResumeVersion snapshots are immutable. Create a new version instead.',
    );
  }
});

resumeVersionSchema.pre(
  'deleteOne',
  {
    document: true,
    query: false,
  },
  function preventDocumentDelete() {
    throw new Error(
      'ResumeVersion snapshots cannot be deleted.',
    );
  },
);

resumeVersionSchema.pre([
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'replaceOne',
  'findOneAndReplace',
  'deleteOne',
  'deleteMany',
  'findOneAndDelete',
], function preventQueryMutation() {
  throw new Error(
    'ResumeVersion snapshots are immutable. Create a new version instead.',
  );
});

export const ResumeVersion = mongoose.model(
  'ResumeVersion',
  resumeVersionSchema,
  'resume_versions',
);