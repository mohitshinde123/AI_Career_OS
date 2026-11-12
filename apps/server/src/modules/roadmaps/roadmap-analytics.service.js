import { Skill } from '../../models/Skill.js';
import { RoadmapProgressEvent } from '../../models/RoadmapProgressEvent.js';
import { deriveNodeEligibility } from './roadmap-graph-validator.js';

const PRECEDENCE_EDGE_TYPES = new Set([
  'required_prerequisite',
  'recommended_dependency',
  'sequence',
]);

const MILESTONE_NODE_TYPES = new Set([
  'assessment',
  'interview_readiness',
  'job_readiness',
]);

function mondayUtc(date) {
  const value = new Date(Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
  ));

  const day = value.getUTCDay();
  const daysSinceMonday = (day + 6) % 7;

  value.setUTCDate(value.getUTCDate() - daysSinceMonday);

  return value;
}

function sixWeekWindowStart(now) {
  const currentWeek = mondayUtc(now);
  currentWeek.setUTCDate(currentWeek.getUTCDate() - 35);
  return currentWeek;
}

function isComplete(state) {
  return state === 'completed' || state === 'verified';
}

function stableTopologicalOrder(nodes, edges) {
  const nodeIds = new Set(nodes.map((node) => node.nodeId));
  const indegree = new Map(nodes.map((node) => [node.nodeId, 0]));
  const adjacency = new Map(nodes.map((node) => [node.nodeId, []]));
  const seenPairs = new Set();

  for (const edge of edges) {
    if (!PRECEDENCE_EDGE_TYPES.has(edge.edgeType)) continue;
    if (!nodeIds.has(edge.sourceNodeId) || !nodeIds.has(edge.targetNodeId)) {
      continue;
    }

    const pair = `${edge.sourceNodeId}=>${edge.targetNodeId}`;

    if (seenPairs.has(pair)) continue;
    seenPairs.add(pair);

    adjacency.get(edge.sourceNodeId).push(edge.targetNodeId);
    indegree.set(
      edge.targetNodeId,
      (indegree.get(edge.targetNodeId) || 0) + 1,
    );
  }

  const queue = [...indegree.entries()]
    .filter(([, degree]) => degree === 0)
    .map(([nodeId]) => nodeId)
    .sort();

  const ordered = [];

  while (queue.length) {
    const current = queue.shift();
    ordered.push(current);

    const targets = [...(adjacency.get(current) || [])].sort();

    for (const target of targets) {
      const nextDegree = (indegree.get(target) || 0) - 1;
      indegree.set(target, nextDegree);

      if (nextDegree === 0) {
        queue.push(target);
        queue.sort();
      }
    }
  }

  // The published graph is validated as a DAG. This fallback keeps analytics
  // deterministic if a malformed graph is ever encountered.
  if (ordered.length !== nodes.length) {
    const included = new Set(ordered);

    const remaining = nodes
      .map((node) => node.nodeId)
      .filter((nodeId) => !included.has(nodeId))
      .sort();

    ordered.push(...remaining);
  }

  return ordered;
}

export function buildSixWeekActivityHistory(events = [], now = new Date()) {
  const windowStart = sixWeekWindowStart(now);
  const buckets = new Map();

  for (let index = 0; index < 6; index += 1) {
    const start = new Date(windowStart);
    start.setUTCDate(start.getUTCDate() + (index * 7));

    const key = start.toISOString().slice(0, 10);

    buckets.set(key, {
      weekStart: key,
      label: new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      }).format(start),
      startedCount: 0,
      evidenceSubmittedCount: 0,
      completedCount: 0,
      verifiedCount: 0,
      reopenedCount: 0,
      totalEvents: 0,
    });
  }

  for (const event of events) {
    const occurredAt = new Date(event.occurredAt);

    if (Number.isNaN(occurredAt.getTime())) continue;

    const weekStart = mondayUtc(occurredAt)
      .toISOString()
      .slice(0, 10);

    const bucket = buckets.get(weekStart);

    if (!bucket) continue;

    bucket.totalEvents += 1;

    switch (event.eventType) {
      case 'node_started':
        bucket.startedCount += 1;
        break;

      case 'evidence_submitted':
        bucket.evidenceSubmittedCount += 1;
        break;

      case 'node_completed':
        bucket.completedCount += 1;
        break;

      case 'node_verified':
        bucket.verifiedCount += 1;
        break;

      case 'node_reopened':
        bucket.reopenedCount += 1;
        break;

      default:
        break;
    }
  }

  return [...buckets.values()];
}

function buildNextRecommendedAction(nodes, stateByNode, order) {
  const nodeById = new Map(nodes.map((node) => [node.nodeId, node]));
  const orderedNodes = order
    .map((nodeId) => nodeById.get(nodeId))
    .filter(Boolean);

  const inProgress = orderedNodes.find((node) => (
    node.availability === 'available'
    && stateByNode.get(node.nodeId) === 'in_progress'
  ));

  if (inProgress) {
    return {
      nodeId: inProgress.nodeId,
      title: inProgress.title,
      nodeType: inProgress.nodeType,
      state: 'in_progress',
      action: 'continue',
      actionLabel: 'Continue this activity',
      reason: 'continue_in_progress_activity',
    };
  }

  const nextAvailable = orderedNodes.find((node) => (
    node.availability === 'available'
    && stateByNode.get(node.nodeId) === 'unlocked'
  ));

  if (nextAvailable) {
    return {
      nodeId: nextAvailable.nodeId,
      title: nextAvailable.title,
      nodeType: nextAvailable.nodeType,
      state: 'unlocked',
      action: 'start',
      actionLabel: 'Start this activity',
      reason: 'next_eligible_activity',
    };
  }

  return null;
}

function buildSkillProgress(nodes, stateByNode, skills) {
  const nodesBySkill = new Map();

  for (const node of nodes) {
    if (!node.skillId) continue;

    const skillId = String(node.skillId).trim().toLowerCase();
    if (!skillId) continue;

    if (!nodesBySkill.has(skillId)) {
      nodesBySkill.set(skillId, []);
    }

    nodesBySkill.get(skillId).push(node);
  }

  const skillById = new Map(
    skills.map((skill) => [skill.skillId, skill]),
  );

  const items = [];

  for (const [skillId, linkedNodes] of nodesBySkill.entries()) {
    const skill = skillById.get(skillId);

    // Do not create display labels for missing or unpublished catalogue items.
    if (!skill) continue;

    const completedCount = linkedNodes.filter((node) => (
      isComplete(stateByNode.get(node.nodeId))
    )).length;

    const inProgressCount = linkedNodes.filter((node) => (
      stateByNode.get(node.nodeId) === 'in_progress'
    )).length;

    const availableCount = linkedNodes.filter((node) => (
      stateByNode.get(node.nodeId) === 'unlocked'
    )).length;

    const lockedCount = linkedNodes.filter((node) => (
      stateByNode.get(node.nodeId) === 'locked'
    )).length;

    const progressPercentage = linkedNodes.length
      ? Math.round((completedCount / linkedNodes.length) * 100)
      : 0;

    const status = progressPercentage === 100
      ? 'completed'
      : inProgressCount
        ? 'in_progress'
        : availableCount
          ? 'available'
          : 'locked';

    items.push({
      skillId,
      name: skill.name,
      category: skill.category,
      linkedActivityCount: linkedNodes.length,
      completedActivityCount: completedCount,
      inProgressActivityCount: inProgressCount,
      availableActivityCount: availableCount,
      lockedActivityCount: lockedCount,
      progressPercentage,
      status,
    });
  }

  items.sort((a, b) => a.name.localeCompare(b.name));

  return {
    total: items.length,
    completed: items.filter((item) => item.status === 'completed').length,
    inProgress: items.filter((item) => item.status === 'in_progress').length,
    available: items.filter((item) => item.status === 'available').length,
    items,
  };
}

function buildProjectProgress(nodes, stateByNode, progressByNode) {
  const projects = nodes
    .filter((node) => node.nodeType === 'project')
    .map((node) => {
      const state = stateByNode.get(node.nodeId) || 'locked';
      const progress = progressByNode.get(node.nodeId);

      const isCapstone = /capstone/i.test(
        `${node.nodeId || ''} ${node.title || ''}`,
      );

      return {
        nodeId: node.nodeId,
        title: node.title,
        description: node.description,
        state,
        isCapstone,
        evidenceCount: progress?.evidenceIds?.length || 0,
        completedAt: progress?.completedAt || null,
      };
    });

  return {
    total: projects.length,
    completed: projects.filter(
      (project) => isComplete(project.state),
    ).length,
    inProgress: projects.filter(
      (project) => project.state === 'in_progress',
    ).length,
    items: projects,
  };
}

function buildMilestoneProgress(nodes, stateByNode, progressByNode) {
  const milestones = nodes
    .filter((node) => MILESTONE_NODE_TYPES.has(node.nodeType))
    .map((node) => {
      const state = stateByNode.get(node.nodeId) || 'locked';
      const progress = progressByNode.get(node.nodeId);

      return {
        nodeId: node.nodeId,
        title: node.title,
        nodeType: node.nodeType,
        description: node.description,
        state,
        completedAt: progress?.completedAt || null,
        evidenceCount: progress?.evidenceIds?.length || 0,
      };
    });

  return {
    total: milestones.length,
    completed: milestones.filter((item) => isComplete(item.state)).length,
    inProgress: milestones.filter((item) => item.state === 'in_progress').length,
    items: milestones,
  };
}

export function buildRoadmapAnalyticsSnapshot({
  nodes = [],
  edges = [],
  progressRows = [],
  skills = [],
  events = [],
  now = new Date(),
}) {
  const eligibility = deriveNodeEligibility(nodes, edges, progressRows);
  const progressByNode = new Map(
    progressRows.map((row) => [row.nodeId, row]),
  );

  // Progress rows have already been refreshed by the roadmap service. Their
  // persisted state includes stage gating and must not be replaced by the
  // node-prerequisite-only calculation used as a fallback.
  const stateByNode = new Map(
    nodes.map((node) => {
      const derived = eligibility.get(node.nodeId);
      const persisted = progressByNode.get(node.nodeId);

      return [
        node.nodeId,
        persisted?.state || derived?.state || 'locked',
      ];
    }),
  );

  const completedNodeCount = nodes.filter((node) => (
    isComplete(stateByNode.get(node.nodeId))
  )).length;

  const completionPercentage = nodes.length
    ? Math.round((completedNodeCount / nodes.length) * 100)
    : 0;

  const order = stableTopologicalOrder(nodes, edges);

  return {
    completionPercentage,

    nextRecommendedAction: buildNextRecommendedAction(
      nodes,
      stateByNode,
      order,
    ),

    skills: buildSkillProgress(nodes, stateByNode, skills),

    projects: buildProjectProgress(
      nodes,
      stateByNode,
      progressByNode,
    ),

    milestones: buildMilestoneProgress(
      nodes,
      stateByNode,
      progressByNode,
    ),

    activityHistory: buildSixWeekActivityHistory(events, now),
  };
}

export async function loadRoadmapAnalytics({
  roadmap,
  version,
  nodes,
  edges,
  progressRows,
  now = new Date(),
}) {
  const skillIds = [
    ...new Set(
      nodes
        .map((node) => node.skillId)
        .filter(Boolean)
        .map((skillId) => String(skillId).trim().toLowerCase())
        .filter(Boolean),
    ),
  ];

  const eventQuery = {
    ownerUserId: roadmap.ownerUserId,
    clerkUserId: roadmap.clerkUserId,
    roadmapId: roadmap._id,
    roadmapVersionId: version._id,
    occurredAt: {
      $gte: sixWeekWindowStart(now),
    },
  };

  const [skills, events] = await Promise.all([
    skillIds.length
      ? Skill.find({
          skillId: { $in: skillIds },
          lifecycle: 'published',
        })
          .select('skillId name category')
          .lean()
      : Promise.resolve([]),

    RoadmapProgressEvent.find(eventQuery)
      .sort({ occurredAt: 1 })
      .lean(),
  ]);

  return buildRoadmapAnalyticsSnapshot({
    nodes,
    edges,
    progressRows,
    skills,
    events,
    now,
  });
}