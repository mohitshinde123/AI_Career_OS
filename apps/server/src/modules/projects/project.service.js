import { Project } from '../../models/Project.js';
import { Roadmap } from '../../models/Roadmap.js';
import { RoadmapVersion } from '../../models/RoadmapVersion.js';
import { RoleRoadmapDefinition } from '../../models/RoleRoadmapDefinition.js';
import { RoleRoadmapNode } from '../../models/RoleRoadmapNode.js';
import { Skill } from '../../models/Skill.js';
import { Role } from '../../models/Role.js';

export class ProjectError extends Error {
  constructor(message, statusCode = 400, code = 'PROJECT_INVALID', details = undefined) {
    super(message);
    this.name = 'ProjectError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

const ALLOWED_LIFECYCLE_TRANSITIONS = new Map([
  ['draft', new Set(['published', 'archived'])],
  ['published', new Set(['draft', 'archived'])],
  ['archived', new Set(['draft'])],
]);

const PROJECT_URL_FIELDS = [
  'repoUrl',
  'liveUrl',
  'demoVideoUrl',
  'docUrl',
];

const CATALOG_SKILL_ERROR_CODES = new Set([
  'PROJECT_INVALID_SKILL_REF',
]);

const CATALOG_ROLE_ERROR_CODES = new Set([
  'PROJECT_INVALID_ROLE_REF',
]);

const ROADMAP_LINK_ERROR_CODES = new Set([
  'PROJECT_ROADMAP_NOT_FOUND',
  'PROJECT_ROADMAP_VERSION_MISMATCH',
  'PROJECT_ROADMAP_DEFINITION_MISMATCH',
  'PROJECT_ROADMAP_NODE_INVALID',
]);

function ownerFilter(user) {
  return {
    ownerUserId: user._id,
    clerkUserId: user.clerkUserId,
  };
}

function normalizeSlugCandidate(raw, maxLength = 180) {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, maxLength)
    .replace(/^-+|-+$/g, '');

  return cleaned || 'project';
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toPublicProject(doc) {
  if (!doc) return null;

  return {
    id: String(doc._id),
    title: doc.title,
    slug: doc.slug,
    tagline: doc.tagline || '',
    description: doc.description,
    problemStatement: doc.problemStatement || '',
    architectureNotes: doc.architectureNotes || '',
    roleInProject: doc.roleInProject || '',
    contributions: Array.isArray(doc.contributions) ? doc.contributions : [],
    techStack: Array.isArray(doc.techStack) ? doc.techStack : [],
    canonicalSkillIds: Array.isArray(doc.canonicalSkillIds) ? doc.canonicalSkillIds : [],
    targetRoleIds: Array.isArray(doc.targetRoleIds) ? doc.targetRoleIds : [],
    repoUrl: doc.repoUrl ?? null,
    liveUrl: doc.liveUrl ?? null,
    demoVideoUrl: doc.demoVideoUrl ?? null,
    docUrl: doc.docUrl ?? null,
    linkedRoadmapNodes: Array.isArray(doc.linkedRoadmapNodes)
      ? doc.linkedRoadmapNodes.map((item) => ({
          roadmapId: String(item.roadmapId),
          roadmapVersionId: String(item.roadmapVersionId),
          nodeId: item.nodeId,
        }))
      : [],
    startDate: doc.startDate || '',
    endDate: doc.endDate || '',
    isOngoing: Boolean(doc.isOngoing),
    visibility: doc.visibility,
    status: doc.status,
    publishedAt: doc.publishedAt || null,
    archivedAt: doc.archivedAt || null,
    recordVersion: doc.recordVersion ?? 0,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

async function resolveUniqueSlug(user, preferredSlug, title, excludeId = null) {
  const base = normalizeSlugCandidate(preferredSlug || title, 180);
  const pattern = new RegExp(`^${escapeRegex(base)}(?:-(\\d+))?$`, 'i');

  const filter = {
    ...ownerFilter(user),
    slug: pattern,
  };

  if (excludeId) {
    filter._id = { $ne: excludeId };
  }

  const existing = await Project.find(filter).select('slug').lean();

  if (!existing.length) {
    return base;
  }

  const used = new Set(
    existing.map((item) => String(item.slug || '').toLowerCase()),
  );

  if (!used.has(base)) {
    return base;
  }

  for (let suffix = 2; suffix <= 9999; suffix += 1) {
    const suffixStr = `-${suffix}`;
    const trimmedBase = normalizeSlugCandidate(
      base,
      Math.max(2, 180 - suffixStr.length),
    );
    const candidate = normalizeSlugCandidate(`${trimmedBase}${suffixStr}`, 180);

    if (!used.has(candidate)) {
      return candidate;
    }
  }

  throw new ProjectError(
    'Could not generate a unique project slug.',
    409,
    'PROJECT_SLUG_CONFLICT',
  );
}

async function validateCatalogReferences(input) {
  const skillIds = Array.isArray(input.canonicalSkillIds)
    ? input.canonicalSkillIds
    : [];

  const roleIds = Array.isArray(input.targetRoleIds)
    ? input.targetRoleIds
    : [];

  if (skillIds.length) {
    const publishedSkills = await Skill.find({
      skillId: { $in: skillIds },
      lifecycle: 'published',
    }).select('skillId').lean();

    const found = new Set(publishedSkills.map((item) => item.skillId));
    const missing = skillIds.filter((id) => !found.has(id));

    if (missing.length) {
      throw new ProjectError(
        'One or more referenced skills are not available.',
        400,
        'PROJECT_INVALID_SKILL_REF',
        { missingSkillIds: missing },
      );
    }
  }

  if (roleIds.length) {
    const publishedRoles = await Role.find({
      roleId: { $in: roleIds },
      lifecycle: 'published',
    }).select('roleId').lean();

    const found = new Set(publishedRoles.map((item) => item.roleId));
    const missing = roleIds.filter((id) => !found.has(id));

    if (missing.length) {
      throw new ProjectError(
        'One or more referenced target roles are not available.',
        400,
        'PROJECT_INVALID_ROLE_REF',
        { missingRoleIds: missing },
      );
    }
  }
}

async function validateLinkedRoadmapNodes(user, links) {
  const items = Array.isArray(links) ? links : [];

  if (!items.length) {
    return [];
  }

  const uniqueRoadmapIds = [
    ...new Set(items.map((item) => String(item.roadmapId))),
  ];

  const uniqueVersionIds = [
    ...new Set(items.map((item) => String(item.roadmapVersionId))),
  ];

  // Roadmap has both ownerUserId and clerkUserId.
  // RoadmapVersion has ownerUserId but does not have clerkUserId.
  const [roadmaps, versions] = await Promise.all([
    Roadmap.find({
      _id: { $in: uniqueRoadmapIds },
      ...ownerFilter(user),
    }).lean(),

    RoadmapVersion.find({
      _id: { $in: uniqueVersionIds },
      ownerUserId: user._id,
    }).lean(),
  ]);

  const roadmapMap = new Map(
    roadmaps.map((item) => [String(item._id), item]),
  );

  const versionMap = new Map(
    versions.map((item) => [String(item._id), item]),
  );

  const definitionIds = [
    ...new Set(
      versions
        .map((item) => (item?.definitionId ? String(item.definitionId) : null))
        .filter(Boolean),
    ),
  ];

  const [definitions, roadmapNodes] = definitionIds.length
    ? await Promise.all([
        RoleRoadmapDefinition.find({
          _id: { $in: definitionIds },
        }).lean(),

        RoleRoadmapNode.find({
          definitionId: { $in: definitionIds },
        })
          .select('definitionId nodeId rolePathVersionId graphVersion')
          .lean(),
      ])
    : [[], []];

  const definitionMap = new Map(
    definitions.map((def) => [String(def._id), def]),
  );

  const nodesByDefinition = new Map();

  for (const node of roadmapNodes) {
    const key = String(node.definitionId);

    if (!nodesByDefinition.has(key)) {
      nodesByDefinition.set(key, []);
    }

    nodesByDefinition.get(key).push(node);
  }

  return items.map((link) => {
    const roadmap = roadmapMap.get(String(link.roadmapId));

    if (!roadmap) {
      throw new ProjectError(
        'Referenced roadmap was not found for your account.',
        404,
        'PROJECT_ROADMAP_NOT_FOUND',
        { roadmapId: String(link.roadmapId) },
      );
    }

    const version = versionMap.get(String(link.roadmapVersionId));

    if (
      !version
      || String(version.roadmapId) !== String(roadmap._id)
      || String(version.ownerUserId) !== String(user._id)
      || String(version.careerGoalId) !== String(roadmap.careerGoalId)
      || String(version.rolePathVersionId) !== String(roadmap.rolePathVersionId)
      || String(version.definitionId) !== String(roadmap.definitionId)
      || version.graphVersion !== roadmap.graphVersion
    ) {
      throw new ProjectError(
        'Referenced roadmap version does not match the owned roadmap and its pinned definition.',
        400,
        'PROJECT_ROADMAP_VERSION_MISMATCH',
        {
          roadmapId: String(link.roadmapId),
          roadmapVersionId: String(link.roadmapVersionId),
        },
      );
    }

    const definition = definitionMap.get(String(version.definitionId));

    if (
      !definition
      || String(definition._id) !== String(roadmap.definitionId)
      || String(definition.rolePathVersionId) !== String(roadmap.rolePathVersionId)
      || String(definition.rolePathVersionId) !== String(version.rolePathVersionId)
      || definition.graphVersion !== roadmap.graphVersion
      || definition.graphVersion !== version.graphVersion
    ) {
      throw new ProjectError(
        'Referenced roadmap definition is inconsistent with the pinned roadmap metadata.',
        409,
        'PROJECT_ROADMAP_DEFINITION_MISMATCH',
        {
          roadmapId: String(link.roadmapId),
          roadmapVersionId: String(link.roadmapVersionId),
          definitionId: String(version.definitionId),
        },
      );
    }

    const normalizedNodeId = String(link.nodeId).toUpperCase();
    const defNodes = nodesByDefinition.get(String(definition._id)) || [];

    const matchedNode = defNodes.find(
      (node) =>
        String(node.definitionId) === String(definition._id)
        && String(node.nodeId || '').toUpperCase() === normalizedNodeId
        && String(node.rolePathVersionId) === String(definition.rolePathVersionId)
        && node.graphVersion === definition.graphVersion,
    );

    if (!matchedNode) {
      throw new ProjectError(
        'Referenced roadmap node does not exist in the pinned roadmap version definition.',
        400,
        'PROJECT_ROADMAP_NODE_INVALID',
        {
          roadmapId: String(link.roadmapId),
          roadmapVersionId: String(link.roadmapVersionId),
          nodeId: normalizedNodeId,
        },
      );
    }

    return {
      roadmapId: roadmap._id,
      roadmapVersionId: version._id,
      nodeId: normalizedNodeId,
    };
  });
}

function isValidStrictHttpsUrl(value) {
  if (typeof value !== 'string' || value.length === 0) {
    return false;
  }

  if (/\s/.test(value)) {
    return false;
  }

  try {
    const parsed = new URL(value);

    return (
      parsed.protocol === 'https:'
      && Boolean(parsed.hostname)
      && !parsed.username
      && !parsed.password
    );
  } catch {
    return false;
  }
}

function hasAnyValidHttpsUrl(doc) {
  return PROJECT_URL_FIELDS.some(
    (field) => isValidStrictHttpsUrl(doc?.[field]),
  );
}

async function evaluateReadinessMissingRequirements(user, doc) {
  const missing = new Set();

  if (
    typeof doc?.title !== 'string'
    || doc.title.trim().length === 0
  ) {
    missing.add('title');
  }

  if (
    typeof doc?.description !== 'string'
    || doc.description.trim().length === 0
  ) {
    missing.add('description');
  }

  if (!hasAnyValidHttpsUrl(doc)) {
    missing.add('httpsProjectUrl');
  }

  const skillIds = Array.isArray(doc?.canonicalSkillIds)
    ? doc.canonicalSkillIds
    : [];

  if (skillIds.length > 0) {
    try {
      await validateCatalogReferences({
        canonicalSkillIds: skillIds,
        targetRoleIds: [],
      });
    } catch (error) {
      if (
        error instanceof ProjectError
        && CATALOG_SKILL_ERROR_CODES.has(error.code)
      ) {
        missing.add('canonicalSkillIds');
      } else {
        throw error;
      }
    }
  }

  const roleIds = Array.isArray(doc?.targetRoleIds)
    ? doc.targetRoleIds
    : [];

  if (roleIds.length > 0) {
    try {
      await validateCatalogReferences({
        canonicalSkillIds: [],
        targetRoleIds: roleIds,
      });
    } catch (error) {
      if (
        error instanceof ProjectError
        && CATALOG_ROLE_ERROR_CODES.has(error.code)
      ) {
        missing.add('targetRoleIds');
      } else {
        throw error;
      }
    }
  }

  const linkedNodes = Array.isArray(doc?.linkedRoadmapNodes)
    ? doc.linkedRoadmapNodes
    : [];

  if (linkedNodes.length > 0) {
    try {
      await validateLinkedRoadmapNodes(user, linkedNodes);
    } catch (error) {
      if (
        error instanceof ProjectError
        && ROADMAP_LINK_ERROR_CODES.has(error.code)
      ) {
        missing.add('linkedRoadmapNodes');
      } else {
        throw error;
      }
    }
  }

  return Array.from(missing);
}

function resolveStatusTransitionSetFields(existing, nextStatus, now) {
  const setFields = {
    status: nextStatus,
  };

  if (existing.status === 'draft' && nextStatus === 'published') {
    setFields.publishedAt = existing.publishedAt ?? now;
    setFields.archivedAt = null;
  } else if (existing.status === 'published' && nextStatus === 'draft') {
    setFields.archivedAt = null;
  } else if (nextStatus === 'archived') {
    setFields.archivedAt = now;
  } else if (existing.status === 'archived' && nextStatus === 'draft') {
    setFields.archivedAt = null;
  }

  return setFields;
}

export async function listProjects(user, query = {}) {
  const filter = {
    ...ownerFilter(user),
  };

  if (query.status && query.status !== 'all') {
    filter.status = query.status;
  }

  if (query.visibility) {
    filter.visibility = query.visibility;
  }

  if (query.skillId) {
    filter.canonicalSkillIds = query.skillId;
  }

  if (query.roleId) {
    filter.targetRoleIds = query.roleId;
  }

  // roadmapNodeId is the public query-schema field.
  // nodeId remains supported for existing direct service callers/tests.
  const filterNodeId = query.roadmapNodeId ?? query.nodeId;

  if (query.roadmapId || query.roadmapVersionId || filterNodeId) {
    const elemMatch = {};

    if (query.roadmapId) {
      elemMatch.roadmapId = query.roadmapId;
    }

    if (query.roadmapVersionId) {
      elemMatch.roadmapVersionId = query.roadmapVersionId;
    }

    if (filterNodeId) {
      elemMatch.nodeId = String(filterNodeId).toUpperCase();
    }

    filter.linkedRoadmapNodes = {
      $elemMatch: elemMatch,
    };
  }

  if (query.q && query.q.trim()) {
    const rx = new RegExp(escapeRegex(query.q.trim()), 'i');

    filter.$or = [
      { title: rx },
      { tagline: rx },
      { description: rx },
      { techStack: rx },
    ];
  }

  const docs = await Project.find(filter)
    .sort({ updatedAt: -1 })
    .lean();

  return {
    items: docs.map(toPublicProject),
  };
}

export async function getProjectById(user, projectId) {
  const doc = await Project.findOne({
    _id: projectId,
    ...ownerFilter(user),
  }).lean();

  if (!doc) {
    throw new ProjectError(
      'This project was not found for your account.',
      404,
      'PROJECT_NOT_FOUND',
    );
  }

  return {
    project: toPublicProject(doc),
  };
}

export async function createProject(user, input) {
  await validateCatalogReferences(input);

  const validatedLinks = await validateLinkedRoadmapNodes(
    user,
    input.linkedRoadmapNodes,
  );

  const explicitSlug = input.slug
    ? normalizeSlugCandidate(input.slug, 180)
    : null;

  let slug = explicitSlug
    || (await resolveUniqueSlug(user, null, input.title));

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const created = await Project.create({
        ...ownerFilter(user),
        title: input.title,
        slug,
        tagline: input.tagline,
        description: input.description,
        problemStatement: input.problemStatement,
        architectureNotes: input.architectureNotes,
        roleInProject: input.roleInProject,
        contributions: input.contributions,
        techStack: input.techStack,
        canonicalSkillIds: input.canonicalSkillIds,
        targetRoleIds: input.targetRoleIds,
        repoUrl: input.repoUrl ?? null,
        liveUrl: input.liveUrl ?? null,
        demoVideoUrl: input.demoVideoUrl ?? null,
        docUrl: input.docUrl ?? null,
        linkedRoadmapNodes: validatedLinks,
        startDate: input.startDate,
        endDate: input.endDate,
        isOngoing: input.isOngoing,
        visibility: input.visibility,
        status: 'draft',
        publishedAt: null,
        archivedAt: null,
      });

      return {
        project: toPublicProject(created.toObject()),
      };
    } catch (error) {
      if (error?.code === 11000 || error?.codeName === 'DuplicateKey') {
        if (explicitSlug) {
          throw new ProjectError(
            'A project with this slug already exists in your account.',
            409,
            'PROJECT_SLUG_CONFLICT',
          );
        }

        slug = await resolveUniqueSlug(
          user,
          null,
          `${input.title}-${attempt + 2}`,
        );

        continue;
      }

      throw error;
    }
  }

  throw new ProjectError(
    'Unable to allocate a unique slug for this project.',
    409,
    'PROJECT_SLUG_CONFLICT',
  );
}

export async function updateProject(user, projectId, input) {
  const existing = await Project.findOne({
    _id: projectId,
    ...ownerFilter(user),
  }).lean();

  if (!existing) {
    throw new ProjectError(
      'This project was not found for your account.',
      404,
      'PROJECT_NOT_FOUND',
    );
  }

  // Required order: version conflict before archived read-only.
  if (existing.recordVersion !== input.expectedRecordVersion) {
    throw new ProjectError(
      'This project changed in another request. Refresh and try again.',
      409,
      'PROJECT_VERSION_CONFLICT',
    );
  }

  if (existing.status === 'archived') {
    throw new ProjectError(
      'Archived projects cannot be edited. Restore the project to draft before updating.',
      409,
      'PROJECT_ARCHIVED_READ_ONLY',
      { currentStatus: existing.status },
    );
  }

  await validateCatalogReferences(input);

  const setFields = {};

  if (Object.hasOwn(input, 'linkedRoadmapNodes')) {
    setFields.linkedRoadmapNodes = await validateLinkedRoadmapNodes(
      user,
      input.linkedRoadmapNodes,
    );
  }

  if (Object.hasOwn(input, 'slug') && input.slug !== undefined) {
    const nextSlug = normalizeSlugCandidate(input.slug, 180);

    const conflict = await Project.findOne({
      ...ownerFilter(user),
      slug: nextSlug,
      _id: { $ne: existing._id },
    }).select('_id').lean();

    if (conflict) {
      throw new ProjectError(
        'A project with this slug already exists in your account.',
        409,
        'PROJECT_SLUG_CONFLICT',
      );
    }

    setFields.slug = nextSlug;
  }

  const directFields = [
    'title',
    'tagline',
    'description',
    'problemStatement',
    'architectureNotes',
    'roleInProject',
    'contributions',
    'techStack',
    'canonicalSkillIds',
    'targetRoleIds',
    'repoUrl',
    'liveUrl',
    'demoVideoUrl',
    'docUrl',
    'startDate',
    'endDate',
    'isOngoing',
    'visibility',
  ];

  for (const field of directFields) {
    if (Object.hasOwn(input, field) && input[field] !== undefined) {
      setFields[field] = input[field];
    }
  }

  try {
    const updated = await Project.findOneAndUpdate(
      {
        _id: existing._id,
        ...ownerFilter(user),
        recordVersion: input.expectedRecordVersion,
      },
      {
        $set: setFields,
        $inc: { recordVersion: 1 },
      },
      {
        returnDocument: 'after',
        runValidators: true,
      },
    ).lean();

    if (!updated) {
      throw new ProjectError(
        'This project changed in another request. Refresh and try again.',
        409,
        'PROJECT_VERSION_CONFLICT',
      );
    }

    return {
      project: toPublicProject(updated),
    };
  } catch (error) {
    if (error?.code === 11000 || error?.codeName === 'DuplicateKey') {
      throw new ProjectError(
        'A project with this slug already exists in your account.',
        409,
        'PROJECT_SLUG_CONFLICT',
      );
    }

    throw error;
  }
}

export async function transitionProjectStatus(user, projectId, input) {
  const existing = await Project.findOne({
    _id: projectId,
    ...ownerFilter(user),
  }).lean();

  if (!existing) {
    throw new ProjectError(
      'This project was not found for your account.',
      404,
      'PROJECT_NOT_FOUND',
    );
  }

  // Required precedence: ownership -> version -> transition -> readiness.
  if (existing.recordVersion !== input.expectedRecordVersion) {
    throw new ProjectError(
      'This project changed in another request. Refresh and try again.',
      409,
      'PROJECT_VERSION_CONFLICT',
    );
  }

  const allowedTargets = ALLOWED_LIFECYCLE_TRANSITIONS.get(existing.status);

  if (!allowedTargets || !allowedTargets.has(input.status)) {
    throw new ProjectError(
      `Lifecycle status transition from '${existing.status}' to '${input.status}' is not allowed.`,
      400,
      'PROJECT_INVALID_TRANSITION',
      {
        currentStatus: existing.status,
        requestedStatus: input.status,
      },
    );
  }

  if (existing.status === 'draft' && input.status === 'published') {
    const missingRequirements = await evaluateReadinessMissingRequirements(
      user,
      existing,
    );

    if (missingRequirements.length > 0) {
      throw new ProjectError(
        'Project does not meet publication requirements.',
        400,
        'PROJECT_NOT_READY_TO_PUBLISH',
        { missingRequirements },
      );
    }
  }

  const setFields = resolveStatusTransitionSetFields(
    existing,
    input.status,
    new Date(),
  );

  const updated = await Project.findOneAndUpdate(
    {
      _id: existing._id,
      ...ownerFilter(user),
      recordVersion: input.expectedRecordVersion,
    },
    {
      $set: setFields,
      $inc: { recordVersion: 1 },
    },
    {
      returnDocument: 'after',
      runValidators: true,
    },
  ).lean();

  if (!updated) {
    throw new ProjectError(
      'This project changed in another request. Refresh and try again.',
      409,
      'PROJECT_VERSION_CONFLICT',
    );
  }

  return {
    project: toPublicProject(updated),
  };
}
