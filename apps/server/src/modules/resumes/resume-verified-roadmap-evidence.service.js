import mongoose from 'mongoose';
import { CareerGoal } from '../../models/CareerGoal.js';
import { Roadmap } from '../../models/Roadmap.js';
import { RoadmapVersion } from '../../models/RoadmapVersion.js';
import { RoleRoadmapDefinition } from '../../models/RoleRoadmapDefinition.js';
import { RoleRoadmapNode } from '../../models/RoleRoadmapNode.js';
import { RoadmapNodeProgress } from '../../models/RoadmapNodeProgress.js';
import { RoadmapTaskEvidence } from '../../models/RoadmapTaskEvidence.js';

const ownerFilter = (user) => ({ ownerUserId: user._id, clerkUserId: user.clerkUserId });

/**
 * Reads the candidate's active, pinned roadmap without invoking roadmap services
 * that refresh eligibility or write progress. This module contains no writes.
 */
export async function getActiveRoadmapEvidence(user) {
  const owner = ownerFilter(user);
  const goal = await CareerGoal.findOne({ ...owner, status: 'active' }).lean();
  if (!goal) return { source: null, items: [] };

  const roadmap = await Roadmap.findOne({
    ...owner,
    careerGoalId: goal._id,
    roleId: goal.roleId,
    rolePathVersionId: goal.rolePathVersionId,
    status: 'active',
  }).lean();
  if (!roadmap?.activeRoadmapVersionId) return { source: null, items: [] };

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
  if (!version) return { source: null, items: [] };

  const definition = await RoleRoadmapDefinition.findOne({
    _id: roadmap.definitionId,
    roleId: roadmap.roleId,
    rolePathVersionId: roadmap.rolePathVersionId,
    graphVersion: roadmap.graphVersion,
    status: { $in: ['published', 'archived'] },
    reviewStatus: 'approved',
    validationStatus: 'passed',
  }).lean();
  if (!definition) return { source: null, items: [] };

  const nodes = await RoleRoadmapNode.find({
    definitionId: definition._id,
    rolePathVersionId: roadmap.rolePathVersionId,
    graphVersion: roadmap.graphVersion,
    nodeType: { $in: ['skill', 'project'] },
    contentReviewStatus: 'approved',
  }).select('nodeId nodeType title description skillId specialization').lean();

  const progressRows = await RoadmapNodeProgress.find({
    ...owner,
    roadmapId: roadmap._id,
    roadmapVersionId: version._id,
    definitionId: definition._id,
    graphVersion: roadmap.graphVersion,
    nodeId: { $in: nodes.map((node) => node.nodeId) },
  }).select('nodeId state evidenceIds completedAt verifiedAt').lean();
  const progressByNode = new Map(progressRows.map((row) => [row.nodeId, row]));
  const evidenceIds = [...new Set(progressRows.flatMap((row) => (row.evidenceIds || []).map(String)))];
  const evidenceRows = evidenceIds.length
    ? await RoadmapTaskEvidence.find({
      _id: { $in: evidenceIds.map((id) => new mongoose.Types.ObjectId(id)) },
      ...owner,
      roadmapId: roadmap._id,
      roadmapVersionId: version._id,
      definitionId: definition._id,
    }).select('_id nodeId evidenceType description referenceUrl status submittedAt').lean()
    : [];
  const evidenceByNode = new Map();
  for (const evidence of evidenceRows) {
    const list = evidenceByNode.get(evidence.nodeId) || [];
    list.push({
      evidenceId: String(evidence._id),
      evidenceType: evidence.evidenceType,
      description: evidence.description,
      referenceUrl: evidence.referenceUrl || null,
      status: evidence.status,
      submittedAt: evidence.submittedAt || null,
    });
    evidenceByNode.set(evidence.nodeId, list);
  }

  return {
    source: {
      roadmapId: String(roadmap._id),
      roadmapVersionId: String(version._id),
      roadmapVersion: version.version,
      roleId: roadmap.roleId,
      rolePathVersionId: String(roadmap.rolePathVersionId),
      definitionId: String(definition._id),
      graphVersion: roadmap.graphVersion,
    },
    items: nodes.map((node) => {
      const progress = progressByNode.get(node.nodeId);
      const evidence = evidenceByNode.get(node.nodeId) || [];
      return {
        nodeId: node.nodeId,
        nodeType: node.nodeType,
        title: node.title,
        description: node.description || '',
        skillId: node.skillId || null,
        specialization: node.specialization || '',
        state: progress?.state || 'not_started',
        completedAt: progress?.completedAt || null,
        verifiedAt: progress?.verifiedAt || null,
        evidenceRefs: evidence,
        acceptedEvidenceRefs: evidence.filter((item) => item.status === 'accepted'),
      };
    }),
  };
}

export function getVerifiedRoadmapClaims(roadmap) {
  return (roadmap?.items || []).filter((item) => item.state === 'verified');
}

export function getVerifiedProjectProofs(roadmap) {
  return getVerifiedRoadmapClaims(roadmap).filter((item) => item.nodeType === 'project' && item.acceptedEvidenceRefs.length > 0);
}
