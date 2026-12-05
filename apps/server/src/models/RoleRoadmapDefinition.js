import mongoose from 'mongoose';

const sourceReferenceSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 180 },
  publisher: { type: String, required: true, trim: true, maxlength: 120 },
  url: { type: String, required: true, trim: true, maxlength: 1000 },
  checkedAt: { type: Date, required: true },
  usageBasis: { type: String, trim: true, maxlength: 300, default: '' },
  usageNotes: { type: String, trim: true, maxlength: 500, default: '' },
}, { _id: false });

const stageDefinitionSchema = new mongoose.Schema({
  stageId: { type: String, required: true, trim: true, lowercase: true, maxlength: 80 },
  title: { type: String, required: true, trim: true, maxlength: 140 },
  description: { type: String, trim: true, maxlength: 400, default: '' },
  outcome: { type: String, trim: true, maxlength: 400, default: '' },
  nodeIds: { type: [String], default: [] },
}, { _id: false });

const roleOverviewSchema = new mongoose.Schema({
  headline: { type: String, trim: true, maxlength: 180, default: '' },
  summary: { type: String, trim: true, maxlength: 600, default: '' },
  suitsIf: { type: [String], default: [] },
  considerations: { type: [String], default: [] },
  scopeNote: { type: String, trim: true, maxlength: 400, default: '' },
}, { _id: false });

const roleRoadmapDefinitionSchema = new mongoose.Schema({
  roleId: { type: String, required: true, trim: true, lowercase: true, immutable: true },
  rolePathVersionId: { type: mongoose.Schema.Types.ObjectId, ref: 'RolePathVersion', required: true, immutable: true },
  graphVersion: { type: Number, required: true, min: 1, immutable: true },
  geographyScope: { type: String, enum: ['global', 'regional'], required: true, default: 'global', immutable: true },
  geographyCode: { type: String, trim: true, uppercase: true, default: null, immutable: true },
  schemaVersion: { type: Number, required: true, min: 1, default: 1, immutable: true },
  status: { type: String, enum: ['draft', 'published', 'archived'], required: true, default: 'draft' },
  reviewStatus: { type: String, enum: ['pending', 'approved', 'rejected'], required: true, default: 'pending' },
  validationStatus: { type: String, enum: ['pending', 'passed', 'failed'], required: true, default: 'pending' },
  sourceReferences: { type: [sourceReferenceSchema], default: [] },
  stageDefinitions: { type: [stageDefinitionSchema], default: [] },
  roleOverview: { type: roleOverviewSchema, default: undefined },
  changeSummary: { type: String, trim: true, maxlength: 1200, default: '' },
  createdByClerkUserId: { type: String, trim: true, default: null, immutable: true },
  reviewerClerkUserId: { type: String, trim: true, default: null },
  ownerApprovedByClerkUserId: { type: String, trim: true, default: null },
  reviewedAt: { type: Date, default: null },
  validatedAt: { type: Date, default: null },
  approvedAt: { type: Date, default: null },
  publishedAt: { type: Date, default: null },
  supersedesDefinitionId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoleRoadmapDefinition', default: null, immutable: true },
}, { timestamps: true, strict: 'throw', versionKey: 'recordVersion' });

roleRoadmapDefinitionSchema.pre('validate', function enforceDefinitionGovernance() {
  if (this.geographyScope === 'global' && this.geographyCode) {
    throw new Error('A global roadmap definition cannot specify a geography code.');
  }

  if (this.geographyScope === 'regional' && !this.geographyCode) {
    throw new Error('A regional roadmap definition requires an approved geography code.');
  }

  if (this.status === 'published') {
    const complete = this.reviewStatus === 'approved'
      && this.validationStatus === 'passed'
      && this.sourceReferences?.length
      && this.reviewerClerkUserId
      && this.ownerApprovedByClerkUserId
      && this.reviewedAt
      && this.validatedAt
      && this.approvedAt
      && this.publishedAt;

    if (!complete) {
      throw new Error(
        'A published roadmap definition requires validation, subject-matter review, owner approval and source references.'
      );
    }
  }
});


roleRoadmapDefinitionSchema.pre('save', async function preventPublishedDefinitionMutation() {
  if (this.isNew) return;
  const persisted = await this.constructor.findById(this._id).select('status').lean();
  if (persisted?.status === 'published') {
    const changedPaths = this.modifiedPaths().filter((path) => path !== 'status');
    if (changedPaths.length || (this.isModified('status') && this.status !== 'archived')) {
      throw new Error('Published roadmap definitions are immutable; create a new graph version.');
    }
  }
});
roleRoadmapDefinitionSchema.pre(['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace', 'deleteOne', 'deleteMany'], async function preventPublishedDefinitionQueryMutation() {
  const docs = await this.model.find(this.getQuery()).select('status').lean();
  if (docs.some((doc) => doc.status === 'published')) {
    throw new Error('Published roadmap definitions are immutable; create a new graph version.');
  }
});

roleRoadmapDefinitionSchema.index({ rolePathVersionId: 1, geographyScope: 1, geographyCode: 1, graphVersion: 1 }, { unique: true });
roleRoadmapDefinitionSchema.index({ rolePathVersionId: 1, geographyScope: 1, geographyCode: 1, status: 1, graphVersion: -1 });

export const RoleRoadmapDefinition = mongoose.model('RoleRoadmapDefinition', roleRoadmapDefinitionSchema, 'role_roadmap_definitions');
