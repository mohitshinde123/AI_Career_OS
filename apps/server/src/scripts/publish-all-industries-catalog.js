/**
 * TalentBridge Multi-Industry Catalog Publisher (Pure Modern JS)
 *
 * Idempotently publishes:
 *  - All 8 Blueprint v2 Industries
 *  - 24 reviewed, non-expired IndustryTrendSnapshots (growth, compensation, skills × 8 industries)
 *  - 10 additional complete 6-stage Role Tracks (bringing total published tracks to 11 across all 8 industries)
 *
 * Safety invariants:
 *  - Preserves existing `full-stack-developer` untouched.
 *  - Never overwrites owner-edited published definitions/roles.
 *  - Validates every track with `validateRoadmapGraph(..., { requirePublicationReadiness: true })`
 *    and `validateRoadmapStageMapping(...)` prior to persistence.
 *  - Respects RoleRoadmapNode / RoleRoadmapEdge pre-save immutability hooks by creating
 *    RoleRoadmapDefinition in `draft`, inserting nodes & edges, then publishing atomically.
 */

import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { Industry } from '../models/Industry.js';
import { IndustryTrendSnapshot } from '../models/IndustryTrendSnapshot.js';
import { Role } from '../models/Role.js';
import { RolePathVersion } from '../models/RolePathVersion.js';
import { RoleRoadmapDefinition } from '../models/RoleRoadmapDefinition.js';
import { RoleRoadmapEdge } from '../models/RoleRoadmapEdge.js';
import { RoleRoadmapNode } from '../models/RoleRoadmapNode.js';
import { RoleSkillRequirement } from '../models/RoleSkillRequirement.js';
import { Skill } from '../models/Skill.js';
import { validateRoadmapGraph } from '../modules/roadmaps/roadmap-graph-validator.js';
import { validateRoadmapStageMapping } from '../modules/roadmaps/roadmap-stage-gating.js';
import { CATALOG_EXPANSION_TRACKS } from './catalog-expansion-tracks.data.js';
import {
  CATALOG_INDUSTRIES,
  CATALOG_INDUSTRY_TRENDS,
  CATALOG_REVIEW_DATE,
  CATALOG_TREND_EXPIRES_AT,
} from './catalog-expansion-trends.data.js';

export const MINIMUM_EXPECTED_PUBLISHED_ROLES = 11;

const RETRY_COOLDOWN_MS = 15_000;
let catalogSyncPromise = null;
let catalogSyncComplete = false;
let lastCatalogSyncAttemptAt = 0;
let lastCatalogSyncError = null;
let lastCatalogSyncStats = null;

export function getCatalogSyncStatus() {
  return {
    complete: catalogSyncComplete,
    inFlight: Boolean(catalogSyncPromise),
    lastAttemptAt: lastCatalogSyncAttemptAt ? new Date(lastCatalogSyncAttemptAt).toISOString() : null,
    lastError: lastCatalogSyncError,
    lastStats: lastCatalogSyncStats,
  };
}

/**
 * Pure validation helper usable both before seeding and inside hermetic tests.
 */
export function validateExpansionCatalogInMemory(tracks = CATALOG_EXPANSION_TRACKS) {
  const results = [];
  for (const track of tracks) {
    const graphResult = validateRoadmapGraph({
      nodes: track.nodes,
      edges: track.edges,
      requirePublicationReadiness: true,
    });
    const stageNodeIds = track.roadmapDefinition.stageDefinitions.map((s) => s.nodeIds);
    const stageIds = track.roadmapDefinition.stageDefinitions.map((s) => s.stageId);
    const stageResult = validateRoadmapStageMapping(track.nodes, stageNodeIds, stageIds);
    const stageErrors = Array.isArray(stageResult?.errors) ? stageResult.errors : [];

    results.push({
      roleId: track.roleId,
      industryId: track.industryId,
      valid: graphResult.valid && Boolean(stageResult?.valid) && stageErrors.length === 0,
      graphErrors: graphResult.errors,
      stageErrors,
      nodeCount: track.nodes.length,
      edgeCount: track.edges.length,
      skillCount: track.skills.length,
      stageCount: track.roadmapDefinition.stageDefinitions.length,
    });
  }
  return results;
}

async function ensureSkillExists(skillDoc) {
  const existing = await Skill.findOne({
    $or: [
      { skillId: skillDoc.skillId },
      { normalizedName: skillDoc.normalizedName },
    ],
  }).select('_id skillId lifecycle').lean();

  if (existing) {
    return { skillId: existing.skillId, created: false };
  }

  try {
    const created = await Skill.create(skillDoc);
    return { skillId: created.skillId, created: true };
  } catch (err) {
    if (err?.code === 11000) {
      const retry = await Skill.findOne({
        $or: [
          { skillId: skillDoc.skillId },
          { normalizedName: skillDoc.normalizedName },
        ],
      }).select('_id skillId').lean();
      if (retry) return { skillId: retry.skillId, created: false };
    }
    throw err;
  }
}

export async function ensureAllIndustriesCatalogPublished({ logger = console } = {}) {
  const validationResults = validateExpansionCatalogInMemory(CATALOG_EXPANSION_TRACKS);
  const invalid = validationResults.filter((r) => !r.valid);
  if (invalid.length > 0) {
    const summary = invalid
      .map((r) => `${r.roleId}: ${[...r.graphErrors, ...r.stageErrors].join('; ')}`)
      .join(' | ');
    throw new Error(`Catalog expansion failed pre-publish validation: ${summary}`);
  }

  const stats = {
    industriesInserted: 0,
    trendsInserted: 0,
    trendsRefreshed: 0,
    skillsInserted: 0,
    rolesPublished: 0,
    rolesSkippedExisting: 0,
    roadmapsPublished: 0,
    failedTracks: [],
  };

  // 1. Ensure all 8 Industries exist (never overwrite owner-edited records)
  await Promise.all(
    CATALOG_INDUSTRIES.map(async (industry) => {
      const res = await Industry.updateOne(
        { industryId: industry.industryId },
        {
          $setOnInsert: {
            ...industry,
            lifecycle: 'published',
            contentVersion: 1,
            reviewedAt: CATALOG_REVIEW_DATE,
            sourceReferences: [
              {
                title: 'TalentBridge Blueprint v2 — approved industry scope',
                publisher: 'TalentBridge product specification',
                url: 'https://talentbridge.app/blueprint-v2',
                checkedAt: CATALOG_REVIEW_DATE,
                usageNotes: 'Industry category included in the owner-approved product blueprint.',
              },
            ],
          },
        },
        { upsert: true },
      );
      if (res.upsertedCount) stats.industriesInserted += 1;
    }),
  );

  // 2. Ensure all 24 IndustryTrendSnapshots (growth, compensation, skills × 8 industries) exist & are non-expired
  const now = new Date();
  await Promise.all(
    CATALOG_INDUSTRY_TRENDS.map(async (trend) => {
      const existing = await IndustryTrendSnapshot.findOne({
        industryId: trend.industryId,
        trendType: trend.trendType,
        title: trend.title,
      });

      if (!existing) {
        await IndustryTrendSnapshot.create({
          industryId: trend.industryId,
          trendType: trend.trendType,
          title: trend.title,
          summary: trend.summary,
          lifecycle: 'published',
          sourceReferences: trend.sourceReferences,
          checkedAt: CATALOG_REVIEW_DATE,
          expiresAt: CATALOG_TREND_EXPIRES_AT,
          reviewedAt: CATALOG_REVIEW_DATE,
        });
        stats.trendsInserted += 1;
      } else if (existing.lifecycle !== 'published' || !existing.reviewedAt || new Date(existing.expiresAt) <= now) {
        existing.lifecycle = 'published';
        existing.reviewedAt = CATALOG_REVIEW_DATE;
        existing.expiresAt = CATALOG_TREND_EXPIRES_AT;
        await existing.save();
        stats.trendsRefreshed += 1;
      }
    }),
  );

  // 3. Publish each of the 10 new tracks idempotently (leaving `full-stack-developer` untouched)
  for (const track of CATALOG_EXPANSION_TRACKS) {
    try {
      // 3a. Ensure skills exist and resolve canonical skillId if an equivalent normalizedName already exists
      const resolvedSkillIdMap = new Map();
      const skillResults = await Promise.all(
        track.skills.map(async (skillDoc) => {
          const result = await ensureSkillExists(skillDoc);
          return { requestedSkillId: skillDoc.skillId, ...result };
        }),
      );
      for (const item of skillResults) {
        resolvedSkillIdMap.set(item.requestedSkillId, item.skillId);
        if (item.created) stats.skillsInserted += 1;
      }

      // 3b. Ensure RolePathVersion v1 exists
      let pathVersionDoc = await RolePathVersion.findOne({
        roleId: track.roleId,
        version: track.pathVersion.version,
      });
      if (!pathVersionDoc) {
        pathVersionDoc = await RolePathVersion.create(track.pathVersion);
      }

      // 3c. Ensure Role exists
      const existingRole = await Role.findOne({ roleId: track.roleId })
        .select('_id lifecycle publishedPathVersion')
        .lean();
      if (!existingRole) {
        await Role.create(track.role);
        stats.rolesPublished += 1;
      } else {
        stats.rolesSkippedExisting += 1;
      }

      // 3d. Ensure RoleSkillRequirements exist (deduplicated by canonical skillId)
      const requirementIdBySkillId = new Map();
      const seenCanonicalReqIds = new Set();
      const uniqueReqs = [];
      for (const req of track.requirements) {
        const canonicalSkillId = resolvedSkillIdMap.get(req.skillId) || req.skillId;
        if (seenCanonicalReqIds.has(canonicalSkillId)) continue;
        seenCanonicalReqIds.add(canonicalSkillId);
        uniqueReqs.push({ req, canonicalSkillId });
      }

      await Promise.all(
        uniqueReqs.map(async ({ req, canonicalSkillId }) => {
          let existingReq = await RoleSkillRequirement.findOne({
            rolePathVersionId: pathVersionDoc._id,
            skillId: canonicalSkillId,
          }).select('_id').lean();

          if (!existingReq) {
            try {
              const createdReq = await RoleSkillRequirement.create({
                roleId: track.roleId,
                rolePathVersionId: pathVersionDoc._id,
                skillId: canonicalSkillId,
                requirementType: req.requirementType,
                priority: req.priority,
                evidenceExpectation: req.evidenceExpectation,
                sourceReferences: req.sourceReferences,
              });
              existingReq = { _id: createdReq._id };
            } catch (err) {
              if (err?.code === 11000) {
                existingReq = await RoleSkillRequirement.findOne({
                  rolePathVersionId: pathVersionDoc._id,
                  skillId: canonicalSkillId,
                }).select('_id').lean();
              } else {
                throw err;
              }
            }
          }
          if (existingReq?._id) {
            requirementIdBySkillId.set(req.skillId, existingReq._id);
            requirementIdBySkillId.set(canonicalSkillId, existingReq._id);
          }
        }),
      );

      // 3e. Ensure published RoleRoadmapDefinition + Nodes + Edges exist
      const existingDef = await RoleRoadmapDefinition.findOne({
        rolePathVersionId: pathVersionDoc._id,
        geographyScope: track.roadmapDefinition.geographyScope,
        geographyCode: track.roadmapDefinition.geographyCode,
        graphVersion: track.roadmapDefinition.graphVersion,
      });

      if (existingDef?.status === 'published') {
        continue;
      }

      // Create in 'draft' first so RoleRoadmapNode & RoleRoadmapEdge immutability hooks allow insertion
      let draftDef = existingDef;
      if (!draftDef) {
        draftDef = await RoleRoadmapDefinition.create({
          ...track.roadmapDefinition,
          rolePathVersionId: pathVersionDoc._id,
          status: 'draft',
          reviewStatus: 'pending',
          validationStatus: 'pending',
          reviewedAt: null,
          validatedAt: null,
          approvedAt: null,
          publishedAt: null,
        });
      }

      const existingNodesCount = await RoleRoadmapNode.countDocuments({ definitionId: draftDef._id });
      if (existingNodesCount < track.nodes.length) {
        const existingNodeIds = new Set(
          (await RoleRoadmapNode.find({ definitionId: draftDef._id }).select('nodeId').lean())
            .map((doc) => doc.nodeId),
        );
        const missingNodeDocs = track.nodes
          .filter((node) => !existingNodeIds.has(node.nodeId))
          .map((node) => {
            const canonicalSkillId = node.skillId ? (resolvedSkillIdMap.get(node.skillId) || node.skillId) : null;
            return {
              ...node,
              definitionId: draftDef._id,
              rolePathVersionId: pathVersionDoc._id,
              graphVersion: track.roadmapDefinition.graphVersion,
              skillId: canonicalSkillId,
              roleSkillRequirementId: canonicalSkillId ? (requirementIdBySkillId.get(canonicalSkillId) || null) : null,
            };
          });
        await Promise.all(missingNodeDocs.map((nodeDoc) => RoleRoadmapNode.create(nodeDoc)));
      }

      const existingEdgesCount = await RoleRoadmapEdge.countDocuments({ definitionId: draftDef._id });
      if (existingEdgesCount < track.edges.length) {
        const existingEdgeIds = new Set(
          (await RoleRoadmapEdge.find({ definitionId: draftDef._id }).select('edgeId').lean())
            .map((doc) => doc.edgeId),
        );
        const missingEdgeDocs = track.edges
          .filter((edge) => !existingEdgeIds.has(edge.edgeId))
          .map((edge) => ({
            ...edge,
            definitionId: draftDef._id,
            rolePathVersionId: pathVersionDoc._id,
            graphVersion: track.roadmapDefinition.graphVersion,
          }));
        await Promise.all(missingEdgeDocs.map((edgeDoc) => RoleRoadmapEdge.create(edgeDoc)));
      }

      // Transition definition to published after all nodes and edges are saved
      draftDef.status = 'published';
      draftDef.reviewStatus = 'approved';
      draftDef.validationStatus = 'passed';
      draftDef.reviewerClerkUserId = track.roadmapDefinition.reviewerClerkUserId;
      draftDef.ownerApprovedByClerkUserId = track.roadmapDefinition.ownerApprovedByClerkUserId;
      draftDef.reviewedAt = track.roadmapDefinition.reviewedAt;
      draftDef.validatedAt = track.roadmapDefinition.validatedAt;
      draftDef.approvedAt = track.roadmapDefinition.approvedAt;
      draftDef.publishedAt = track.roadmapDefinition.publishedAt;
      await draftDef.save();
      stats.roadmapsPublished += 1;
    } catch (trackError) {
      stats.failedTracks.push({
        roleId: track.roleId,
        message: trackError?.message || String(trackError),
      });
      logger.warn?.(
        `[CatalogExpansion] Failed publishing track ${track.roleId}:`,
        trackError?.message || trackError,
      );
    }
  }

  logger.log?.(
    `[CatalogExpansion] Sync complete: +${stats.industriesInserted} industries, +${stats.trendsInserted} trends (${stats.trendsRefreshed} refreshed), +${stats.skillsInserted} skills, +${stats.rolesPublished} roles (${stats.rolesSkippedExisting} existing), +${stats.roadmapsPublished} roadmaps${stats.failedTracks.length ? `, ${stats.failedTracks.length} failed` : ''}.`,
  );

  return stats;
}

/**
 * Single-flight catalog readiness coordinator.
 * - Immediately resolves once all expected published roles exist in MongoDB.
 * - Coalesces concurrent boot & API requests onto a single sync promise.
 * - Retries after a short cooldown if a prior attempt encountered a transient DB error.
 */
export async function ensureCatalogReady({ logger = console, forceCheck = false } = {}) {
  if (catalogSyncComplete && !forceCheck) {
    return lastCatalogSyncStats;
  }
  if (catalogSyncPromise) {
    return catalogSyncPromise;
  }

  const now = Date.now();
  if (!forceCheck && lastCatalogSyncError && now - lastCatalogSyncAttemptAt < RETRY_COOLDOWN_MS) {
    return lastCatalogSyncStats;
  }

  lastCatalogSyncAttemptAt = now;
  catalogSyncPromise = (async () => {
    try {
      const publishedRolesCount = await Role.countDocuments({
        lifecycle: 'published',
        publishedPathVersion: { $ne: null },
      });
      const activeTrendsCount = await IndustryTrendSnapshot.countDocuments({
        lifecycle: 'published',
        reviewedAt: { $ne: null },
        expiresAt: { $gt: new Date() },
      });

      if (publishedRolesCount >= MINIMUM_EXPECTED_PUBLISHED_ROLES && activeTrendsCount >= CATALOG_INDUSTRY_TRENDS.length) {
        catalogSyncComplete = true;
        lastCatalogSyncError = null;
        return lastCatalogSyncStats;
      }

      const stats = await ensureAllIndustriesCatalogPublished({ logger });
      lastCatalogSyncStats = stats;

      const finalCount = await Role.countDocuments({
        lifecycle: 'published',
        publishedPathVersion: { $ne: null },
      });
      if (finalCount >= MINIMUM_EXPECTED_PUBLISHED_ROLES && stats.failedTracks.length === 0) {
        catalogSyncComplete = true;
        lastCatalogSyncError = null;
      } else if (stats.failedTracks.length > 0) {
        lastCatalogSyncError = stats.failedTracks.map((f) => `${f.roleId}: ${f.message}`).join(' | ');
      }
      return stats;
    } catch (err) {
      lastCatalogSyncError = err?.message || String(err);
      logger.warn?.('[CatalogExpansion] Catalog readiness sync warning:', lastCatalogSyncError);
      return null;
    } finally {
      catalogSyncPromise = null;
    }
  })();

  return catalogSyncPromise;
}

const isDirectExecution = process.argv[1]
  && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  try {
    const connected = await connectDatabase();
    if (!connected) {
      console.error('[seed:catalog:all] MONGODB_URI is not configured in this shell environment.');
      process.exitCode = 1;
    } else {
      const summary = await ensureAllIndustriesCatalogPublished({ logger: console });
      console.log('All-industries catalog ready:', JSON.stringify(summary));
    }
  } finally {
    await disconnectDatabase().catch(() => undefined);
  }
}
