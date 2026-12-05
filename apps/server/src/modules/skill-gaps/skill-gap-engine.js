/**
 * Phase 6 — Pure Deterministic Skill Gap Engine
 *
 * Zero database or network dependencies. All calculations are deterministic,
 * role-agnostic, and derived strictly from persisted RoleSkillRequirements,
 * Skill catalog records, Roadmap graph dependencies, Roadmap progress/evidence,
 * CareerProfile claimed strengths, and active Resume claimed skills.
 */

import { getHigherTier, isSystemOrHigherTier } from '../evidence/evidence-verifier.engine.js';

export const SKILL_GAP_ENGINE_VERSION = 2;
export const PHASE_7_CONTRACT_VERSION = 1;

const REQUIREMENT_TYPE_WEIGHT = {
  core: 3.0,
  important: 2.0,
  optional: 1.0,
};

const REQUIREMENT_TYPE_RANK = {
  core: 0,
  important: 1,
  optional: 2,
};

const PRIORITY_BUCKET_RANK = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

const GAP_STATUS_SORT_RANK = {
  in_progress: 0,
  missing: 1,
  claimed_unverified: 2,
};

const EVIDENCE_STATE_RANK = {
  none: 0,
  in_progress: 1,
  completed: 2,
  verified: 3,
};

/**
 * Normalizes a free-text skill label into a canonical lookup key without
 * fabricating fuzzy guesses. Handles common punctuation differences like
 * "Node.js" -> "nodejs", "C++" -> "c++", "REST APIs" -> "rest apis".
 */
export function normalizeSkillToken(value) {
  if (typeof value !== 'string') return '';
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function compactSkillToken(value) {
  return normalizeSkillToken(value).replace(/[\s._/-]+/g, '');
}

/**
 * Deterministic weight for a role skill requirement based solely on
 * requirementType (core/important/optional) and priority (1 = highest .. 5 = lowest).
 */
export function calculateRequirementWeight(requirementType, requirementPriority) {
  const base = REQUIREMENT_TYPE_WEIGHT[requirementType] ?? 1.0;
  const clampedPriority = Math.min(5, Math.max(1, Number(requirementPriority) || 3));
  // Priority 1 => 1.00x, Priority 2 => 0.90x, Priority 3 => 0.80x, Priority 4 => 0.70x, Priority 5 => 0.60x
  const priorityMultiplier = 1 - ((clampedPriority - 1) * 0.1);
  return Math.round(base * priorityMultiplier * 100) / 100;
}

/**
 * Maps requirementType + numeric priority (1..5) to a human-readable priority tier.
 */
export function derivePriorityTier(requirementType, requirementPriority) {
  const p = Math.min(5, Math.max(1, Number(requirementPriority) || 3));
  if (requirementType === 'core' && p <= 2) return 'critical';
  if (requirementType === 'core' || (requirementType === 'important' && p <= 2)) return 'high';
  if (requirementType === 'important' || (requirementType === 'optional' && p <= 2)) return 'medium';
  return 'low';
}

function roundOneDecimal(value) {
  return Math.round(value * 10) / 10;
}

function formatImpactLabel(percentagePoints) {
  const rounded = roundOneDecimal(percentagePoints);
  return `+${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)}% readiness`;
}

/**
 * Builds deterministic exact-match lookup tables from the canonical Skill catalog.
 */
function buildSkillLookup(skills = []) {
  const byId = new Map();
  const byNormalized = new Map();
  const byCompact = new Map();

  for (const skill of skills) {
    if (!skill?.skillId) continue;
    const skillId = String(skill.skillId).trim().toLowerCase();
    byId.set(skillId, skill);

    const candidates = [
      skill.skillId,
      skill.normalizedName,
      skill.name,
      ...(Array.isArray(skill.aliases) ? skill.aliases : []),
    ];

    for (const candidate of candidates) {
      const normalized = normalizeSkillToken(candidate);
      if (normalized && !byNormalized.has(normalized)) {
        byNormalized.set(normalized, skill);
      }
      const compact = compactSkillToken(candidate);
      if (compact && compact.length >= 2 && !byCompact.has(compact)) {
        byCompact.set(compact, skill);
      }
    }
  }

  return {
    byId,
    resolve(rawValue) {
      const normalized = normalizeSkillToken(rawValue);
      if (!normalized) return null;
      if (byId.has(normalized)) return byId.get(normalized);
      if (byNormalized.has(normalized)) return byNormalized.get(normalized);
      const compact = compactSkillToken(rawValue);
      if (compact && byCompact.has(compact)) return byCompact.get(compact);
      return null;
    },
  };
}

/**
 * Extracts and deduplicates Claimed Skills from CareerProfile.strengths and
 * active Resume drafts (excluding roadmap-provenance imports so claimed and
 * evidenced stay strictly separated).
 */
export function extractClaimedSkills({ profile = null, resumes = [], skillLookup }) {
  const matchedBySkillId = new Map();
  const unmatchedByNormalized = new Map();

  const recordClaim = (rawValue, sourceMeta) => {
    const cleaned = typeof rawValue === 'string' ? rawValue.trim() : '';
    if (!cleaned) return;

    const resolved = skillLookup.resolve(cleaned);
    if (resolved) {
      const skillId = String(resolved.skillId).trim().toLowerCase();
      if (!matchedBySkillId.has(skillId)) {
        matchedBySkillId.set(skillId, {
          skillId,
          skillName: resolved.name || skillId,
          category: resolved.category || 'General',
          sources: [],
          sourceKeys: new Set(),
        });
      }
      const entry = matchedBySkillId.get(skillId);
      const dedupeKey = `${sourceMeta.sourceType}:${sourceMeta.resumeId || 'profile'}:${normalizeSkillToken(cleaned)}`;
      if (!entry.sourceKeys.has(dedupeKey)) {
        entry.sourceKeys.add(dedupeKey);
        entry.sources.push({
          sourceType: sourceMeta.sourceType,
          label: sourceMeta.label,
          resumeId: sourceMeta.resumeId || null,
          rawValue: cleaned,
        });
      }
      return;
    }

    const norm = normalizeSkillToken(cleaned);
    if (!unmatchedByNormalized.has(norm)) {
      unmatchedByNormalized.set(norm, {
        skillId: null,
        skillName: cleaned,
        category: 'Unmapped claim',
        sources: [],
        sourceKeys: new Set(),
      });
    }
    const entry = unmatchedByNormalized.get(norm);
    const dedupeKey = `${sourceMeta.sourceType}:${sourceMeta.resumeId || 'profile'}:${norm}`;
    if (!entry.sourceKeys.has(dedupeKey)) {
      entry.sourceKeys.add(dedupeKey);
      entry.sources.push({
        sourceType: sourceMeta.sourceType,
        label: sourceMeta.label,
        resumeId: sourceMeta.resumeId || null,
        rawValue: cleaned,
      });
    }
  };

  if (Array.isArray(profile?.strengths)) {
    for (const strength of profile.strengths) {
      recordClaim(strength, {
        sourceType: 'profile',
        label: 'Career Profile',
        resumeId: null,
      });
    }
  }

  for (const resume of Array.isArray(resumes) ? resumes : []) {
    if (!resume || resume.status === 'archived') continue;
    const resumeId = resume._id ? String(resume._id) : (resume.id ? String(resume.id) : null);
    const resumeLabel = resume.title ? `Resume: ${resume.title}` : 'Active Resume';
    const skills = Array.isArray(resume.draftContent?.skills) ? resume.draftContent.skills : [];

    for (const skillItem of skills) {
      // Only treat user-entered or profile-prefilled resume skills as claimed skills.
      // Roadmap-imported resume items are derived from evidenced roadmap progress.
      if (skillItem?.sourceKind === 'roadmap') continue;
      recordClaim(skillItem?.name, {
        sourceType: 'resume',
        label: resumeLabel,
        resumeId,
      });
    }
  }

  return { matchedBySkillId, unmatchedByNormalized };
}

function summarizeEffortEstimate(nodes = []) {
  const available = nodes
    .map((node) => node?.effortEstimate)
    .filter((est) => est && (est.status === 'known' || est.status === 'available') && est.unit);

  if (!available.length) {
    return { status: 'unavailable', min: null, max: null, unit: null };
  }

  const unit = available[0].unit;
  const sameUnit = available.filter((est) => est.unit === unit);
  const minSum = sameUnit.reduce((acc, est) => acc + (Number(est.min) || 0), 0);
  const maxSum = sameUnit.reduce((acc, est) => acc + (Number(est.max) || Number(est.min) || 0), 0);

  return {
    status: 'available',
    min: minSum,
    max: Math.max(minSum, maxSum),
    unit,
  };
}

function pickRecommendedEvidenceType(nodes = []) {
  const entries = [];
  for (const node of nodes) {
    if (Array.isArray(node?.requiredEvidence)) {
      entries.push(...node.requiredEvidence);
    } else if (node?.requiredEvidence) {
      entries.push(node.requiredEvidence);
    }
  }
  for (const item of entries) {
    if (item?.artifactRequired || item?.evidenceType === 'artifact_reference') {
      return 'artifact_reference';
    }
  }
  for (const item of entries) {
    if (item?.evidenceType === 'self_report') {
      return 'self_report';
    }
  }
  return 'none';
}

function buildGapReason({
  requirementType,
  status,
  isClaimed,
  claimedSources,
  dependency,
  evidenceExpectation,
}) {
  const roleLabel = requirementType === 'core'
    ? 'Core role requirement'
    : requirementType === 'important'
      ? 'Important role requirement'
      : 'Optional role requirement';

  if (status === 'in_progress') {
    if (dependency.status === 'blocked' && dependency.blockingSkills.length > 0) {
      return `${roleLabel} currently in progress; complete prerequisite ${dependency.blockingSkills[0]} to finish verification.`;
    }
    return `${roleLabel} is actively in progress on your roadmap; complete its evidence requirements to confirm readiness.`;
  }

  if (status === 'claimed_unverified' && isClaimed) {
    const sourceNames = [...new Set(claimedSources.map((s) => (s.sourceType === 'profile' ? 'Profile' : 'Resume')))];
    const sourceText = sourceNames.join(' & ');
    if (dependency.status === 'blocked' && dependency.blockingSkills.length > 0) {
      return `Claimed on ${sourceText}, not yet evidenced on your roadmap; blocked by ${dependency.blockingSkills.slice(0, 2).join(', ')}.`;
    }
    const proofHint = evidenceExpectation ? ` Prove via: ${evidenceExpectation}` : '';
    return `${roleLabel} claimed on ${sourceText}, but lacks verified roadmap evidence.${proofHint}`.slice(0, 480);
  }

  if (dependency.status === 'blocked' && dependency.blockingSkills.length > 0) {
    return `${roleLabel} not yet claimed or evidenced; depends on ${dependency.blockingSkills.slice(0, 2).join(', ')} first.`;
  }

  if (dependency.status === 'roadmap_pending') {
    return `${roleLabel} not yet claimed or evidenced; initialize your role roadmap to begin building proof.`;
  }

  return `${roleLabel} with no claimed experience or roadmap evidence yet; prerequisites are satisfied to start now.`;
}

function buildDependencyInfo({
  linkedNodes,
  nodeById,
  incomingPrereqEdgesByTarget,
  progressByNodeId,
  skillById,
  roadmapInitialized,
}) {
  const linkedNodeIds = linkedNodes.map((n) => n.nodeId);

  if (!linkedNodes.length) {
    return {
      status: roadmapInitialized ? 'ready' : 'roadmap_pending',
      blockingNodeIds: [],
      blockingNodeTitles: [],
      blockingSkills: [],
      linkedNodeIds: [],
      summary: roadmapInitialized
        ? 'No prerequisite nodes required'
        : 'Initialize roadmap to track node dependencies',
    };
  }

  const blockingNodeIdSet = new Set();
  const blockingTitleList = [];
  const blockingSkillSet = new Set();

  for (const node of linkedNodes) {
    const progress = progressByNodeId.get(node.nodeId);

    // Prefer persisted graph-validated blockedBy if roadmap progress exists;
    // otherwise inspect incoming required_prerequisite edges directly from the role graph.
    if (roadmapInitialized && progress && Array.isArray(progress.blockedBy) && progress.blockedBy.length > 0) {
      for (const prereqNodeId of progress.blockedBy) {
        if (!blockingNodeIdSet.has(prereqNodeId)) {
          blockingNodeIdSet.add(prereqNodeId);
          const prereqNode = nodeById.get(prereqNodeId);
          const title = prereqNode?.title || prereqNodeId;
          blockingTitleList.push(title);
          const skillName = prereqNode?.skillId ? skillById.get(prereqNode.skillId)?.name : null;
          blockingSkillSet.add(skillName || title);
        }
      }
      continue;
    }

    const incomingEdges = incomingPrereqEdgesByTarget.get(node.nodeId) || [];
    for (const edge of incomingEdges) {
      const prereqNodeId = edge.sourceNodeId;
      const prereqProgress = progressByNodeId.get(prereqNodeId);
      const prereqState = prereqProgress?.state || 'locked';
      const requiredState = edge.prerequisiteState || 'completed';
      const satisfied = requiredState === 'verified'
        ? prereqState === 'verified'
        : prereqState === 'completed' || prereqState === 'verified';

      if (!satisfied && !blockingNodeIdSet.has(prereqNodeId)) {
        blockingNodeIdSet.add(prereqNodeId);
        const prereqNode = nodeById.get(prereqNodeId);
        const title = prereqNode?.title || prereqNodeId;
        blockingTitleList.push(title);
        const skillName = prereqNode?.skillId ? skillById.get(prereqNode.skillId)?.name : null;
        blockingSkillSet.add(skillName || title);
      }
    }
  }

  const blockingNodeIds = [...blockingNodeIdSet];
  const blockingSkills = [...blockingSkillSet];

  if (blockingNodeIds.length > 0) {
    const preview = blockingSkills.slice(0, 2).join(', ');
    const overflow = blockingSkills.length > 2 ? ` +${blockingSkills.length - 2} more` : '';
    return {
      status: 'blocked',
      blockingNodeIds,
      blockingNodeTitles: blockingTitleList,
      blockingSkills,
      linkedNodeIds,
      summary: `Requires ${preview}${overflow}`,
    };
  }

  if (!roadmapInitialized) {
    return {
      status: 'roadmap_pending',
      blockingNodeIds: [],
      blockingNodeTitles: [],
      blockingSkills: [],
      linkedNodeIds,
      summary: 'Ready once roadmap is initialized',
    };
  }

  return {
    status: 'ready',
    blockingNodeIds: [],
    blockingNodeTitles: [],
    blockingSkills: [],
    linkedNodeIds,
    summary: 'No unmet prerequisites',
  };
}

/**
 * Pure entry point: compares a user's Claimed Skills and Evidenced Skills against
 * the active Role's RoleSkillRequirements and RoleRoadmap graph.
 */
export function computeSkillGapAnalysis({
  role,
  rolePathVersionId,
  requirements = [],
  skills = [],
  profile = null,
  resumes = [],
  roadmapInitialized = false,
  roadmapNodes = [],
  roadmapEdges = [],
  nodeProgress = [],
  taskEvidence = [],
  evidenceItems = [],
}) {
  const skillLookup = buildSkillLookup(skills);
  const { matchedBySkillId, unmatchedByNormalized } = extractClaimedSkills({
    profile,
    resumes,
    skillLookup,
  });

  // Index roadmap graph & progress
  const nodeById = new Map();
  const nodesBySkillId = new Map();
  const nodesByRequirementId = new Map();
  for (const node of roadmapNodes) {
    if (!node?.nodeId) continue;
    const nodeId = String(node.nodeId).trim().toUpperCase();
    const normalizedNode = { ...node, nodeId };
    nodeById.set(nodeId, normalizedNode);

    if (node.skillId) {
      const sid = String(node.skillId).trim().toLowerCase();
      if (!nodesBySkillId.has(sid)) nodesBySkillId.set(sid, []);
      nodesBySkillId.get(sid).push(normalizedNode);
    }
    if (node.roleSkillRequirementId) {
      const reqKey = String(node.roleSkillRequirementId);
      if (!nodesByRequirementId.has(reqKey)) nodesByRequirementId.set(reqKey, []);
      nodesByRequirementId.get(reqKey).push(normalizedNode);
    }
  }

  const incomingPrereqEdgesByTarget = new Map();
  for (const edge of roadmapEdges) {
    if (edge?.edgeType !== 'required_prerequisite') continue;
    const target = String(edge.targetNodeId || '').trim().toUpperCase();
    const source = String(edge.sourceNodeId || '').trim().toUpperCase();
    if (!target || !source) continue;
    if (!incomingPrereqEdgesByTarget.has(target)) incomingPrereqEdgesByTarget.set(target, []);
    incomingPrereqEdgesByTarget.get(target).push({
      ...edge,
      sourceNodeId: source,
      targetNodeId: target,
    });
  }

  const progressByNodeId = new Map();
  for (const progress of nodeProgress) {
    if (!progress?.nodeId) continue;
    progressByNodeId.set(String(progress.nodeId).trim().toUpperCase(), progress);
  }

  const acceptedEvidenceCountByNodeId = new Map();
  for (const ev of taskEvidence) {
    if (!ev?.nodeId || ev.status === 'rejected') continue;
    const nid = String(ev.nodeId).trim().toUpperCase();
    acceptedEvidenceCountByNodeId.set(nid, (acceptedEvidenceCountByNodeId.get(nid) || 0) + 1);
  }

  // Index Phase 8 canonical EvidenceItems by nodeId and skillId
  const evidenceItemsByNodeId = new Map();
  const evidenceItemsBySkillId = new Map();
  for (const item of evidenceItems) {
    if (!item || item.status === 'archived') continue;
    for (const nid of item.linkedNodeIds || []) {
      const upper = String(nid || '').trim().toUpperCase();
      if (!upper) continue;
      if (!evidenceItemsByNodeId.has(upper)) evidenceItemsByNodeId.set(upper, []);
      evidenceItemsByNodeId.get(upper).push(item);
    }
    for (const sid of item.linkedSkillIds || []) {
      const lower = String(sid || '').trim().toLowerCase();
      if (!lower) continue;
      if (!evidenceItemsBySkillId.has(lower)) evidenceItemsBySkillId.set(lower, []);
      evidenceItemsBySkillId.get(lower).push(item);
    }
  }

  // Deduplicate role requirements by skillId (defensive) and compute total readiness weight
  const uniqueRequirements = [];
  const seenReqSkills = new Set();
  for (const req of requirements) {
    if (!req?.skillId) continue;
    const sid = String(req.skillId).trim().toLowerCase();
    if (seenReqSkills.has(sid)) continue;
    seenReqSkills.add(sid);
    uniqueRequirements.push({
      ...req,
      skillId: sid,
      weightPoints: calculateRequirementWeight(req.requirementType, req.priority),
    });
  }

  const totalWeightPoints = uniqueRequirements.reduce((acc, req) => acc + req.weightPoints, 0);
  const safeTotalWeight = totalWeightPoints > 0 ? totalWeightPoints : 1;

  const evidencedSkills = [];
  const rawGaps = [];
  const requiredSkillIdSet = new Set(uniqueRequirements.map((r) => r.skillId));
  const evidencedSkillIdSet = new Set();

  let evidencedWeight = 0;
  let verifiedWeight = 0;
  let verifiedSkillCount = 0;
  let selfReportedSkillCount = 0;
  let claimedOrEvidencedWeight = 0;
  let inProgressCount = 0;
  let claimedUnverifiedCount = 0;
  let missingCount = 0;

  for (const req of uniqueRequirements) {
    const skillMeta = skillLookup.byId.get(req.skillId) || null;
    const skillName = skillMeta?.name || req.skillId;
    const category = skillMeta?.category || 'General';
    const percentagePoints = roundOneDecimal((req.weightPoints / safeTotalWeight) * 100);

    // Find all roadmap nodes linked to this role requirement (by requirementId or skillId)
    const linkedNodeMap = new Map();
    const byReq = req._id ? (nodesByRequirementId.get(String(req._id)) || []) : [];
    const bySkill = nodesBySkillId.get(req.skillId) || [];
    for (const node of [...byReq, ...bySkill]) {
      linkedNodeMap.set(node.nodeId, node);
    }
    const linkedNodes = [...linkedNodeMap.values()];

    // Evaluate authoritative Evidenced status from RoadmapNodeProgress + EvidenceItem + RoadmapTaskEvidence
    let strongestEvidenceState = 'none';
    let highestVerificationTier = 'none';
    const completedNodeIds = [];
    const linkedEvidenceIdSet = new Set();
    let legacyEvidenceCount = 0;

    for (const node of linkedNodes) {
      const progress = progressByNodeId.get(node.nodeId);
      const state = progress?.state || 'locked';
      legacyEvidenceCount += acceptedEvidenceCountByNodeId.get(node.nodeId) || 0;

      const nodeEvItems = evidenceItemsByNodeId.get(node.nodeId) || [];
      for (const evItem of nodeEvItems) {
        if (evItem._id || evItem.id) linkedEvidenceIdSet.add(String(evItem._id || evItem.id));
        highestVerificationTier = getHigherTier(highestVerificationTier, evItem.verification?.tier || 'self_reported');
      }

      if (progress?.highestEvidenceTier && progress.highestEvidenceTier !== 'none') {
        highestVerificationTier = getHigherTier(highestVerificationTier, progress.highestEvidenceTier);
      }

      if (state === 'verified') {
        strongestEvidenceState = 'verified';
        highestVerificationTier = getHigherTier(highestVerificationTier, 'system_verified');
        completedNodeIds.push(node.nodeId);
      } else if (state === 'completed') {
        if (EVIDENCE_STATE_RANK.completed > EVIDENCE_STATE_RANK[strongestEvidenceState]) {
          strongestEvidenceState = 'completed';
        }
        highestVerificationTier = getHigherTier(highestVerificationTier, 'self_reported');
        completedNodeIds.push(node.nodeId);
      } else if (state === 'in_progress') {
        if (EVIDENCE_STATE_RANK.in_progress > EVIDENCE_STATE_RANK[strongestEvidenceState]) {
          strongestEvidenceState = 'in_progress';
        }
      }
    }

    // Also evaluate direct skill-linked EvidenceItems (e.g., System-Verified GitHub project proofs)
    const directSkillItems = evidenceItemsBySkillId.get(req.skillId) || [];
    for (const evItem of directSkillItems) {
      if (evItem._id || evItem.id) linkedEvidenceIdSet.add(String(evItem._id || evItem.id));
      const itemTier = evItem.verification?.tier || 'self_reported';
      highestVerificationTier = getHigherTier(highestVerificationTier, itemTier);
      if (isSystemOrHigherTier(itemTier)) {
        strongestEvidenceState = 'verified';
      }
    }

    const acceptedEvidenceCount = Math.max(legacyEvidenceCount, linkedEvidenceIdSet.size);
    const claimedEntry = matchedBySkillId.get(req.skillId) || null;
    const isClaimed = Boolean(claimedEntry);
    const claimedSources = claimedEntry ? claimedEntry.sources : [];
    const isEvidenced = strongestEvidenceState === 'completed' || strongestEvidenceState === 'verified';

    if (isEvidenced) {
      const effectiveTier = highestVerificationTier !== 'none'
        ? highestVerificationTier
        : (strongestEvidenceState === 'verified' ? 'system_verified' : 'self_reported');
      const isVerifiedTier = isSystemOrHigherTier(effectiveTier) || strongestEvidenceState === 'verified';

      evidencedSkillIdSet.add(req.skillId);
      evidencedWeight += req.weightPoints;
      claimedOrEvidencedWeight += req.weightPoints;
      if (isVerifiedTier) {
        verifiedWeight += req.weightPoints;
        verifiedSkillCount += 1;
      } else {
        selfReportedSkillCount += 1;
      }

      evidencedSkills.push({
        skillId: req.skillId,
        skillName,
        category,
        requirementType: req.requirementType,
        evidenceStatus: isVerifiedTier ? 'verified' : strongestEvidenceState,
        verificationTier: effectiveTier,
        acceptedEvidenceCount,
        linkedEvidenceItemIds: [...linkedEvidenceIdSet],
        completedNodeIds,
        isAlsoClaimed: isClaimed,
        readinessContribution: percentagePoints,
      });
      continue;
    }

    if (isClaimed) {
      claimedOrEvidencedWeight += req.weightPoints;
    }

    let gapStatus;
    if (strongestEvidenceState === 'in_progress') {
      gapStatus = 'in_progress';
      inProgressCount += 1;
    } else if (isClaimed) {
      gapStatus = 'claimed_unverified';
      claimedUnverifiedCount += 1;
    } else {
      gapStatus = 'missing';
      missingCount += 1;
    }

    const dependency = buildDependencyInfo({
      linkedNodes,
      nodeById,
      incomingPrereqEdgesByTarget,
      progressByNodeId,
      skillById: skillLookup.byId,
      roadmapInitialized,
    });

    const priority = derivePriorityTier(req.requirementType, req.priority);
    const reason = buildGapReason({
      requirementType: req.requirementType,
      status: gapStatus,
      isClaimed,
      claimedSources,
      dependency,
      evidenceExpectation: req.evidenceExpectation || '',
    });

    const effortEstimate = summarizeEffortEstimate(linkedNodes);
    const recommendedEvidenceType = pickRecommendedEvidenceType(linkedNodes);

    let actionEligibility = 'ready_now';
    if (!roadmapInitialized) {
      actionEligibility = 'needs_roadmap_init';
    } else if (gapStatus === 'in_progress') {
      actionEligibility = 'continue_active';
    } else if (dependency.status === 'blocked') {
      actionEligibility = 'blocked_by_dependency';
    }

    // Deterministic impact & urgency scores (0..100) for Phase 7 Next Best Action consumption
    const impactScore = Math.min(100, Math.round(
      (req.weightPoints / 3.0) * 70 + Math.min(30, percentagePoints),
    ));
    const urgencyScore = Math.min(100, Math.round(
      (3 - (PRIORITY_BUCKET_RANK[priority] ?? 3)) * 22
      + (actionEligibility === 'continue_active' ? 25 : actionEligibility === 'ready_now' ? 18 : 4)
      + (gapStatus === 'claimed_unverified' ? 6 : 0),
    ));

    rawGaps.push({
      skillId: req.skillId,
      skillName,
      category,
      requirementType: req.requirementType,
      requirementPriority: req.priority,
      priority,
      priorityRank: 0, // assigned after deterministic sort
      status: gapStatus,
      isClaimed,
      claimedSources,
      isEvidenced: false,
      evidenceStatus: strongestEvidenceState,
      evidenceExpectation: req.evidenceExpectation || '',
      reason,
      dependency,
      readinessImpact: {
        weightPoints: req.weightPoints,
        percentagePoints,
        label: formatImpactLabel(percentagePoints),
      },
      phase7Signal: {
        actionEligibility,
        targetNodeIds: dependency.linkedNodeIds,
        blockingNodeIds: dependency.blockingNodeIds,
        prerequisiteCount: dependency.blockingNodeIds.length,
        effortEstimate,
        impactScore,
        urgencyScore,
        recommendedEvidenceType,
      },
    });
  }

  // Deterministic prioritization:
  // 1. Priority tier (critical -> high -> medium -> low)
  // 2. Unblocked / in-progress before dependency-blocked
  // 3. Requirement type (core -> important -> optional)
  // 4. Requirement numeric priority (1 -> 5)
  // 5. Gap status (in_progress -> missing -> claimed_unverified)
  // 6. Readiness impact descending, then alphabetical skillName
  rawGaps.sort((a, b) => {
    const tierDiff = (PRIORITY_BUCKET_RANK[a.priority] ?? 9) - (PRIORITY_BUCKET_RANK[b.priority] ?? 9);
    if (tierDiff !== 0) return tierDiff;

    const aBlocked = a.dependency.status === 'blocked' ? 1 : 0;
    const bBlocked = b.dependency.status === 'blocked' ? 1 : 0;
    if (aBlocked !== bBlocked) return aBlocked - bBlocked;

    const typeDiff = (REQUIREMENT_TYPE_RANK[a.requirementType] ?? 9) - (REQUIREMENT_TYPE_RANK[b.requirementType] ?? 9);
    if (typeDiff !== 0) return typeDiff;

    const reqPrioDiff = a.requirementPriority - b.requirementPriority;
    if (reqPrioDiff !== 0) return reqPrioDiff;

    const statusDiff = (GAP_STATUS_SORT_RANK[a.status] ?? 9) - (GAP_STATUS_SORT_RANK[b.status] ?? 9);
    if (statusDiff !== 0) return statusDiff;

    const impactDiff = b.readinessImpact.weightPoints - a.readinessImpact.weightPoints;
    if (impactDiff !== 0) return impactDiff;

    return a.skillName.localeCompare(b.skillName);
  });

  const gaps = rawGaps.map((gap, index) => ({
    ...gap,
    priorityRank: index + 1,
  }));

  evidencedSkills.sort((a, b) => {
    const typeDiff = (REQUIREMENT_TYPE_RANK[a.requirementType] ?? 9) - (REQUIREMENT_TYPE_RANK[b.requirementType] ?? 9);
    if (typeDiff !== 0) return typeDiff;
    return a.skillName.localeCompare(b.skillName);
  });

  const claimedMatched = [...matchedBySkillId.values()]
    .map((entry) => ({
      skillId: entry.skillId,
      skillName: entry.skillName,
      category: entry.category,
      matchedRoleRequirement: requiredSkillIdSet.has(entry.skillId),
      isEvidenced: evidencedSkillIdSet.has(entry.skillId),
      sources: entry.sources,
    }))
    .sort((a, b) => Number(b.matchedRoleRequirement) - Number(a.matchedRoleRequirement) || a.skillName.localeCompare(b.skillName));

  const claimedUnmatched = [...unmatchedByNormalized.values()]
    .map((entry) => ({
      skillId: null,
      skillName: entry.skillName,
      category: entry.category,
      matchedRoleRequirement: false,
      isEvidenced: false,
      sources: entry.sources,
    }))
    .sort((a, b) => a.skillName.localeCompare(b.skillName));

  const readinessScore = totalWeightPoints > 0
    ? Math.round((evidencedWeight / totalWeightPoints) * 100)
    : 0;
  const verifiedReadinessScore = totalWeightPoints > 0
    ? Math.round((verifiedWeight / totalWeightPoints) * 100)
    : 0;
  const claimedCoverageScore = totalWeightPoints > 0
    ? Math.round((claimedOrEvidencedWeight / totalWeightPoints) * 100)
    : 0;

  const unblockedGapCount = gaps.filter((g) => g.dependency.status !== 'blocked').length;

  const phase7Input = {
    contractVersion: PHASE_7_CONTRACT_VERSION,
    roleId: role?.roleId || '',
    rolePathVersionId: String(rolePathVersionId || ''),
    roadmapInitialized: Boolean(roadmapInitialized),
    readinessScore,
    unblockedGapCount,
    activeGapCount: inProgressCount,
    claimedUnverifiedCount,
    candidateTargets: gaps.map((gap) => ({
      skillId: gap.skillId,
      skillName: gap.skillName,
      priority: gap.priority,
      priorityRank: gap.priorityRank,
      gapStatus: gap.status,
      actionEligibility: gap.phase7Signal.actionEligibility,
      targetNodeIds: gap.phase7Signal.targetNodeIds,
      blockingNodeIds: gap.phase7Signal.blockingNodeIds,
      readinessImpactPoints: gap.readinessImpact.percentagePoints,
      impactScore: gap.phase7Signal.impactScore,
      urgencyScore: gap.phase7Signal.urgencyScore,
      effortEstimate: gap.phase7Signal.effortEstimate,
    })),
  };

  return {
    engineVersion: SKILL_GAP_ENGINE_VERSION,
    summary: {
      totalRequiredSkills: uniqueRequirements.length,
      evidencedCount: evidencedSkills.length,
      verifiedSkillCount,
      selfReportedSkillCount,
      inProgressCount,
      claimedUnverifiedCount,
      missingCount,
      totalGapCount: gaps.length,
      unblockedGapCount,
      readinessScore,
      verifiedReadinessScore,
      claimedCoverageScore,
      totalWeightPoints: Math.round(totalWeightPoints * 100) / 100,
    },
    evidencedSkills,
    claimedSkills: {
      matched: claimedMatched,
      unmatched: claimedUnmatched,
    },
    gaps,
    phase7Input,
  };
}
