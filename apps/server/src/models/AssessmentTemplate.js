import mongoose from 'mongoose';

const { Schema } = mongoose;

export const ASSESSMENT_KIND_VALUES = ['skill_self_check', 'project_explanation'];
export const ASSESSMENT_DIFFICULTY_VALUES = ['foundation', 'applied', 'debugging'];

const assessmentOptionSchema = new Schema({
  optionId: { type: String, trim: true, maxlength: 40, required: true },
  text: { type: String, trim: true, maxlength: 400, required: true },
}, { _id: false, strict: 'throw' });

const assessmentQuestionItemSchema = new Schema({
  itemId: { type: String, trim: true, maxlength: 80, required: true },
  prompt: { type: String, trim: true, maxlength: 1000, required: true },
  codeSnippet: { type: String, maxlength: 2000, default: '' },
  options: { type: [assessmentOptionSchema], default: [] },
  correctOptionId: { type: String, trim: true, maxlength: 40, required: true },
  conceptTag: { type: String, trim: true, lowercase: true, maxlength: 100, required: true },
  conceptLabel: { type: String, trim: true, maxlength: 120, required: true },
  explanation: { type: String, trim: true, maxlength: 800, required: true },
  difficulty: {
    type: String,
    enum: ASSESSMENT_DIFFICULTY_VALUES,
    required: true,
    default: 'applied',
  },
}, { _id: false, strict: 'throw' });

const rubricCriterionSchema = new Schema({
  criterionKey: { type: String, trim: true, maxlength: 60, required: true },
  label: { type: String, trim: true, maxlength: 120, required: true },
  weight: { type: Number, min: 1, max: 100, required: true },
  description: { type: String, trim: true, maxlength: 400, required: true },
}, { _id: false, strict: 'throw' });

const assessmentTemplateSchema = new Schema({
  templateKey: { type: String, trim: true, lowercase: true, maxlength: 120, required: true, immutable: true },
  kind: {
    type: String,
    enum: ASSESSMENT_KIND_VALUES,
    required: true,
    immutable: true,
  },
  roleId: { type: String, trim: true, lowercase: true, maxlength: 80, default: 'full-stack-developer' },
  skillId: { type: String, trim: true, lowercase: true, maxlength: 80, default: '' },
  skillAliases: { type: [String], default: [] },
  title: { type: String, trim: true, maxlength: 160, required: true },
  description: { type: String, trim: true, maxlength: 600, required: true },
  version: { type: Number, min: 1, required: true, default: 1 },
  passThreshold: { type: Number, min: 50, max: 100, required: true, default: 75 },
  questionCount: { type: Number, min: 3, max: 10, required: true, default: 5 },
  cooldownMinutes: { type: Number, min: 1, max: 1440, required: true, default: 15 },
  status: {
    type: String,
    enum: ['published', 'archived'],
    required: true,
    default: 'published',
  },
  items: { type: [assessmentQuestionItemSchema], default: [] },
  rubricCriteria: { type: [rubricCriterionSchema], default: [] },
}, { timestamps: true, strict: 'throw', versionKey: 'recordVersion' });

assessmentTemplateSchema.index({ templateKey: 1 }, { unique: true });
assessmentTemplateSchema.index({ kind: 1, status: 1, skillId: 1 });
assessmentTemplateSchema.index({ roleId: 1, kind: 1, status: 1 });

export const AssessmentTemplate = mongoose.model(
  'AssessmentTemplate',
  assessmentTemplateSchema,
  'assessment_templates',
);
