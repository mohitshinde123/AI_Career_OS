import mongoose from 'mongoose';

const roadmapVersionSchema = new mongoose.Schema({
  roadmapId: { type: mongoose.Schema.Types.ObjectId, ref: 'Roadmap', required: true, immutable: true },
  ownerUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  careerGoalId: { type: mongoose.Schema.Types.ObjectId, ref: 'CareerGoal', required: true, immutable: true },
  rolePathVersionId: { type: mongoose.Schema.Types.ObjectId, ref: 'RolePathVersion', required: true, immutable: true },
  definitionId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoleRoadmapDefinition', required: true, immutable: true },
  graphVersion: { type: Number, required: true, min: 1, immutable: true },
  version: { type: Number, required: true, min: 1, immutable: true },
  status: { type: String, enum: ['proposed', 'accepted', 'superseded', 'archived'], required: true, default: 'accepted' },
  changeSummary: { type: String, trim: true, maxlength: 1200, default: '' },
  contextReferences: { type: [{ sourceType: { type: String, required: true }, sourceId: { type: String, required: true }, sourceVersion: { type: String, default: null } }], default: [] },
  acceptedAt: { type: Date, default: null },
  createdByClerkUserId: { type: String, required: true, immutable: true },
}, { timestamps: true, strict: 'throw', versionKey: 'recordVersion' });

roadmapVersionSchema.index({ roadmapId: 1, version: 1 }, { unique: true });
roadmapVersionSchema.index({ ownerUserId: 1, roadmapId: 1, status: 1 });

export const RoadmapVersion = mongoose.model('RoadmapVersion', roadmapVersionSchema, 'roadmap_versions');
