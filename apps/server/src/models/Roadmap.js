import mongoose from 'mongoose';

const roadmapSchema = new mongoose.Schema({
  ownerUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  clerkUserId: { type: String, required: true, immutable: true },
  careerGoalId: { type: mongoose.Schema.Types.ObjectId, ref: 'CareerGoal', required: true, immutable: true },
  roleId: { type: String, required: true, trim: true, lowercase: true, immutable: true },
  rolePathVersionId: { type: mongoose.Schema.Types.ObjectId, ref: 'RolePathVersion', required: true, immutable: true },
  definitionId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoleRoadmapDefinition', required: true, immutable: true },
  graphVersion: { type: Number, required: true, min: 1, immutable: true },
  activeRoadmapVersionId: { type: mongoose.Schema.Types.ObjectId, ref: 'RoadmapVersion', default: null },
  status: { type: String, enum: ['active', 'archived', 'superseded'], required: true, default: 'active' },
}, { timestamps: true, strict: 'throw', versionKey: 'recordVersion' });

roadmapSchema.index({ ownerUserId: 1, careerGoalId: 1, status: 1 }, { unique: true, partialFilterExpression: { status: 'active' } });
roadmapSchema.index({ ownerUserId: 1, status: 1, updatedAt: -1 });
roadmapSchema.index({ definitionId: 1, graphVersion: 1 });

export const Roadmap = mongoose.model('Roadmap', roadmapSchema, 'roadmaps');
