import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  listProjects,
  getProjectById,
  createProject,
  updateProject,
  transitionProjectStatus,
} from '../../src/modules/projects/project.service.js';
import { Project } from '../../src/models/Project.js';
import { Roadmap } from '../../src/models/Roadmap.js';
import { RoadmapVersion } from '../../src/models/RoadmapVersion.js';
import { RoleRoadmapDefinition } from '../../src/models/RoleRoadmapDefinition.js';
import { RoleRoadmapNode } from '../../src/models/RoleRoadmapNode.js';
import { Skill } from '../../src/models/Skill.js';
import { Role } from '../../src/models/Role.js';

function makeUser(clerkUserId = 'clerk_user_1') {
  return {
    _id: new mongoose.Types.ObjectId(),
    clerkUserId,
  };
}

function duplicateError() {
  const error = new Error('E11000 duplicate key error');
  error.code = 11000;
  return error;
}

function copyProject(project) {
  return {
    ...project,
    canonicalSkillIds: [...(project.canonicalSkillIds || [])],
    targetRoleIds: [...(project.targetRoleIds || [])],
    linkedRoadmapNodes: (project.linkedRoadmapNodes || []).map((item) => ({
      ...item,
    })),
  };
}

/**
 * Installs isolated model mocks for lifecycle service tests.
 *
 * The helper models the owner-scoped read and the atomic
 * recordVersion condition used by the project service.
 */
function installLifecycleHarness({
  user,
  project,
  skills = [],
  roles = [],
  roadmaps = [],
  versions = [],
  definitions = [],
  nodes = [],
  beforeAtomicUpdate,
} = {}) {
  const originals = {
    projectFindOne: Project.findOne,
    projectFindOneAndUpdate: Project.findOneAndUpdate,
    skillFind: Skill.find,
    roleFind: Role.find,
    roadmapFind: Roadmap.find,
    roadmapVersionFind: RoadmapVersion.find,
    definitionFind: RoleRoadmapDefinition.find,
    roadmapNodeFind: RoleRoadmapNode.find,
  };

  let current = copyProject(project);

  const captured = {
    atomicUpdates: [],
    skillFilters: [],
    roleFilters: [],
    roadmapFilters: [],
    roadmapVersionFilters: [],
    definitionFilters: [],
    roadmapNodeFilters: [],
  };

  function matchesCurrentProject(filter = {}) {
    if (filter._id !== undefined && String(filter._id) !== String(current._id)) {
      return false;
    }

    if (
      filter.ownerUserId !== undefined &&
      String(filter.ownerUserId) !== String(current.ownerUserId)
    ) {
      return false;
    }

    if (
      filter.clerkUserId !== undefined &&
      filter.clerkUserId !== current.clerkUserId
    ) {
      return false;
    }

    if (
      filter.recordVersion !== undefined &&
      filter.recordVersion !== current.recordVersion
    ) {
      return false;
    }

    return true;
  }

  Project.findOne = (filter = {}) => ({
    lean: async () => {
      if (!matchesCurrentProject(filter)) {
        return null;
      }

      return copyProject(current);
    },

    select: () => ({
      lean: async () => {
        if (!matchesCurrentProject(filter)) {
          return null;
        }

        if (filter.slug && filter.slug !== current.slug) {
          return null;
        }

        return { _id: current._id };
      },
    }),
  });

  Project.findOneAndUpdate = (filter, update) => ({
    lean: async () => {
      captured.atomicUpdates.push({
        filter: { ...filter },
        update,
      });

      if (typeof beforeAtomicUpdate === 'function') {
        await beforeAtomicUpdate({
          current,
          filter,
          update,
        });
      }

      if (!matchesCurrentProject(filter)) {
        return null;
      }

      current = {
        ...current,
        ...(update.$set || {}),
        recordVersion:
          current.recordVersion + (update.$inc?.recordVersion || 0),
      };

      return copyProject(current);
    },
  });

  Skill.find = (filter = {}) => {
    captured.skillFilters.push(filter);

    return {
      select: () => ({
        lean: async () => {
          const requestedIds = filter.skillId?.$in || [];

          return skills.filter(
            (item) =>
              requestedIds.includes(item.skillId) &&
              item.lifecycle === filter.lifecycle,
          );
        },
      }),
    };
  };

  Role.find = (filter = {}) => {
    captured.roleFilters.push(filter);

    return {
      select: () => ({
        lean: async () => {
          const requestedIds = filter.roleId?.$in || [];

          return roles.filter(
            (item) =>
              requestedIds.includes(item.roleId) &&
              item.lifecycle === filter.lifecycle,
          );
        },
      }),
    };
  };

  Roadmap.find = (filter = {}) => {
    captured.roadmapFilters.push(filter);

    return {
      lean: async () => {
        const requestedIds = filter._id?.$in || [];

        return roadmaps.filter(
          (item) =>
            requestedIds.some((id) => String(id) === String(item._id)) &&
            String(item.ownerUserId) === String(filter.ownerUserId) &&
            item.clerkUserId === filter.clerkUserId,
        );
      },
    };
  };

  RoadmapVersion.find = (filter = {}) => {
    captured.roadmapVersionFilters.push(filter);

    return {
      lean: async () => {
        const requestedIds = filter._id?.$in || [];

        return versions.filter(
          (item) =>
            requestedIds.some((id) => String(id) === String(item._id)) &&
            String(item.ownerUserId) === String(filter.ownerUserId),
        );
      },
    };
  };

  RoleRoadmapDefinition.find = (filter = {}) => {
    captured.definitionFilters.push(filter);

    return {
      lean: async () => {
        const requestedIds = filter._id?.$in || [];

        return definitions.filter((item) =>
          requestedIds.some((id) => String(id) === String(item._id)),
        );
      },
    };
  };

  RoleRoadmapNode.find = (filter = {}) => {
    captured.roadmapNodeFilters.push(filter);

    return {
      select: () => ({
        lean: async () => {
          const requestedDefinitionIds = filter.definitionId?.$in || [];

          return nodes.filter((item) =>
            requestedDefinitionIds.some(
              (id) => String(id) === String(item.definitionId),
            ),
          );
        },
      }),
    };
  };

  return {
    getCurrent: () => copyProject(current),

    captured,

    restore: () => {
      Project.findOne = originals.projectFindOne;
      Project.findOneAndUpdate = originals.projectFindOneAndUpdate;
      Skill.find = originals.skillFind;
      Role.find = originals.roleFind;
      Roadmap.find = originals.roadmapFind;
      RoadmapVersion.find = originals.roadmapVersionFind;
      RoleRoadmapDefinition.find = originals.definitionFind;
      RoleRoadmapNode.find = originals.roadmapNodeFind;
    },
  };
}

function makeProject(user, overrides = {}) {
  return {
    _id: new mongoose.Types.ObjectId(),
    ownerUserId: user._id,
    clerkUserId: user.clerkUserId,
    title: 'Lifecycle Test Project',
    slug: 'lifecycle-test-project',
    description: 'A project fixture used to test project lifecycle behavior.',
    status: 'draft',
    visibility: 'private',
    repoUrl: 'https://github.com/example/project',
    liveUrl: null,
    demoVideoUrl: null,
    docUrl: null,
    canonicalSkillIds: [],
    targetRoleIds: [],
    linkedRoadmapNodes: [],
    publishedAt: null,
    archivedAt: null,
    recordVersion: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

test('createProject starts in draft, normalizes slugs without trailing hyphens, retries auto-slug conflicts, and rejects explicit duplicate slug with 409', async () => {
  const user = makeUser('clerk_p6c_a');
  const origSkillFind = Skill.find;
  const origRoleFind = Role.find;
  const origProjectFind = Project.find;
  const origProjectCreate = Project.create;

  Skill.find = () => ({ select: () => ({ lean: async () => [] }) });
  Role.find = () => ({ select: () => ({ lean: async () => [] }) });

  const existingSlugs = [];

  Project.find = (filter) => ({
    select: () => ({
      lean: async () => {
        if (filter?.slug) {
          return existingSlugs.map((slug) => ({ slug }));
        }

        return [];
      },
    }),
  });

  let attempts = 0;

  Project.create = async (payload) => {
    attempts += 1;

    if (attempts === 1 && payload.slug === 'project-alpha') {
      existingSlugs.push(payload.slug);
      throw duplicateError();
    }

    if (existingSlugs.includes(payload.slug)) {
      throw duplicateError();
    }

    existingSlugs.push(payload.slug);

    return {
      toObject: () => ({
        _id: new mongoose.Types.ObjectId(),
        ...payload,
        recordVersion: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    };
  };

  try {
    const res = await createProject(user, {
      title: 'Project Alpha',
      description: 'Validates draft status, slug retry, and safe truncation.',
    });

    assert.equal(res.project.status, 'draft');
    assert.equal(res.project.slug, 'project-alpha-2');
    assert.match(res.project.slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);

    const longRes = await createProject(user, {
      title: `${'a'.repeat(179)}-trailing`,
      description: 'Validates slug truncation leaves no trailing hyphen.',
    });

    assert.ok(longRes.project.slug.length <= 180);
    assert.match(longRes.project.slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);

    await assert.rejects(
      async () => {
        await createProject(user, {
          title: 'Explicit Slug Conflict',
          slug: 'project-alpha',
          description: 'Explicit duplicate slug returns 409 PROJECT_SLUG_CONFLICT.',
        });
      },
      (err) =>
        err?.statusCode === 409 && err?.code === 'PROJECT_SLUG_CONFLICT',
    );
  } finally {
    Skill.find = origSkillFind;
    Role.find = origRoleFind;
    Project.find = origProjectFind;
    Project.create = origProjectCreate;
  }
});

test('validateCatalogReferences accepts published skills/roles and rejects draft or missing ones', async () => {
  const user = makeUser('clerk_p6c_cat');
  const origSkillFind = Skill.find;
  const origRoleFind = Role.find;
  const origProjectFind = Project.find;
  const origProjectCreate = Project.create;

  const skills = [
    { skillId: 'node-js', lifecycle: 'published' },
    { skillId: 'draft-skill', lifecycle: 'draft' },
  ];

  const roles = [
    { roleId: 'full-stack-developer', lifecycle: 'published' },
    { roleId: 'draft-role', lifecycle: 'draft' },
  ];

  Skill.find = (filter) => ({
    select: () => ({
      lean: async () =>
        skills.filter(
          (item) =>
            (filter?.skillId?.$in || []).includes(item.skillId) &&
            item.lifecycle === filter?.lifecycle,
        ),
    }),
  });

  Role.find = (filter) => ({
    select: () => ({
      lean: async () =>
        roles.filter(
          (item) =>
            (filter?.roleId?.$in || []).includes(item.roleId) &&
            item.lifecycle === filter?.lifecycle,
        ),
    }),
  });

  Project.find = () => ({
    select: () => ({
      lean: async () => [],
    }),
  });

  Project.create = async (payload) => ({
    toObject: () => ({
      _id: new mongoose.Types.ObjectId(),
      ...payload,
      recordVersion: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    }),
  });

  try {
    const valid = await createProject(user, {
      title: 'Catalog Verified Project',
      description: 'Accepts published skill and role catalog IDs.',
      canonicalSkillIds: ['node-js'],
      targetRoleIds: ['full-stack-developer'],
    });

    assert.deepEqual(valid.project.canonicalSkillIds, ['node-js']);
    assert.deepEqual(valid.project.targetRoleIds, ['full-stack-developer']);

    await assert.rejects(
      async () => {
        await createProject(user, {
          title: 'Unpublished Draft Skill Project',
          description: 'Rejects draft skill ID.',
          canonicalSkillIds: ['draft-skill'],
        });
      },
      (err) =>
        err?.statusCode === 400 && err?.code === 'PROJECT_INVALID_SKILL_REF',
    );

    await assert.rejects(
      async () => {
        await createProject(user, {
          title: 'Missing Skill Project',
          description: 'Rejects missing skill ID.',
          canonicalSkillIds: ['missing-skill-id'],
        });
      },
      (err) =>
        err?.statusCode === 400 && err?.code === 'PROJECT_INVALID_SKILL_REF',
    );

    await assert.rejects(
      async () => {
        await createProject(user, {
          title: 'Unpublished Draft Role Project',
          description: 'Rejects draft role ID.',
          targetRoleIds: ['draft-role'],
        });
      },
      (err) =>
        err?.statusCode === 400 && err?.code === 'PROJECT_INVALID_ROLE_REF',
    );

    await assert.rejects(
      async () => {
        await createProject(user, {
          title: 'Missing Role Project',
          description: 'Rejects missing role ID.',
          targetRoleIds: ['missing-role-id'],
        });
      },
      (err) =>
        err?.statusCode === 400 && err?.code === 'PROJECT_INVALID_ROLE_REF',
    );
  } finally {
    Skill.find = origSkillFind;
    Role.find = origRoleFind;
    Project.find = origProjectFind;
    Project.create = origProjectCreate;
  }
});

test('Project reads and updates enforce owner scope, nodeId filter, slug normalization/conflict, and optimistic concurrency; lifecycle remains pending', async () => {
  const ownerA = makeUser('clerk_owner_a');
  const ownerB = makeUser('clerk_owner_b');
  const docId = new mongoose.Types.ObjectId();

  let current = {
    _id: docId,
    ownerUserId: ownerA._id,
    clerkUserId: ownerA.clerkUserId,
    title: 'Owner A Project',
    slug: 'owner-a-project',
    description: 'Scoped strictly to ownerA.',
    status: 'draft',
    visibility: 'private',
    publishedAt: null,
    archivedAt: null,
    canonicalSkillIds: [],
    targetRoleIds: [],
    linkedRoadmapNodes: [],
    recordVersion: 0,
    updatedAt: new Date(),
  };

  const capturedFilters = [];

  const origFind = Project.find;
  const origFindOne = Project.findOne;
  const origFindOneAndUpdate = Project.findOneAndUpdate;
  const origSkillFind = Skill.find;
  const origRoleFind = Role.find;

  Skill.find = () => ({
    select: () => ({
      lean: async () => [],
    }),
  });

  Role.find = () => ({
    select: () => ({
      lean: async () => [],
    }),
  });

  Project.find = (filter) => {
    capturedFilters.push(filter);

    return {
      sort: () => ({
        lean: async () => {
          if (
            String(filter.ownerUserId) === String(ownerA._id) &&
            filter.clerkUserId === ownerA.clerkUserId
          ) {
            return [{ ...current }];
          }

          return [];
        },
      }),
    };
  };

  Project.findOne = (filter) => ({
    select: () => ({
      lean: async () => {
        if (
          filter?.slug &&
          String(filter.ownerUserId) === String(ownerA._id) &&
          filter.clerkUserId === ownerA.clerkUserId &&
          filter.slug === 'taken-slug'
        ) {
          return { _id: new mongoose.Types.ObjectId() };
        }

        return null;
      },
    }),

    lean: async () => {
      if (
        String(filter._id) === String(docId) &&
        String(filter.ownerUserId) === String(ownerA._id) &&
        filter.clerkUserId === ownerA.clerkUserId
      ) {
        return { ...current };
      }

      return null;
    },
  });

  Project.findOneAndUpdate = (filter, update) => ({
    lean: async () => {
      if (
        String(filter._id) === String(docId) &&
        String(filter.ownerUserId) === String(ownerA._id) &&
        filter.clerkUserId === ownerA.clerkUserId &&
        filter.recordVersion === current.recordVersion
      ) {
        current = {
          ...current,
          ...(update.$set || {}),
          recordVersion:
            current.recordVersion + (update.$inc?.recordVersion || 0),
        };

        return { ...current };
      }

      return null;
    },
  });

  try {
    const aList = await listProjects(ownerA, {});
    assert.equal(aList.items.length, 1);

    await listProjects(ownerA, { roadmapNodeId: 'fs-01-node' });

    let nodeFilterEntry = capturedFilters.find((filter) =>
      Boolean(filter?.linkedRoadmapNodes),
    );

    assert.deepEqual(nodeFilterEntry?.linkedRoadmapNodes, {
      $elemMatch: {
        nodeId: 'FS-01-NODE',
      },
    });

    // Retain compatibility with direct service callers using nodeId.
    await listProjects(ownerA, { nodeId: 'fs-01-node' });

    nodeFilterEntry = capturedFilters
      .filter((filter) => Boolean(filter?.linkedRoadmapNodes))
      .at(-1);

    assert.deepEqual(nodeFilterEntry?.linkedRoadmapNodes, {
      $elemMatch: {
        nodeId: 'FS-01-NODE',
      },
    });

    const bList = await listProjects(ownerB, {});
    assert.equal(bList.items.length, 0);

    await assert.rejects(
      async () => {
        await getProjectById(ownerB, String(docId));
      },
      (err) => err?.statusCode === 404 && err?.code === 'PROJECT_NOT_FOUND',
    );

    await assert.rejects(
      async () => {
        await updateProject(ownerB, String(docId), {
          expectedRecordVersion: 0,
          title: 'Unauthorized Owner B Update',
        });
      },
      (err) => err?.statusCode === 404 && err?.code === 'PROJECT_NOT_FOUND',
    );

    await assert.rejects(
      async () => {
        await updateProject(ownerA, String(docId), {
          expectedRecordVersion: 5,
          title: 'Stale Update',
        });
      },
      (err) =>
        err?.statusCode === 409 && err?.code === 'PROJECT_VERSION_CONFLICT',
    );

    const prevFindOne = Project.findOne;

    try {
      Project.findOne = (filter) => {
        if (filter?.slug === 'taken-slug') {
          return {
            select: () => ({
              lean: async () => ({
                _id: new mongoose.Types.ObjectId(),
              }),
            }),
          };
        }

        return prevFindOne(filter);
      };

      await assert.rejects(
        async () => {
          await updateProject(ownerA, String(docId), {
            expectedRecordVersion: 0,
            slug: 'Taken Slug---',
          });
        },
        (err) =>
          err?.statusCode === 409 && err?.code === 'PROJECT_SLUG_CONFLICT',
      );
    } finally {
      Project.findOne = prevFindOne;
    }

    const updated = await updateProject(ownerA, String(docId), {
      expectedRecordVersion: 0,
      title: 'Updated Owner A Project',
      slug: 'New Project---',
    });

    assert.equal(updated.project.recordVersion, 1);
    assert.equal(updated.project.slug, 'new-project');

    // The project has no HTTPS URL, so publication must fail readiness,
    // rather than being rejected as an unsupported lifecycle transition.
    await assert.rejects(
      async () => {
        await transitionProjectStatus(ownerA, String(docId), {
          expectedRecordVersion: 1,
          status: 'published',
        });
      },
      (err) =>
        err?.statusCode === 400 &&
        err?.code === 'PROJECT_NOT_READY_TO_PUBLISH',
    );
  } finally {
    Project.find = origFind;
    Project.findOne = origFindOne;
    Project.findOneAndUpdate = origFindOneAndUpdate;
    Skill.find = origSkillFind;
    Role.find = origRoleFind;
  }
});

test('validateLinkedRoadmapNodes enforces full Roadmap -> RoadmapVersion -> RoleRoadmapDefinition -> RoleRoadmapNode chain', async () => {
  const user = makeUser('clerk_p6c_rm');
  const careerGoalId = new mongoose.Types.ObjectId();
  const rolePathVersionId = new mongoose.Types.ObjectId();
  const definitionId = new mongoose.Types.ObjectId();
  const roadmapId = new mongoose.Types.ObjectId();
  const roadmapVersionId = new mongoose.Types.ObjectId();

  const origSkillFind = Skill.find;
  const origRoleFind = Role.find;
  const origProjectFind = Project.find;
  const origProjectCreate = Project.create;
  const origRoadmapFind = Roadmap.find;
  const origVersionFind = RoadmapVersion.find;
  const origDefFind = RoleRoadmapDefinition.find;
  const origNodeFind = RoleRoadmapNode.find;

  let capturedVersionFilter;

  Skill.find = () => ({
    select: () => ({
      lean: async () => [],
    }),
  });

  Role.find = () => ({
    select: () => ({
      lean: async () => [],
    }),
  });

  Project.find = () => ({
    select: () => ({
      lean: async () => [],
    }),
  });

  Roadmap.find = () => ({
    lean: async () => [
      {
        _id: roadmapId,
        ownerUserId: user._id,
        clerkUserId: user.clerkUserId,
        careerGoalId,
        rolePathVersionId,
        definitionId,
        graphVersion: 1,
      },
    ],
  });

  RoadmapVersion.find = (filter) => {
    capturedVersionFilter = filter;

    return {
      lean: async () => [
        {
          _id: roadmapVersionId,
          roadmapId,
          ownerUserId: user._id,
          // RoadmapVersion does not have a clerkUserId field.
          careerGoalId,
          rolePathVersionId,
          definitionId,
          graphVersion: 1,
        },
      ],
    };
  };

  RoleRoadmapDefinition.find = () => ({
    lean: async () => [
      {
        _id: definitionId,
        rolePathVersionId,
        graphVersion: 1,
      },
    ],
  });

  RoleRoadmapNode.find = () => ({
    select: () => ({
      lean: async () => [
        {
          definitionId,
          nodeId: 'FS-01-NODE',
          rolePathVersionId,
          graphVersion: 1,
        },
      ],
    }),
  });

  Project.create = async (payload) => ({
    toObject: () => ({
      _id: new mongoose.Types.ObjectId(),
      ...payload,
      recordVersion: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    }),
  });

  try {
    const created = await createProject(user, {
      title: 'Roadmap Chain Project',
      description: 'Validates full pinned roadmap relationship chain.',
      linkedRoadmapNodes: [
        {
          roadmapId: String(roadmapId),
          roadmapVersionId: String(roadmapVersionId),
          nodeId: 'fs-01-node',
        },
      ],
    });

    assert.equal(created.project.linkedRoadmapNodes.length, 1);
    assert.equal(created.project.linkedRoadmapNodes[0].nodeId, 'FS-01-NODE');

    // RoadmapVersion ownership is established using ownerUserId.
    // It must not depend on a clerkUserId field absent from that schema.
    assert.equal(
      String(capturedVersionFilter.ownerUserId),
      String(user._id),
    );
    assert.equal(capturedVersionFilter.clerkUserId, undefined);

    RoleRoadmapDefinition.find = () => ({
      lean: async () => [
        {
          _id: definitionId,
          rolePathVersionId,
          graphVersion: 2,
        },
      ],
    });

    await assert.rejects(
      async () => {
        await createProject(user, {
          title: 'Mismatched Graph Definition',
          description: 'Definition graphVersion differs from pinned roadmap/version.',
          linkedRoadmapNodes: [
            {
              roadmapId: String(roadmapId),
              roadmapVersionId: String(roadmapVersionId),
              nodeId: 'FS-01-NODE',
            },
          ],
        });
      },
      (err) =>
        err?.statusCode === 409 &&
        err?.code === 'PROJECT_ROADMAP_DEFINITION_MISMATCH',
    );
  } finally {
    Skill.find = origSkillFind;
    Role.find = origRoleFind;
    Project.find = origProjectFind;
    Project.create = origProjectCreate;
    Roadmap.find = origRoadmapFind;
    RoadmapVersion.find = origVersionFind;
    RoleRoadmapDefinition.find = origDefFind;
    RoleRoadmapNode.find = origNodeFind;
  }
});

test('publication readiness rejects missing title, description, and HTTPS project URL without mutating the project', async () => {
  const user = makeUser('clerk_p6_lifecycle_not_ready');

  const harness = installLifecycleHarness({
    user,
    project: makeProject(user, {
      title: ' ',
      description: ' ',
      repoUrl: null,
      liveUrl: null,
      demoVideoUrl: null,
      docUrl: null,
    }),
  });

  try {
    await assert.rejects(
      async () => {
        await transitionProjectStatus(user, String(harness.getCurrent()._id), {
          expectedRecordVersion: 0,
          status: 'published',
        });
      },
      (err) => {
        assert.equal(err?.statusCode, 400);
        assert.equal(err?.code, 'PROJECT_NOT_READY_TO_PUBLISH');
        assert.ok(Array.isArray(err?.details?.missingRequirements));
        assert.ok(err.details.missingRequirements.length > 0);
        return true;
      },
    );

    const unchanged = harness.getCurrent();

    assert.equal(unchanged.status, 'draft');
    assert.equal(unchanged.recordVersion, 0);
    assert.equal(unchanged.publishedAt, null);
    assert.equal(unchanged.archivedAt, null);
    assert.equal(harness.captured.atomicUpdates.length, 0);
  } finally {
    harness.restore();
  }
});

test('publication revalidates persisted skill and role references before changing lifecycle status', async () => {
  const user = makeUser('clerk_p6_lifecycle_catalog');

  const harness = installLifecycleHarness({
    user,
    project: makeProject(user, {
      canonicalSkillIds: ['node-js'],
      targetRoleIds: ['full-stack-developer'],
    }),
    skills: [
      {
        skillId: 'node-js',
        lifecycle: 'published',
      },
    ],
    roles: [
      {
        roleId: 'full-stack-developer',
        lifecycle: 'published',
      },
    ],
  });

  try {
    const result = await transitionProjectStatus(
      user,
      String(harness.getCurrent()._id),
      {
        expectedRecordVersion: 0,
        status: 'published',
      },
    );

    assert.equal(result.project.status, 'published');
    assert.equal(result.project.recordVersion, 1);

    assert.ok(
      harness.captured.skillFilters.some(
        (filter) =>
          (filter.skillId?.$in || []).includes('node-js') &&
          filter.lifecycle === 'published',
      ),
      'Publication should revalidate persisted canonicalSkillIds.',
    );

    assert.ok(
      harness.captured.roleFilters.some(
        (filter) =>
          (filter.roleId?.$in || []).includes('full-stack-developer') &&
          filter.lifecycle === 'published',
      ),
      'Publication should revalidate persisted targetRoleIds.',
    );

    const publishedAt = harness.getCurrent().publishedAt;

    assert.ok(publishedAt instanceof Date);
    assert.equal(harness.getCurrent().archivedAt, null);
    assert.equal(harness.getCurrent().visibility, 'private');
  } finally {
    harness.restore();
  }
});

test('lifecycle supports draft -> published -> draft -> published -> archived -> draft and preserves publishedAt', async () => {
  const user = makeUser('clerk_p6_lifecycle_sequence');

  const harness = installLifecycleHarness({
    user,
    project: makeProject(user, {
      visibility: 'workspace',
    }),
  });

  try {
    const projectId = String(harness.getCurrent()._id);

    const published = await transitionProjectStatus(user, projectId, {
      expectedRecordVersion: 0,
      status: 'published',
    });

    assert.equal(published.project.status, 'published');
    assert.equal(published.project.recordVersion, 1);

    const firstPublishedAt = harness.getCurrent().publishedAt;

    assert.ok(firstPublishedAt instanceof Date);
    assert.equal(harness.getCurrent().archivedAt, null);

    const unpublished = await transitionProjectStatus(user, projectId, {
      expectedRecordVersion: 1,
      status: 'draft',
    });

    assert.equal(unpublished.project.status, 'draft');
    assert.equal(unpublished.project.recordVersion, 2);
    assert.equal(
      harness.getCurrent().publishedAt.getTime(),
      firstPublishedAt.getTime(),
    );
    assert.equal(harness.getCurrent().archivedAt, null);

    const republished = await transitionProjectStatus(user, projectId, {
      expectedRecordVersion: 2,
      status: 'published',
    });

    assert.equal(republished.project.status, 'published');
    assert.equal(republished.project.recordVersion, 3);
    assert.equal(
      harness.getCurrent().publishedAt.getTime(),
      firstPublishedAt.getTime(),
    );

    const archived = await transitionProjectStatus(user, projectId, {
      expectedRecordVersion: 3,
      status: 'archived',
    });

    assert.equal(archived.project.status, 'archived');
    assert.equal(archived.project.recordVersion, 4);
    assert.ok(harness.getCurrent().archivedAt instanceof Date);
    assert.equal(
      harness.getCurrent().publishedAt.getTime(),
      firstPublishedAt.getTime(),
    );

    const restored = await transitionProjectStatus(user, projectId, {
      expectedRecordVersion: 4,
      status: 'draft',
    });

    assert.equal(restored.project.status, 'draft');
    assert.equal(restored.project.recordVersion, 5);
    assert.equal(harness.getCurrent().archivedAt, null);
    assert.equal(
      harness.getCurrent().publishedAt.getTime(),
      firstPublishedAt.getTime(),
    );

    // Lifecycle transitions do not silently change visibility.
    assert.equal(harness.getCurrent().visibility, 'workspace');

    assert.equal(harness.captured.atomicUpdates.length, 5);
  } finally {
    harness.restore();
  }
});

test('lifecycle supports draft -> archived -> draft without setting publishedAt', async () => {
  const user = makeUser('clerk_p6_lifecycle_draft_archive');

  const harness = installLifecycleHarness({
    user,
    project: makeProject(user, {
      publishedAt: null,
      archivedAt: null,
    }),
  });

  try {
    const projectId = String(harness.getCurrent()._id);

    const archived = await transitionProjectStatus(user, projectId, {
      expectedRecordVersion: 0,
      status: 'archived',
    });

    assert.equal(archived.project.status, 'archived');
    assert.equal(archived.project.recordVersion, 1);
    assert.equal(harness.getCurrent().publishedAt, null);
    assert.ok(harness.getCurrent().archivedAt instanceof Date);

    const restored = await transitionProjectStatus(user, projectId, {
      expectedRecordVersion: 1,
      status: 'draft',
    });

    assert.equal(restored.project.status, 'draft');
    assert.equal(restored.project.recordVersion, 2);
    assert.equal(harness.getCurrent().publishedAt, null);
    assert.equal(harness.getCurrent().archivedAt, null);
  } finally {
    harness.restore();
  }
});

test('lifecycle rejects draft -> draft, published -> published, archived -> published, and archived -> archived', async () => {
  const user = makeUser('clerk_p6_lifecycle_invalid');

  const invalidTransitions = [
    {
      currentStatus: 'draft',
      requestedStatus: 'draft',
    },
    {
      currentStatus: 'published',
      requestedStatus: 'published',
      publishedAt: new Date(),
    },
    {
      currentStatus: 'archived',
      requestedStatus: 'published',
      publishedAt: new Date(),
      archivedAt: new Date(),
    },
    {
      currentStatus: 'archived',
      requestedStatus: 'archived',
      archivedAt: new Date(),
    },
  ];

  for (const transition of invalidTransitions) {
    const harness = installLifecycleHarness({
      user,
      project: makeProject(user, {
        status: transition.currentStatus,
        publishedAt: transition.publishedAt ?? null,
        archivedAt: transition.archivedAt ?? null,
      }),
    });

    try {
      await assert.rejects(
        async () => {
          await transitionProjectStatus(
            user,
            String(harness.getCurrent()._id),
            {
              expectedRecordVersion: 0,
              status: transition.requestedStatus,
            },
          );
        },
        (err) =>
          err?.statusCode === 400 &&
          err?.code === 'PROJECT_INVALID_TRANSITION',
      );

      assert.equal(harness.getCurrent().status, transition.currentStatus);
      assert.equal(harness.getCurrent().recordVersion, 0);
      assert.equal(harness.captured.atomicUpdates.length, 0);
    } finally {
      harness.restore();
    }
  }
});

test('archived projects reject PATCH updates, and stale version conflict takes precedence over archived read-only lock', async () => {
  const user = makeUser('clerk_p6_archived_lock');

  const harness = installLifecycleHarness({
    user,
    project: makeProject(user, {
      status: 'archived',
      publishedAt: new Date(),
      archivedAt: new Date(),
      recordVersion: 7,
    }),
  });

  try {
    const projectId = String(harness.getCurrent()._id);

    await assert.rejects(
      async () => {
        await updateProject(user, projectId, {
          expectedRecordVersion: 6,
          title: 'Stale Update Against Archived Project',
        });
      },
      (err) =>
        err?.statusCode === 409 &&
        err?.code === 'PROJECT_VERSION_CONFLICT',
    );

    await assert.rejects(
      async () => {
        await updateProject(user, projectId, {
          expectedRecordVersion: 7,
          title: 'Update Archived Project',
        });
      },
      (err) =>
        err?.statusCode === 409 &&
        err?.code === 'PROJECT_ARCHIVED_READ_ONLY',
    );

    assert.equal(harness.getCurrent().status, 'archived');
    assert.equal(harness.getCurrent().recordVersion, 7);
    assert.equal(harness.getCurrent().title, 'Lifecycle Test Project');
    assert.equal(harness.captured.atomicUpdates.length, 0);
  } finally {
    harness.restore();
  }
});

test('lifecycle atomic update rejects a concurrent recordVersion change', async () => {
  const user = makeUser('clerk_p6_lifecycle_race');

  const harness = installLifecycleHarness({
    user,
    project: makeProject(user, {
      recordVersion: 0,
    }),
    beforeAtomicUpdate: ({ current }) => {
      // Simulate another request changing the record after this request's
      // initial read but before its conditional atomic update.
      current.recordVersion += 1;
    },
  });

  try {
    await assert.rejects(
      async () => {
        await transitionProjectStatus(
          user,
          String(harness.getCurrent()._id),
          {
            expectedRecordVersion: 0,
            status: 'published',
          },
        );
      },
      (err) =>
        err?.statusCode === 409 &&
        err?.code === 'PROJECT_VERSION_CONFLICT',
    );

    assert.equal(harness.getCurrent().status, 'draft');
    assert.equal(harness.getCurrent().recordVersion, 1);

    // The attempted lifecycle mutation itself was not applied.
    assert.equal(harness.getCurrent().publishedAt, null);
    assert.equal(harness.getCurrent().archivedAt, null);
    assert.equal(harness.captured.atomicUpdates.length, 1);
  } finally {
    harness.restore();
  }
});