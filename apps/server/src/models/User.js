import mongoose from 'mongoose';

export const USER_ROLES = Object.freeze([
  'candidate',
  'tpo_admin',
  'employer_recruiter',
  'employer_admin',
  'platform_admin',
]);

const userSchema = new mongoose.Schema({
  clerkUserId: { type: String, required: true, unique: true, immutable: true },
  accountStatus: { type: String, enum: ['active', 'disabled'], default: 'active', required: true },
  roles: {
    type: [{ type: String, enum: USER_ROLES }],
    required: true,
    default: () => ['candidate'],
    validate: {
      validator: (arr) => Array.isArray(arr) && arr.length > 0 && new Set(arr).size === arr.length,
      message: 'User must have at least one unique valid role.',
    },
  },
}, {
  timestamps: true,
  strict: 'throw',
  versionKey: 'recordVersion',
});

export const User = mongoose.model('User', userSchema);