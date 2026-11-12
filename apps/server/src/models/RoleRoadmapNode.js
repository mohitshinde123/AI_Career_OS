import mongoose from 'mongoose';

const sourceReferenceSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 180 },
  publisher: { type: String, required: true, trim: true, maxlength: 120 },
  url: { type: String, required: true, trim: true, maxlength: 1000 },
  checkedAt: { type: Date, required: true },
  usageBasis: { type: String, trim: true, maxlength: 300, default: '' },
  usageNotes: { type: String, trim: true, maxlength: 500, default: '' },
}, { _id: false });

const effortEstimateSchema = new mongoose.Schema({
  status: { type: String, enum: ['known', 'unknown'], required: true, default: 'unknown' },
  min: { type: Number, min: 0, default: null },
  max: { type: Number, min: 0, default: null },
  unit: { type: String, enum: ['hours', 'days', 'weeks'], default: null },
  assumptions: { type: String, trim: true, maxlength: 600, default: '' },
}, { _id: false });

effortEstimateSchema.pre('validate', function validateEffort() {
  if (
    this.status === 'unknown' &&
    (this.min !== null || this.max !== null || this.unit !== null)
  ) {
    throw new Error('Unknown effort cannot contain a numeric estimate or unit.');
  }

  if (
    this.status === 'known' &&
    (this.min === null || this.max === null || !this.unit || this.max < this.min)
  ) {
    throw new Error('Known effort requires a valid minimum, maximum and unit.');
  }
});

const validatorSchema = new mongoose.Schema({
  status: { type: String, enum: ['pending_review', 'configured'], required: true, default: 'pending_review' },
  validatorKey: { type: String, trim: true, maxlength: 80, default: null },
  version: { type: Number, min: 1, default: null },
  config: { type: mongoose.Schema.Types.Mixed, default: null },
}, { _id: false });

const verificationPolicySchema = new mongoose.Schema({
  status: { type: String, enum: ['pending_review', 'configured', 'not_required', 'later_phase'], required: true, default: 'pending_review' },
  method: { type: String, enum: ['reviewer', 'system'], default: null },
  version: { type: Number, min: 1, default: null },
  policyRef: { type: String, trim: true, maxlength: 120, default: null },
}, { _id: false });

const requiredEvidenceSchema = new mongoose.Schema({
  evidenceType: { type: String, enum: ['self_report', 'artifact_reference', 'review_record', 'assessment_result', 'interview_feedback'], required: true },
  description: { type: String, required: true, trim: true, maxlength: 500 },
  required: { type: Boolean, default: true },
}, { _id: false });

const roleRoadmapNodeSchema = new mongoose.Schema({
  definitionId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoleRoadmapDefinition', required: true, immutable: true },
  rolePathVersionId: { type: mongoose.Schema.Types.ObjectId, ref: 'RolePathVersion', required: true, immutable: true },
  graphVersion: { type: Number, required: true, min: 1, immutable: true },
  nodeId: { type: String, required: true, trim: true, uppercase: true, immutable: true },
  nodeType: { type: String, enum: ['skill', 'technology', 'project', 'assessment', 'interview_readiness', 'job_readiness'], required: true, immutable: true },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  description: { type: String, required: true, trim: true, maxlength: 1800 },
  availability: { type: String, enum: ['available', 'later_phase', 'unavailable'], required: true, default: 'available' },
  specialization: { type: String, trim: true, maxlength: 120, default: '' },
  skillId: { type: String, trim: true, lowercase: true, default: null },
  roleSkillRequirementId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoleSkillRequirement', default: null },
  effortEstimate: { type: effortEstimateSchema, required: true, default: () => ({ status: 'unknown' }) },
  requiredEvidence: { type: [requiredEvidenceSchema], default: [] },
  completionValidator: { type: validatorSchema, required: true, default: () => ({ status: 'pending_review' }) },
  verificationPolicy: { type: verificationPolicySchema, required: true, default: () => ({ status: 'pending_review' }) },
  sourceReferences: { type: [sourceReferenceSchema], default: [] },
  contentReviewStatus: { type: String, enum: ['pending', 'approved', 'rejected'], required: true, default: 'pending' },
  reviewerClerkUserId: { type: String, trim: true, default: null },
  reviewedAt: { type: Date, default: null },
}, { timestamps: true, strict: 'throw', versionKey: 'recordVersion' });


roleRoadmapNodeSchema.pre('save', async function preventPublishedNodeMutation() {
  const definition = await mongoose.model('RoleRoadmapDefinition').findById(this.definitionId).select('status').lean();
  if (definition?.status === 'published') throw new Error('Published roadmap nodes are immutable; create a new graph version.');
});
roleRoadmapNodeSchema.pre(['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace', 'deleteOne', 'deleteMany'], async function preventPublishedNodeQueryMutation() {
  const docs = await this.model.find(this.getQuery()).select('definitionId').lean();
  if (!docs.length) return;
  const definitionIds = [...new Set(docs.map((doc) => String(doc.definitionId)))];
  const publishedCount = await mongoose.model('RoleRoadmapDefinition').countDocuments({ _id: { $in: definitionIds }, status: 'published' });
  if (publishedCount) throw new Error('Published roadmap nodes are immutable; create a new graph version.');
});

roleRoadmapNodeSchema.index({ definitionId: 1, nodeId: 1 }, { unique: true });
roleRoadmapNodeSchema.index({ definitionId: 1, nodeType: 1, availability: 1 });
roleRoadmapNodeSchema.index({ rolePathVersionId: 1, skillId: 1 });

export const RoleRoadmapNode = mongoose.model('RoleRoadmapNode', roleRoadmapNodeSchema, 'role_roadmap_nodes');
