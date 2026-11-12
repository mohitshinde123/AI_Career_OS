import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';

import { env } from '../config/env.js';
import { Industry } from '../models/Industry.js';
import { Role } from '../models/Role.js';
import { Skill } from '../models/Skill.js';
import { RolePathVersion } from '../models/RolePathVersion.js';
import { RoleSkillRequirement } from '../models/RoleSkillRequirement.js';
import { RoleRoadmapDefinition } from '../models/RoleRoadmapDefinition.js';
import { RoleRoadmapNode } from '../models/RoleRoadmapNode.js';
import { RoleRoadmapEdge } from '../models/RoleRoadmapEdge.js';
import { validateRoadmapGraph } from '../modules/roadmaps/roadmap-graph-validator.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const payloadPath = path.resolve(__dirname, '../../../../docs/content/full-stack-developer-global-mern.draft.v1.json');
const APPLY = process.argv.includes('--apply');
const EXPECTED_DB_NAME = process.env.TALENTBRIDGE_EXPECTED_DB_NAME;
const ALLOW_DRAFT_IMPORT = process.env.TALENTBRIDGE_ALLOW_DRAFT_CONTENT_IMPORT === 'true';
const PRODUCTION_DB_PATTERN = /(^|[-_])(prod|production)([-_]|$)/i;

function fail(message) {
  throw new Error(message);
}

function toDate(value) {
  const result = value ? new Date(value) : null;
  if (value && Number.isNaN(result.getTime())) fail(`Invalid date value: ${value}`);
  return result;
}

function normalise(value) {
  if (value instanceof Date) return value.toISOString();
  if (value?._bsontype === 'ObjectId' || value instanceof mongoose.Types.ObjectId) return String(value);
  if (Array.isArray(value)) return value.map(normalise);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .filter((key) => key !== '_id' && key !== '__v')
        .sort()
        .map((key) => [key, normalise(value[key])]),
    );
  }
  return value;
}

function assertSameExisting(existing, expected, label) {
  const current = existing.toObject({ depopulate: true, getters: false, virtuals: false });
  const mismatches = [];
  for (const [key, expectedValue] of Object.entries(expected)) {
    if (JSON.stringify(normalise(current[key])) !== JSON.stringify(normalise(expectedValue))) {
      mismatches.push(key);
    }
  }
  if (mismatches.length) {
    fail(`${label} already exists but differs in: ${mismatches.join(', ')}. No existing record was changed. Review the conflict and prepare an explicitly versioned change.`);
  }
}

function assertUnique(rows, property, label) {
  const seen = new Set();
  for (const row of rows) {
    const value = row?.[property];
    if (typeof value !== 'string' || !value.trim()) fail(`${label} requires a non-empty ${property}.`);
    const key = value.trim().toLowerCase();
    if (seen.has(key)) fail(`Duplicate ${property} in draft package: ${value}.`);
    seen.add(key);
  }
}

function resolveSource(payload, sourceIds, shape) {
  if (!Array.isArray(sourceIds) || sourceIds.length === 0) {
    fail(`Every imported content record must have at least one sourceId (shape: ${shape}).`);
  }
  return sourceIds.map((id) => {
    const source = payload.sources[id];
    if (!source) fail(`Unknown sourceId: ${id}`);
    const checkedAt = toDate(source.checkedAt);
    let parsedUrl;
    try {
      parsedUrl = new URL(source.url);
    } catch {
      fail(`Source ${id} has an invalid URL.`);
    }
    if (parsedUrl.protocol !== 'https:') fail(`Source ${id} must use HTTPS.`);
    const base = {
      title: source.title,
      publisher: source.publisher,
      url: source.url,
      checkedAt,
    };
    if (shape === 'role') return { ...base, usageNotes: source.usageNotes || '' };
    if (shape === 'graph') return { ...base, usageBasis: source.usageBasis || '', usageNotes: source.usageNotes || '' };
    return base;
  });
}

function validatePayload(payload) {
  if (!payload || typeof payload !== 'object') fail('Import payload must be a JSON object.');
  if (!payload.sources || typeof payload.sources !== 'object' || Array.isArray(payload.sources)) fail('Payload sources must be an object.');
  for (const key of ['skills', 'skillRequirements', 'roadmapNodes', 'roadmapEdges']) {
    if (!Array.isArray(payload[key])) fail(`Payload ${key} must be an array.`);
  }
  if (payload.skills.length === 0 || payload.skillRequirements.length === 0 || payload.roadmapNodes.length === 0) {
    fail('Skills, skill requirements and roadmap nodes must not be empty.');
  }

  if (payload.packageMetadata?.contentStatus !== 'draft_only') fail('Package contentStatus must be draft_only.');
  if (payload.packageMetadata?.publicationAuthorized !== false) fail('This importer accepts draft packages only.');
  if (payload.role?.lifecycle !== 'draft') fail('Role lifecycle must be draft.');
  if (payload.role?.publishedPathVersion !== null) fail('Draft role publishedPathVersion must be null.');
  if (!Array.isArray(payload.role?.industryIds) || !payload.role.industryIds.includes('software-engineering')) {
    fail('The proposed role must reference the existing software-engineering industry.');
  }
  if (payload.rolePathVersion?.roleId !== payload.role?.roleId) fail('RolePathVersion roleId must match the Role roleId.');
  if (payload.rolePathVersion?.status !== 'draft' || payload.rolePathVersion?.reviewStatus !== 'pending') {
    fail('RolePathVersion must be draft/pending.');
  }
  if (payload.roadmapDefinition?.status !== 'draft'
      || payload.roadmapDefinition?.reviewStatus !== 'pending'
      || payload.roadmapDefinition?.validationStatus !== 'pending') {
    fail('Roadmap definition must be draft/pending/pending.');
  }
  if (payload.skills.some((item) => item.lifecycle !== 'draft')) fail('Every skill must have lifecycle=draft.');
  if (payload.roadmapNodes.some((item) => item.contentReviewStatus !== 'pending')) fail('Every node must be pending review.');
  if (payload.roadmapEdges.some((item) => item.contentReviewStatus !== 'pending')) fail('Every edge must be pending review.');
  if (payload.roadmapEdges.some((item) => item.edgeType === 'required_prerequisite' && item.prerequisiteState !== 'completed')) {
    fail('Draft package may not use Verified prerequisite edges.');
  }
  for (const item of payload.roadmapNodes) {
    if (item.completionValidator?.status !== 'pending_review') fail(`Node ${item.nodeId} must keep completion validator pending_review.`);
    if (item.verificationPolicy?.status !== 'pending_review') fail(`Node ${item.nodeId} must keep verification policy pending_review.`);
  }

  assertUnique(payload.skills, 'skillId', 'Skills');
  assertUnique(payload.skills, 'normalizedName', 'Skills normalized names');
  assertUnique(payload.skillRequirements, 'skillId', 'Skill requirements');
  assertUnique(payload.roadmapNodes, 'nodeId', 'Roadmap nodes');
  assertUnique(payload.roadmapEdges, 'edgeId', 'Roadmap edges');

  const skillIds = new Set(payload.skills.map((row) => row.skillId));
  const requirementSkillIds = new Set(payload.skillRequirements.map((row) => row.skillId));
  for (const row of payload.skillRequirements) {
    if (!skillIds.has(row.skillId)) fail(`Skill requirement references unknown skill ${row.skillId}.`);
  }
  for (const row of payload.roadmapNodes) {
    if (row.skillId && (!skillIds.has(row.skillId) || !requirementSkillIds.has(row.skillId))) {
      fail(`Node ${row.nodeId} references skill ${row.skillId} without a matching skill and requirement.`);
    }
  }

  const nodeIds = new Set(payload.roadmapNodes.map((row) => row.nodeId));
  for (const edge of payload.roadmapEdges) {
    if (!nodeIds.has(edge.sourceNodeId) || !nodeIds.has(edge.targetNodeId)) {
      fail(`Edge ${edge.edgeId} references a node outside this graph.`);
    }
  }
  const edgeTriples = new Set();
  for (const edge of payload.roadmapEdges) {
    const triple = `${edge.sourceNodeId}\u0000${edge.targetNodeId}\u0000${edge.edgeType}`;
    if (edgeTriples.has(triple)) fail(`Duplicate source/target/type edge combination: ${edge.edgeId}.`);
    edgeTriples.add(triple);
  }

  // Resolve and validate every source reference before connecting to MongoDB.
  resolveSource(payload, payload.role.sourceIds, 'role');
  resolveSource(payload, payload.rolePathVersion.sourceIds, 'path');
  resolveSource(payload, payload.roadmapDefinition.sourceIds, 'graph');
  for (const row of payload.skills) resolveSource(payload, row.sourceIds, 'skill');
  for (const row of payload.skillRequirements) resolveSource(payload, row.sourceIds, 'path');
  for (const row of payload.roadmapNodes) resolveSource(payload, row.sourceIds, 'graph');
  for (const row of payload.roadmapEdges) resolveSource(payload, row.sourceIds, 'graph');

  const graphCheck = validateRoadmapGraph({
    nodes: payload.roadmapNodes,
    edges: payload.roadmapEdges,
    requirePublicationReadiness: false,
  });
  if (!graphCheck.valid) fail(`Draft graph structural validation failed:\n- ${graphCheck.errors.join('\n- ')}`);
}

async function findOne(Model, filter, session) {
  const query = Model.findOne(filter);
  if (session) query.session(session);
  return query;
}

async function ensureInsertOnly(Model, filter, docData, label, counters, { session = null, apply = false } = {}) {
  const existing = await findOne(Model, filter, session);
  if (existing) {
    assertSameExisting(existing, docData, label);
    counters.skipped += 1;
    return existing;
  }

  const document = new Model(docData);
  await document.validate();
  if (!apply) {
    counters.preview += 1;
    return document;
  }

  await document.save({ session });
  counters.inserted += 1;
  return document;
}

async function checkNaturalKeyConflicts(payload, session) {
  const roleBySlug = await findOne(Role, { slug: payload.role.slug }, session);
  if (roleBySlug && roleBySlug.roleId !== payload.role.roleId) {
    fail(`Role slug ${payload.role.slug} is already assigned to roleId ${roleBySlug.roleId}.`);
  }

  for (const skill of payload.skills) {
    const skillByName = await findOne(Skill, { normalizedName: skill.normalizedName }, session);
    if (skillByName && skillByName.skillId !== skill.skillId) {
      fail(`Skill normalizedName ${skill.normalizedName} is already assigned to skillId ${skillByName.skillId}.`);
    }
  }
}

async function importContent(payload, { session = null, apply = false } = {}) {
  const counters = { inserted: 0, skipped: 0, preview: 0 };
  const industry = await findOne(Industry, { industryId: 'software-engineering', lifecycle: 'published' }, session);
  if (!industry) fail('Published software-engineering industry was not found. The importer will not create or publish an industry.');

  await checkNaturalKeyConflicts(payload, session);

  const skillMap = new Map();
  const requirementMap = new Map();
  const skillDocs = [];

  for (const row of payload.skills) {
    const docData = {
      skillId: row.skillId,
      normalizedName: row.normalizedName,
      name: row.name,
      aliases: row.aliases || [],
      category: row.category || 'general',
      lifecycle: 'draft',
      contentVersion: row.contentVersion || 1,
      sourceReferences: resolveSource(payload, row.sourceIds, 'skill'),
    };
    const doc = await ensureInsertOnly(Skill, { skillId: row.skillId }, docData, `Skill ${row.skillId}`, counters, { session, apply });
    if (doc.lifecycle !== 'draft') fail(`Existing skill ${row.skillId} is not a draft. Import stopped.`);
    skillMap.set(row.skillId, doc);
    skillDocs.push(doc);
  }

  const roleData = {
    roleId: payload.role.roleId,
    slug: payload.role.slug,
    title: payload.role.title,
    aliases: payload.role.aliases || [],
    industryIds: payload.role.industryIds,
    summary: payload.role.summary,
    lifecycle: 'draft',
    contentVersion: payload.role.contentVersion || 1,
    publishedPathVersion: null,
    sourceReferences: resolveSource(payload, payload.role.sourceIds, 'role'),
    reviewedAt: null,
  };
  const role = await ensureInsertOnly(Role, { roleId: roleData.roleId }, roleData, `Role ${roleData.roleId}`, counters, { session, apply });
  if (role.lifecycle !== 'draft') fail('Existing role is not a draft. Import stopped.');

  const pathData = {
    roleId: payload.rolePathVersion.roleId,
    version: payload.rolePathVersion.version,
    status: 'draft',
    entryProfile: payload.rolePathVersion.entryProfile,
    targetOutcomes: payload.rolePathVersion.targetOutcomes,
    sourceReferences: resolveSource(payload, payload.rolePathVersion.sourceIds, 'path'),
    reviewStatus: 'pending',
    reviewedAt: null,
    publishedAt: null,
  };
  const pathVersion = await ensureInsertOnly(
    RolePathVersion,
    { roleId: pathData.roleId, version: pathData.version },
    pathData,
    'RolePathVersion full-stack-developer v1',
    counters,
    { session, apply },
  );
  if (pathVersion.status !== 'draft' || pathVersion.reviewStatus !== 'pending') fail('Existing role path is not a pending draft. Import stopped.');

  for (const row of payload.skillRequirements) {
    if (!skillMap.has(row.skillId)) fail(`Requirement references unknown skill ${row.skillId}.`);
    const docData = {
      roleId: pathData.roleId,
      rolePathVersionId: pathVersion._id,
      skillId: row.skillId,
      requirementType: row.requirementType,
      priority: row.priority,
      evidenceExpectation: row.evidenceExpectation,
      sourceReferences: resolveSource(payload, row.sourceIds, 'path'),
    };
    const doc = await ensureInsertOnly(
      RoleSkillRequirement,
      { rolePathVersionId: pathVersion._id, skillId: row.skillId },
      docData,
      `Requirement ${row.skillId}`,
      counters,
      { session, apply },
    );
    requirementMap.set(row.skillId, doc);
  }

  const definitionData = {
    roleId: pathData.roleId,
    rolePathVersionId: pathVersion._id,
    graphVersion: payload.roadmapDefinition.graphVersion,
    geographyScope: 'global',
    geographyCode: null,
    schemaVersion: payload.roadmapDefinition.schemaVersion,
    status: 'draft',
    reviewStatus: 'pending',
    validationStatus: 'pending',
    sourceReferences: resolveSource(payload, payload.roadmapDefinition.sourceIds, 'graph'),
    changeSummary: payload.roadmapDefinition.changeSummary,
    createdByClerkUserId: null,
    reviewerClerkUserId: null,
    ownerApprovedByClerkUserId: null,
    reviewedAt: null,
    validatedAt: null,
    approvedAt: null,
    publishedAt: null,
    supersedesDefinitionId: null,
  };
  const definition = await ensureInsertOnly(
    RoleRoadmapDefinition,
    {
      rolePathVersionId: pathVersion._id,
      geographyScope: 'global',
      geographyCode: null,
      graphVersion: definitionData.graphVersion,
    },
    definitionData,
    'Global graph definition v1',
    counters,
    { session, apply },
  );
  if (definition.status !== 'draft') fail('Existing graph definition is not a draft. Import stopped.');

  const nodeDocs = [];
  for (const row of payload.roadmapNodes) {
    const requirement = row.skillId ? requirementMap.get(row.skillId) : null;
    if (row.skillId && !requirement) fail(`Node ${row.nodeId} references skill ${row.skillId} without a skill requirement.`);
    const docData = {
      definitionId: definition._id,
      rolePathVersionId: pathVersion._id,
      graphVersion: definitionData.graphVersion,
      nodeId: row.nodeId,
      nodeType: row.nodeType,
      title: row.title,
      description: row.description,
      availability: row.availability,
      specialization: row.specialization || '',
      skillId: row.skillId || null,
      roleSkillRequirementId: requirement?._id || null,
      effortEstimate: row.effortEstimate,
      requiredEvidence: row.requiredEvidence,
      completionValidator: row.completionValidator,
      verificationPolicy: row.verificationPolicy,
      sourceReferences: resolveSource(payload, row.sourceIds, 'graph'),
      contentReviewStatus: 'pending',
      reviewerClerkUserId: null,
      reviewedAt: null,
    };
    const doc = await ensureInsertOnly(
      RoleRoadmapNode,
      { definitionId: definition._id, nodeId: row.nodeId },
      docData,
      `Node ${row.nodeId}`,
      counters,
      { session, apply },
    );
    nodeDocs.push(doc);
  }

  const edgeDocs = [];
  for (const row of payload.roadmapEdges) {
    const docData = {
      definitionId: definition._id,
      rolePathVersionId: pathVersion._id,
      graphVersion: definitionData.graphVersion,
      edgeId: row.edgeId,
      sourceNodeId: row.sourceNodeId,
      targetNodeId: row.targetNodeId,
      edgeType: row.edgeType,
      ...(row.edgeType === 'required_prerequisite' ? { prerequisiteState: row.prerequisiteState } : {}),
      rationale: row.rationale || '',
      sourceReferences: resolveSource(payload, row.sourceIds, 'graph'),
      contentReviewStatus: 'pending',
      reviewerClerkUserId: null,
      reviewedAt: null,
    };

    const sameTriple = await findOne(RoleRoadmapEdge, {
      definitionId: definition._id,
      sourceNodeId: row.sourceNodeId,
      targetNodeId: row.targetNodeId,
      edgeType: row.edgeType,
    }, session);
    if (sameTriple && sameTriple.edgeId !== row.edgeId) {
      fail(`Edge combination ${row.sourceNodeId} -> ${row.targetNodeId} (${row.edgeType}) already exists with edgeId ${sameTriple.edgeId}.`);
    }

    const doc = await ensureInsertOnly(
      RoleRoadmapEdge,
      { definitionId: definition._id, edgeId: row.edgeId },
      docData,
      `Edge ${row.edgeId}`,
      counters,
      { session, apply },
    );
    edgeDocs.push(doc);
  }

  if (apply) {
    const nodesQuery = RoleRoadmapNode.find({ definitionId: definition._id });
    const edgesQuery = RoleRoadmapEdge.find({ definitionId: definition._id });
    if (session) {
      nodesQuery.session(session);
      edgesQuery.session(session);
    }
    const persistedNodes = await nodesQuery.lean();
    const persistedEdges = await edgesQuery.lean();
    const persistedCheck = validateRoadmapGraph({
      nodes: persistedNodes,
      edges: persistedEdges,
      requirePublicationReadiness: false,
    });
    if (!persistedCheck.valid) fail(`Persisted draft graph failed structural validation:\n- ${persistedCheck.errors.join('\n- ')}`);
  }

  return { role, pathVersion, definition, skillDocs, requirementMap, nodeDocs, edgeDocs, counters };
}

const IMPORT_MODELS = [
  Industry,
  Role,
  Skill,
  RolePathVersion,
  RoleSkillRequirement,
  RoleRoadmapDefinition,
  RoleRoadmapNode,
  RoleRoadmapEdge,
];

async function connectWithoutModelInitialization() {
  mongoose.set('strictQuery', true);
  // Disable automatic DDL on connection. The apply path initializes only the
  // importer models explicitly, after checking the exact non-production database.
  mongoose.set('autoIndex', false);
  mongoose.set('autoCreate', false);
  await mongoose.connect(env.MONGODB_URI, {
    serverSelectionTimeoutMS: 10000,
    autoIndex: false,
    autoCreate: false,
  });
}

async function initializeImportCollectionsAndIndexes() {
  for (const Model of IMPORT_MODELS) {
    try {
      await Model.createCollection();
    } catch (error) {
      // MongoDB reports NamespaceExists (code 48) for an already-created collection.
      if (error?.code !== 48 && error?.codeName !== 'NamespaceExists') throw error;
    }
  }
  for (const Model of IMPORT_MODELS) {
    await Model.createIndexes();
  }
}

async function main() {
  if (!fs.existsSync(payloadPath)) {
    fail('The original reviewed draft payload is not included in this source archive. Restore docs/content/full-stack-developer-global-mern.draft.v1.json before running the draft importer. No database connection or write has been made.');
  }

  const payload = JSON.parse(fs.readFileSync(payloadPath, 'utf8'));
  validatePayload(payload);

  // Connect without initializing collections/indexes. This keeps dry-run to database reads only.
  await connectWithoutModelInitialization();
  const dbName = mongoose.connection.name;
  console.log(`Connected database: ${dbName || '(name unavailable)'}`);
  if (!dbName) fail('Unable to confirm the connected database name.');
  if (PRODUCTION_DB_PATTERN.test(dbName) || process.env.NODE_ENV === 'production') {
    fail('Refusing to run draft curriculum import against a production environment/database.');
  }
  if (EXPECTED_DB_NAME && EXPECTED_DB_NAME !== dbName) {
    fail(`Expected database ${EXPECTED_DB_NAME}, but connected to ${dbName}.`);
  }
  if (!EXPECTED_DB_NAME) {
    fail('Set TALENTBRIDGE_EXPECTED_DB_NAME to the exact development/test database name before running the importer.');
  }

  if (!APPLY) {
    const result = await importContent(payload, { apply: false });
    console.log('\nDRY RUN COMPLETE (database reads and Mongoose document validation only; no content records, collections or indexes created by this script).');
    console.log(`Role: ${result.role.roleId} (${result.role.lifecycle})`);
    console.log(`Role path: ${result.pathVersion.roleId} v${result.pathVersion.version} (${result.pathVersion.status}/${result.pathVersion.reviewStatus})`);
    console.log(`Graph: v${result.definition.graphVersion} (${result.definition.status}/${result.definition.reviewStatus}/${result.definition.validationStatus})`);
    console.log(`Skills: ${result.skillDocs.length}; requirements: ${result.requirementMap.size}; nodes: ${result.nodeDocs.length}; edges: ${result.edgeDocs.length}`);
    console.log(`New records previewed: ${result.counters.preview}; unchanged existing records skipped: ${result.counters.skipped}`);
    console.log('Publication: NOT performed. CareerGoal: NOT created. No content records inserted.');
    return;
  }

  if (!ALLOW_DRAFT_IMPORT) fail('Apply requires TALENTBRIDGE_ALLOW_DRAFT_CONTENT_IMPORT=true.');

  // Create only the collections and indexes used by this importer, and only after
  // the exact database and non-production safeguards have passed. This DDL is outside
  // the content transaction; content writes themselves are all-or-nothing.
  await initializeImportCollectionsAndIndexes();

  const session = await mongoose.startSession();
  let result;
  try {
    session.startTransaction();
    result = await importContent(payload, { session, apply: true });
    await session.commitTransaction();
  } catch (error) {
    if (session.inTransaction()) await session.abortTransaction();
    throw error;
  } finally {
    await session.endSession();
  }

  console.log('\nDRAFT IMPORT COMPLETE (transaction committed).');
  console.log(`Role: ${result.role.roleId} (${result.role.lifecycle})`);
  console.log(`Role path: ${result.pathVersion.roleId} v${result.pathVersion.version} (${result.pathVersion.status}/${result.pathVersion.reviewStatus})`);
  console.log(`Graph: v${result.definition.graphVersion} (${result.definition.status}/${result.definition.reviewStatus}/${result.definition.validationStatus})`);
  console.log(`Skills: ${result.skillDocs.length}; requirements: ${result.requirementMap.size}; nodes: ${result.nodeDocs.length}; edges: ${result.edgeDocs.length}`);
  console.log(`New inserts: ${result.counters.inserted}; unchanged existing records skipped: ${result.counters.skipped}`);
  console.log('Publication: NOT performed. CareerGoal: NOT created. All inserted content remains draft/pending review.');
}

try {
  await main();
} catch (error) {
  console.error(`\nDRAFT IMPORT FAILED: ${error.message}`);
  process.exitCode = 1;
} finally {
  if (mongoose.connection.readyState === 1) {
    try {
      await mongoose.disconnect();
    } catch (error) {
      console.error(`Database disconnect warning: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
