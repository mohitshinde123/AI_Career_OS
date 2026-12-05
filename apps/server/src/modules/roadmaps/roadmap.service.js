
import mongoose from "mongoose";
import { CareerGoal } from "../../models/CareerGoal.js";
import { Role } from "../../models/Role.js";
import { RolePathVersion } from "../../models/RolePathVersion.js";
import { RoleRoadmapDefinition } from "../../models/RoleRoadmapDefinition.js";
import { RoleRoadmapNode } from "../../models/RoleRoadmapNode.js";
import { RoleRoadmapEdge } from "../../models/RoleRoadmapEdge.js";
import { Roadmap } from "../../models/Roadmap.js";
import { RoadmapVersion } from "../../models/RoadmapVersion.js";
import { RoadmapNodeProgress } from "../../models/RoadmapNodeProgress.js";
import { RoadmapTaskEvidence } from "../../models/RoadmapTaskEvidence.js";
import { RoadmapProgressEvent } from "../../models/RoadmapProgressEvent.js";
import { CareerProfile } from "../../models/CareerProfile.js";
import { EvidenceItem } from "../../models/EvidenceItem.js";
import { EvidenceVerificationCheck } from "../../models/EvidenceVerificationCheck.js";
import { RoleSkillRequirement } from "../../models/RoleSkillRequirement.js";
import { Skill } from "../../models/Skill.js";
import { buildCandidateTree } from "./roadmap-graph.service.js";
import {
  deriveNodeEligibility,
  validateRoadmapGraph,
} from "./roadmap-graph-validator.js";
import { loadRoadmapAnalytics } from "./roadmap-analytics.service.js";
import {
  deriveStageProgression,
  resolveStagesForDefinition,
} from "./roadmap-stage-gating.js";
import {
  EVIDENCE_VERIFIER_VERSION,
  evaluateGitHubVerificationRubric,
  evaluateNonGitHubEvidence,
  getHigherTier,
  getTierLabel,
  isSystemOrHigherTier,
  matchRepoSignalsToSkills,
} from "../evidence/evidence-verifier.engine.js";
import {
  enforceUserVerificationRateLimit,
  inspectPublicGitHubRepository,
  probePublicHttpsUrl,
} from "../evidence/github-evidence-verifier.service.js";
import { parseGitHubRepoUrl } from "../evidence/url-safety.js";

export class RoadmapError extends Error {
  constructor(
    message,
    statusCode = 400,
    code = "ROADMAP_INVALID",
    details = undefined,
  ) {
    super(message);
    this.name = "RoadmapError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

function ownerFilter(user) {
  return { ownerUserId: user._id, clerkUserId: user.clerkUserId };
}

function getApprovedStageProgression(
  roadmap,
  definition,
  nodes,
  progressRows,
  edges = [],
) {
  const stages = resolveStagesForDefinition(roadmap, definition, nodes, edges);
  if (!stages.length) {
    return null;
  }

  try {
    const progression = deriveStageProgression(
      nodes,
      progressRows,
      stages.map((stage) => stage.nodeIds),
      stages.map((stage) => stage.stageId),
    );
    return { ...progression, stages };
  } catch (error) {
    if (error?.code === "ROADMAP_STAGE_MAPPING_INVALID") {
      throw new RoadmapError(
        error.message,
        409,
        error.code,
        error.details,
      );
    }
    throw error;
  }
}

function publicGoal(goal) {
  if (!goal) return null;
  return {
    id: String(goal._id),
    industryId: goal.industryId,
    roleId: goal.roleId,
    rolePathVersionId: String(goal.rolePathVersionId),
    goalType: goal.goalType,
    targetTimeline: goal.targetTimeline || "",
    status: goal.status,
    confirmedAt: goal.confirmedAt,
  };
}

function summarizeProgress(rows, totalNodeCount) {
  const counts = {
    locked: 0,
    unlocked: 0,
    in_progress: 0,
    completed: 0,
    verified: 0,
  };
  for (const row of rows)
    if (Object.hasOwn(counts, row.state)) counts[row.state] += 1;
  return {
    totalNodeCount,
    counts,
    completedNodeCount: counts.completed + counts.verified,
    inProgressNodeCount: counts.in_progress,
    availableNodeCount: counts.unlocked + counts.in_progress,
  };
}

async function resolveActiveGoalContext(user, session = null) {
  const goalQuery = CareerGoal.findOne({
    ...ownerFilter(user),
    status: "active",
  });
  if (session) goalQuery.session(session);
  const goal = await goalQuery.lean();

  if (!goal)
    return {
      status: "no_active_goal",
      goal: null,
      roadmap: null,
      canCreate: false,
    };

  const roleQuery = Role.findOne({ roleId: goal.roleId }).lean();
  const pathQuery = RolePathVersion.findById(goal.rolePathVersionId).lean();

  let role;
  let path;

  if (session) {
    // MongoDB does not support parallel operations on one transaction session.
    roleQuery.session(session);
    pathQuery.session(session);

    role = await roleQuery;
    path = await pathQuery;
  } else {
    [role, path] = await Promise.all([roleQuery, pathQuery]);
  }

  if (
    !role ||
    !path ||
    path.roleId !== goal.roleId ||
    !role.industryIds.includes(goal.industryId)
  ) {
    return {
      status: "career_path_unavailable",
      goal: publicGoal(goal),
      role: role ? { roleId: role.roleId, title: role.title } : null,
      roadmap: null,
      canCreate: false,
      message:
        "The selected career path reference is no longer available. Your saved career goal remains preserved.",
    };
  }

  // Existing roadmaps remain readable against their immutable pinned graph even
  // after a role/path is archived. New roadmaps still require the current published path.
  const existingRoadmap = await loadCurrentRoadmapForGoal(
    user,
    goal._id,
    session,
  );

  if (existingRoadmap) {
    const pinnedDefinitionQuery = RoleRoadmapDefinition.findById(
      existingRoadmap.definitionId,
    );
    if (session) pinnedDefinitionQuery.session(session);

    const pinnedDefinition = await pinnedDefinitionQuery.lean();

    const pinnedGraphUsable =
      pinnedDefinition &&
      pinnedDefinition.roleId === existingRoadmap.roleId &&
      String(pinnedDefinition.rolePathVersionId) ===
        String(existingRoadmap.rolePathVersionId) &&
      pinnedDefinition.graphVersion === existingRoadmap.graphVersion &&
      ["published", "archived"].includes(pinnedDefinition.status) &&
      pinnedDefinition.reviewStatus === "approved" &&
      pinnedDefinition.validationStatus === "passed";

    if (pinnedGraphUsable) {
      return {
        status: "graph_available",
        goal,
        role: { roleId: role.roleId, title: role.title },
        path,
        definition: pinnedDefinition,
        existingRoadmap,
        pinnedHistory: true,
      };
    }

    return {
      status: "career_path_unavailable",
      goal: publicGoal(goal),
      role: { roleId: role.roleId, title: role.title },
      roadmap: null,
      canCreate: false,
      message:
        "Your existing roadmap graph could not be resolved. Its saved career goal and history have been preserved for support review.",
    };
  }

  if (
    role.lifecycle !== "published" ||
    path.status !== "published" ||
    path.reviewStatus !== "approved" ||
    role.publishedPathVersion !== path.version
  ) {
    return {
      status: "career_path_unavailable",
      goal: publicGoal(goal),
      role: { roleId: role.roleId, title: role.title },
      roadmap: null,
      canCreate: false,
      message:
        "The selected role path is no longer available for a new roadmap. Your saved career goal remains preserved.",
    };
  }

  const definitionQuery = RoleRoadmapDefinition.findOne({
    roleId: role.roleId,
    rolePathVersionId: path._id,
    geographyScope: "global",
    geographyCode: null,
    status: "published",
    reviewStatus: "approved",
    validationStatus: "passed",
  }).sort({ graphVersion: -1 });

  if (session) definitionQuery.session(session);

  const definition = await definitionQuery.lean();

  if (!definition) {
    return {
      status: "graph_not_published",
      goal: publicGoal(goal),
      role: { roleId: role.roleId, title: role.title },
      path: { id: String(path._id), version: path.version },
      roadmap: null,
      canCreate: false,
      message:
        "A reviewed and published roadmap tree is not available for this role yet.",
    };
  }

  return {
    status: "graph_available",
    goal,
    role: { roleId: role.roleId, title: role.title },
    path,
    definition,
    existingRoadmap: null,
    pinnedHistory: false,
  };
}

async function loadDefinitionGraph(
  definitionId,
  { session = null, allowArchived = false } = {},
) {
  const definitionQuery = RoleRoadmapDefinition.findById(definitionId);
  const nodesQuery = RoleRoadmapNode.find({ definitionId }).sort({ nodeId: 1 });
  const edgesQuery = RoleRoadmapEdge.find({ definitionId }).sort({ edgeId: 1 });

  let definition;
  let nodes;
  let edges;

  if (session) {
    // All operations using this session must be awaited one at a time.
    definitionQuery.session(session);
    nodesQuery.session(session);
    edgesQuery.session(session);

    definition = await definitionQuery.lean();
    nodes = await nodesQuery.lean();
    edges = await edgesQuery.lean();
  } else {
    [definition, nodes, edges] = await Promise.all([
      definitionQuery.lean(),
      nodesQuery.lean(),
      edgesQuery.lean(),
    ]);
  }

  const allowedStatuses = allowArchived
    ? ["published", "archived"]
    : ["published"];

  if (
    !definition ||
    !allowedStatuses.includes(definition.status) ||
    definition.reviewStatus !== "approved" ||
    definition.validationStatus !== "passed"
  ) {
    throw new RoadmapError(
      "This roadmap graph is not published for candidate use.",
      409,
      "ROADMAP_GRAPH_UNAVAILABLE",
    );
  }

  const validation = validateRoadmapGraph({
    nodes,
    edges,
    requirePublicationReadiness: definition.status === "published",
  });

  if (!validation.valid) {
    throw new RoadmapError(
      "The published roadmap graph failed its integrity check.",
      409,
      "ROADMAP_GRAPH_INVALID",
      validation.errors,
    );
  }

  return { definition, nodes, edges };
}

async function loadCurrentRoadmapForGoal(user, goalId, session = null) {
  const query = Roadmap.findOne({
    ...ownerFilter(user),
    careerGoalId: goalId,
    status: "active",
  });

  if (session) query.session(session);

  return query.lean();
}

async function progressSummaryFor(roadmap, session = null) {
  const progressQuery = RoadmapNodeProgress.find({
    roadmapId: roadmap._id,
    roadmapVersionId: roadmap.activeRoadmapVersionId,
  }).lean();

  const versionQuery = RoadmapVersion.findById(
    roadmap.activeRoadmapVersionId,
  ).lean();

  const nodesQuery = RoleRoadmapNode.find({
    definitionId: roadmap.definitionId,
  }).lean();

  const edgesQuery = RoleRoadmapEdge.find({
    definitionId: roadmap.definitionId,
  }).lean();

  let rows;
  let version;
  let nodes;
  let edges;

  if (session) {
    // Keep transaction-session operations sequential.
    progressQuery.session(session);
    versionQuery.session(session);
    nodesQuery.session(session);
    edgesQuery.session(session);

    rows = await progressQuery;
    version = await versionQuery;
    nodes = await nodesQuery;
    edges = await edgesQuery;
  } else {
    [rows, version, nodes, edges] = await Promise.all([
      progressQuery,
      versionQuery,
      nodesQuery,
      edgesQuery,
    ]);
  }

  const baseProgress = summarizeProgress(rows, nodes.length);

  const analytics = await loadRoadmapAnalytics({
    roadmap,
    version,
    nodes,
    edges,
    progressRows: rows,
  });

  return {
    id: String(roadmap._id),
    careerGoalId: String(roadmap.careerGoalId),
    roleId: roadmap.roleId,
    rolePathVersionId: String(roadmap.rolePathVersionId),
    definitionId: String(roadmap.definitionId),
    graphVersion: roadmap.graphVersion,
    roadmapVersion: version?.version || null,
    acceptedAt: version?.acceptedAt || null,
    status: roadmap.status,

    progress: {
      ...baseProgress,
      completionPercentage: analytics.completionPercentage,
      analytics,
    },
  };
}

export async function getCurrentRoadmap(user) {
  const context = await resolveActiveGoalContext(user);

  if (context.status !== "graph_available") return context;

  const roadmap =
    context.existingRoadmap ||
    (await loadCurrentRoadmapForGoal(user, context.goal._id));

  if (!roadmap) {
    return {
      status: "ready_to_create",
      goal: publicGoal(context.goal),
      role: context.role,
      path: { id: String(context.path._id), version: context.path.version },
      graph: {
        definitionId: String(context.definition._id),
        graphVersion: context.definition.graphVersion,
        geographyScope: context.definition.geographyScope,
      },
      roadmap: null,
      canCreate: true,
      message: "A reviewed roadmap tree is available for your selected role.",
    };
  }

  return {
    status: "ready",
    goal: publicGoal(context.goal),
    role: context.role,
    roadmap: await progressSummaryFor(roadmap),
    canCreate: false,
  };
}

async function createInitialRoadmapInSession(user, session) {
  const context = await resolveActiveGoalContext(user, session);

  if (context.status === "no_active_goal") {
    throw new RoadmapError(
      "Choose a career direction before creating a roadmap.",
      409,
      "CAREER_GOAL_REQUIRED",
    );
  }

  if (context.status !== "graph_available") {
    throw new RoadmapError(
      context.message ||
        "A reviewed roadmap graph is not available for this career goal yet.",
      409,
      "ROADMAP_GRAPH_NOT_PUBLISHED",
    );
  }

  const existing = await loadCurrentRoadmapForGoal(
    user,
    context.goal._id,
    session,
  );

  if (existing) return { roadmap: existing, created: false };

  const { definition, nodes, edges } = await loadDefinitionGraph(
    context.definition._id,
    { session },
  );

  const validation = validateRoadmapGraph({
    nodes,
    edges,
    requirePublicationReadiness: true,
  });

  if (!validation.valid)
    throw new RoadmapError(
      "This roadmap graph is not ready for candidate use.",
      409,
      "ROADMAP_GRAPH_INVALID",
      validation.errors,
    );

  const [roadmap] = await Roadmap.create(
    [
      {
        ...ownerFilter(user),
        careerGoalId: context.goal._id,
        roleId: context.goal.roleId,
        rolePathVersionId: context.goal.rolePathVersionId,
        definitionId: definition._id,
        graphVersion: definition.graphVersion,
        status: "active",
      },
    ],
    { session },
  );

  const [roadmapVersion] = await RoadmapVersion.create(
    [
      {
        roadmapId: roadmap._id,
        ownerUserId: user._id,
        careerGoalId: context.goal._id,
        rolePathVersionId: context.goal.rolePathVersionId,
        definitionId: definition._id,
        graphVersion: definition.graphVersion,
        version: 1,
        status: "accepted",
        changeSummary:
          "Initial roadmap created from the selected published global role path.",
        createdByClerkUserId: user.clerkUserId,
        acceptedAt: new Date(),
      },
    ],
    { session },
  );

  const initialProgress = deriveNodeEligibility(nodes, edges, []);

  const progressDocuments = nodes.map((node) => {
    const eligibility = initialProgress.get(node.nodeId) || {
      state: "locked",
      blockedBy: [],
    };

    return {
      ownerUserId: user._id,
      clerkUserId: user.clerkUserId,
      roadmapId: roadmap._id,
      roadmapVersionId: roadmapVersion._id,
      definitionId: definition._id,
      graphVersion: definition.graphVersion,
      nodeId: node.nodeId,
      state: eligibility.state,
      blockedBy: eligibility.blockedBy,
    };
  });

  const stageProgression = getApprovedStageProgression(
    roadmap,
    definition,
    nodes,
    progressDocuments,
    edges,
  );

  if (stageProgression) {
    for (const progress of progressDocuments) {
      progress.state =
        stageProgression.stateByNode.get(progress.nodeId)?.state ||
        progress.state;
    }
  }

  if (progressDocuments.length)
    await RoadmapNodeProgress.insertMany(progressDocuments, {
      session,
      ordered: true,
    });

  roadmap.activeRoadmapVersionId = roadmapVersion._id;
  await roadmap.save({ session });

  return { roadmap: roadmap.toObject(), created: true };
}

export async function createCurrentRoadmap(user) {
  const session = await mongoose.startSession();
  let created;

  try {
    await session.withTransaction(async () => {
      created = await createInitialRoadmapInSession(user, session);
    });
  } catch (error) {
    if (error?.code === 11000) {
      const context = await resolveActiveGoalContext(user);

      if (context.goal?._id) {
        const existing = await loadCurrentRoadmapForGoal(
          user,
          context.goal._id,
        );

        if (existing)
          return {
            roadmap: await progressSummaryFor(existing),
            created: false,
          };
      }
    }

    throw error;
  } finally {
    await session.endSession();
  }

  return {
    roadmap: await progressSummaryFor(created.roadmap),
    created: created.created,
  };
}

async function findOwnedRoadmapVersion(user, roadmapId) {
  const roadmap = await Roadmap.findOne({
    _id: roadmapId,
    ...ownerFilter(user),
    status: "active",
  }).lean();

  if (!roadmap)
    throw new RoadmapError(
      "This roadmap was not found for your account.",
      404,
      "ROADMAP_NOT_FOUND",
    );

  const version = await RoadmapVersion.findOne({
    _id: roadmap.activeRoadmapVersionId,
    roadmapId: roadmap._id,
    ownerUserId: user._id,
    status: "accepted",
  }).lean();

  if (!version)
    throw new RoadmapError(
      "The accepted roadmap version could not be found.",
      409,
      "ROADMAP_VERSION_UNAVAILABLE",
    );

  return { roadmap, version };
}

async function refreshEligibility(roadmap, version, definition, nodes, edges) {
  const scope = {
    ownerUserId: roadmap.ownerUserId,
    clerkUserId: roadmap.clerkUserId,
    roadmapId: roadmap._id,
    roadmapVersionId: version._id,
  };

  const rows = await RoadmapNodeProgress.find(scope).lean();
  const derived = deriveNodeEligibility(nodes, edges, rows);
  const projectedRows = rows.map((row) => ({
    ...row,
    state: derived.get(row.nodeId)?.state || row.state,
  }));
  const stageProgression = getApprovedStageProgression(
    roadmap,
    definition,
    nodes,
    projectedRows,
    edges,
  );
  const operations = [];

  for (const row of rows) {
    const next = derived.get(row.nodeId);
    const stage = stageProgression?.stateByNode.get(row.nodeId);
    const nextState = stage?.state || next?.state || "locked";

    if (
      !next ||
      row.state !== nextState ||
      JSON.stringify(row.blockedBy || []) !==
        JSON.stringify(next.blockedBy || [])
    ) {
      operations.push({
        updateOne: {
          filter: {
            ...scope,
            _id: row._id,
            recordVersion: row.recordVersion,
          },
          update: {
            $set: {
              state: nextState,
              blockedBy: next?.blockedBy || [],
            },
            $inc: { recordVersion: 1 },
          },
        },
      });
    }
  }

  if (operations.length) {
    await RoadmapNodeProgress.bulkWrite(operations, {
      ordered: false,
    });
  }

  const refreshedRows = await RoadmapNodeProgress.find(scope).lean();
  const refreshedDerived = deriveNodeEligibility(nodes, edges, refreshedRows);
  const refreshedProjectedRows = refreshedRows.map((row) => ({
    ...row,
    state: refreshedDerived.get(row.nodeId)?.state || row.state,
  }));
  const refreshedStageProgression = getApprovedStageProgression(
    roadmap,
    definition,
    nodes,
    refreshedProjectedRows,
    edges,
  );

  if (!refreshedStageProgression) return refreshedRows;

  return refreshedRows.map((row) => {
    const stage = refreshedStageProgression.stateByNode.get(row.nodeId);
    return {
      ...row,
      stageId: stage?.stageId || null,
      stageIndex: stage?.stageIndex ?? null,
      stageNumber: stage?.stageNumber ?? null,
      stageUnlocked: stage?.stageUnlocked ?? true,
      stageCompleted: stage?.stageCompleted ?? false,
      stageBlockedBy: stage?.stageBlockedBy || [],
    };
  });
}

export async function getRoadmapTree(user, roadmapId) {
  const { roadmap, version } = await findOwnedRoadmapVersion(user, roadmapId);

  const { definition, nodes, edges } = await loadDefinitionGraph(
    roadmap.definitionId,
    { allowArchived: true },
  );

  const progressRows = await refreshEligibility(roadmap, version, definition, nodes, edges);
  const tree = buildCandidateTree(nodes, edges, progressRows);
  const baseProgress = summarizeProgress(progressRows, nodes.length);

  const analytics = await loadRoadmapAnalytics({
    roadmap,
    version,
    nodes,
    edges,
    progressRows,
  });

  const progress = {
    ...baseProgress,
    completionPercentage: analytics.completionPercentage,
    analytics,
  };

  const resolvedStages = resolveStagesForDefinition(roadmap, definition, nodes, edges);

  return {
    roadmap: {
      id: String(roadmap._id),
      careerGoalId: String(roadmap.careerGoalId),
      roleId: roadmap.roleId,
      rolePathVersionId: String(roadmap.rolePathVersionId),
      definitionId: String(definition._id),
      graphVersion: definition.graphVersion,
      roadmapVersion: version.version,
      acceptedAt: version.acceptedAt,
      progress,
      stages: resolvedStages.map((stage, index) => ({
        id: stage.stageId,
        stageNumber: index + 1,
        title: stage.title,
        description: stage.description,
        outcome: stage.outcome,
        nodeIds: stage.nodeIds,
      })),
      roleOverview: definition.roleOverview || null,
    },
    graph: tree,
  };
}

export async function listRoadmapVersions(user, roadmapId) {
  const roadmap = await Roadmap.findOne({
    _id: roadmapId,
    ...ownerFilter(user),
  }).lean();

  if (!roadmap)
    throw new RoadmapError(
      "This roadmap was not found for your account.",
      404,
      "ROADMAP_NOT_FOUND",
    );

  const versions = await RoadmapVersion.find({
    roadmapId: roadmap._id,
    ownerUserId: user._id,
  })
    .sort({ version: -1 })
    .select("version graphVersion status changeSummary acceptedAt createdAt")
    .lean();

  return {
    items: versions.map((version) => ({
      id: String(version._id),
      version: version.version,
      graphVersion: version.graphVersion,
      status: version.status,
      changeSummary: version.changeSummary,
      acceptedAt: version.acceptedAt,
      createdAt: version.createdAt,
    })),
  };
}

async function findCurrentNodeContext(user, roadmapId, nodeId) {
  const { roadmap, version } = await findOwnedRoadmapVersion(user, roadmapId);

  const [{ definition, nodes, edges }, progress] = await Promise.all([
    loadDefinitionGraph(roadmap.definitionId, { allowArchived: true }),
    RoadmapNodeProgress.findOne({
      ownerUserId: user._id,
      roadmapId: roadmap._id,
      roadmapVersionId: version._id,
      nodeId,
    }).lean(),
  ]);

  const node = nodes.find((item) => item.nodeId === nodeId);

  if (!node || !progress)
    throw new RoadmapError(
      "This roadmap node was not found in your accepted roadmap version.",
      404,
      "ROADMAP_NODE_NOT_FOUND",
    );

  return { roadmap, version, definition, nodes, edges, node, progress };
}

async function createProgressEvent({
  user,
  roadmap,
  version,
  nodeId,
  eventType,
  fromState,
  toState,
  evidenceId,
  idempotencyKey,
  session,
}) {
  const [event] = await RoadmapProgressEvent.create(
    [
      {
        ...ownerFilter(user),
        roadmapId: roadmap._id,
        roadmapVersionId: version._id,
        nodeId,
        eventType,
        fromState: fromState || null,
        toState: toState || null,
        evidenceId: evidenceId || null,
        idempotencyKey,
        actorType: "candidate",
      },
    ],
    { session },
  );

  return event;
}

export async function startRoadmapNode(user, roadmapId, nodeId, input) {
  const existingEvent = await RoadmapProgressEvent.findOne({
    ownerUserId: user._id,
    idempotencyKey: input.idempotencyKey,
  }).lean();

  if (existingEvent) {
    if (
      String(existingEvent.roadmapId) !== String(roadmapId) ||
      existingEvent.nodeId !== nodeId ||
      existingEvent.eventType !== "node_started"
    ) {
      throw new RoadmapError(
        "This idempotency key was already used for a different roadmap operation.",
        409,
        "IDEMPOTENCY_KEY_REUSED",
      );
    }

    const latest = await RoadmapNodeProgress.findOne({
      ownerUserId: user._id,
      roadmapId: existingEvent.roadmapId,
      roadmapVersionId: existingEvent.roadmapVersionId,
      nodeId,
    })
      .select("state")
      .lean();

    return {
      alreadyProcessed: true,
      nodeId,
      state: latest?.state || existingEvent.toState || "in_progress",
    };
  }

  const context = await findCurrentNodeContext(user, roadmapId, nodeId);

  if (context.node.availability !== "available") {
    throw new RoadmapError(
      "This roadmap activity is not available yet. Its supporting TalentBridge module is scheduled for a later phase.",
      409,
      "ROADMAP_NODE_NOT_AVAILABLE",
    );
  }

  const progressRows = await refreshEligibility(
    context.roadmap,
    context.version,
    context.definition,
    context.nodes,
    context.edges,
  );

  const current = progressRows.find((row) => row.nodeId === nodeId);

  if (current?.state === "in_progress")
    return { alreadyProcessed: true, nodeId, state: "in_progress" };

  if (current?.state !== "unlocked") {
    throw new RoadmapError(
      "This node is locked until its required prerequisites are satisfied.",
      409,
      "ROADMAP_NODE_LOCKED",
      { blockedBy: current?.blockedBy || [] },
    );
  }

  const session = await mongoose.startSession();
  let result;

  try {
    await session.withTransaction(async () => {
      const latestProgress = await RoadmapNodeProgress.findOne({
        _id: current._id,
        state: "unlocked",
      }).session(session);

      if (!latestProgress)
        throw new RoadmapError(
          "This node changed while you were starting it. Refresh the roadmap and try again.",
          409,
          "ROADMAP_NODE_CONFLICT",
        );

      const now = new Date();
      const fromState = latestProgress.state;

      latestProgress.state = "in_progress";
      latestProgress.startedAt = now;
      latestProgress.lastEventAt = now;

      await latestProgress.save({ session });

      const event = await createProgressEvent({
        user,
        roadmap: context.roadmap,
        version: context.version,
        nodeId,
        eventType: "node_started",
        fromState,
        toState: "in_progress",
        idempotencyKey: input.idempotencyKey,
        session,
      });

      latestProgress.lastEventId = event._id;
      await latestProgress.save({ session });

      result = { alreadyProcessed: false, nodeId, state: latestProgress.state };
    });
  } catch (error) {
    if (error?.code === 11000)
      return { alreadyProcessed: true, nodeId, state: "in_progress" };

    throw error;
  } finally {
    await session.endSession();
  }

  return result;
}

export async function submitRoadmapNodeEvidence(
  user,
  roadmapId,
  nodeId,
  input,
) {
  const existingEvidence = await RoadmapTaskEvidence.findOne({
    ownerUserId: user._id,
    idempotencyKey: input.idempotencyKey,
  }).lean();

  if (existingEvidence) {
    if (
      String(existingEvidence.roadmapId) !== String(roadmapId) ||
      existingEvidence.nodeId !== nodeId
    ) {
      throw new RoadmapError(
        "This idempotency key was already used for a different evidence submission.",
        409,
        "IDEMPOTENCY_KEY_REUSED",
      );
    }

    return {
      alreadyProcessed: true,
      evidence: {
        id: String(existingEvidence._id),
        evidenceItemId: existingEvidence.evidenceItemId ? String(existingEvidence.evidenceItemId) : null,
        status: existingEvidence.status,
        verificationTier: existingEvidence.verificationTier || "self_reported",
        nodeId,
      },
    };
  }

  const context = await findCurrentNodeContext(user, roadmapId, nodeId);

  if (context.node.availability !== "available") {
    throw new RoadmapError(
      "Evidence submission is not available for this later-phase activity.",
      409,
      "ROADMAP_NODE_NOT_AVAILABLE",
    );
  }

  if (!["in_progress", "completed", "verified"].includes(context.progress.state)) {
    throw new RoadmapError(
      "Start this unlocked activity before submitting evidence.",
      409,
      "ROADMAP_NODE_NOT_IN_PROGRESS",
    );
  }

  // Map Phase 8 structured types cleanly to backward-compatible RoadmapTaskEvidence enum
  const hasUrl = Boolean(input.githubRepoUrl || input.liveUrl || input.referenceUrl);
  const legacyEvidenceType =
    input.evidenceType === "self_report" || input.evidenceType === "learning_note"
      ? (hasUrl ? "artifact_reference" : "self_report")
      : "artifact_reference";

  const canonicalEvidenceType =
    input.evidenceType === "self_report"
      ? "learning_note"
      : input.evidenceType === "artifact_reference"
        ? (parseGitHubRepoUrl(input.referenceUrl || "").ok ? "github_repo" : "artifact_link")
        : input.evidenceType;

  const effectiveGitHubUrl =
    input.githubRepoUrl ||
    (parseGitHubRepoUrl(input.referenceUrl || "").ok ? input.referenceUrl : "");
  const effectiveLiveUrl = input.liveUrl || "";
  const effectiveRefUrl = input.referenceUrl || effectiveGitHubUrl || effectiveLiveUrl || "";

  // Run external verification strictly OUTSIDE MongoDB transaction
  let verificationRubric;
  let repoMetadata = null;
  let liveUrlProbe = null;
  let matchedSkillIds = context.node.skillId ? [String(context.node.skillId).toLowerCase()] : [];
  let checkType = "self_report_recorded";
  const verifyStart = Date.now();

  if (effectiveGitHubUrl || effectiveLiveUrl || effectiveRefUrl) {
    await enforceUserVerificationRateLimit(user._id);
  }

  if (effectiveGitHubUrl) {
    checkType = "github_repo_audit";
    const [profileDoc, skillsCatalog, roleRequirements, inspectedRepo, probedLive] = await Promise.all([
      CareerProfile.findOne(ownerFilter(user)).select("githubUsername").lean(),
      Skill.find({ lifecycle: { $ne: "archived" } }).select("skillId name aliases").lean(),
      RoleSkillRequirement.find({ rolePathVersionId: context.roadmap.rolePathVersionId }).lean(),
      inspectPublicGitHubRepository(effectiveGitHubUrl, {}),
      effectiveLiveUrl ? probePublicHttpsUrl(effectiveLiveUrl) : Promise.resolve(null),
    ]);

    repoMetadata = inspectedRepo;
    if (profileDoc?.githubUsername && repoMetadata?.accessible) {
      const normalizedUser = profileDoc.githubUsername.trim().toLowerCase();
      repoMetadata.authorMatchedProfile = Boolean(
        String(repoMetadata.owner || "").toLowerCase() === normalizedUser ||
        (repoMetadata.commitAuthors || []).includes(normalizedUser),
      );
    }
    liveUrlProbe = probedLive;

    const skillMatches = repoMetadata.accessible
      ? matchRepoSignalsToSkills({
        detectedLanguages: repoMetadata.detectedLanguages || [],
        detectedDependencies: repoMetadata.detectedDependencies || [],
        repoDescription: repoMetadata.description || "",
        canonicalSkills: skillsCatalog,
        roleRequirements,
      })
      : { matchedSkillIds: [], matchedRoleSkillIds: [] };

    matchedSkillIds = [...new Set([...matchedSkillIds, ...skillMatches.matchedSkillIds])];
    verificationRubric = evaluateGitHubVerificationRubric({
      repoMetadata,
      matchedRoleSkillIds: skillMatches.matchedRoleSkillIds,
      matchedSkillIds: skillMatches.matchedSkillIds,
      liveUrlProbe,
      profileGithubUsername: profileDoc?.githubUsername || "",
    });
  } else if (effectiveLiveUrl || effectiveRefUrl) {
    checkType = effectiveLiveUrl ? "live_url_probe" : "artifact_url_probe";
    liveUrlProbe = await probePublicHttpsUrl(effectiveLiveUrl || effectiveRefUrl);
    verificationRubric = evaluateNonGitHubEvidence({
      evidenceType: canonicalEvidenceType,
      referenceUrl: effectiveRefUrl,
      liveUrl: effectiveLiveUrl,
      liveUrlProbe,
    });
  } else {
    verificationRubric = evaluateNonGitHubEvidence({ evidenceType: "learning_note" });
  }

  const verifyDurationMs = Date.now() - verifyStart;
  const now = new Date();
  const session = await mongoose.startSession();
  let evidenceResult;
  let promotedToVerified = false;

  try {
    await session.withTransaction(async () => {
      const [evidence] = await RoadmapTaskEvidence.create(
        [
          {
            ...ownerFilter(user),
            roadmapId: context.roadmap._id,
            roadmapVersionId: context.version._id,
            definitionId: context.definition._id,
            nodeId,
            idempotencyKey: input.idempotencyKey,
            evidenceType: legacyEvidenceType,
            description: input.description,
            referenceUrl: effectiveRefUrl || null,
            status: isSystemOrHigherTier(verificationRubric.tier) ? "accepted" : "submitted",
            verificationTier: verificationRubric.tier,
          },
        ],
        { session },
      );

      const [canonicalItem] = await EvidenceItem.create(
        [
          {
            ...ownerFilter(user),
            careerGoalId: context.roadmap.careerGoalId,
            roleId: context.roadmap.roleId,
            rolePathVersionId: context.roadmap.rolePathVersionId,
            roadmapId: context.roadmap._id,
            roadmapVersionId: context.version._id,
            evidenceType: canonicalEvidenceType,
            sourceFlow: "node_activity",
            title: input.title || `${context.node.title} Proof`,
            description: input.description,
            roleContribution: input.roleContribution || "",
            linkedNodeIds: [nodeId],
            linkedSkillIds: matchedSkillIds,
            artifacts: {
              referenceUrl: effectiveRefUrl,
              liveUrl: effectiveLiveUrl,
              liveUrlStatusCode: liveUrlProbe?.statusCode ?? null,
              github: repoMetadata?.repoUrl
                ? {
                  repoUrl: repoMetadata.repoUrl,
                  owner: repoMetadata.owner || "",
                  repo: repoMetadata.repo || "",
                  defaultBranch: repoMetadata.defaultBranch || "",
                  isFork: Boolean(repoMetadata.isFork),
                  pushedAt: repoMetadata.pushedAt || null,
                  commitCountChecked: repoMetadata.commitCountChecked || 0,
                  detectedLanguages: repoMetadata.detectedLanguages || [],
                  detectedDependencies: repoMetadata.detectedDependencies || [],
                  readmePresent: Boolean(repoMetadata.readmePresent),
                  readmeBytes: repoMetadata.readmeBytes || 0,
                  authorMatchedProfile: Boolean(repoMetadata.authorMatchedProfile),
                  description: repoMetadata.description || "",
                }
                : null,
              screenshots: [],
            },
            verification: {
              tier: verificationRubric.tier,
              status: verificationRubric.status,
              score: verificationRubric.score,
              checkedAt: now,
              nextRecheckAllowedAt: new Date(now.getTime() + 60 * 1000),
              failureReasons: verificationRubric.failureReasons || [],
              passedSignals: verificationRubric.passedSignals || [],
              latestCheckId: null,
              verifierVersion: EVIDENCE_VERIFIER_VERSION,
            },
            status: "active",
            idempotencyKey: `node:${input.idempotencyKey}`.slice(0, 80),
            legacyTaskEvidenceId: evidence._id,
            submittedAt: now,
          },
        ],
        { session },
      );

      const [check] = await EvidenceVerificationCheck.create(
        [
          {
            ...ownerFilter(user),
            evidenceItemId: canonicalItem._id,
            checkType,
            outcome: verificationRubric.status === "pending" ? "inconclusive" : verificationRubric.status,
            resultingTier: verificationRubric.tier,
            score: verificationRubric.score,
            signals: verificationRubric.signals || [],
            failureReasons: verificationRubric.failureReasons || [],
            httpStatus: repoMetadata?.httpStatus ?? liveUrlProbe?.statusCode ?? null,
            durationMs: verifyDurationMs,
            verifierVersion: EVIDENCE_VERIFIER_VERSION,
            checkedAt: now,
          },
        ],
        { session },
      );

      canonicalItem.verification.latestCheckId = check._id;
      await canonicalItem.save({ session });

      evidence.evidenceItemId = canonicalItem._id;
      await evidence.save({ session });

      const progress = await RoadmapNodeProgress.findOne({
        _id: context.progress._id,
        state: { $in: ["in_progress", "completed", "verified"] },
      }).session(session);

      if (!progress)
        throw new RoadmapError(
          "The node state changed while evidence was being submitted. Refresh and try again.",
          409,
          "ROADMAP_NODE_CONFLICT",
        );

      const fromState = progress.state;
      progress.evidenceIds.push(evidence._id);
      progress.evidenceItemIds.push(canonicalItem._id);
      progress.highestEvidenceTier = getHigherTier(
        progress.highestEvidenceTier || "none",
        verificationRubric.tier,
      );
      progress.lastEventAt = now;

      let eventType = "evidence_submitted";
      if (isSystemOrHigherTier(verificationRubric.tier)) {
        progress.state = "verified";
        progress.verificationSource = "node_evidence";
        progress.completedAt = progress.completedAt || now;
        progress.verifiedAt = now;
        eventType = "evidence_verified";
        promotedToVerified = fromState !== "verified";
      }

      const [event] = await RoadmapProgressEvent.create(
        [
          {
            ...ownerFilter(user),
            roadmapId: context.roadmap._id,
            roadmapVersionId: context.version._id,
            nodeId,
            eventType,
            fromState,
            toState: progress.state,
            evidenceId: evidence._id,
            evidenceItemId: canonicalItem._id,
            idempotencyKey: input.idempotencyKey,
            actorType: "candidate",
            occurredAt: now,
          },
        ],
        { session },
      );

      progress.lastEventId = event._id;
      await progress.save({ session });

      evidenceResult = {
        id: String(evidence._id),
        evidenceItemId: String(canonicalItem._id),
        status: evidence.status,
        nodeId,
        nodeState: progress.state,
        verification: {
          tier: verificationRubric.tier,
          tierLabel: getTierLabel(verificationRubric.tier),
          status: verificationRubric.status,
          score: verificationRubric.score,
          passedSignals: verificationRubric.passedSignals || [],
          failureReasons: verificationRubric.failureReasons || [],
        },
      };
    });
  } catch (error) {
    if (error?.code === 11000) {
      const evidence = await RoadmapTaskEvidence.findOne({
        ownerUserId: user._id,
        idempotencyKey: input.idempotencyKey,
      }).lean();

      if (evidence)
        return {
          alreadyProcessed: true,
          evidence: {
            id: String(evidence._id),
            evidenceItemId: evidence.evidenceItemId ? String(evidence.evidenceItemId) : null,
            status: evidence.status,
            verificationTier: evidence.verificationTier || "self_reported",
            nodeId,
          },
        };
    }

    throw error;
  } finally {
    await session.endSession();
  }

  if (promotedToVerified) {
    await refreshEligibility(
      context.roadmap,
      context.version,
      context.definition,
      context.nodes,
      context.edges,
    );
  }

  return { alreadyProcessed: false, evidence: evidenceResult };
}

function runCompletionValidator(node, evidenceRows) {
  const validator = node.completionValidator;

  if (validator?.status !== "configured") {
    throw new RoadmapError(
      "A reviewed completion validator has not been configured for this node yet.",
      409,
      "ROADMAP_VALIDATOR_NOT_CONFIGURED",
    );
  }

  if (validator.validatorKey !== "evidence_submission") {
    throw new RoadmapError(
      "This node uses a validator that is not available in the current roadmap engine.",
      409,
      "ROADMAP_VALIDATOR_UNAVAILABLE",
    );
  }

  const minimumEvidenceCount = Number(validator.config?.minimumEvidenceCount);

  if (!Number.isInteger(minimumEvidenceCount) || minimumEvidenceCount < 1) {
    throw new RoadmapError(
      "The node completion validator configuration is invalid.",
      409,
      "ROADMAP_VALIDATOR_INVALID",
    );
  }

  if (evidenceRows.length < minimumEvidenceCount) {
    throw new RoadmapError(
      `This node requires ${minimumEvidenceCount} submitted evidence item(s) before completion can be recorded.`,
      409,
      "ROADMAP_EVIDENCE_INCOMPLETE",
      { required: minimumEvidenceCount, submitted: evidenceRows.length },
    );
  }

  const requiredTypes = (node.requiredEvidence || [])
    .filter((item) => item.required !== false)
    .map((item) => item.evidenceType);

  const submittedTypes = new Set(evidenceRows.map((item) => item.evidenceType));

  const missingTypes = [...new Set(requiredTypes)].filter(
    (type) => !submittedTypes.has(type),
  );

  if (missingTypes.length) {
    throw new RoadmapError(
      "Required evidence types are still missing for this node.",
      409,
      "ROADMAP_EVIDENCE_TYPES_INCOMPLETE",
      { missingEvidenceTypes: missingTypes },
    );
  }

  return { passed: true, validatorVersion: validator.version };
}

export async function completeRoadmapNode(user, roadmapId, nodeId, input) {
  const existingEvent = await RoadmapProgressEvent.findOne({
    ownerUserId: user._id,
    idempotencyKey: input.idempotencyKey,
  }).lean();

  if (existingEvent) {
    if (
      String(existingEvent.roadmapId) !== String(roadmapId) ||
      existingEvent.nodeId !== nodeId ||
      existingEvent.eventType !== "node_completed"
    ) {
      throw new RoadmapError(
        "This idempotency key was already used for a different roadmap operation.",
        409,
        "IDEMPOTENCY_KEY_REUSED",
      );
    }

    return {
      alreadyProcessed: true,
      nodeId,
      state: existingEvent.toState || "completed",
    };
  }

  const context = await findCurrentNodeContext(user, roadmapId, nodeId);

  if (context.node.availability !== "available") {
    throw new RoadmapError(
      "This activity is not available for completion yet.",
      409,
      "ROADMAP_NODE_NOT_AVAILABLE",
    );
  }

  if (
    context.progress.state === "completed" ||
    context.progress.state === "verified"
  ) {
    return { alreadyProcessed: true, nodeId, state: context.progress.state };
  }

  if (context.progress.state !== "in_progress") {
    throw new RoadmapError(
      "Only an in-progress roadmap node can be completed.",
      409,
      "ROADMAP_NODE_NOT_IN_PROGRESS",
    );
  }

  const evidenceRows = await RoadmapTaskEvidence.find({
    ownerUserId: user._id,
    roadmapVersionId: context.version._id,
    nodeId,
    status: { $in: ["submitted", "accepted"] },
  }).lean();

  const validation = runCompletionValidator(context.node, evidenceRows);
  const session = await mongoose.startSession();
  let result;

  try {
    await session.withTransaction(async () => {
      const progress = await RoadmapNodeProgress.findOne({
        _id: context.progress._id,
        state: "in_progress",
      }).session(session);

      if (!progress)
        throw new RoadmapError(
          "The node state changed before completion. Refresh and try again.",
          409,
          "ROADMAP_NODE_CONFLICT",
        );

      const now = new Date();

      progress.state = "completed";
      progress.completedAt = now;
      progress.completionValidatorVersion = validation.validatorVersion;
      progress.lastEventAt = now;

      const event = await createProgressEvent({
        user,
        roadmap: context.roadmap,
        version: context.version,
        nodeId,
        eventType: "node_completed",
        fromState: "in_progress",
        toState: "completed",
        idempotencyKey: input.idempotencyKey,
        session,
      });

      progress.lastEventId = event._id;
      await progress.save({ session });

      result = {
        alreadyProcessed: false,
        nodeId,
        state: "completed",
        verified: false,
      };
    });
  } catch (error) {
    if (error?.code === 11000)
      return {
        alreadyProcessed: true,
        nodeId,
        state: "completed",
        verified: false,
      };

    throw error;
  } finally {
    await session.endSession();
  }

  await refreshEligibility(
    context.roadmap,
    context.version,
    context.definition,
    context.nodes,
    context.edges,
  );

  return result;
}

export async function validateRoadmapDefinitionForPublication(definitionId) {
  const [definition, nodes, edges, rolePath] = await Promise.all([
    RoleRoadmapDefinition.findById(definitionId).lean(),
    RoleRoadmapNode.find({ definitionId }).lean(),
    RoleRoadmapEdge.find({ definitionId }).lean(),
    RoleRoadmapDefinition.findById(definitionId).then((item) =>
      item ? RolePathVersion.findById(item.rolePathVersionId).lean() : null,
    ),
  ]);

  if (!definition)
    throw new RoadmapError(
      "Roadmap definition not found.",
      404,
      "ROADMAP_DEFINITION_NOT_FOUND",
    );

  const graphValidation = validateRoadmapGraph({
    nodes,
    edges,
    requirePublicationReadiness: true,
  });

  const errors = [...graphValidation.errors];

  if (
    !rolePath ||
    rolePath.roleId !== definition.roleId ||
    rolePath.status !== "published" ||
    rolePath.reviewStatus !== "approved"
  ) {
    errors.push("The parent role-path version must be published and approved.");
  }

  if (!definition.sourceReferences?.length)
    errors.push("The roadmap definition has no source references.");

  if (
    definition.reviewStatus !== "approved" ||
    !definition.reviewerClerkUserId ||
    !definition.reviewedAt
  )
    errors.push("Subject-matter review is incomplete.");

  if (!definition.ownerApprovedByClerkUserId || !definition.approvedAt)
    errors.push("Product-owner approval is incomplete.");

  return { valid: errors.length === 0, errors };
}
