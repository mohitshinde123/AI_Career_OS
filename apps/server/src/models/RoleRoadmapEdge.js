import mongoose from 'mongoose';

const sourceReferenceSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 180 },
  publisher: { type: String, required: true, trim: true, maxlength: 120 },
  url: { type: String, required: true, trim: true, maxlength: 1000 },
  checkedAt: { type: Date, required: true },
  usageBasis: { type: String, trim: true, maxlength: 300, default: '' },
  usageNotes: { type: String, trim: true, maxlength: 500, default: '' },
}, { _id: false });

const roleRoadmapEdgeSchema = new mongoose.Schema({
  definitionId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoleRoadmapDefinition', required: true, immutable: true },
  rolePathVersionId: { type: mongoose.Schema.Types.ObjectId, ref: 'RolePathVersion', required: true, immutable: true },
  graphVersion: { type: Number, required: true, min: 1, immutable: true },
  edgeId: { type: String, required: true, trim: true, uppercase: true, immutable: true },
  sourceNodeId: { type: String, required: true, trim: true, uppercase: true, immutable: true },
  targetNodeId: { type: String, required: true, trim: true, uppercase: true, immutable: true },
  edgeType: { type: String, enum: ['required_prerequisite', 'recommended_dependency', 'sequence', 'produces_evidence'], required: true, immutable: true },
  prerequisiteState: { type: String, enum: ['completed', 'verified'], default: null },
  rationale: { type: String, trim: true, maxlength: 800, default: '' },
  sourceReferences: { type: [sourceReferenceSchema], default: [] },
  contentReviewStatus: { type: String, enum: ['pending', 'approved', 'rejected'], required: true, default: 'pending' },
  reviewerClerkUserId: { type: String, trim: true, default: null },
  reviewedAt: { type: Date, default: null },
}, { timestamps: true, strict: 'throw', versionKey: 'recordVersion' });

roleRoadmapEdgeSchema.pre('validate', function validatePrerequisiteState() {
  if (this.edgeType === 'required_prerequisite' && !this.prerequisiteState) {
    throw new Error(
      'A required prerequisite edge must specify whether Completed or Verified evidence is required.'
    );
  }

  if (this.edgeType !== 'required_prerequisite' && this.prerequisiteState) {
    throw new Error(
      'Only required prerequisite edges may specify a prerequisite state.'
    );
  }

  if (this.sourceNodeId === this.targetNodeId) {
    throw new Error('A roadmap edge cannot connect a node to itself.');
  }
});


roleRoadmapEdgeSchema.pre('save', async function preventPublishedEdgeMutation() {
  const definition = await mongoose.model('RoleRoadmapDefinition').findById(this.definitionId).select('status').lean();
  if (definition?.status === 'published') throw new Error('Published roadmap edges are immutable; create a new graph version.');
});
roleRoadmapEdgeSchema.pre(['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace', 'deleteOne', 'deleteMany'], async function preventPublishedEdgeQueryMutation() {
  const docs = await this.model.find(this.getQuery()).select('definitionId').lean();
  if (!docs.length) return;
  const definitionIds = [...new Set(docs.map((doc) => String(doc.definitionId)))];
  const publishedCount = await mongoose.model('RoleRoadmapDefinition').countDocuments({ _id: { $in: definitionIds }, status: 'published' });
  if (publishedCount) throw new Error('Published roadmap edges are immutable; create a new graph version.');
});

roleRoadmapEdgeSchema.index({ definitionId: 1, edgeId: 1 }, { unique: true });
roleRoadmapEdgeSchema.index({ definitionId: 1, sourceNodeId: 1, targetNodeId: 1, edgeType: 1 }, { unique: true });
roleRoadmapEdgeSchema.index({ definitionId: 1, targetNodeId: 1, edgeType: 1 });

export const RoleRoadmapEdge = mongoose.model('RoleRoadmapEdge', roleRoadmapEdgeSchema, 'role_roadmap_edges');
