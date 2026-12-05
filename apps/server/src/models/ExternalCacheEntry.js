import mongoose from 'mongoose';

const { Schema } = mongoose;

const externalCacheEntrySchema = new Schema({
  key: {
    type: String,
    required: true,
    trim: true,
    maxlength: 300,
  },
  namespace: {
    type: String,
    required: true,
    trim: true,
    maxlength: 80,
    default: 'default',
  },
  payload: {
    type: Schema.Types.Mixed,
    required: true,
  },
  cachedAt: {
    type: Date,
    required: true,
    default: Date.now,
  },
  expiresAt: {
    type: Date,
    required: true,
  },
}, {
  timestamps: true,
  strict: 'throw',
  versionKey: 'recordVersion',
});

externalCacheEntrySchema.index({ key: 1 }, { unique: true });
externalCacheEntrySchema.index({ namespace: 1, expiresAt: 1 });
externalCacheEntrySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const ExternalCacheEntry = mongoose.model(
  'ExternalCacheEntry',
  externalCacheEntrySchema,
  'external_cache_entries',
);
