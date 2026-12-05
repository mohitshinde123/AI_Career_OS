import mongoose from 'mongoose';

const { Schema } = mongoose;

export const CHAT_MESSAGE_ROLES = Object.freeze(['USER', 'ASSISTANT']);

const chatMessageSchema = new Schema(
  {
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
    role: {
      type: String,
      enum: CHAT_MESSAGE_ROLES,
      required: true,
      immutable: true,
    },
    content: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 8000,
    },
  },
  {
    collection: 'chat_messages',
    timestamps: true,
    strict: 'throw',
    versionKey: 'recordVersion',
  },
);

chatMessageSchema.index({ ownerUserId: 1, clerkUserId: 1, createdAt: 1 });

export const ChatMessage =
  mongoose.models.ChatMessage || mongoose.model('ChatMessage', chatMessageSchema);
