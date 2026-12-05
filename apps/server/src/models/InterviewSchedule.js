import mongoose from 'mongoose';

export const INTERVIEW_SCHEDULE_STATUSES = Object.freeze([
  'proposed',
  'confirmed',
  'completed',
  'cancelled',
]);

const interviewScheduleSchema = new mongoose.Schema({
  employerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'EmployerOrganization',
    required: true,
    immutable: true,
  },
  recruiterUserId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    immutable: true,
  },
  candidateUserId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    immutable: true,
  },
  candidateClerkUserId: {
    type: String,
    required: true,
    trim: true,
    immutable: true,
  },
  shortlistId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'EmployerShortlist',
    default: null,
  },
  jobPostingId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'EmployerJobPosting',
    default: null,
  },
  title: {
    type: String,
    trim: true,
    required: true,
    minlength: 3,
    maxlength: 140,
  },
  scheduledFor: {
    type: Date,
    required: true,
  },
  durationMinutes: {
    type: Number,
    min: 15,
    max: 180,
    required: true,
    default: 45,
  },
  meetingLink: {
    type: String,
    trim: true,
    maxlength: 500,
    default: '',
  },
  status: {
    type: String,
    enum: INTERVIEW_SCHEDULE_STATUSES,
    required: true,
    default: 'proposed',
  },
  notes: {
    type: String,
    trim: true,
    maxlength: 1200,
    default: '',
  },
}, {
  collection: 'interview_schedules',
  timestamps: true,
  strict: 'throw',
  versionKey: 'recordVersion',
});

interviewScheduleSchema.index({ employerId: 1, scheduledFor: 1 });
interviewScheduleSchema.index({ candidateUserId: 1, candidateClerkUserId: 1, scheduledFor: 1 });

export const InterviewSchedule = mongoose.model('InterviewSchedule', interviewScheduleSchema);
