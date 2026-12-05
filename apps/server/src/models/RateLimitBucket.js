import mongoose from 'mongoose';

const { Schema } = mongoose;

const rateLimitBucketSchema = new Schema({
  key: {
    type: String,
    required: true,
    trim: true,
    maxlength: 300,
  },
  prefix: {
    type: String,
    required: true,
    trim: true,
    maxlength: 80,
    default: 'default',
  },
  hits: {
    type: Number,
    required: true,
    min: 0,
    default: 0,
  },
  resetAt: {
    type: Date,
    required: true,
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

rateLimitBucketSchema.index({ key: 1 }, { unique: true });
rateLimitBucketSchema.index({ prefix: 1, expiresAt: 1 });
rateLimitBucketSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RateLimitBucket = mongoose.model(
  'RateLimitBucket',
  rateLimitBucketSchema,
  'rate_limit_buckets',
);
