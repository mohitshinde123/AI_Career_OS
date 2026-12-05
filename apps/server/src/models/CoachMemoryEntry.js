import mongoose from 'mongoose';

export const COACH_MEMORY_CATEGORIES = Object.freeze([
  'goal',
  'constraint',
  'preference',
  'strength',
  'learning_style',
  'milestone',
  'note',
]);

export const COACH_MEMORY_SOURCES = Object.freeze([
  'user',
  'career_state',
]);

const coachMemoryEntrySchema = new mongoose.Schema({
  ownerUserId: {
    type: mongoose.Schema.Types.ObjectId,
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
  category: {
    type: String,
    enum: COACH_MEMORY_CATEGORIES,
    required: true,
    default: 'note',
  },
  title: {
    type: String,
    trim: true,
    required: true,
    minlength: 1,
    maxlength: 120,
  },
  content: {
    type: String,
    trim: true,
    required: true,
    minlength: 1,
    maxlength: 1000,
  },
  source: {
    type: String,
    enum: COACH_MEMORY_SOURCES,
    required: true,
    default: 'user',
  },
  isExcluded: {
    type: Boolean,
    required: true,
    default: false,
  },
}, {
  collection: 'coach_memory_entries',
  timestamps: true,
  strict: 'throw',
  versionKey: 'recordVersion',
});

coachMemoryEntrySchema.index({ ownerUserId: 1, clerkUserId: 1, updatedAt: -1 });
coachMemoryEntrySchema.index({ ownerUserId: 1, clerkUserId: 1, isExcluded: 1, updatedAt: -1 });

export const CoachMemoryEntry = mongoose.model('CoachMemoryEntry', coachMemoryEntrySchema);
