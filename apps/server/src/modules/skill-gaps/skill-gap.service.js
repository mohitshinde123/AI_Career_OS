import { CareerGoal } from '../../models/CareerGoal.js';
import { CareerProfile } from '../../models/CareerProfile.js';
import { Resume } from '../../models/Resume.js';
import { Roadmap } from '../../models/Roadmap.js';
import { RoadmapNodeProgress } from '../../models/RoadmapNodeProgress.js';
import { RoadmapTaskEvidence } from '../../models/RoadmapTaskEvidence.js';
import { Role } from '../../models/Role.js';
import { RoleRoadmapDefinition } from '../../models/RoleRoadmapDefinition.js';
import { RoleRoadmapEdge } from '../../models/RoleRoadmapEdge.js';
import { RoleRoadmapNode } from '../../models/RoleRoadmapNode.js';
import { RoleSkillRequirement } from '../../models/RoleSkillRequirement.js';
import { Skill } from '../../models/Skill.js';
import { EvidenceItem } from '../../models/EvidenceItem.js';
import { SkillGapSnapshot } from '../../models/SkillGapSnapshot.js';
import { upsertWithDuplicateKeyRetry } from '../../lib/mongo-upsert.js';
import { computeSkillGapAnalysis } from './skill-gap-engine.js';

function formatSnapshotResponse({
  status,
  goal = null,
  role = null,
  roadmap = null,
  computedAt = null,
  analysis = null,
  message = '',
  filters = {},
}) {
  if (status !== 'ready' || !analysis) {
    return {
      status,
      message,
      goal: goal ? {
        id: String(goal._id),
        roleId: goal.roleId,
        rolePathVersionId: String(goal.rolePathVersionId),
        targetTimeline: goal.targetTimeline || '',
      } : null,
      role: role ? {
        roleId: role.roleId,
        title: role.title,
      } : null,
      computedAt,
      summary: null,
      evidencedSkills: [],
      claimedSkills: { matched: [], unmatched: [] },
      gaps: [],
      phase7Input: null,
    };
  }

  let filteredGaps = analysis.gaps;
  if (filters.priority) {
    filteredGaps = filteredGaps.filter((gap) => gap.priority === filters.priority);
  }
  if (filters.status) {
    filteredGaps = filteredGaps.filter((gap) => gap.status === filters.status);
  }

  return {
    status: 'ready',
    message: '',
    engineVersion: analysis.engineVersion,
    computedAt,
    goal: {
      id: String(goal._id),
      roleId: goal.roleId,
      rolePathVersionId: String(goal.rolePathVersionId),
      targetTimeline: goal.targetTimeline || '',
    },
    role: {
      roleId: role.roleId,
      title: role.title,
    },
    roadmap: roadmap ? {
      id: String(roadmap._id),
      initialized: true,
      graphVersion: roadmap.graphVersion,
    } : {
      id: null,
      initialized: false,
      graphVersion: null,
    },
    summary: analysis.summary,
    evidencedSkills: analysis.evidencedSkills,
    claimedSkills: analysis.claimedSkills,
    gaps: filteredGaps,
    totalGapCount: analysis.gaps.length,
    phase7Input: analysis.phase7Input,
  };
}

/**
 * Evaluates live Skill Gap Analysis against Role Requirements, persists the latest
 * SkillGapSnapshot into Career State, and returns the structured response.
 */
export async function computeAndPersistSkillGapAnalysis(user, { triggerSource = 'read', filters = {} } = {}) {
  const goal = await CareerGoal.findOne({
    ownerUserId: user._id,
    clerkUserId: user.clerkUserId,
    status: 'active',
  }).lean();

  if (!goal) {
    return formatSnapshotResponse({
      status: 'no_active_goal',
      message: 'Select a target role to evaluate your skill gaps against published role requirements.',
    });
  }

  const [role, requirements, profile, activeResumes, activeRoadmap] = await Promise.all([
    Role.findOne({ roleId: goal.roleId }).select('roleId title lifecycle').lean(),
    RoleSkillRequirement.find({ rolePathVersionId: goal.rolePathVersionId })
      .sort({ priority: 1, skillId: 1 })
      .lean(),
    CareerProfile.findOne({
      ownerUserId: user._id,
      clerkUserId: user.clerkUserId,
    }).select('strengths targetRole selectedRoleId').lean(),
    Resume.find({
      ownerUserId: user._id,
      clerkUserId: user.clerkUserId,
      status: 'active',
    }).select('title status draftContent.skills').sort({ updatedAt: -1 }).lean(),
    Roadmap.findOne({
      ownerUserId: user._id,
      clerkUserId: user.clerkUserId,
      careerGoalId: goal._id,
      status: 'active',
    }).lean(),
  ]);

  const resolvedRole = role || { roleId: goal.roleId, title: profile?.targetRole || goal.roleId };

  if (!requirements.length) {
    return formatSnapshotResponse({
      status: 'no_role_requirements',
      goal,
      role: resolvedRole,
      message: 'Published role skill requirements are not yet configured for this career path.',
    });
  }

  // Load published Skill catalog (for canonical name, category, and alias matching)
  // plus active or latest published RoleRoadmapDefinition for dependency & effort truth.
  const definitionQuery = activeRoadmap
    ? RoleRoadmapDefinition.findById(activeRoadmap.definitionId).select('_id graphVersion').lean()
    : RoleRoadmapDefinition.findOne({
      rolePathVersionId: goal.rolePathVersionId,
      status: 'published',
      reviewStatus: 'approved',
      validationStatus: 'passed',
    }).sort({ graphVersion: -1 }).select('_id graphVersion').lean();

  const [skillsCatalog, definition, activeEvidenceItems] = await Promise.all([
    Skill.find({ lifecycle: { $ne: 'archived' } })
      .select('skillId normalizedName name aliases category')
      .lean(),
    definitionQuery,
    EvidenceItem.find({
      ownerUserId: user._id,
      clerkUserId: user.clerkUserId,
      status: 'active',
    }).select('_id linkedNodeIds linkedSkillIds verification.tier verification.status status').lean(),
  ]);

  let roadmapNodes = [];
  let roadmapEdges = [];
  let nodeProgress = [];
  let taskEvidence = [];

  if (definition?._id) {
    const graphPromises = [
      RoleRoadmapNode.find({ definitionId: definition._id })
        .select('nodeId nodeType title skillId roleSkillRequirementId effortEstimate requiredEvidence')
        .lean(),
      RoleRoadmapEdge.find({ definitionId: definition._id })
        .select('edgeId sourceNodeId targetNodeId edgeType prerequisiteState')
        .lean(),
    ];

    if (activeRoadmap?.activeRoadmapVersionId) {
      graphPromises.push(
        RoadmapNodeProgress.find({
          ownerUserId: user._id,
          clerkUserId: user.clerkUserId,
          roadmapVersionId: activeRoadmap.activeRoadmapVersionId,
        }).select('nodeId state blockedBy evidenceIds evidenceItemIds highestEvidenceTier').lean(),
        RoadmapTaskEvidence.find({
          ownerUserId: user._id,
          clerkUserId: user.clerkUserId,
          roadmapVersionId: activeRoadmap.activeRoadmapVersionId,
          status: { $ne: 'rejected' },
        }).select('nodeId status evidenceType verificationTier').lean(),
      );
    }

    const [nodesResult, edgesResult, progressResult = [], evidenceResult = []] = await Promise.all(graphPromises);
    roadmapNodes = nodesResult;
    roadmapEdges = edgesResult;
    nodeProgress = progressResult;
    taskEvidence = evidenceResult;
  }

  const analysis = computeSkillGapAnalysis({
    role: resolvedRole,
    rolePathVersionId: goal.rolePathVersionId,
    requirements,
    skills: skillsCatalog,
    profile,
    resumes: activeResumes,
    roadmapInitialized: Boolean(activeRoadmap?.activeRoadmapVersionId),
    roadmapNodes,
    roadmapEdges,
    nodeProgress,
    taskEvidence,
    evidenceItems: activeEvidenceItems,
  });

  const computedAt = new Date();

  await upsertWithDuplicateKeyRetry(
    SkillGapSnapshot,
    {
      ownerUserId: user._id,
      rolePathVersionId: goal.rolePathVersionId,
    },
    {
      $set: {
        careerGoalId: goal._id,
        roleId: resolvedRole.roleId,
        roleTitle: resolvedRole.title,
        roadmapId: activeRoadmap?._id || null,
        definitionId: definition?._id || null,
        engineVersion: analysis.engineVersion,
        triggerSource,
        computedAt,
        summary: analysis.summary,
        evidencedSkills: analysis.evidencedSkills,
        claimedSkills: analysis.claimedSkills,
        gaps: analysis.gaps,
        phase7Input: analysis.phase7Input,
      },
      $setOnInsert: {
        ownerUserId: user._id,
        clerkUserId: user.clerkUserId,
        rolePathVersionId: goal.rolePathVersionId,
      },
    },
  );

  return formatSnapshotResponse({
    status: 'ready',
    goal,
    role: resolvedRole,
    roadmap: activeRoadmap,
    computedAt: computedAt.toISOString(),
    analysis,
    filters,
  });
}

/**
 * Automatic Career State synchronization helper invoked after profile, career-goal,
 * roadmap, or resume mutations. Never throws to avoid blocking primary mutations.
 */
export async function syncSkillGapSnapshotSafely(user, triggerSource = 'career_state_mutation') {
  if (!user?._id || !user?.clerkUserId) return null;
  try {
    return await computeAndPersistSkillGapAnalysis(user, { triggerSource });
  } catch (error) {
    console.warn('[skill-gap] Background career-state snapshot sync skipped:', error?.message || error);
    return null;
  }
}
