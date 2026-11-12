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
import { CareerGoal } from '../models/CareerGoal.js';
import { validateRoadmapGraph } from '../modules/roadmaps/roadmap-graph-validator.js';

const expectedDb = process.env.TALENTBRIDGE_EXPECTED_DB_NAME;
const expectedOwnerId =
  process.env.TALENTBRIDGE_OWNER_CLERK_USER_ID?.trim();

const roleId = 'full-stack-developer';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));

const payloadPath = path.resolve(
  scriptDir,
  '../../../../docs/content/full-stack-developer-global-mern.draft.v1.json'
);

const payload = JSON.parse(
  fs.readFileSync(payloadPath, 'utf8')
);

const skillIds = payload.skills.map(item => item.skillId);

const checks = [];

function record(name, actual, expected) {
  const pass = actual === expected;
  checks.push({ name, actual, expected, pass });
}

function bool(name, value) {
  record(name, value, true);
}

async function main() {
  if (expectedDb !== 'test') {
    throw new Error('Set TALENTBRIDGE_EXPECTED_DB_NAME=test.');
  }

  mongoose.set('autoIndex', false);
  mongoose.set('autoCreate', false);

  await mongoose.connect(env.MONGODB_URI, {
    serverSelectionTimeoutMS: 10000,
    autoIndex: false,
    autoCreate: false
  });

  const dbName = mongoose.connection.name;

  if (
    dbName !== expectedDb ||
    /(^|[-_])(prod|production)([-_]|$)/i.test(dbName) ||
    process.env.NODE_ENV === 'production'
  ) {
    throw new Error(`Unexpected database/environment: ${dbName}.`);
  }

  const role = await Role.findOne({ roleId }).lean();

  bool('Role exists', Boolean(role));
  record('Role lifecycle', role?.lifecycle, 'published');
  record('Role publishedPathVersion', role?.publishedPathVersion, 1);
  bool('Role reviewedAt exists', Boolean(role?.reviewedAt));
  bool('Role source references exist', Boolean(role?.sourceReferences?.length));

  const skills = await Skill.find({
    skillId: { $in: skillIds }
  }).lean();

  record('Associated skills', skills.length, 23);

  record(
    'Published skills',
    skills.filter(item => item.lifecycle === 'published').length,
    23
  );

  bool(
    'Every skill has source references',
    skills.every(item => item.sourceReferences?.length > 0)
  );

  const path = await RolePathVersion.findOne({
    roleId,
    version: 1
  }).lean();

  bool('Role path v1 exists', Boolean(path));
  record('Role path status', path?.status, 'published');
  record('Role path reviewStatus', path?.reviewStatus, 'approved');

  bool('Role path reviewedAt exists', Boolean(path?.reviewedAt));
  bool('Role path publishedAt exists', Boolean(path?.publishedAt));
  bool('Role path source references exist', Boolean(path?.sourceReferences?.length));

  const requirements = path
    ? await RoleSkillRequirement.find({
        rolePathVersionId: path._id
      }).lean()
    : [];

  record('Skill requirements', requirements.length, 23);

  bool(
    'Every requirement has sources',
    requirements.every(item => item.sourceReferences?.length > 0)
  );

  const definition = path
    ? await RoleRoadmapDefinition.findOne({
        rolePathVersionId: path._id,
        graphVersion: 1,
        geographyScope: 'global',
        geographyCode: null
      }).lean()
    : null;

  bool('Global graph definition v1 exists', Boolean(definition));

  record('Graph status', definition?.status, 'published');
  record('Graph reviewStatus', definition?.reviewStatus, 'approved');
  record('Graph validationStatus', definition?.validationStatus, 'passed');

  bool(
    'Graph reviewer and owner approver match',
    Boolean(definition?.reviewerClerkUserId) &&
    definition?.reviewerClerkUserId === definition?.ownerApprovedByClerkUserId
  );

  if (expectedOwnerId) {
    record(
      'Graph reviewer is configured owner',
      definition?.reviewerClerkUserId,
      expectedOwnerId
    );
  }

  bool(
    'Graph review/validation/approval/publication timestamps exist',
    Boolean(
      definition?.reviewedAt &&
      definition?.validatedAt &&
      definition?.approvedAt &&
      definition?.publishedAt
    )
  );

  const nodes = definition
    ? await RoleRoadmapNode.find({
        definitionId: definition._id
      }).lean()
    : [];

  record('Roadmap nodes', nodes.length, 27);

  record(
    'Approved nodes',
    nodes.filter(
      node =>
        node.contentReviewStatus === 'approved' &&
        node.reviewerClerkUserId &&
        node.reviewedAt
    ).length,
    27
  );

  bool(
    'All nodes use configured supported validator',
    nodes.every(node =>
      node.availability !== 'available' ||
      (
        node.completionValidator?.status === 'configured' &&
        node.completionValidator?.validatorKey === 'evidence_submission' &&
        Number.isInteger(
          node.completionValidator?.config?.minimumEvidenceCount
        ) &&
        node.completionValidator.config.minimumEvidenceCount >= 1
      )
    )
  );

  bool(
    'Available nodes use not_required verification policy',
    nodes.every(node =>
      node.availability !== 'available' ||
      node.verificationPolicy?.status === 'not_required'
    )
  );

  bool(
    'Available-node evidence types are supported',
    nodes.every(node =>
      node.availability !== 'available' ||
      (node.requiredEvidence || [])
        .filter(item => item.required !== false)
        .every(item =>
          ['self_report', 'artifact_reference'].includes(item.evidenceType)
        )
    )
  );

  const edges = definition
    ? await RoleRoadmapEdge.find({
        definitionId: definition._id
      }).lean()
    : [];

  record('Roadmap edges', edges.length, 53);

  record(
    'Approved edges',
    edges.filter(
      edge =>
        edge.contentReviewStatus === 'approved' &&
        edge.reviewerClerkUserId &&
        edge.reviewedAt
    ).length,
    53
  );

  bool(
    'No Verified prerequisite edges',
    edges.every(
      edge =>
        edge.edgeType !== 'required_prerequisite' ||
        edge.prerequisiteState === 'completed'
    )
  );

  bool(
    'Every edge has source references',
    edges.every(edge => edge.sourceReferences?.length > 0)
  );

  const graphCheck = validateRoadmapGraph({
    nodes,
    edges,
    requirePublicationReadiness: true
  });

  bool('Final graph publication validator passes', graphCheck.valid);

  if (!graphCheck.valid) {
    for (const message of graphCheck.errors) {
      console.log(`GRAPH VALIDATION ERROR | ${message}`);
    }
  }

  const careerGoals = await CareerGoal.countDocuments({});

  record('CareerGoal records', careerGoals, 0);

  console.log('\n========== FULL STACK V1 PUBLICATION AUDIT ==========');
  console.log(`Database: ${dbName}\n`);

  for (const item of checks) {
    console.log(
      `${item.pass ? 'PASS' : 'FAIL'} | ${item.name}: ` +
      `${item.actual} (expected ${item.expected})`
    );
  }

  const failed = checks.filter(item => !item.pass).length;

  console.log(
    `\nPassed: ${checks.length - failed}; ` +
    `Failed: ${failed}; Overall: ${failed ? 'FAIL' : 'PASS'}`
  );

  if (failed) process.exitCode = 1;
}

try {
  await main();

} catch (error) {
  console.error(`\nPUBLICATION AUDIT FAILED: ${error.message}`);
  process.exitCode = 1;

} finally {
  if (mongoose.connection.readyState === 1) {
    await mongoose.disconnect();
  }
}