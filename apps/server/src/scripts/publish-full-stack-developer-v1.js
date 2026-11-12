
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';

import { env } from '../config/env.js';
import { Role } from '../models/Role.js';
import { Skill } from '../models/Skill.js';
import { RolePathVersion } from '../models/RolePathVersion.js';
import { RoleSkillRequirement } from '../models/RoleSkillRequirement.js';
import { RoleRoadmapDefinition } from '../models/RoleRoadmapDefinition.js';
import { RoleRoadmapNode } from '../models/RoleRoadmapNode.js';
import { RoleRoadmapEdge } from '../models/RoleRoadmapEdge.js';
import { Industry } from '../models/Industry.js';
import { validateRoadmapGraph } from '../modules/roadmaps/roadmap-graph-validator.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const payloadPath = path.resolve(
  __dirname,
  '../../../../docs/content/full-stack-developer-global-mern.draft.v1.json',
);

const APPLY = process.argv.includes('--apply');

const EXPECTED_DB_NAME = process.env.TALENTBRIDGE_EXPECTED_DB_NAME;
const ALLOW_PUBLICATION =
  process.env.TALENTBRIDGE_ALLOW_FULL_STACK_PUBLICATION === 'true';
const BACKUP_CONFIRMED =
  process.env.TALENTBRIDGE_PUBLICATION_BACKUP_CONFIRMED === 'true';

const OWNER_CLERK_USER_ID =
  process.env.TALENTBRIDGE_OWNER_CLERK_USER_ID?.trim();

const CONFIRMATION =
  process.env.TALENTBRIDGE_PUBLICATION_CONFIRMATION;

const APPROVAL_DATE =
  process.env.TALENTBRIDGE_APPROVAL_DATE || '2026-10-31';

const ROLE_ID = 'full-stack-developer';
const ROLE_PATH_VERSION = 1;
const GRAPH_VERSION = 1;
const INDUSTRY_ID = 'software-engineering';

const REQUIRED_EVIDENCE_TYPES = new Set([
  'self_report',
  'artifact_reference',
]);

const SUPPORTED_VALIDATOR_KEY = 'evidence_submission';
const SUPPORTED_VALIDATOR_VERSION = 1;

// --------------------------------------------------
// GENERAL HELPERS
// --------------------------------------------------

function fail(message) {
  throw new Error(message);
}

function assert(condition, message) {
  if (!condition) fail(message);
}

function parseApprovalDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    fail('TALENTBRIDGE_APPROVAL_DATE must use YYYY-MM-DD.');
  }

  const parsed = new Date(`${value}T12:00:00.000Z`);

  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
  ) {
    fail('TALENTBRIDGE_APPROVAL_DATE is not a valid calendar date.');
  }

  return parsed;
}

function validateApprovalInputs() {
  assert(
    EXPECTED_DB_NAME === 'test',
    'TALENTBRIDGE_EXPECTED_DB_NAME must be exactly test.',
  );

  assert(
    typeof OWNER_CLERK_USER_ID === 'string' &&
      /^user_[A-Za-z0-9_-]+$/.test(OWNER_CLERK_USER_ID) &&
      !/(replace|placeholder|example)/i.test(OWNER_CLERK_USER_ID),
    'Set TALENTBRIDGE_OWNER_CLERK_USER_ID to the actual project-owner Clerk user ID. Placeholder values are rejected.',
  );

  assert(
    OWNER_CLERK_USER_ID.length <= 255,
    'Owner Clerk user ID is too long.',
  );

  assert(
    CONFIRMATION === 'FULL_STACK_DEVELOPER_GLOBAL_V1',
    'Publication confirmation does not match the approved release.',
  );

  if (APPLY) {
    assert(
      ALLOW_PUBLICATION,
      'Apply requires TALENTBRIDGE_ALLOW_FULL_STACK_PUBLICATION=true.',
    );

    assert(
      BACKUP_CONFIRMED,
      'Apply requires TALENTBRIDGE_PUBLICATION_BACKUP_CONFIRMED=true after a fresh test database backup.',
    );
  }

  parseApprovalDate(APPROVAL_DATE);
}

function assertExactly(actual, expected, label) {
  const left = [...actual].sort();
  const right = [...expected].sort();

  if (JSON.stringify(left) !== JSON.stringify(right)) {
    fail(
      `${label} does not match the approved import payload. ` +
      `Expected ${right.length} exact IDs; found ${left.length}.`,
    );
  }
}

function assertSources(rows, label) {
  assert(
    Array.isArray(rows) && rows.length > 0,
    `${label} has no source references.`,
  );

  for (const [index, row] of rows.entries()) {
    assert(
      typeof row.title === 'string' && row.title.trim(),
      `${label} source ${index + 1} has no title.`,
    );

    assert(
      typeof row.publisher === 'string' && row.publisher.trim(),
      `${label} source ${index + 1} has no publisher.`,
    );

    assert(
      typeof row.url === 'string' &&
        /^https?:\/\//i.test(row.url),
      `${label} source ${index + 1} has an invalid URL.`,
    );

    assert(
      row.checkedAt &&
        !Number.isNaN(new Date(row.checkedAt).getTime()),
      `${label} source ${index + 1} has no valid checkedAt date.`,
    );
  }
}

function toPlain(document) {
  return document.toObject({
    depopulate: true,
    getters: false,
    virtuals: false,
  });
}

// --------------------------------------------------
// ROLE ROADMAP DEFINITION GOVERNANCE
// --------------------------------------------------

function validateDefinitionGovernanceCandidate(candidate) {
  if (
    candidate.geographyScope === 'global' &&
    candidate.geographyCode
  ) {
    fail(
      'A global roadmap definition cannot specify a geography code.',
    );
  }

  if (
    candidate.geographyScope === 'regional' &&
    !candidate.geographyCode
  ) {
    fail(
      'A regional roadmap definition requires an approved geography code.',
    );
  }

  const complete =
    candidate.status === 'published' &&
    candidate.reviewStatus === 'approved' &&
    candidate.validationStatus === 'passed' &&
    candidate.sourceReferences?.length > 0 &&
    Boolean(candidate.reviewerClerkUserId) &&
    Boolean(candidate.ownerApprovedByClerkUserId) &&
    Boolean(candidate.reviewedAt) &&
    Boolean(candidate.validatedAt) &&
    Boolean(candidate.approvedAt) &&
    Boolean(candidate.publishedAt);

  assert(
    complete,
    'Published roadmap definition requires validation, subject-matter review, owner approval, timestamps and source references.',
  );
}

// --------------------------------------------------
// DATABASE CONNECTION
// --------------------------------------------------

async function connectWithoutInitialization() {
  mongoose.set('strictQuery', true);
  mongoose.set('autoIndex', false);
  mongoose.set('autoCreate', false);

  await mongoose.connect(env.MONGODB_URI, {
    serverSelectionTimeoutMS: 10000,
    autoIndex: false,
    autoCreate: false,
  });
}

// --------------------------------------------------
// LOAD AND VERIFY IMPORTED CONTENT
// --------------------------------------------------

async function loadAndCheckRecords(payload, session) {

  const role = await Role.findOne({
    roleId: ROLE_ID,
  }).session(session).exec();

  assert(role, `Role ${ROLE_ID} was not found.`);

  assert(
    role.lifecycle === 'draft',
    `Role is ${role.lifecycle}, expected draft. Refusing unexpected state.`,
  );

  assert(
    role.publishedPathVersion === null,
    'Role already has a publishedPathVersion. Manual review is required.',
  );

  assert(
    role.industryIds.includes(INDUSTRY_ID),
    `Role is not associated with ${INDUSTRY_ID}.`,
  );

  assertSources(role.sourceReferences, 'Role');

  const industry = await Industry.findOne({
    industryId: INDUSTRY_ID,
  }).session(session).lean().exec();

  assert(
    industry?.lifecycle === 'published',
    `Required industry ${INDUSTRY_ID} is not published.`,
  );

  // Verify all 23 skills.

  const skillIds = payload.skills.map(item => item.skillId);

  assert(
    skillIds.length === 23,
    `Payload must contain 23 skills; found ${skillIds.length}.`,
  );

  const skills = await Skill.find({
    skillId: { $in: skillIds },
  }).session(session).exec();

  assertExactly(
    skills.map(item => item.skillId),
    skillIds,
    'Imported skill IDs',
  );

  for (const skill of skills) {
    assert(
      skill.lifecycle === 'draft',
      `Skill ${skill.skillId} is not draft.`,
    );

    assertSources(
      skill.sourceReferences,
      `Skill ${skill.skillId}`,
    );
  }

  // Verify role path version 1.

  const pathVersion = await RolePathVersion.findOne({
    roleId: ROLE_ID,
    version: ROLE_PATH_VERSION,
  }).session(session).exec();

  assert(
    pathVersion,
    `Role path ${ROLE_ID} v${ROLE_PATH_VERSION} was not found.`,
  );

  assert(
    pathVersion.status === 'draft' &&
      pathVersion.reviewStatus === 'pending',
    'Role path is not draft/pending. Refusing unexpected state.',
  );

  assertSources(pathVersion.sourceReferences, 'Role path v1');

  // Verify 23 skill requirements.

  const requirements = await RoleSkillRequirement.find({
    rolePathVersionId: pathVersion._id,
  }).session(session).exec();

  assert(
    requirements.length === 23,
    `Expected 23 role-skill requirements; found ${requirements.length}.`,
  );

  assertExactly(
    requirements.map(item => item.skillId),
    skillIds,
    'Requirement skill IDs',
  );

  for (const requirement of requirements) {
    assert(
      requirement.roleId === ROLE_ID,
      `Requirement ${requirement.skillId} references an unexpected role.`,
    );

    assertSources(
      requirement.sourceReferences,
      `Requirement ${requirement.skillId}`,
    );
  }

  // Verify global graph definition version 1.

  const definition = await RoleRoadmapDefinition.findOne({
    rolePathVersionId: pathVersion._id,
    graphVersion: GRAPH_VERSION,
    geographyScope: 'global',
    geographyCode: null,
  }).session(session).exec();

  assert(
    definition,
    'Global roadmap graph version 1 was not found.',
  );

  assert(
    definition.status === 'draft' &&
      definition.reviewStatus === 'pending' &&
      definition.validationStatus === 'pending',
    'Graph definition is not draft/pending/pending. Refusing unexpected state.',
  );

  assertSources(definition.sourceReferences, 'Graph definition v1');

  // Verify 27 nodes.

  const nodes = await RoleRoadmapNode.find({
    definitionId: definition._id,
  }).sort({ nodeId: 1 }).session(session).exec();

  assert(
    nodes.length === 27,
    `Expected 27 roadmap nodes; found ${nodes.length}.`,
  );

  assertExactly(
    nodes.map(item => item.nodeId),
    payload.roadmapNodes.map(item => item.nodeId),
    'Roadmap node IDs',
  );

  for (const node of nodes) {
    assert(
      node.contentReviewStatus === 'pending',
      `Node ${node.nodeId} is not pending review.`,
    );

    assert(
      node.graphVersion === GRAPH_VERSION &&
        String(node.rolePathVersionId) === String(pathVersion._id),
      `Node ${node.nodeId} has an unexpected graph/path reference.`,
    );

    assertSources(
      node.sourceReferences,
      `Node ${node.nodeId}`,
    );

    assert(
      node.availability === 'available',
      `Node ${node.nodeId} has availability=${node.availability}; this publication implementation expects the reviewed available-node policy.`,
    );

    const requiredEvidence = (node.requiredEvidence || [])
      .filter(item => item.required !== false);

    assert(
      requiredEvidence.length > 0,
      `Node ${node.nodeId} has no required evidence.`,
    );

    for (const evidence of requiredEvidence) {
      assert(
        REQUIRED_EVIDENCE_TYPES.has(evidence.evidenceType),
        `Node ${node.nodeId} uses unsupported evidence type ${evidence.evidenceType}.`,
      );
    }
  }

  // Verify 53 edges.

  const edges = await RoleRoadmapEdge.find({
    definitionId: definition._id,
  }).sort({ edgeId: 1 }).session(session).exec();

  assert(
    edges.length === 53,
    `Expected 53 roadmap edges; found ${edges.length}.`,
  );

  assertExactly(
    edges.map(item => item.edgeId),
    payload.roadmapEdges.map(item => item.edgeId),
    'Roadmap edge IDs',
  );

  for (const edge of edges) {
    assert(
      edge.contentReviewStatus === 'pending',
      `Edge ${edge.edgeId} is not pending review.`,
    );

    assert(
      edge.graphVersion === GRAPH_VERSION &&
        String(edge.rolePathVersionId) === String(pathVersion._id),
      `Edge ${edge.edgeId} has an unexpected graph/path reference.`,
    );

    assertSources(
      edge.sourceReferences,
      `Edge ${edge.edgeId}`,
    );

    if (edge.edgeType === 'required_prerequisite') {
      assert(
        edge.prerequisiteState === 'completed',
        `Required prerequisite ${edge.edgeId} must use completed.`,
      );
    } else {
      assert(
        !edge.prerequisiteState,
        `Non-prerequisite edge ${edge.edgeId} must not have prerequisiteState.`,
      );
    }
  }

  return {
    role,
    skills,
    pathVersion,
    requirements,
    definition,
    nodes,
    edges,
  };
}

// --------------------------------------------------
// PREPARE AND VALIDATE PUBLICATION CANDIDATE
// --------------------------------------------------

async function prepareAndValidate(
  records,
  approvalDate,
  publicationDate,
) {
  const {
    role,
    skills,
    pathVersion,
    definition,
    nodes,
    edges,
  } = records;

  const reviewerId = OWNER_CLERK_USER_ID;

  // Role path publication candidate.

  pathVersion.status = 'published';
  pathVersion.reviewStatus = 'approved';
  pathVersion.reviewedAt = approvalDate;
  pathVersion.publishedAt = publicationDate;

  // Publish all associated skills.

  for (const skill of skills) {
    skill.lifecycle = 'published';
  }

  // Publish the role and pin path version 1.

  role.lifecycle = 'published';
  role.publishedPathVersion = ROLE_PATH_VERSION;
  role.reviewedAt = approvalDate;

  // Configure the approved MVP node policy.
  //
  // minimumEvidenceCount equals the number of required evidence
  // definitions on each node. The imported draft currently has
  // two required evidence definitions per node.
  //
  // This must match the accepted validator review.

  const candidateNodes = [];

  for (const node of nodes) {
    const requiredEvidence = (node.requiredEvidence || [])
      .filter(item => item.required !== false);

    node.completionValidator = {
      status: 'configured',
      validatorKey: SUPPORTED_VALIDATOR_KEY,
      version: SUPPORTED_VALIDATOR_VERSION,
      config: {
        minimumEvidenceCount: requiredEvidence.length,
      },
    };

    node.verificationPolicy = {
      status: 'not_required',
      method: null,
      version: null,
      policyRef: null,
    };

    node.contentReviewStatus = 'approved';
    node.reviewerClerkUserId = reviewerId;
    node.reviewedAt = approvalDate;

    candidateNodes.push(toPlain(node));
  }

  const candidateEdges = [];

  for (const edge of edges) {
    edge.contentReviewStatus = 'approved';
    edge.reviewerClerkUserId = reviewerId;
    edge.reviewedAt = approvalDate;

    candidateEdges.push(toPlain(edge));
  }

  // Run the actual publication-readiness graph validator.

  const graphCheck = validateRoadmapGraph({
    nodes: candidateNodes,
    edges: candidateEdges,
    requirePublicationReadiness: true,
  });

  if (!graphCheck.valid) {
    fail(
      `Final graph publication validation failed:\n- ${graphCheck.errors.join('\n- ')}`,
    );
  }

  // Prepare graph definition candidate.

  definition.status = 'published';
  definition.reviewStatus = 'approved';
  definition.validationStatus = 'passed';

  definition.reviewerClerkUserId = reviewerId;
  definition.ownerApprovedByClerkUserId = reviewerId;

  definition.reviewedAt = approvalDate;
  definition.validatedAt = publicationDate;
  definition.approvedAt = approvalDate;
  definition.publishedAt = publicationDate;

  // Validate ordinary documents using their existing document validation.

  await pathVersion.validate();

  for (const skill of skills) {
    await skill.validate();
  }

  await role.validate();

  for (const node of nodes) {
    await node.validate();
  }

  for (const edge of edges) {
    await edge.validate();
  }

  // Mongoose 9 immutable-path correction:
  // Validate a plain candidate, retaining the original immutable values.
  // Do not reassign geographyScope or schemaVersion.

  const definitionCandidate = toPlain(definition);

  validateDefinitionGovernanceCandidate(definitionCandidate);

  await RoleRoadmapDefinition.validate(definitionCandidate);

  return {
    graphCheck,
    reviewerId,
  };
}

// --------------------------------------------------
// SAVE PUBLICATION IN TRANSACTION
// --------------------------------------------------

async function savePublication(records, session) {

  // Publish the role path first.

  await records.pathVersion.save({ session });

  // Publish all associated skills.

  for (const skill of records.skills) {
    await skill.save({ session });
  }

  // Publish the role referencing path version 1.

  await records.role.save({ session });

  // Save approved nodes while the persisted graph definition
  // is still draft, allowing existing immutability hooks to pass.

  for (const node of records.nodes) {
    await node.save({ session });
  }

  // Save approved edges.

  for (const edge of records.edges) {
    await edge.save({ session });
  }

  // Publish graph definition last.
  //
  // Static Model.validate(candidate) and explicit governance
  // checks have already completed successfully.
  //
  // Skip only repeated document validation that incorrectly
  // flags unchanged immutable fields in this Mongoose 9 scenario.
  // Normal pre-save middleware remains enabled.

  await records.definition.save({
    session,
    validateBeforeSave: false,
  });
}

// --------------------------------------------------
// MAIN
// --------------------------------------------------

async function main() {
  if (!fs.existsSync(payloadPath)) {
    fail('The original reviewed draft payload is not included in this source archive. Restore docs/content/full-stack-developer-global-mern.draft.v1.json before running the publication audit/apply script. No database connection or write has been made.');
  }


  validateApprovalInputs();

  const payload = JSON.parse(
    fs.readFileSync(payloadPath, 'utf8'),
  );

  assert(
    payload.role?.roleId === ROLE_ID,
    'Payload role ID does not match the approved role.',
  );

  assert(
    payload.rolePathVersion?.version === ROLE_PATH_VERSION,
    'Payload role-path version does not match version 1.',
  );

  assert(
    payload.roadmapDefinition?.graphVersion === GRAPH_VERSION,
    'Payload graph version does not match version 1.',
  );

  assert(
    payload.role?.lifecycle === 'draft' &&
      payload.rolePathVersion?.status === 'draft' &&
      payload.rolePathVersion?.reviewStatus === 'pending' &&
      payload.roadmapDefinition?.status === 'draft' &&
      payload.roadmapDefinition?.reviewStatus === 'pending' &&
      payload.roadmapDefinition?.validationStatus === 'pending',
    'Source payload is not the expected original draft package.',
  );

  const approvalDate = parseApprovalDate(APPROVAL_DATE);
  const publicationDate = new Date();

  await connectWithoutInitialization();

  const dbName = mongoose.connection.name;

  console.log(`Connected database: ${dbName || '(name unavailable)'}`);

  assert(
    dbName === EXPECTED_DB_NAME,
    `Connected database ${dbName} does not match expected database ${EXPECTED_DB_NAME}.`,
  );

  assert(
    !/(^|[-_])(prod|production)([-_]|$)/i.test(dbName),
    'Refusing publication against a production database.',
  );

  assert(
    process.env.NODE_ENV !== 'production',
    'Refusing publication when NODE_ENV=production.',
  );

  const session = await mongoose.startSession();

  try {
    session.startTransaction();

    const records = await loadAndCheckRecords(payload, session);

    const {
      graphCheck,
      reviewerId,
    } = await prepareAndValidate(
      records,
      approvalDate,
      publicationDate,
    );

    console.log('\n========== PUBLICATION PREFLIGHT ==========');

    console.log(
      `Role: ${records.role.roleId} -> published`,
    );

    console.log(
      `Skills: ${records.skills.length} -> published`,
    );

    console.log(
      `Role path: ${records.pathVersion.roleId} v${records.pathVersion.version} -> published/approved`,
    );

    console.log(
      `Graph: v${records.definition.graphVersion} -> published/approved/passed`,
    );

    console.log(
      `Nodes reviewed: ${records.nodes.length}`,
    );

    console.log(
      `Edges reviewed: ${records.edges.length}`,
    );

    console.log(
      `Graph validation: ${graphCheck.valid ? 'PASS' : 'FAIL'}`,
    );

    console.log(
      `MVP reviewer and owner approver Clerk ID: ${reviewerId}`,
    );

    console.log(
      `Approval date: ${APPROVAL_DATE}`,
    );

    console.log(
      `Publication date: ${publicationDate.toISOString()}`,
    );

    // DRY-RUN MODE

    if (!APPLY) {
      await session.abortTransaction();

      console.log(
        '\nPUBLICATION DRY RUN PASSED. No database changes committed.',
      );

      console.log(
        'Publication fields were validated in memory only.',
      );

      return;
    }

    // FINAL APPLY SAFEGUARDS

    assert(
      ALLOW_PUBLICATION,
      'Apply requires TALENTBRIDGE_ALLOW_FULL_STACK_PUBLICATION=true.',
    );

    assert(
      BACKUP_CONFIRMED,
      'Apply requires confirmation of a fresh test database backup.',
    );

    assert(
      CONFIRMATION === 'FULL_STACK_DEVELOPER_GLOBAL_V1',
      'Publication confirmation mismatch.',
    );

    // ATOMIC PUBLICATION

    await savePublication(records, session);

    await session.commitTransaction();

    console.log('\nPUBLICATION TRANSACTION COMMITTED.');

    console.log(
      'Marketplace role and approved role path are now eligible under existing published-only filters.',
    );

    console.log(
      'Roadmap graph definition, nodes and edges are published/review-approved.',
    );

    console.log(
      'No CareerGoal, candidate roadmap, progress, or evidence records were created.',
    );

  } catch (error) {

    if (session.inTransaction()) {
      await session.abortTransaction();
    }

    throw error;

  } finally {

    await session.endSession();

  }
}

// --------------------------------------------------
// EXECUTION AND CLEANUP
// --------------------------------------------------

try {

  await main();

} catch (error) {

  console.error(
    `\nFULL STACK V1 PUBLICATION FAILED: ${error.message}`,
  );

  process.exitCode = 1;

} finally {

  if (mongoose.connection.readyState === 1) {
    try {
      await mongoose.disconnect();
    } catch (error) {
      console.error(
        `Database disconnect warning: ${error.message}`,
      );

      process.exitCode = 1;
    }
  }

}
