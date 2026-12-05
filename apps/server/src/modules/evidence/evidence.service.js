import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { CareerGoal } from '../../models/CareerGoal.js';
import { CareerProfile } from '../../models/CareerProfile.js';
import { EvidenceItem } from '../../models/EvidenceItem.js';
import { EvidenceVerificationCheck } from '../../models/EvidenceVerificationCheck.js';
import { PortfolioReadinessSnapshot } from '../../models/PortfolioReadinessSnapshot.js';
import { Roadmap } from '../../models/Roadmap.js';
import { RoadmapNodeProgress } from '../../models/RoadmapNodeProgress.js';
import { RoadmapProgressEvent } from '../../models/RoadmapProgressEvent.js';
import { RoadmapTaskEvidence } from '../../models/RoadmapTaskEvidence.js';
import { Role } from '../../models/Role.js';
import { RoleRoadmapDefinition } from '../../models/RoleRoadmapDefinition.js';
import { RoleRoadmapEdge } from '../../models/RoleRoadmapEdge.js';
import { RoleRoadmapNode } from '../../models/RoleRoadmapNode.js';
import { RoleSkillRequirement } from '../../models/RoleSkillRequirement.js';
import { Skill } from '../../models/Skill.js';
import { upsertWithDuplicateKeyRetry } from '../../lib/mongo-upsert.js';
import { deriveNodeEligibility } from '../roadmaps/roadmap-graph-validator.js';
import { resolveStagesForDefinition } from '../roadmaps/roadmap-stage-gating.js';
import {
  EVIDENCE_VERIFIER_VERSION,
  VERIFICATION_LADDER_STEPS,
  evaluateGitHubVerificationRubric,
  evaluateNonGitHubEvidence,
  getHigherTier,
  getTierLabel,
  isSystemOrHigherTier,
  matchRepoSignalsToSkills,
} from './evidence-verifier.engine.js';
import { computeFastTrackEligibility } from './fast-track-eligibility.engine.js';
import {
  enforceUserVerificationRateLimit,
  inspectPublicGitHubRepository,
  probePublicHttpsUrl,
} from './github-evidence-verifier.service.js';
import { computePortfolioReadiness } from './portfolio-readiness.engine.js';
import { parseGitHubRepoUrl } from './url-safety.js';
import { detectFastTrackGamingSignals } from '../assessments/assessment-rubric.engine.js';

export class EvidenceError extends Error {
  constructor(message, statusCode = 400, code = 'EVIDENCE_INVALID', details = undefined) {
    super(message);
    this.name = 'EvidenceError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

function ownerFilter(user) {
  return { ownerUserId: user._id, clerkUserId: user.clerkUserId };
}

function serializeEvidenceItem(doc, { nodeTitlesById = new Map(), skillNamesById = new Map() } = {}) {
  if (!doc) return null;
  const linkedNodeIds = Array.isArray(doc.linkedNodeIds) ? doc.linkedNodeIds : [];
  const linkedSkillIds = Array.isArray(doc.linkedSkillIds) ? doc.linkedSkillIds : [];
  const tier = doc.verification?.tier || 'self_reported';

  return {
    id: String(doc._id),
    roleId: doc.roleId || '',
    evidenceType: doc.evidenceType,
    sourceFlow: doc.sourceFlow,
    title: doc.title,
    description: doc.description,
    roleContribution: doc.roleContribution || '',
    linkedNodeIds,
    linkedNodes: linkedNodeIds.map((nid) => ({
      nodeId: nid,
      title: nodeTitlesById.get(nid) || nid,
    })),
    linkedSkillIds,
    linkedSkills: linkedSkillIds.map((sid) => ({
      skillId: sid,
      skillName: skillNamesById.get(sid) || sid,
    })),
    artifacts: {
      referenceUrl: doc.artifacts?.referenceUrl || '',
      liveUrl: doc.artifacts?.liveUrl || '',
      liveUrlStatusCode: doc.artifacts?.liveUrlStatusCode ?? null,
      github: doc.artifacts?.github
        ? {
          repoUrl: doc.artifacts.github.repoUrl || '',
          owner: doc.artifacts.github.owner || '',
          repo: doc.artifacts.github.repo || '',
          defaultBranch: doc.artifacts.github.defaultBranch || '',
          isFork: Boolean(doc.artifacts.github.isFork),
          pushedAt: doc.artifacts.github.pushedAt || null,
          commitCountChecked: doc.artifacts.github.commitCountChecked || 0,
          detectedLanguages: doc.artifacts.github.detectedLanguages || [],
          detectedDependencies: doc.artifacts.github.detectedDependencies || [],
          readmePresent: Boolean(doc.artifacts.github.readmePresent),
          readmeBytes: doc.artifacts.github.readmeBytes || 0,
          authorMatchedProfile: Boolean(doc.artifacts.github.authorMatchedProfile),
          description: doc.artifacts.github.description || '',
        }
        : null,
      screenshots: doc.artifacts?.screenshots || [],
    },
    verification: {
      tier,
      tierLabel: getTierLabel(tier),
      status: doc.verification?.status || 'pending',
      score: doc.verification?.score ?? 0,
      checkedAt: doc.verification?.checkedAt || null,
      passedSignals: doc.verification?.passedSignals || [],
      failureReasons: doc.verification?.failureReasons || [],
      verifierVersion: doc.verification?.verifierVersion || 1,
    },
    fastTrack: {
      applied: Boolean(doc.fastTrack?.applied),
      creditedNodeIds: doc.fastTrack?.creditedNodeIds || [],
      creditedNodes: (doc.fastTrack?.creditedNodeIds || []).map((nid) => ({
        nodeId: nid,
        title: nodeTitlesById.get(nid) || nid,
      })),
      creditedSkillIds: doc.fastTrack?.creditedSkillIds || [],
      skippedReasons: doc.fastTrack?.skippedReasons || [],
      appliedAt: doc.fastTrack?.appliedAt || null,
    },
    gamingSignals: detectFastTrackGamingSignals(doc),
    status: doc.status || 'active',
    submittedAt: doc.submittedAt || doc.createdAt,
    updatedAt: doc.updatedAt || doc.submittedAt,
  };
}

async function loadActiveEvidenceContext(user) {
  const [goal, profile, skillsCatalog] = await Promise.all([
    CareerGoal.findOne({ ...ownerFilter(user), status: 'active' }).lean(),
    CareerProfile.findOne(ownerFilter(user)).select('githubUsername targetRole').lean(),
    Skill.find({ lifecycle: { $ne: 'archived' } }).select('skillId name aliases category').lean(),
  ]);

  if (!goal) {
    return {
      goal: null,
      profile,
      role: null,
      requirements: [],
      roadmap: null,
      definition: null,
      roadmapNodes: [],
      roadmapEdges: [],
      nodeProgress: [],
      skillsCatalog,
    };
  }

  const [roleDoc, requirements, roadmap] = await Promise.all([
    Role.findOne({ roleId: goal.roleId }).select('roleId title lifecycle').lean(),
    RoleSkillRequirement.find({ rolePathVersionId: goal.rolePathVersionId })
      .sort({ priority: 1, skillId: 1 })
      .lean(),
    Roadmap.findOne({
      ...ownerFilter(user),
      careerGoalId: goal._id,
      status: 'active',
    }).lean(),
  ]);

  const role = roleDoc || { roleId: goal.roleId, title: profile?.targetRole || goal.roleId };

  const definitionQuery = roadmap?.definitionId
    ? RoleRoadmapDefinition.findById(roadmap.definitionId).lean()
    : RoleRoadmapDefinition.findOne({
      rolePathVersionId: goal.rolePathVersionId,
      status: 'published',
      reviewStatus: 'approved',
      validationStatus: 'passed',
    }).sort({ graphVersion: -1 }).lean();

  const definition = await definitionQuery;
  let roadmapNodes = [];
  let roadmapEdges = [];
  let nodeProgress = [];

  if (definition?._id) {
    const queries = [
      RoleRoadmapNode.find({ definitionId: definition._id }).lean(),
      RoleRoadmapEdge.find({ definitionId: definition._id }).lean(),
    ];
    if (roadmap?.activeRoadmapVersionId) {
      queries.push(
        RoadmapNodeProgress.find({
          ...ownerFilter(user),
          roadmapVersionId: roadmap.activeRoadmapVersionId,
        }).lean(),
      );
    }
    const [nodesRes, edgesRes, progRes = []] = await Promise.all(queries);
    roadmapNodes = nodesRes;
    roadmapEdges = edgesRes;
    nodeProgress = progRes;

    // Enrich nodes with stageNumber for fast-track eligibility across Stages 1-4
    const stages = resolveStagesForDefinition(roadmap, definition, roadmapNodes, roadmapEdges);
    const stageNumByNodeId = new Map();
    stages.forEach((stage, idx) => {
      for (const nid of stage.nodeIds || []) {
        stageNumByNodeId.set(String(nid).toUpperCase(), idx + 1);
      }
    });
    roadmapNodes = roadmapNodes.map((n) => ({
      ...n,
      stageNumber: stageNumByNodeId.get(String(n.nodeId).toUpperCase()) ?? 1,
    }));
  }

  const skillNameById = new Map(skillsCatalog.map((s) => [String(s.skillId).toLowerCase(), s.name]));
  const enrichedRequirements = requirements.map((r) => ({
    ...r,
    skillId: String(r.skillId).toLowerCase(),
    skillName: skillNameById.get(String(r.skillId).toLowerCase()) || r.skillId,
  }));

  return {
    goal,
    profile,
    role,
    requirements: enrichedRequirements,
    roadmap,
    definition,
    roadmapNodes,
    roadmapEdges,
    nodeProgress,
    skillsCatalog,
  };
}

function buildLookupMaps(context) {
  const nodeTitlesById = new Map(
    (context.roadmapNodes || []).map((n) => [String(n.nodeId).toUpperCase(), n.title]),
  );
  const skillNamesById = new Map(
    (context.skillsCatalog || []).map((s) => [String(s.skillId).toLowerCase(), s.name]),
  );
  for (const req of context.requirements || []) {
    if (!skillNamesById.has(req.skillId)) {
      skillNamesById.set(req.skillId, req.skillName || req.skillId);
    }
  }
  return { nodeTitlesById, skillNamesById };
}

async function runExternalVerification({
  evidenceType,
  githubRepoUrl = '',
  liveUrl = '',
  referenceUrl = '',
  context,
  skipCache = false,
}) {
  const startedAt = Date.now();
  const isGitHubFlow = Boolean(githubRepoUrl) || parseGitHubRepoUrl(referenceUrl).ok;
  const effectiveRepoUrl = githubRepoUrl || (parseGitHubRepoUrl(referenceUrl).ok ? referenceUrl : '');

  if (isGitHubFlow && effectiveRepoUrl) {
    const [repoMetadata, liveUrlProbe] = await Promise.all([
      inspectPublicGitHubRepository(effectiveRepoUrl, {
        profileGithubUsername: context.profile?.githubUsername || '',
        skipCache,
      }),
      liveUrl ? probePublicHttpsUrl(liveUrl) : Promise.resolve(null),
    ]);

    const skillMatches = repoMetadata.accessible
      ? matchRepoSignalsToSkills({
        detectedLanguages: repoMetadata.detectedLanguages || [],
        detectedDependencies: repoMetadata.detectedDependencies || [],
        repoDescription: repoMetadata.description || '',
        canonicalSkills: context.skillsCatalog || [],
        roleRequirements: context.requirements || [],
      })
      : { matchedSkillIds: [], matchedRoleSkillIds: [], matchedDetails: [] };

    const rubric = evaluateGitHubVerificationRubric({
      repoMetadata,
      matchedRoleSkillIds: skillMatches.matchedRoleSkillIds,
      matchedSkillIds: skillMatches.matchedSkillIds,
      liveUrlProbe,
      profileGithubUsername: context.profile?.githubUsername || '',
    });

    return {
      checkType: 'github_repo_audit',
      rubric,
      repoMetadata,
      liveUrlProbe,
      skillMatches,
      durationMs: Date.now() - startedAt,
    };
  }

  const probeTarget = liveUrl || referenceUrl || '';
  const liveUrlProbe = probeTarget ? await probePublicHttpsUrl(probeTarget) : null;
  const rubric = evaluateNonGitHubEvidence({
    evidenceType,
    referenceUrl,
    liveUrl,
    liveUrlProbe,
  });

  return {
    checkType: evidenceType === 'learning_note'
      ? 'self_report_recorded'
      : (liveUrl ? 'live_url_probe' : 'artifact_url_probe'),
    rubric,
    repoMetadata: null,
    liveUrlProbe,
    skillMatches: { matchedSkillIds: [], matchedRoleSkillIds: [], matchedDetails: [] },
    durationMs: Date.now() - startedAt,
  };
}

async function refreshRoadmapEligibilityAfterMutation(user, context) {
  if (!context.roadmap?.activeRoadmapVersionId || !context.roadmapNodes.length) return;

  const scope = {
    ...ownerFilter(user),
    roadmapId: context.roadmap._id,
    roadmapVersionId: context.roadmap.activeRoadmapVersionId,
  };

  const rows = await RoadmapNodeProgress.find(scope).lean();
  const derived = deriveNodeEligibility(context.roadmapNodes, context.roadmapEdges, rows);
  const operations = [];

  for (const row of rows) {
    if (['in_progress', 'completed', 'verified'].includes(row.state)) continue;
    const next = derived.get(row.nodeId);
    if (!next) continue;
    if (
      row.state !== next.state ||
      JSON.stringify(row.blockedBy || []) !== JSON.stringify(next.blockedBy || [])
    ) {
      operations.push({
        updateOne: {
          filter: { ...scope, _id: row._id },
          update: {
            $set: {
              state: next.state,
              blockedBy: next.blockedBy || [],
            },
            $inc: { recordVersion: 1 },
          },
        },
      });
    }
  }

  if (operations.length > 0) {
    await RoadmapNodeProgress.bulkWrite(operations, { ordered: false });
  }
}

export async function computeAndPersistPortfolioReadiness(user, { triggerSource = 'api_read' } = {}) {
  const context = await loadActiveEvidenceContext(user);
  if (!context.goal) {
    return {
      status: 'no_active_goal',
      snapshot: null,
    };
  }

  const evidenceItems = await EvidenceItem.find({
    ...ownerFilter(user),
    status: 'active',
  }).sort({ submittedAt: -1 }).lean();

  const computed = computePortfolioReadiness({
    roleId: context.role.roleId,
    roleTitle: context.role.title,
    roleRequirements: context.requirements,
    evidenceItems,
    nodeProgressList: context.nodeProgress,
    roadmapNodes: context.roadmapNodes,
  });

  const computedAt = new Date();
  await upsertWithDuplicateKeyRetry(
    PortfolioReadinessSnapshot,
    {
      ownerUserId: user._id,
      rolePathVersionId: context.goal.rolePathVersionId,
    },
    {
      $set: {
        careerGoalId: context.goal._id,
        roleId: context.role.roleId,
        roleTitle: context.role.title,
        roadmapId: context.roadmap?._id || null,
        engineVersion: computed.engineVersion,
        triggerSource,
        computedAt,
        overallScore: computed.overallScore,
        band: computed.band,
        bandLabel: computed.bandLabel,
        summaryExplanation: computed.summaryExplanation,
        metrics: computed.metrics,
        pillars: computed.pillars,
        missingRequirements: computed.missingRequirements,
      },
      $setOnInsert: {
        ownerUserId: user._id,
        clerkUserId: user.clerkUserId,
        rolePathVersionId: context.goal.rolePathVersionId,
      },
    },
  );

  return {
    status: 'ready',
    snapshot: {
      ...computed,
      computedAt: computedAt.toISOString(),
    },
  };
}

export async function previewFastTrackProject(user, { githubRepoUrl, liveUrl = '' }) {
  await enforceUserVerificationRateLimit(user._id);
  const context = await loadActiveEvidenceContext(user);

  const verification = await runExternalVerification({
    evidenceType: 'project_proof',
    githubRepoUrl,
    liveUrl,
    context,
  });

  const fastTrack = computeFastTrackEligibility({
    matchedSkillIds: verification.skillMatches.matchedSkillIds,
    roadmapNodes: context.roadmapNodes,
    nodeProgressList: context.nodeProgress,
    verificationTier: verification.rubric.tier,
    previewMode: true,
  });

  return {
    repo: verification.repoMetadata?.accessible
      ? {
        repoUrl: verification.repoMetadata.repoUrl,
        owner: verification.repoMetadata.owner,
        repo: verification.repoMetadata.repo,
        defaultBranch: verification.repoMetadata.defaultBranch,
        isFork: verification.repoMetadata.isFork,
        commitCountChecked: verification.repoMetadata.commitCountChecked,
        detectedLanguages: verification.repoMetadata.detectedLanguages,
        detectedDependencies: verification.repoMetadata.detectedDependencies,
        readmePresent: verification.repoMetadata.readmePresent,
        readmeBytes: verification.repoMetadata.readmeBytes,
        description: verification.repoMetadata.description,
        authorMatchedProfile: verification.repoMetadata.authorMatchedProfile,
      }
      : {
        repoUrl: githubRepoUrl,
        accessible: false,
        inconclusive: Boolean(verification.repoMetadata?.inconclusive),
        error: verification.repoMetadata?.error || verification.repoMetadata?.inconclusiveReason || 'Repository could not be inspected.',
      },
    verificationPreview: {
      tier: verification.rubric.tier,
      tierLabel: getTierLabel(verification.rubric.tier),
      status: verification.rubric.status,
      score: verification.rubric.score,
      signals: verification.rubric.signals,
      failureReasons: verification.rubric.failureReasons,
      passesFastTrackGate: isSystemOrHigherTier(verification.rubric.tier),
    },
    matchedSkills: verification.skillMatches.matchedDetails,
    fastTrackEligibility: {
      eligible: fastTrack.eligible && isSystemOrHigherTier(verification.rubric.tier),
      creditedNodes: fastTrack.creditedNodes,
      alreadyVerifiedNodeIds: fastTrack.alreadyVerifiedNodeIds,
      skippedNodes: fastTrack.skippedNodes,
      skippedReasons: fastTrack.skippedReasons,
      cap: fastTrack.cap,
      maxStage: fastTrack.maxStage,
    },
    roadmapInitialized: Boolean(context.roadmap?.activeRoadmapVersionId),
    role: context.role ? { roleId: context.role.roleId, title: context.role.title } : null,
  };
}

export async function createEvidenceItem(user, input) {
  const idempotencyKey = input.idempotencyKey || `ev:${crypto.randomUUID()}`;
  const existing = await EvidenceItem.findOne({
    ownerUserId: user._id,
    idempotencyKey,
  }).lean();

  const context = await loadActiveEvidenceContext(user);
  const lookups = buildLookupMaps(context);

  if (existing) {
    return {
      alreadyProcessed: true,
      item: serializeEvidenceItem(existing, lookups),
    };
  }

  // Only rate-limit calls that hit outbound GitHub/HTTPS probes
  if (input.githubRepoUrl || input.liveUrl || input.referenceUrl) {
    await enforceUserVerificationRateLimit(user._id);
  }

  // Strictly perform external HTTP/GitHub verification OUTSIDE MongoDB transactions
  const verification = await runExternalVerification({
    evidenceType: input.evidenceType,
    githubRepoUrl: input.githubRepoUrl || '',
    liveUrl: input.liveUrl || '',
    referenceUrl: input.referenceUrl || '',
    context,
  });

  const normalizedInputNodes = [...new Set(
    (input.linkedNodeIds || []).map((id) => String(id).trim().toUpperCase()).filter(Boolean),
  )];
  const nodeById = new Map(
    (context.roadmapNodes || []).map((n) => [String(n.nodeId).toUpperCase(), n]),
  );

  // Combine user-linked skills, linked node skills, and matched repo stack skills
  const combinedSkills = new Set(
    (input.linkedSkillIds || []).map((id) => String(id).trim().toLowerCase()).filter(Boolean),
  );
  for (const nid of normalizedInputNodes) {
    const node = nodeById.get(nid);
    if (node?.skillId) combinedSkills.add(String(node.skillId).toLowerCase());
  }
  for (const sid of verification.skillMatches.matchedSkillIds || []) {
    combinedSkills.add(sid);
  }

  // Evaluate Fast-Track Eligibility (Decision 2 Option A: max 6 skill/tech nodes across Stages 1-4)
  const shouldFastTrack = Boolean(
    (input.applyFastTrack || input.sourceFlow === 'fast_track_project') &&
    context.roadmap?.activeRoadmapVersionId,
  );
  const fastTrackPlan = shouldFastTrack
    ? computeFastTrackEligibility({
      matchedSkillIds: [...combinedSkills],
      roadmapNodes: context.roadmapNodes,
      nodeProgressList: context.nodeProgress,
      verificationTier: verification.rubric.tier,
      previewMode: false,
    })
    : {
      eligible: false,
      creditedNodes: [],
      creditedNodeIds: [],
      creditedSkillIds: [],
      skippedReasons: [],
    };

  const allLinkedNodeIds = [...new Set([...normalizedInputNodes, ...fastTrackPlan.creditedNodeIds])];
  const now = new Date();

  const session = await mongoose.startSession();
  let createdItem;

  try {
    await session.withTransaction(async () => {
      const [item] = await EvidenceItem.create(
        [{
          ...ownerFilter(user),
          careerGoalId: context.goal?._id || null,
          roleId: context.role?.roleId || '',
          rolePathVersionId: context.goal?.rolePathVersionId || null,
          roadmapId: context.roadmap?._id || null,
          roadmapVersionId: context.roadmap?.activeRoadmapVersionId || null,
          evidenceType: input.evidenceType,
          sourceFlow: input.sourceFlow || (shouldFastTrack ? 'fast_track_project' : 'evidence_ledger'),
          title: input.title,
          description: input.description,
          roleContribution: input.roleContribution || '',
          linkedNodeIds: allLinkedNodeIds,
          linkedSkillIds: [...combinedSkills].sort(),
          artifacts: {
            referenceUrl: input.referenceUrl || '',
            liveUrl: input.liveUrl || '',
            liveUrlStatusCode: verification.liveUrlProbe?.statusCode ?? null,
            github: verification.repoMetadata?.repoUrl
              ? {
                repoUrl: verification.repoMetadata.repoUrl,
                owner: verification.repoMetadata.owner || '',
                repo: verification.repoMetadata.repo || '',
                defaultBranch: verification.repoMetadata.defaultBranch || '',
                isFork: Boolean(verification.repoMetadata.isFork),
                pushedAt: verification.repoMetadata.pushedAt || null,
                commitCountChecked: verification.repoMetadata.commitCountChecked || 0,
                detectedLanguages: verification.repoMetadata.detectedLanguages || [],
                detectedDependencies: verification.repoMetadata.detectedDependencies || [],
                readmePresent: Boolean(verification.repoMetadata.readmePresent),
                readmeBytes: verification.repoMetadata.readmeBytes || 0,
                authorMatchedProfile: Boolean(verification.repoMetadata.authorMatchedProfile),
                description: verification.repoMetadata.description || '',
              }
              : null,
            screenshots: [],
          },
          verification: {
            tier: verification.rubric.tier,
            status: verification.rubric.status,
            score: verification.rubric.score,
            checkedAt: now,
            nextRecheckAllowedAt: new Date(now.getTime() + 60 * 1000),
            failureReasons: verification.rubric.failureReasons || [],
            passedSignals: verification.rubric.passedSignals || [],
            latestCheckId: null,
            verifierVersion: EVIDENCE_VERIFIER_VERSION,
          },
          fastTrack: {
            applied: fastTrackPlan.eligible,
            creditedNodeIds: fastTrackPlan.creditedNodeIds,
            creditedSkillIds: fastTrackPlan.creditedSkillIds,
            skippedReasons: fastTrackPlan.skippedReasons || [],
            appliedAt: fastTrackPlan.eligible ? now : null,
          },
          status: 'active',
          idempotencyKey,
          submittedAt: now,
        }],
        { session },
      );

      const [check] = await EvidenceVerificationCheck.create(
        [{
          ...ownerFilter(user),
          evidenceItemId: item._id,
          checkType: verification.checkType,
          outcome: verification.rubric.status === 'pending' ? 'inconclusive' : verification.rubric.status,
          resultingTier: verification.rubric.tier,
          score: verification.rubric.score,
          signals: verification.rubric.signals || [],
          failureReasons: verification.rubric.failureReasons || [],
          httpStatus: verification.repoMetadata?.httpStatus ?? verification.liveUrlProbe?.statusCode ?? null,
          durationMs: verification.durationMs || 0,
          verifierVersion: EVIDENCE_VERIFIER_VERSION,
          checkedAt: now,
        }],
        { session },
      );

      item.verification.latestCheckId = check._id;
      await item.save({ session });

      // Apply sequential updates to RoadmapNodeProgress inside the transaction
      if (context.roadmap?.activeRoadmapVersionId) {
        for (const nid of allLinkedNodeIds) {
          const isFastTracked = fastTrackPlan.creditedNodeIds.includes(nid);
          const progress = await RoadmapNodeProgress.findOne({
            ...ownerFilter(user),
            roadmapVersionId: context.roadmap.activeRoadmapVersionId,
            nodeId: nid,
          }).session(session);

          if (!progress) continue;

          const prevState = progress.state;
          if (!progress.evidenceItemIds.some((id) => String(id) === String(item._id))) {
            progress.evidenceItemIds.push(item._id);
          }
          progress.highestEvidenceTier = getHigherTier(
            progress.highestEvidenceTier || 'none',
            verification.rubric.tier,
          );

          let eventType = 'evidence_submitted';
          if (isFastTracked && isSystemOrHigherTier(verification.rubric.tier)) {
            progress.state = 'verified';
            progress.verificationSource = 'fast_track_project';
            progress.startedAt = progress.startedAt || now;
            progress.completedAt = progress.completedAt || now;
            progress.verifiedAt = now;
            eventType = 'fast_track_credited';
          } else if (
            isSystemOrHigherTier(verification.rubric.tier) &&
            ['in_progress', 'completed'].includes(progress.state)
          ) {
            progress.state = 'verified';
            progress.verificationSource = 'node_evidence';
            progress.completedAt = progress.completedAt || now;
            progress.verifiedAt = now;
            eventType = 'evidence_verified';
          }

          progress.lastEventAt = now;

          const [evt] = await RoadmapProgressEvent.create(
            [{
              ...ownerFilter(user),
              roadmapId: context.roadmap._id,
              roadmapVersionId: context.roadmap.activeRoadmapVersionId,
              nodeId: nid,
              eventType,
              fromState: prevState,
              toState: progress.state,
              evidenceItemId: item._id,
              idempotencyKey: `${idempotencyKey}:${nid}`.slice(0, 80),
              actorType: isFastTracked ? 'system' : 'candidate',
              occurredAt: now,
            }],
            { session },
          );

          progress.lastEventId = evt._id;
          await progress.save({ session });
        }
      }

      createdItem = item.toObject();
    });
  } finally {
    await session.endSession();
  }

  // Refresh downstream node eligibility (unlocks newly unblocked nodes/stages)
  if (allLinkedNodeIds.length > 0 && context.roadmap?.activeRoadmapVersionId) {
    await refreshRoadmapEligibilityAfterMutation(user, context);
  }

  const portfolio = await computeAndPersistPortfolioReadiness(user, { triggerSource: 'evidence_created' });

  return {
    alreadyProcessed: false,
    item: serializeEvidenceItem(createdItem, lookups),
    portfolioReadiness: portfolio.snapshot,
  };
}

export async function verifyEvidenceItem(user, evidenceId) {
  await enforceUserVerificationRateLimit(user._id);
  const item = await EvidenceItem.findOne({
    _id: evidenceId,
    ...ownerFilter(user),
    status: 'active',
  });

  if (!item) {
    throw new EvidenceError('Evidence item not found.', 404, 'EVIDENCE_NOT_FOUND');
  }

  const context = await loadActiveEvidenceContext(user);
  const lookups = buildLookupMaps(context);

  const verification = await runExternalVerification({
    evidenceType: item.evidenceType,
    githubRepoUrl: item.artifacts?.github?.repoUrl || '',
    liveUrl: item.artifacts?.liveUrl || '',
    referenceUrl: item.artifacts?.referenceUrl || '',
    context,
    skipCache: true,
  });

  const now = new Date();
  const combinedSkills = new Set([...(item.linkedSkillIds || []), ...(verification.skillMatches.matchedSkillIds || [])]);

  const shouldTryFastTrack = Boolean(
    !item.fastTrack?.applied &&
    item.sourceFlow === 'fast_track_project' &&
    context.roadmap?.activeRoadmapVersionId &&
    isSystemOrHigherTier(verification.rubric.tier),
  );
  const fastTrackPlan = shouldTryFastTrack
    ? computeFastTrackEligibility({
      matchedSkillIds: [...combinedSkills],
      roadmapNodes: context.roadmapNodes,
      nodeProgressList: context.nodeProgress,
      verificationTier: verification.rubric.tier,
      previewMode: false,
    })
    : { eligible: false, creditedNodeIds: [], creditedSkillIds: [], skippedReasons: [] };

  const allLinkedNodeIds = [...new Set([...(item.linkedNodeIds || []), ...fastTrackPlan.creditedNodeIds])];

  const session = await mongoose.startSession();
  let updatedObj;
  try {
    await session.withTransaction(async () => {
      const liveItem = await EvidenceItem.findOne({
        _id: item._id,
        ...ownerFilter(user),
      }).session(session);

      if (!liveItem) throw new EvidenceError('Evidence item not found.', 404, 'EVIDENCE_NOT_FOUND');

      liveItem.linkedNodeIds = allLinkedNodeIds;
      liveItem.linkedSkillIds = [...combinedSkills].sort();
      if (verification.liveUrlProbe) {
        liveItem.artifacts.liveUrlStatusCode = verification.liveUrlProbe.statusCode ?? null;
      }
      if (verification.repoMetadata?.repoUrl) {
        liveItem.artifacts.github = {
          repoUrl: verification.repoMetadata.repoUrl,
          owner: verification.repoMetadata.owner || '',
          repo: verification.repoMetadata.repo || '',
          defaultBranch: verification.repoMetadata.defaultBranch || '',
          isFork: Boolean(verification.repoMetadata.isFork),
          pushedAt: verification.repoMetadata.pushedAt || null,
          commitCountChecked: verification.repoMetadata.commitCountChecked || 0,
          detectedLanguages: verification.repoMetadata.detectedLanguages || [],
          detectedDependencies: verification.repoMetadata.detectedDependencies || [],
          readmePresent: Boolean(verification.repoMetadata.readmePresent),
          readmeBytes: verification.repoMetadata.readmeBytes || 0,
          authorMatchedProfile: Boolean(verification.repoMetadata.authorMatchedProfile),
          description: verification.repoMetadata.description || '',
        };
      }

      const [check] = await EvidenceVerificationCheck.create(
        [{
          ...ownerFilter(user),
          evidenceItemId: liveItem._id,
          checkType: verification.checkType,
          outcome: verification.rubric.status === 'pending' ? 'inconclusive' : verification.rubric.status,
          resultingTier: verification.rubric.tier,
          score: verification.rubric.score,
          signals: verification.rubric.signals || [],
          failureReasons: verification.rubric.failureReasons || [],
          httpStatus: verification.repoMetadata?.httpStatus ?? verification.liveUrlProbe?.statusCode ?? null,
          durationMs: verification.durationMs || 0,
          verifierVersion: EVIDENCE_VERIFIER_VERSION,
          checkedAt: now,
        }],
        { session },
      );

      const effectiveTier = getHigherTier(
        liveItem.verification?.tier === 'externally_validated' ? 'externally_validated' : 'none',
        verification.rubric.tier,
      );

      liveItem.verification = {
        tier: effectiveTier,
        status: effectiveTier === 'externally_validated' ? 'passed' : verification.rubric.status,
        score: effectiveTier === 'externally_validated'
          ? Math.max(liveItem.verification?.score || 0, verification.rubric.score)
          : verification.rubric.score,
        checkedAt: now,
        nextRecheckAllowedAt: new Date(now.getTime() + 60 * 1000),
        failureReasons: effectiveTier === 'externally_validated' ? [] : (verification.rubric.failureReasons || []),
        passedSignals: verification.rubric.passedSignals || [],
        latestCheckId: check._id,
        verifierVersion: EVIDENCE_VERIFIER_VERSION,
      };

      if (fastTrackPlan.eligible) {
        liveItem.fastTrack = {
          applied: true,
          creditedNodeIds: fastTrackPlan.creditedNodeIds,
          creditedSkillIds: fastTrackPlan.creditedSkillIds,
          skippedReasons: fastTrackPlan.skippedReasons || [],
          appliedAt: now,
        };
      }

      await liveItem.save({ session });

      if (context.roadmap?.activeRoadmapVersionId && isSystemOrHigherTier(verification.rubric.tier)) {
        for (const nid of allLinkedNodeIds) {
          const progress = await RoadmapNodeProgress.findOne({
            ...ownerFilter(user),
            roadmapVersionId: context.roadmap.activeRoadmapVersionId,
            nodeId: nid,
          }).session(session);
          if (!progress) continue;

          const prevState = progress.state;
          if (!progress.evidenceItemIds.some((id) => String(id) === String(liveItem._id))) {
            progress.evidenceItemIds.push(liveItem._id);
          }
          progress.highestEvidenceTier = getHigherTier(progress.highestEvidenceTier || 'none', verification.rubric.tier);
          if (fastTrackPlan.creditedNodeIds.includes(nid) || ['in_progress', 'completed'].includes(progress.state)) {
            progress.state = 'verified';
            progress.verificationSource = fastTrackPlan.creditedNodeIds.includes(nid) ? 'fast_track_project' : 'node_evidence';
            progress.startedAt = progress.startedAt || now;
            progress.completedAt = progress.completedAt || now;
            progress.verifiedAt = now;
            progress.lastEventAt = now;

            const [evt] = await RoadmapProgressEvent.create(
              [{
                ...ownerFilter(user),
                roadmapId: context.roadmap._id,
                roadmapVersionId: context.roadmap.activeRoadmapVersionId,
                nodeId: nid,
                eventType: fastTrackPlan.creditedNodeIds.includes(nid) ? 'fast_track_credited' : 'evidence_verified',
                fromState: prevState,
                toState: 'verified',
                evidenceItemId: liveItem._id,
                idempotencyKey: `reverify:${String(check._id)}:${nid}`.slice(0, 80),
                actorType: 'system',
                occurredAt: now,
              }],
              { session },
            );
            progress.lastEventId = evt._id;
            await progress.save({ session });
          }
        }
      }

      updatedObj = liveItem.toObject();
    });
  } finally {
    await session.endSession();
  }

  if (allLinkedNodeIds.length > 0 && context.roadmap?.activeRoadmapVersionId) {
    await refreshRoadmapEligibilityAfterMutation(user, context);
  }

  const portfolio = await computeAndPersistPortfolioReadiness(user, { triggerSource: 'evidence_reverified' });

  return {
    item: serializeEvidenceItem(updatedObj, lookups),
    portfolioReadiness: portfolio.snapshot,
  };
}

export async function updateEvidenceItem(user, evidenceId, input) {
  const item = await EvidenceItem.findOne({
    _id: evidenceId,
    ...ownerFilter(user),
    status: 'active',
  });

  if (!item) {
    throw new EvidenceError('Evidence item not found.', 404, 'EVIDENCE_NOT_FOUND');
  }

  if (input.title !== undefined) item.title = input.title;
  if (input.description !== undefined) item.description = input.description;
  if (input.roleContribution !== undefined) item.roleContribution = input.roleContribution;
  if (input.linkedSkillIds !== undefined) {
    item.linkedSkillIds = [...new Set(input.linkedSkillIds.map((s) => s.toLowerCase()))].sort();
  }

  let urlsChanged = false;
  if (input.referenceUrl !== undefined && input.referenceUrl !== (item.artifacts?.referenceUrl || '')) {
    item.artifacts.referenceUrl = input.referenceUrl;
    urlsChanged = true;
  }
  if (input.liveUrl !== undefined && input.liveUrl !== (item.artifacts?.liveUrl || '')) {
    item.artifacts.liveUrl = input.liveUrl;
    item.artifacts.liveUrlStatusCode = null;
    urlsChanged = true;
  }
  if (input.githubRepoUrl !== undefined && input.githubRepoUrl !== (item.artifacts?.github?.repoUrl || '')) {
    if (input.githubRepoUrl) {
      const parsed = parseGitHubRepoUrl(input.githubRepoUrl);
      item.artifacts.github = {
        ...(item.artifacts?.github?.toObject?.() || {}),
        repoUrl: parsed.ok ? parsed.canonicalUrl : input.githubRepoUrl,
        owner: parsed.ok ? parsed.owner : '',
        repo: parsed.ok ? parsed.repo : '',
      };
    } else {
      item.artifacts.github = null;
    }
    urlsChanged = true;
  }

  if (urlsChanged) {
    item.verification.tier = input.githubRepoUrl || item.artifacts?.referenceUrl || item.artifacts?.liveUrl
      ? 'artifact_submitted'
      : 'self_reported';
    item.verification.status = 'pending';
    item.verification.score = 0;
    item.verification.failureReasons = ['Links updated — run Re-verify to refresh verification signals.'];
  }

  await item.save();

  const context = await loadActiveEvidenceContext(user);
  const lookups = buildLookupMaps(context);
  const portfolio = await computeAndPersistPortfolioReadiness(user, { triggerSource: 'evidence_updated' });

  return {
    item: serializeEvidenceItem(item.toObject(), lookups),
    portfolioReadiness: portfolio.snapshot,
  };
}

export async function archiveEvidenceItem(user, evidenceId) {
  const item = await EvidenceItem.findOne({
    _id: evidenceId,
    ...ownerFilter(user),
    status: 'active',
  });

  if (!item) {
    throw new EvidenceError('Evidence item not found.', 404, 'EVIDENCE_NOT_FOUND');
  }

  item.status = 'archived';
  item.archivedAt = new Date();
  await item.save();

  const portfolio = await computeAndPersistPortfolioReadiness(user, { triggerSource: 'evidence_archived' });
  return {
    archived: true,
    id: String(item._id),
    portfolioReadiness: portfolio.snapshot,
  };
}

export async function getEvidenceSummary(user) {
  const context = await loadActiveEvidenceContext(user);
  const lookups = buildLookupMaps(context);

  const [portfolioResult, recentItems] = await Promise.all([
    computeAndPersistPortfolioReadiness(user, { triggerSource: 'summary_read' }),
    EvidenceItem.find({ ...ownerFilter(user), status: 'active' })
      .sort({ submittedAt: -1 })
      .limit(8)
      .lean(),
  ]);

  return {
    status: portfolioResult.status,
    role: context.role ? { roleId: context.role.roleId, title: context.role.title } : null,
    roadmapInitialized: Boolean(context.roadmap?.activeRoadmapVersionId),
    profileGithubUsername: context.profile?.githubUsername || '',
    verificationLadder: VERIFICATION_LADDER_STEPS,
    portfolioReadiness: portfolioResult.snapshot,
    recentItems: recentItems.map((doc) => serializeEvidenceItem(doc, lookups)),
  };
}

export async function listEvidenceItems(user, filters = {}) {
  const context = await loadActiveEvidenceContext(user);
  const lookups = buildLookupMaps(context);

  const query = { ...ownerFilter(user) };
  if (filters.status && filters.status !== 'all') {
    query.status = filters.status;
  } else if (!filters.status) {
    query.status = 'active';
  }
  if (filters.tier && filters.tier !== 'all') {
    query['verification.tier'] = filters.tier;
  }
  if (filters.verificationStatus && filters.verificationStatus !== 'all') {
    query['verification.status'] = filters.verificationStatus;
  }
  if (filters.type && filters.type !== 'all') {
    query.evidenceType = filters.type;
  }
  if (filters.nodeId) {
    query.linkedNodeIds = String(filters.nodeId).trim().toUpperCase();
  }
  if (filters.skillId) {
    query.linkedSkillIds = String(filters.skillId).trim().toLowerCase();
  }

  const [items, checks] = await Promise.all([
    EvidenceItem.find(query).sort({ submittedAt: -1, createdAt: -1 }).limit(100).lean(),
    EvidenceVerificationCheck.find(ownerFilter(user))
      .sort({ checkedAt: -1 })
      .limit(120)
      .lean(),
  ]);

  const serializedItems = items.map((doc) => serializeEvidenceItem(doc, lookups));
  const itemById = new Map(serializedItems.map((it) => [it.id, it]));

  // Build chronological Timeline entries (Founder Requirement 3)
  const timeline = [];
  for (const item of serializedItems) {
    const isAssessmentEvidence = item.evidenceType === 'assessment_result';
    timeline.push({
      eventId: `submitted:${item.id}`,
      eventType: isAssessmentEvidence
        ? 'assessment_verified'
        : (item.fastTrack.applied ? 'fast_track_project_verified' : 'evidence_submitted'),
      occurredAt: item.submittedAt,
      evidenceId: item.id,
      title: item.title,
      evidenceType: item.evidenceType,
      tier: item.verification.tier,
      tierLabel: item.verification.tierLabel,
      status: item.verification.status,
      score: item.verification.score,
      summary: isAssessmentEvidence
        ? (item.description.slice(0, 180) || `Assessment Verified (${item.verification.score}/100).`)
        : (item.fastTrack.applied
          ? `Verified GitHub project and fast-tracked ${item.fastTrack.creditedNodeIds.length} roadmap skill node(s).`
          : item.description.slice(0, 180)),
      linkedNodes: item.linkedNodes,
      linkedSkills: item.linkedSkills,
      creditedNodes: item.fastTrack.creditedNodes,
      githubRepoUrl: item.artifacts.github?.repoUrl || '',
      liveUrl: item.artifacts.liveUrl || '',
    });
  }

  for (const check of checks) {
    const parent = itemById.get(String(check.evidenceItemId));
    if (!parent) continue;
    // Include re-verification checks or Phase 9 assessment upgrades occurring after initial submission (> 5s delta)
    const submittedMs = new Date(parent.submittedAt).getTime();
    const checkedMs = new Date(check.checkedAt).getTime();
    const isAssessmentLink = check.checkType === 'assessment_link' && parent.evidenceType !== 'assessment_result';
    if (isAssessmentLink || Math.abs(checkedMs - submittedMs) > 5000) {
      timeline.push({
        eventId: `check:${String(check._id)}`,
        eventType: isAssessmentLink ? 'assessment_verified' : 'verification_recheck',
        occurredAt: check.checkedAt,
        evidenceId: parent.id,
        title: parent.title,
        evidenceType: parent.evidenceType,
        tier: check.resultingTier,
        tierLabel: getTierLabel(check.resultingTier),
        status: check.outcome,
        score: check.score,
        summary: isAssessmentLink
          ? `Project-Explanation Check passed (${check.score}/100) — upgraded to ${getTierLabel(check.resultingTier)}.`
          : (check.outcome === 'passed'
            ? `Re-verification passed (${check.score}/100) — ${getTierLabel(check.resultingTier)}.`
            : (check.failureReasons?.[0] || `Verification check recorded (${check.score}/100).`)),
        linkedNodes: parent.linkedNodes,
        linkedSkills: parent.linkedSkills,
        creditedNodes: [],
        githubRepoUrl: parent.artifacts.github?.repoUrl || '',
        liveUrl: parent.artifacts.liveUrl || '',
      });
    }
  }

  timeline.sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime());

  return {
    items: serializedItems,
    timeline,
    verificationLadder: VERIFICATION_LADDER_STEPS,
    totalCount: serializedItems.length,
  };
}

export async function getEvidenceItemDetail(user, evidenceId) {
  const item = await EvidenceItem.findOne({
    _id: evidenceId,
    ...ownerFilter(user),
  }).lean();

  if (!item) {
    throw new EvidenceError('Evidence item not found.', 404, 'EVIDENCE_NOT_FOUND');
  }

  const [context, checks] = await Promise.all([
    loadActiveEvidenceContext(user),
    EvidenceVerificationCheck.find({
      ...ownerFilter(user),
      evidenceItemId: item._id,
    }).sort({ checkedAt: -1 }).limit(20).lean(),
  ]);

  const lookups = buildLookupMaps(context);
  return {
    item: serializeEvidenceItem(item, lookups),
    checks: checks.map((c) => ({
      id: String(c._id),
      checkType: c.checkType,
      outcome: c.outcome,
      resultingTier: c.resultingTier,
      resultingTierLabel: getTierLabel(c.resultingTier),
      score: c.score,
      signals: c.signals || [],
      failureReasons: c.failureReasons || [],
      httpStatus: c.httpStatus ?? null,
      durationMs: c.durationMs || 0,
      checkedAt: c.checkedAt,
    })),
    verificationLadder: VERIFICATION_LADDER_STEPS,
  };
}

export async function listNodeEvidenceHistory(user, roadmapId, nodeId) {
  const normalizedNodeId = String(nodeId || '').trim().toUpperCase();
  const roadmap = await Roadmap.findOne({
    _id: roadmapId,
    ...ownerFilter(user),
  }).lean();

  if (!roadmap) {
    throw new EvidenceError('Roadmap not found.', 404, 'ROADMAP_NOT_FOUND');
  }

  const [context, canonicalItems, legacyItems] = await Promise.all([
    loadActiveEvidenceContext(user),
    EvidenceItem.find({
      ...ownerFilter(user),
      status: 'active',
      linkedNodeIds: normalizedNodeId,
    }).sort({ submittedAt: -1 }).lean(),
    RoadmapTaskEvidence.find({
      ...ownerFilter(user),
      roadmapId: roadmap._id,
      roadmapVersionId: roadmap.activeRoadmapVersionId,
      nodeId: normalizedNodeId,
      status: { $ne: 'rejected' },
    }).sort({ submittedAt: -1 }).lean(),
  ]);

  const lookups = buildLookupMaps(context);
  const linkedLegacyIds = new Set(
    canonicalItems.map((it) => (it.legacyTaskEvidenceId ? String(it.legacyTaskEvidenceId) : null)).filter(Boolean),
  );
  const canonicalIds = new Set(canonicalItems.map((it) => String(it._id)));

  const items = canonicalItems.map((doc) => serializeEvidenceItem(doc, lookups));

  // Merge any older Phase 3/4 RoadmapTaskEvidence records that predate EvidenceItem
  for (const legacy of legacyItems) {
    if (linkedLegacyIds.has(String(legacy._id))) continue;
    if (legacy.evidenceItemId && canonicalIds.has(String(legacy.evidenceItemId))) continue;
    const tier = legacy.verificationTier || (legacy.referenceUrl ? 'artifact_submitted' : 'self_reported');
    items.push({
      id: `legacy:${String(legacy._id)}`,
      isLegacy: true,
      roleId: roadmap.roleId,
      evidenceType: legacy.evidenceType === 'artifact_reference' ? 'artifact_link' : 'learning_note',
      sourceFlow: 'node_activity',
      title: lookups.nodeTitlesById.get(normalizedNodeId) || normalizedNodeId,
      description: legacy.description,
      roleContribution: '',
      linkedNodeIds: [normalizedNodeId],
      linkedNodes: [{ nodeId: normalizedNodeId, title: lookups.nodeTitlesById.get(normalizedNodeId) || normalizedNodeId }],
      linkedSkillIds: [],
      linkedSkills: [],
      artifacts: {
        referenceUrl: legacy.referenceUrl || '',
        liveUrl: '',
        liveUrlStatusCode: null,
        github: null,
        screenshots: [],
      },
      verification: {
        tier,
        tierLabel: getTierLabel(tier),
        status: 'passed',
        score: tier === 'artifact_submitted' ? 50 : 35,
        checkedAt: legacy.submittedAt,
        passedSignals: [tier === 'artifact_submitted' ? 'Public link recorded' : 'Learning summary recorded'],
        failureReasons: [],
        verifierVersion: 1,
      },
      fastTrack: {
        applied: false,
        creditedNodeIds: [],
        creditedNodes: [],
        creditedSkillIds: [],
        skippedReasons: [],
        appliedAt: null,
      },
      status: 'active',
      submittedAt: legacy.submittedAt,
      updatedAt: legacy.updatedAt || legacy.submittedAt,
    });
  }

  items.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());

  const highestTier = items.reduce(
    (best, item) => getHigherTier(best, item.verification?.tier || 'none'),
    'none',
  );

  return {
    nodeId: normalizedNodeId,
    nodeTitle: lookups.nodeTitlesById.get(normalizedNodeId) || normalizedNodeId,
    highestTier,
    highestTierLabel: getTierLabel(highestTier),
    verificationLadder: VERIFICATION_LADDER_STEPS,
    items,
  };
}
