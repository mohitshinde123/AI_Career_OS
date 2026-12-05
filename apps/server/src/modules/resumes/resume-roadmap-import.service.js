import mongoose from 'mongoose';
import { CareerGoal } from '../../models/CareerGoal.js';
import { Roadmap } from '../../models/Roadmap.js';
import { RoadmapVersion } from '../../models/RoadmapVersion.js';
import { RoleRoadmapDefinition } from '../../models/RoleRoadmapDefinition.js';
import { RoadmapNodeProgress } from '../../models/RoadmapNodeProgress.js';
import { RoleRoadmapNode } from '../../models/RoleRoadmapNode.js';
import { RoadmapTaskEvidence } from '../../models/RoadmapTaskEvidence.js';
import { EvidenceItem } from '../../models/EvidenceItem.js';

export function isEligibleResumeRoadmapRow(row, section) {
  const allowedType = section === 'skills' ? 'skill' : section === 'projects' ? 'project' : null;
  return Boolean(allowedType && row?.nodeType === allowedType && ['completed', 'verified'].includes(row?.state));
}

export class ResumeImportError extends Error {
  constructor(message, statusCode = 409, code = 'RESUME_IMPORT_UNAVAILABLE') {
    super(message);
    this.name = 'ResumeImportError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

async function resolveSource(user) {
  const owner = { ownerUserId: user._id, clerkUserId: user.clerkUserId };
  const goal = await CareerGoal.findOne({ ...owner, status: 'active' }).lean();
  if (!goal) return null;

  const roadmap = await Roadmap.findOne({
    ...owner,
    careerGoalId: goal._id,
    roleId: goal.roleId,
    rolePathVersionId: goal.rolePathVersionId,
    status: 'active',
  }).lean();
  if (!roadmap?.activeRoadmapVersionId) return null;

  const version = await RoadmapVersion.findOne({
    _id: roadmap.activeRoadmapVersionId,
    roadmapId: roadmap._id,
    ownerUserId: user._id,
    careerGoalId: goal._id,
    rolePathVersionId: roadmap.rolePathVersionId,
    definitionId: roadmap.definitionId,
    graphVersion: roadmap.graphVersion,
    status: 'accepted',
  }).lean();
  if (!version) return null;

  const definition = await RoleRoadmapDefinition.findOne({
    _id: roadmap.definitionId,
    roleId: roadmap.roleId,
    rolePathVersionId: roadmap.rolePathVersionId,
    graphVersion: roadmap.graphVersion,
    status: { $in: ['published', 'archived'] },
    reviewStatus: 'approved',
    validationStatus: 'passed',
  }).lean();
  if (!definition) return null;

  return { goal, roadmap, version, definition };
}

export async function listEligibleRoadmapItems(user, section) {
  const source = await resolveSource(user);
  if (!source) return { items: [], source: null };

  const nodeTypes = section === 'skills' ? ['skill'] : ['project'];
  const rows = await RoadmapNodeProgress.aggregate([
    {
      $match: {
        ownerUserId: new mongoose.Types.ObjectId(String(user._id)),
        clerkUserId: user.clerkUserId,
        roadmapId: source.roadmap._id,
        roadmapVersionId: source.version._id,
        definitionId: source.roadmap.definitionId,
        graphVersion: source.roadmap.graphVersion,
        state: { $in: ['completed', 'verified'] },
      },
    },
    {
      $lookup: {
        from: RoleRoadmapNode.collection.name,
        let: { selectedNodeId: '$nodeId', selectedDefinitionId: '$definitionId', selectedGraphVersion: '$graphVersion' },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ['$nodeId', '$$selectedNodeId'] },
                  { $eq: ['$definitionId', '$$selectedDefinitionId'] },
                  { $eq: ['$graphVersion', '$$selectedGraphVersion'] },
                  { $eq: ['$rolePathVersionId', source.roadmap.rolePathVersionId] },
                ],
              },
              nodeType: { $in: nodeTypes },
            },
          },
          { $project: { _id: 0, nodeId: 1, nodeType: 1, title: 1, description: 1, skillId: 1, specialization: 1 } },
        ],
        as: 'node',
      },
    },
    { $unwind: '$node' },
    {
      $lookup: {
        from: RoadmapTaskEvidence.collection.name,
        let: { evidenceIds: { $ifNull: ['$evidenceIds', []] }, selectedNodeId: '$nodeId' },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $in: ['$_id', '$$evidenceIds'] },
                  { $eq: ['$ownerUserId', new mongoose.Types.ObjectId(String(user._id))] },
                  { $eq: ['$clerkUserId', user.clerkUserId] },
                  { $eq: ['$roadmapId', source.roadmap._id] },
                  { $eq: ['$roadmapVersionId', source.version._id] },
                  { $eq: ['$definitionId', source.roadmap.definitionId] },
                  { $eq: ['$nodeId', '$$selectedNodeId'] },
                ],
              },
            },
          },
          { $project: { _id: 1, evidenceType: 1, status: 1, referenceUrl: 1, submittedAt: 1 } },
        ],
        as: 'evidence',
      },
    },
    {
      $project: {
        _id: 0,
        nodeId: '$node.nodeId',
        nodeType: '$node.nodeType',
        title: '$node.title',
        description: '$node.description',
        skillId: '$node.skillId',
        specialization: '$node.specialization',
        state: 1,
        completedAt: 1,
        verifiedAt: 1,
        evidence: 1,
      },
    },
    { $sort: { nodeType: 1, title: 1, nodeId: 1 } },
  ]);

  const roadmapItems = rows.filter((row) => isEligibleResumeRoadmapRow(row, section)).map((row) => ({
    nodeId: row.nodeId,
    nodeType: row.nodeType,
    title: row.title,
    description: row.description || '',
    skillId: row.skillId || null,
    specialization: row.specialization || '',
    state: row.state,
    completedAt: row.completedAt || null,
    verifiedAt: row.verifiedAt || null,
    evidenceRef: (row.evidence || []).map((item) => ({
      evidenceId: String(item._id),
      evidenceType: item.evidenceType,
      status: item.status,
      referenceUrl: item.referenceUrl || null,
      submittedAt: item.submittedAt || null,
    })),
  }));

  if (section === 'projects') {
    const verifiedProjects = await EvidenceItem.find({
      ownerUserId: user._id,
      clerkUserId: user.clerkUserId,
      status: 'active',
      evidenceType: { $in: ['project_proof', 'github_repo'] },
      'verification.tier': { $in: ['system_verified', 'externally_validated'] },
    }).sort({ submittedAt: -1 }).limit(20).lean();

    for (const proj of verifiedProjects) {
      const syntheticNodeId = `EVIDENCE_${String(proj._id).slice(-8).toUpperCase()}`;
      if (roadmapItems.some((item) => item.title.toLowerCase() === String(proj.title || '').toLowerCase())) {
        continue;
      }
      roadmapItems.push({
        nodeId: syntheticNodeId,
        nodeType: 'project',
        title: proj.title,
        description: proj.description || '',
        skillId: null,
        specialization: 'Verified Evidence',
        state: 'verified',
        completedAt: proj.submittedAt || null,
        verifiedAt: proj.verification?.checkedAt || proj.submittedAt || null,
        evidenceRef: [{
          evidenceId: String(proj._id),
          evidenceType: 'artifact_reference',
          status: 'accepted',
          referenceUrl: proj.artifacts?.liveUrl || proj.artifacts?.github?.repoUrl || null,
          submittedAt: proj.submittedAt || null,
        }],
      });
    }
  }

  return {
    source: {
      roadmapId: String(source.roadmap._id),
      roadmapVersionId: String(source.version._id),
      roadmapVersion: source.version.version,
      roleId: source.roadmap.roleId,
      rolePathVersionId: String(source.roadmap.rolePathVersionId),
      definitionId: String(source.roadmap.definitionId),
      graphVersion: source.roadmap.graphVersion,
    },
    items: roadmapItems,
  };
}

export async function resolveEligibleRoadmapItem(user, section, nodeId) {
  const result = await listEligibleRoadmapItems(user, section);
  const item = result.items.find((candidate) => candidate.nodeId === nodeId);
  if (!item) throw new ResumeImportError('This roadmap item is no longer eligible to import. Refresh the list and try again.', 409, 'ROADMAP_ITEM_NOT_ELIGIBLE');
  return { item, source: result.source };
}
