import mongoose from 'mongoose';
import { createHash, randomUUID } from 'node:crypto';
import { PROFILE_VALUE_LABELS } from '@talentbridge/contracts';
import {
  ResumeContentSchema,
  ResumeLayoutSchema,
  ResumeTemplateIdSchema,
} from '@talentbridge/contracts/resume';
import { CareerProfile } from '../../models/CareerProfile.js';
import { CareerGoal } from '../../models/CareerGoal.js';
import { Role } from '../../models/Role.js';
import { RolePathVersion } from '../../models/RolePathVersion.js';
import { Resume } from '../../models/Resume.js';
import { ResumeVersion } from '../../models/ResumeVersion.js';
import {
  listEligibleRoadmapItems,
  resolveEligibleRoadmapItem,
} from './resume-roadmap-import.service.js';

export class ResumeError extends Error {
  constructor(
    message,
    statusCode = 400,
    code = 'RESUME_INVALID',
    details = undefined,
  ) {
    super(message);
    this.name = 'ResumeError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

const ownerFilter = (user) => ({
  ownerUserId: user._id,
  clerkUserId: user.clerkUserId,
});

const clone = (value) => JSON.parse(JSON.stringify(value ?? null));

const stableValue = (value) => {
  if (value instanceof Date) {
    return value.toISOString();
  }

  if (
    value
    && (
      value._bsontype === 'ObjectId'
      || value.constructor?.name === 'ObjectId'
    )
  ) {
    return value.toString();
  }

  if (Array.isArray(value)) {
    return value.map(stableValue);
  }

  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, stableValue(value[key])]),
    );
  }

  return value;
};

const snapshotHash = (value) =>
  createHash('sha256')
    .update(JSON.stringify(stableValue(value)))
    .digest('hex');

async function inTransaction(callback) {
  const session = await mongoose.startSession();

  try {
    let result;

    await session.withTransaction(async () => {
      result = await callback(session);
    });

    return result;
  } catch (error) {
    if (
      error?.code === 11000
      || error?.codeName === 'DuplicateKey'
    ) {
      throw new ResumeError(
        'The resume changed in another request. Refresh and try again.',
        409,
        'RESUME_VERSION_CONFLICT',
      );
    }

    throw error;
  } finally {
    await session.endSession();
  }
}

function publicTargetRole(targetRole) {
  if (!targetRole) {
    return null;
  }

  return {
    careerGoalId: targetRole.careerGoalId
      ? String(targetRole.careerGoalId)
      : null,
    roleId: targetRole.roleId,
    rolePathVersionId: String(targetRole.rolePathVersionId),
    rolePathVersion: targetRole.rolePathVersion,
    roleTitle: targetRole.roleTitle,
  };
}

function publicResume(resume, currentVersion = null) {
  return {
    id: String(resume._id),
    title: resume.title,
    status: resume.status,
    targetRole: publicTargetRole(resume.targetRole),
    draftContent: clone(resume.draftContent),
    templateId: resume.draftTemplateId,
    layout: clone(resume.draftLayout),
    draftRevision: resume.draftRevision,
    draftSavedAt: resume.draftSavedAt || null,
    currentVersionId: resume.currentVersionId
      ? String(resume.currentVersionId)
      : null,
    currentVersionNumber: resume.currentVersionNumber,
    currentVersion: currentVersion
      ? publicVersionSummary(currentVersion)
      : null,
    recordVersion: resume.recordVersion ?? 0,
    archivedAt: resume.archivedAt || null,
    createdAt: resume.createdAt,
    updatedAt: resume.updatedAt,
  };
}

function publicVersionSummary(version) {
  return {
    id: String(version._id),
    versionNumber: version.versionNumber,
    changeType: version.changeType,
    restoredFromVersionId: version.restoredFromVersionId
      ? String(version.restoredFromVersionId)
      : null,
    createdAt: version.createdAt,
    templateId: version.templateId,
    targetRole: publicTargetRole(version.targetRole),
  };
}

function publicVersion(version) {
  return {
    ...publicVersionSummary(version),
    content: clone(version.content),
    layout: clone(version.layout),
    contentHash: version.contentHash,
    duplicatedFromResumeId: version.duplicatedFromResumeId
      ? String(version.duplicatedFromResumeId)
      : null,
    duplicatedFromVersionId: version.duplicatedFromVersionId
      ? String(version.duplicatedFromVersionId)
      : null,
  };
}

async function getOwnedResume(
  user,
  resumeId,
  {
    allowArchived = true,
    session = null,
  } = {},
) {
  if (!mongoose.isValidObjectId(resumeId)) {
    throw new ResumeError(
      'The resume could not be found.',
      404,
      'RESUME_NOT_FOUND',
    );
  }

  const query = Resume.findOne({
    _id: resumeId,
    ...ownerFilter(user),
  });

  if (session) {
    query.session(session);
  }

  const resume = await query.lean();

  if (
    !resume
    || (!allowArchived && resume.status !== 'active')
  ) {
    throw new ResumeError(
      'The resume could not be found.',
      404,
      'RESUME_NOT_FOUND',
    );
  }

  return resume;
}

async function resolveTargetRole(user, requested = null, session = null) {
  const owner = ownerFilter(user);

  const goalQuery = CareerGoal.findOne({
    ...owner,
    status: 'active',
  });

  if (session) {
    goalQuery.session(session);
  }

  const goal = await goalQuery.lean();

  if (requested) {
    const roleQuery = Role.findOne({
      roleId: requested.roleId,
      lifecycle: 'published',
    });

    const pathQuery = RolePathVersion.findById(
      requested.rolePathVersionId,
    );

    if (session) {
      roleQuery.session(session);
      pathQuery.session(session);
    }

    const [role, path] = session
      ? [
        await roleQuery.lean(),
        await pathQuery.lean(),
      ]
      : await Promise.all([
        roleQuery.lean(),
        pathQuery.lean(),
      ]);

    if (
      !role
      || !path
      || path.roleId !== role.roleId
      || path.status !== 'published'
      || path.reviewStatus !== 'approved'
      || role.publishedPathVersion !== path.version
    ) {
      throw new ResumeError(
        'Select a currently published role and approved career path version.',
        409,
        'ROLE_PATH_UNAVAILABLE',
      );
    }

    return {
      careerGoalId:
        goal
        && goal.roleId === role.roleId
        && String(goal.rolePathVersionId) === String(path._id)
          ? goal._id
          : null,
      roleId: role.roleId,
      rolePathVersionId: path._id,
      rolePathVersion: path.version,
      roleTitle: role.title,
    };
  }

  if (!goal) {
    throw new ResumeError(
      'Choose a target role before creating a resume.',
      409,
      'CAREER_GOAL_REQUIRED',
    );
  }

  const roleQuery = Role.findOne({
    roleId: goal.roleId,
  });

  const pathQuery = RolePathVersion.findById(
    goal.rolePathVersionId,
  );

  if (session) {
    roleQuery.session(session);
    pathQuery.session(session);
  }

  const [role, path] = session
    ? [
      await roleQuery.lean(),
      await pathQuery.lean(),
    ]
    : await Promise.all([
      roleQuery.lean(),
      pathQuery.lean(),
    ]);

  if (
    !role
    || !path
    || path.roleId !== goal.roleId
  ) {
    throw new ResumeError(
      'Your selected career path could not be resolved. Choose a new published target role.',
      409,
      'ROLE_PATH_UNAVAILABLE',
    );
  }

  return {
    careerGoalId: goal._id,
    roleId: role.roleId,
    rolePathVersionId: path._id,
    rolePathVersion: path.version,
    roleTitle: role.title,
  };
}

function profileEducationLabel(profile) {
  const value = profile?.highestEducation;

  if (!value || value === 'prefer_not_to_say') {
    return '';
  }

  return PROFILE_VALUE_LABELS[value] || value;
}

function profilePrefill(profile) {
  const content = {
    personalInfo: {
      fullName: profile?.preferredName || '',
      email: '',
      phone: '',
      location: profile?.location || '',
      website: '',
      linkedinUrl: '',
      githubUrl: '',
      portfolioUrl: '',
    },
    summary: '',
    experience: [],
    education: [],
    skills: [],
    projects: [],
    achievements: [],
  };

  if (profileEducationLabel(profile)) {
    content.education.push({
      entryId: randomUUID(),
      institution: '',
      qualification: profileEducationLabel(profile),
      fieldOfStudy: '',
      location: '',
      startDate: '',
      endDate: '',
      grade: '',
      details: '',
      sourceKind: 'career_profile',
    });
  }

  for (const skill of profile?.strengths || []) {
    content.skills.push({
      entryId: randomUUID(),
      name: skill,
      category: '',
      sourceKind: 'career_profile_strength',
    });
  }

  return content;
}

function profileSourceFields(profile) {
  const fields = [];

  if (profile?.preferredName) {
    fields.push('preferredName');
  }

  if (profile?.location) {
    fields.push('location');
  }

  if (profileEducationLabel(profile)) {
    fields.push('highestEducation');
  }

  if (
    Array.isArray(profile?.strengths)
    && profile.strengths.length
  ) {
    fields.push('strengths');
  }

  return fields;
}

async function createSnapshot(
  {
    resume,
    user,
    versionNumber,
    content,
    targetRole,
    templateId,
    layout,
    changeType,
    restoredFromVersionId = null,
    duplicatedFromResumeId = null,
    duplicatedFromVersionId = null,
    profileSource = {},
  },
  session,
) {
  const snapshot = {
    resumeId: resume._id,
    ownerUserId: user._id,
    clerkUserId: user.clerkUserId,
    versionNumber,
    targetRole,
    content: clone(content),
    templateId,
    layout: clone(layout),
    changeType,
    restoredFromVersionId,
    duplicatedFromResumeId,
    duplicatedFromVersionId,
    profileSource,
    contentHash: snapshotHash({
      content,
      targetRole,
      templateId,
      layout,
    }),
    createdByClerkUserId: user.clerkUserId,
  };

  const [created] = await ResumeVersion.create(
    [snapshot],
    { session },
  );

  return created;
}

export async function listResumes(user, status = 'active') {
  const filter = ownerFilter(user);

  if (status !== 'all') {
    filter.status = status;
  }

  const resumes = await Resume.find(filter)
    .sort({ updatedAt: -1 })
    .lean();

  const currentIds = resumes
    .map((resume) => resume.currentVersionId)
    .filter(Boolean);

  const versions = currentIds.length
    ? await ResumeVersion.find({
      _id: { $in: currentIds },
      ...ownerFilter(user),
    }).lean()
    : [];

  const byId = new Map(
    versions.map((version) => [
      String(version._id),
      version,
    ]),
  );

  return {
    items: resumes.map((resume) =>
      publicResume(
        resume,
        byId.get(String(resume.currentVersionId)),
      ),
    ),
  };
}

export async function createResume(user, input) {
  const templateId = ResumeTemplateIdSchema.parse(
    input.templateId || 'classic-ats',
  );

  const createdId = new mongoose.Types.ObjectId();

  const created = await inTransaction(async (session) => {
    const targetRole = await resolveTargetRole(
      user,
      input.targetRole || null,
      session,
    );

    const profile = await CareerProfile.findOne(
      ownerFilter(user),
    ).session(session).lean();

    const content = ResumeContentSchema.parse(
      input.content ?? profilePrefill(profile),
    );

    const layout = ResumeLayoutSchema.parse(
      input.layout ?? {},
    );

    const [resume] = await Resume.create(
      [{
        _id: createdId,
        ...ownerFilter(user),
        title: input.title || `${targetRole.roleTitle} Resume`,
        status: 'active',
        targetRole,
        draftContent: content,
        draftTemplateId: templateId,
        draftLayout: layout,
        draftRevision: 0,
        currentVersionId: null,
        currentVersionNumber: 0,
      }],
      { session },
    );

    return {
      resumeId: resume._id,
    };
  });

  return getResume(user, created.resumeId);
}

export async function getResume(user, resumeId) {
  const resume = await getOwnedResume(user, resumeId);

  const currentVersion = resume.currentVersionId
    ? await ResumeVersion.findOne({
      _id: resume.currentVersionId,
      resumeId: resume._id,
      ...ownerFilter(user),
    }).lean()
    : null;

  return {
    resume: publicResume(resume, currentVersion),
  };
}

/**
 * Rename a resume without changing its draft content, layout, target role,
 * or saved versions.
 *
 * Both active and archived resumes can be renamed. Ownership is enforced
 * through ownerFilter, and the record version is incremented so clients
 * holding an older version can detect that the metadata changed.
 */
export async function renameResume(user, resumeId, input) {
  if (!mongoose.isValidObjectId(resumeId)) {
    throw new ResumeError(
      'The resume could not be found.',
      404,
      'RESUME_NOT_FOUND',
    );
  }

  const title = typeof input?.title === 'string'
    ? input.title.trim()
    : '';

  if (!title || title.length > 120) {
    throw new ResumeError(
      'Enter a resume name between 1 and 120 characters.',
      400,
      'RESUME_TITLE_INVALID',
    );
  }

  const updatedAt = new Date();

  const updated = await Resume.findOneAndUpdate(
    {
      _id: resumeId,
      ...ownerFilter(user),
      status: {
        $in: ['active', 'archived'],
      },
    },
    {
      $set: {
        title,
        updatedAt,
      },
      $inc: {
        recordVersion: 1,
      },
    },
    {
      new: true,
      runValidators: true,
      timestamps: false,
    },
  ).lean();

  if (!updated) {
    const existing = await Resume.exists({
      _id: resumeId,
      ...ownerFilter(user),
    });

    if (!existing) {
      throw new ResumeError(
        'The resume could not be found.',
        404,
        'RESUME_NOT_FOUND',
      );
    }

    throw new ResumeError(
      'This resume cannot be renamed in its current state.',
      409,
      'RESUME_NOT_RENAMEABLE',
    );
  }

  return {
    resume: publicResume(updated),
  };
}

function mergeTrustedSources(incoming, existing) {
  const oldSkills = new Map(
    (existing.skills || []).map((entry) => [
      entry.entryId,
      entry,
    ]),
  );

  const oldProjects = new Map(
    (existing.projects || []).map((entry) => [
      entry.entryId,
      entry,
    ]),
  );

  const oldEducation = new Map(
    (existing.education || []).map((entry) => [
      entry.entryId,
      entry,
    ]),
  );

  const skills = incoming.skills.map((entry) => {
    const prior = oldSkills.get(entry.entryId);

    if (entry.provenance && !prior?.provenance) {
      throw new ResumeError(
        'Roadmap provenance can only be created through the roadmap importer.',
        400,
        'INVALID_RESUME_PROVENANCE',
      );
    }

    if (prior?.provenance) {
      return {
        ...entry,
        sourceKind: 'roadmap',
        provenance: clone(prior.provenance),
      };
    }

    if (prior?.sourceKind === 'career_profile_strength') {
      return {
        ...entry,
        sourceKind: 'career_profile_strength',
      };
    }

    if (entry.sourceKind !== 'manual') {
      throw new ResumeError(
        'The selected skill source is not valid.',
        400,
        'INVALID_RESUME_SOURCE',
      );
    }

    return {
      ...entry,
      sourceKind: 'manual',
      provenance: undefined,
    };
  });

  const projects = incoming.projects.map((entry) => {
    const prior = oldProjects.get(entry.entryId);

    if (entry.provenance && !prior?.provenance) {
      throw new ResumeError(
        'Roadmap provenance can only be created through the roadmap importer.',
        400,
        'INVALID_RESUME_PROVENANCE',
      );
    }

    if (prior?.provenance) {
      return {
        ...entry,
        sourceKind: 'roadmap',
        provenance: clone(prior.provenance),
      };
    }

    if (entry.sourceKind !== 'manual') {
      throw new ResumeError(
        'The selected project source is not valid.',
        400,
        'INVALID_RESUME_SOURCE',
      );
    }

    return {
      ...entry,
      sourceKind: 'manual',
      provenance: undefined,
    };
  });

  const education = incoming.education.map((entry) => {
    const prior = oldEducation.get(entry.entryId);

    return {
      ...entry,
      sourceKind:
        prior?.sourceKind === 'career_profile'
          ? 'career_profile'
          : 'manual',
    };
  });

  return ResumeContentSchema.parse({
    ...incoming,
    skills,
    projects,
    education,
  });
}

export async function updateResumeDraft(user, resumeId, input) {
  const resume = await getOwnedResume(
    user,
    resumeId,
    { allowArchived: false },
  );

  const content = mergeTrustedSources(
    input.content,
    resume.draftContent || {},
  );

  const layout = ResumeLayoutSchema.parse(input.layout);
  const templateId = ResumeTemplateIdSchema.parse(input.templateId);

  const updated = await Resume.findOneAndUpdate(
    {
      _id: resume._id,
      ...ownerFilter(user),
      status: 'active',
      recordVersion: input.expectedRecordVersion,
    },
    {
      $set: {
        draftContent: content,
        draftTemplateId: templateId,
        draftLayout: layout,
        draftSavedAt: new Date(),
      },
      $inc: {
        recordVersion: 1,
        draftRevision: 1,
      },
    },
    {
      new: true,
      runValidators: true,
    },
  ).lean();

  if (!updated) {
    throw new ResumeError(
      'This resume changed in another tab. Your local edits were retained; reload to reconcile before saving.',
      409,
      'RESUME_VERSION_CONFLICT',
    );
  }

  return {
    resume: publicResume(updated),
  };
}

export async function updateResumeTargetRole(user, resumeId, input) {
  if (!mongoose.isValidObjectId(resumeId)) {
    throw new ResumeError(
      'The resume could not be found.',
      404,
      'RESUME_NOT_FOUND',
    );
  }

  const targetRole = await resolveTargetRole(
    user,
    {
      roleId: input.roleId,
      rolePathVersionId: input.rolePathVersionId,
    },
  );

  const updated = await Resume.findOneAndUpdate(
    {
      _id: resumeId,
      ...ownerFilter(user),
      status: 'active',
      recordVersion: input.expectedRecordVersion,
    },
    {
      $set: {
        targetRole,
      },
      $inc: {
        recordVersion: 1,
      },
    },
    {
      new: true,
      runValidators: true,
    },
  ).lean();

  if (!updated) {
    const exists = await Resume.exists({
      _id: resumeId,
      ...ownerFilter(user),
    });

    if (!exists) {
      throw new ResumeError(
        'The resume could not be found.',
        404,
        'RESUME_NOT_FOUND',
      );
    }

    throw new ResumeError(
      'This resume changed in another tab. Reload before changing its target role.',
      409,
      'RESUME_VERSION_CONFLICT',
    );
  }

  return {
    resume: publicResume(updated),
  };
}

export async function getProfilePrefill(user, resumeId) {
  if (resumeId !== 'new') {
    await getOwnedResume(
    user,
    resumeId,
    { allowArchived: false },
  );
  }

  const [profile, goal] = await Promise.all([
    CareerProfile.findOne(ownerFilter(user)).lean(),
    CareerGoal.findOne({
      ...ownerFilter(user),
      status: 'active',
    }).lean(),
  ]);

  const proposed = profilePrefill(profile);
  let targetRole = null;

  if (goal) {
    const [role, path] = await Promise.all([
      Role.findOne({
        roleId: goal.roleId,
      }).lean(),
      RolePathVersion.findById(
        goal.rolePathVersionId,
      ).lean(),
    ]);

    if (
      role
      && path
      && path.roleId === goal.roleId
    ) {
      targetRole = {
        careerGoalId: goal._id,
        roleId: role.roleId,
        rolePathVersionId: path._id,
        rolePathVersion: path.version,
        roleTitle: role.title,
      };
    }
  }

  return {
    fields: {
      fullName: proposed.personalInfo.fullName,
      location: proposed.personalInfo.location,
      highestEducation: profileEducationLabel(profile),
      targetRole: targetRole
        ? {
          roleId: targetRole.roleId,
          rolePathVersionId: String(targetRole.rolePathVersionId),
          rolePathVersion: targetRole.rolePathVersion,
          roleTitle: targetRole.roleTitle,
        }
        : null,
      skills: proposed.skills,
    },
  };
}

export async function refreshResumeFromProfile(user, resumeId, input) {
  const resume = await getOwnedResume(
    user,
    resumeId,
    { allowArchived: false },
  );

  const [profile, goal] = await Promise.all([
    CareerProfile.findOne(ownerFilter(user)).lean(),
    CareerGoal.findOne({
      ...ownerFilter(user),
      status: 'active',
    }).lean(),
  ]);

  if (!profile) {
    throw new ResumeError(
      'Your profile is not available to refresh.',
      404,
      'PROFILE_NOT_FOUND',
    );
  }

  const content = clone(resume.draftContent);
  const applied = [];
  let targetRole = resume.targetRole;

  for (const field of input.applyFields) {
    if (field === 'fullName') {
      content.personalInfo.fullName = profile.preferredName || '';
      applied.push(field);
    }

    if (field === 'location') {
      content.personalInfo.location = profile.location || '';
      applied.push(field);
    }

    if (field === 'highestEducation') {
      content.education = content.education.filter(
        (entry) => entry.sourceKind !== 'career_profile',
      );

      if (profileEducationLabel(profile)) {
        content.education.unshift({
          entryId: randomUUID(),
          institution: '',
          qualification: profileEducationLabel(profile),
          fieldOfStudy: '',
          location: '',
          startDate: '',
          endDate: '',
          grade: '',
          details: '',
          sourceKind: 'career_profile',
        });
      }

      applied.push(field);
    }

    if (field === 'skills') {
      content.skills = content.skills.filter(
        (entry) => entry.sourceKind !== 'career_profile_strength',
      );

      for (const skill of profile.strengths || []) {
        content.skills.push({
          entryId: randomUUID(),
          name: skill,
          category: '',
          sourceKind: 'career_profile_strength',
        });
      }

      applied.push(field);
    }

    if (field === 'targetRole') {
      if (!goal) {
        throw new ResumeError(
          'There is no active CareerGoal to use as the target role.',
          409,
          'CAREER_GOAL_REQUIRED',
        );
      }

      const [role, path] = await Promise.all([
        Role.findOne({
          roleId: goal.roleId,
        }).lean(),
        RolePathVersion.findById(
          goal.rolePathVersionId,
        ).lean(),
      ]);

      if (
        !role
        || !path
        || path.roleId !== goal.roleId
      ) {
        throw new ResumeError(
          'Your active target role could not be resolved.',
          409,
          'ROLE_PATH_UNAVAILABLE',
        );
      }

      targetRole = {
        careerGoalId: goal._id,
        roleId: role.roleId,
        rolePathVersionId: path._id,
        rolePathVersion: path.version,
        roleTitle: role.title,
      };

      applied.push(field);
    }
  }

  const parsedContent = ResumeContentSchema.parse(content);

  const updated = await Resume.findOneAndUpdate(
    {
      _id: resume._id,
      ...ownerFilter(user),
      status: 'active',
      recordVersion: input.expectedRecordVersion,
    },
    {
      $set: {
        draftContent: parsedContent,
        targetRole,
        draftSavedAt: new Date(),
      },
      $inc: {
        recordVersion: 1,
        draftRevision: 1,
      },
    },
    {
      new: true,
      runValidators: true,
    },
  ).lean();

  if (!updated) {
    throw new ResumeError(
      'This resume changed in another tab. Reload before refreshing profile data.',
      409,
      'RESUME_VERSION_CONFLICT',
    );
  }

  return {
    resume: publicResume(updated),
    appliedFields: applied,
  };
}

export async function listRoadmapImportOptions(user, resumeId, section) {
  await getOwnedResume(
    user,
    resumeId,
    { allowArchived: false },
  );

  return listEligibleRoadmapItems(user, section);
}

export async function importRoadmapItem(user, resumeId, input) {
  const resume = await getOwnedResume(
    user,
    resumeId,
    { allowArchived: false },
  );

  const { item, source } = await resolveEligibleRoadmapItem(
    user,
    input.section,
    input.nodeId,
  );

  const content = clone(resume.draftContent);

  const targetList = input.section === 'skills'
    ? content.skills
    : content.projects;

  const duplicate = targetList.some((entry) =>
    entry.provenance
    && entry.provenance.roadmapId === source.roadmapId
    && entry.provenance.roadmapVersionId === source.roadmapVersionId
    && entry.provenance.nodeId === item.nodeId,
  );

  if (duplicate) {
    return {
      resume: publicResume(resume),
      alreadyImported: true,
    };
  }

  const provenance = {
    source: 'roadmap',
    roadmapId: source.roadmapId,
    roadmapVersionId: source.roadmapVersionId,
    roadmapVersion: source.roadmapVersion,
    roleId: source.roleId,
    rolePathVersionId: source.rolePathVersionId,
    definitionId: source.definitionId,
    graphVersion: source.graphVersion,
    nodeId: item.nodeId,
    nodeType: item.nodeType,
    progressState: item.state,
    evidenceRef: item.evidenceRef.map((evidence) => ({
      ...evidence,
      submittedAt: evidence.submittedAt
        ? new Date(evidence.submittedAt).toISOString()
        : null,
    })),
    importedAt: new Date().toISOString(),
  };

  if (input.section === 'skills') {
    content.skills.push({
      entryId: randomUUID(),
      name: item.title,
      category: item.specialization || '',
      sourceKind: 'roadmap',
      provenance,
    });
  } else {
    content.projects.push({
      entryId: randomUUID(),
      name: item.title,
      description: item.description || '',
      role: '',
      technologies: [],
      projectUrl: '',
      startDate: '',
      endDate: '',
      bullets: [],
      sourceKind: 'roadmap',
      provenance,
    });
  }

  const parsed = ResumeContentSchema.parse(content);

  const updated = await Resume.findOneAndUpdate(
    {
      _id: resume._id,
      ...ownerFilter(user),
      status: 'active',
      recordVersion: input.expectedRecordVersion,
    },
    {
      $set: {
        draftContent: parsed,
        draftSavedAt: new Date(),
      },
      $inc: {
        recordVersion: 1,
        draftRevision: 1,
      },
    },
    {
      new: true,
      runValidators: true,
    },
  ).lean();

  if (!updated) {
    throw new ResumeError(
      'This resume changed in another tab. Reload before importing.',
      409,
      'RESUME_VERSION_CONFLICT',
    );
  }

  return {
    resume: publicResume(updated),
    alreadyImported: false,
  };
}

export async function saveResumeVersion(user, resumeId, input) {
  if (!mongoose.isValidObjectId(resumeId)) {
    throw new ResumeError(
      'The resume could not be found.',
      404,
      'RESUME_NOT_FOUND',
    );
  }

  const result = await inTransaction(async (session) => {
    const resume = await Resume.findOne({
      _id: resumeId,
      ...ownerFilter(user),
      status: 'active',
      recordVersion: input.expectedRecordVersion,
    }).session(session).lean();

    if (!resume) {
      const exists = await Resume.exists({
        _id: resumeId,
        ...ownerFilter(user),
      }).session(session);

      if (!exists) {
        throw new ResumeError(
          'The resume could not be found.',
          404,
          'RESUME_NOT_FOUND',
        );
      }

      throw new ResumeError(
        'This resume changed in another tab. Reload before creating a version.',
        409,
        'RESUME_VERSION_CONFLICT',
      );
    }

    const number = resume.currentVersionNumber + 1;

    const version = await createSnapshot({
      resume,
      user,
      versionNumber: number,
      content: resume.draftContent,
      targetRole: resume.targetRole,
      templateId: resume.draftTemplateId,
      layout: resume.draftLayout,
      changeType: 'save',
    }, session);

    const updated = await Resume.updateOne(
      {
        _id: resume._id,
        ...ownerFilter(user),
        recordVersion: input.expectedRecordVersion,
      },
      {
        $set: {
          currentVersionId: version._id,
          currentVersionNumber: number,
          draftSavedAt: new Date(),
        },
        $inc: {
          recordVersion: 1,
        },
      },
      { session },
    );

    if (updated.modifiedCount !== 1) {
      throw new ResumeError(
        'This resume changed in another tab. Reload before creating a version.',
        409,
        'RESUME_VERSION_CONFLICT',
      );
    }

    return {
      versionId: version._id,
    };
  });

  return getResumeVersion(
    user,
    resumeId,
    result.versionId,
  );
}

export async function listResumeVersions(user, resumeId) {
  await getOwnedResume(user, resumeId);

  const versions = await ResumeVersion.find({
    resumeId,
    ...ownerFilter(user),
  }).sort({
    versionNumber: -1,
  }).lean();

  return {
    items: versions.map(publicVersionSummary),
  };
}

export async function getResumeVersion(user, resumeId, versionId) {
  await getOwnedResume(user, resumeId);

  if (!mongoose.isValidObjectId(versionId)) {
    throw new ResumeError(
      'The resume version could not be found.',
      404,
      'RESUME_VERSION_NOT_FOUND',
    );
  }

  const version = await ResumeVersion.findOne({
    _id: versionId,
    resumeId,
    ...ownerFilter(user),
  }).lean();

  if (!version) {
    throw new ResumeError(
      'The resume version could not be found.',
      404,
      'RESUME_VERSION_NOT_FOUND',
    );
  }

  return {
    version: publicVersion(version),
  };
}

export async function restoreResumeVersion(
  user,
  resumeId,
  versionId,
  input,
) {
  if (!mongoose.isValidObjectId(resumeId)) {
    throw new ResumeError(
      'The resume could not be found.',
      404,
      'RESUME_NOT_FOUND',
    );
  }
  if (!mongoose.isValidObjectId(versionId)) {
    throw new ResumeError(
      'The resume version could not be found.',
      404,
      'RESUME_VERSION_NOT_FOUND',
    );
  }

  const result = await inTransaction(async (session) => {
    const resume = await Resume.findOne({
      _id: resumeId,
      ...ownerFilter(user),
      status: 'active',
      recordVersion: input.expectedRecordVersion,
    }).session(session).lean();

    if (!resume) {
      const exists = await Resume.exists({
        _id: resumeId,
        ...ownerFilter(user),
      }).session(session);

      if (!exists) {
        throw new ResumeError(
          'The resume could not be found.',
          404,
          'RESUME_NOT_FOUND',
        );
      }

      throw new ResumeError(
        'This resume changed in another tab. Reload before restoring.',
        409,
        'RESUME_VERSION_CONFLICT',
      );
    }

    const source = await ResumeVersion.findOne({
      _id: versionId,
      resumeId,
      ...ownerFilter(user),
    }).session(session).lean();

    if (!source) {
      throw new ResumeError(
        'The resume version could not be found.',
        404,
        'RESUME_VERSION_NOT_FOUND',
      );
    }

    const number = resume.currentVersionNumber + 1;

    const restored = await createSnapshot({
      resume,
      user,
      versionNumber: number,
      content: source.content,
      targetRole: source.targetRole,
      templateId: source.templateId,
      layout: source.layout,
      changeType: 'restore',
      restoredFromVersionId: source._id,
      profileSource: source.profileSource || {},
    }, session);

    const updated = await Resume.updateOne(
      {
        _id: resume._id,
        ...ownerFilter(user),
        recordVersion: input.expectedRecordVersion,
      },
      {
        $set: {
          draftContent: source.content,
          targetRole: source.targetRole,
          draftTemplateId: source.templateId,
          draftLayout: source.layout,
          currentVersionId: restored._id,
          currentVersionNumber: number,
          draftSavedAt: new Date(),
        },
        $inc: {
          recordVersion: 1,
          draftRevision: 1,
        },
      },
      { session },
    );

    if (updated.modifiedCount !== 1) {
      throw new ResumeError(
        'This resume changed in another tab. Reload before restoring.',
        409,
        'RESUME_VERSION_CONFLICT',
      );
    }

    return {
      versionId: restored._id,
    };
  });

  return getResumeVersion(
    user,
    resumeId,
    result.versionId,
  );
}

export async function duplicateResume(user, resumeId, title = null) {
  const duplicateId = new mongoose.Types.ObjectId();

  await inTransaction(async (session) => {
    const source = await getOwnedResume(
      user,
      resumeId,
      { session },
    );

    const [copy] = await Resume.create(
      [{
        _id: duplicateId,
        ...ownerFilter(user),
        title: title || `${source.title} copy`,
        status: 'active',
        targetRole: source.targetRole,
        draftContent: source.draftContent,
        draftTemplateId: source.draftTemplateId,
        draftLayout: source.draftLayout,
        draftRevision: 0,
        currentVersionId: null,
        currentVersionNumber: 0,
      }],
      { session },
    );
  });

  return getResume(user, duplicateId);
}

export async function archiveResume(
  user,
  resumeId,
  expectedRecordVersion,
) {
  if (!mongoose.isValidObjectId(resumeId)) {
    throw new ResumeError(
      'The resume could not be found.',
      404,
      'RESUME_NOT_FOUND',
    );
  }

  const updated = await Resume.findOneAndUpdate(
    {
      _id: resumeId,
      ...ownerFilter(user),
      status: 'active',
      recordVersion: expectedRecordVersion,
    },
    {
      $set: {
        status: 'archived',
        archivedAt: new Date(),
      },
      $inc: {
        recordVersion: 1,
      },
    },
    {
      new: true,
      runValidators: true,
    },
  ).lean();

  if (!updated) {
    const exists = await Resume.exists({
      _id: resumeId,
      ...ownerFilter(user),
    });

    if (!exists) {
      throw new ResumeError(
        'The resume could not be found.',
        404,
        'RESUME_NOT_FOUND',
      );
    }

    throw new ResumeError(
      'This resume changed in another tab. Reload before archiving.',
      409,
      'RESUME_VERSION_CONFLICT',
    );
  }

  return {
    resume: publicResume(updated),
  };
}

export async function deleteResume(user, resumeId) {
  if (!mongoose.isValidObjectId(resumeId)) {
    throw new ResumeError(
      'The resume could not be found.',
      404,
      'RESUME_NOT_FOUND',
    );
  }

  const objectId = new mongoose.Types.ObjectId(resumeId);

  const filter = {
    _id: objectId,
    ...ownerFilter(user),
  };

  return inTransaction(async (session) => {
    const resume = await Resume.findOne(
      filter,
    ).session(session).lean();

    if (!resume) {
      throw new ResumeError(
        'The resume could not be found.',
        404,
        'RESUME_NOT_FOUND',
      );
    }

    // ResumeVersion is immutable for normal application operations.
    // Permanent parent deletion is the one controlled cascade path,
    // executed directly on the collection inside the same transaction
    // so snapshot immutability middleware remains enabled for every
    // other code path.
    await ResumeVersion.collection.deleteMany(
      {
        resumeId: resume._id,
        ...ownerFilter(user),
      },
      { session },
    );

    const parentDelete = await Resume.deleteOne({
      ...filter,
      recordVersion: resume.recordVersion,
    }).session(session);

    if (parentDelete.deletedCount !== 1) {
      throw new ResumeError(
        'This resume changed while it was being deleted. Refresh and try again.',
        409,
        'RESUME_VERSION_CONFLICT',
      );
    }

    return {
      deleted: true,
      resumeId: String(resume._id),
    };
  });
}

export async function getVersionForExport(user, resumeId, versionId) {
  const result = await getResumeVersion(
    user,
    resumeId,
    versionId,
  );

  return result.version;
}

export async function getResumeValidation(user, resumeId) {
  const { validateResumeContent } = await import(
    './resume-validation.service.js'
  );

  const resume = await getOwnedResume(user, resumeId);

  return {
    validation: validateResumeContent(resume.draftContent),
  };
}

export async function getResumeDraftForPdf(user, resumeId) {
  const resume = await getOwnedResume(user, resumeId);
  return {
    _id: resume._id,
    resumeId: resume._id,
    versionNumber: Number(resume.currentVersionNumber) || 0,
    isDraft: true,
    content: resume.draftContent || {},
    targetRole: resume.targetRole || null,
    templateId: resume.draftTemplateId || 'classic-ats',
    layout: resume.draftLayout || {},
  };
}

export async function getResumeVersionForPdf(
  user,
  resumeId,
  versionId,
) {
  await getOwnedResume(user, resumeId);

  if (!mongoose.isValidObjectId(versionId)) {
    throw new ResumeError(
      'The resume version could not be found.',
      404,
      'RESUME_VERSION_NOT_FOUND',
    );
  }

  const version = await ResumeVersion.findOne({
    _id: versionId,
    resumeId,
    ...ownerFilter(user),
  }).lean();

  if (!version) {
    throw new ResumeError(
      'The resume version could not be found.',
      404,
      'RESUME_VERSION_NOT_FOUND',
    );
  }

  return version;
}