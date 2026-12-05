import mongoose from 'mongoose';

export const COACH_MESSAGE_ROLES = Object.freeze([
  'user',
  'coach',
]);

export const COACH_MODES = Object.freeze([
  'deterministic',
  'groq_grounded',
  'gemini_grounded',
]);

const suggestedActionSchema = new mongoose.Schema({
  label: { type: String, trim: true, required: true, maxlength: 120 },
  to: { type: String, trim: true, required: true, maxlength: 200 },
  reason: { type: String, trim: true, default: '', maxlength: 240 },
}, { _id: false, strict: 'throw' });

const coachMessageSchema = new mongoose.Schema({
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
  role: {
    type: String,
    enum: COACH_MESSAGE_ROLES,
    required: true,
  },
  content: {
    type: String,
    trim: true,
    required: true,
    minlength: 1,
    maxlength: 4000,
  },
  coachMode: {
    type: String,
    enum: COACH_MODES,
    required: true,
    default: 'deterministic',
  },
  aiConsentUsed: {
    type: Boolean,
    required: true,
    default: false,
  },
  groundedSources: {
    type: [{ type: String, trim: true, maxlength: 80 }],
    default: [],
  },
  usedMemoryIds: {
    type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'CoachMemoryEntry' }],
    default: [],
  },
  suggestedActions: {
    type: [suggestedActionSchema],
    default: [],
  },
  disclaimer: {
    type: String,
    trim: true,
    maxlength: 300,
    default: '',
  },
}, {
  collection: 'coach_messages',
  timestamps: true,
  strict: 'throw',
  versionKey: 'recordVersion',
});

coachMessageSchema.index({ ownerUserId: 1, clerkUserId: 1, createdAt: -1 });

export const CoachMessage = mongoose.model('CoachMessage', coachMessageSchema);
