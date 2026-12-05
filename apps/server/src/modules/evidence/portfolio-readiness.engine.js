import { TIER_RANK, getHigherTier, isSystemOrHigherTier } from './evidence-verifier.engine.js';

export const PORTFOLIO_READINESS_ENGINE_VERSION = 1;

const BAND_THRESHOLDS = Object.freeze([
  { min: 75, band: 'interview_ready', label: 'Interview-Ready Portfolio' },
  { min: 40, band: 'portfolio_emerging', label: 'Portfolio Emerging' },
  { min: 1, band: 'building_proof', label: 'Building Proof' },
  { min: 0, band: 'not_started', label: 'Not Started' },
]);

function resolveBand(score, hasAnyProof) {
  if (!hasAnyProof || score <= 0) {
    return { band: 'not_started', label: 'Not Started' };
  }
  const found = BAND_THRESHOLDS.find((entry) => score >= entry.min);
  return found ? { band: found.band, label: found.label } : { band: 'not_started', label: 'Not Started' };
}

function clampPercent(value) {
  return Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
}

function pillarStatus(score) {
  if (score >= 75) return 'strong';
  if (score > 0) return 'in_progress';
  return 'missing';
}

function tierCreditForCoreSkill(tier) {
  if (tier === 'externally_validated' || tier === 'system_verified') return 1.0;
  if (tier === 'artifact_submitted') return 0.7;
  if (tier === 'self_reported') return 0.45;
  return 0;
}

export function computePortfolioReadiness({
  roleId = '',
  roleTitle = '',
  roleRequirements = [],
  evidenceItems = [],
  nodeProgressList = [],
  roadmapNodes = [],
} = {}) {
  const activeEvidence = evidenceItems.filter((item) => item && item.status !== 'archived');

  const nodeById = new Map(
    roadmapNodes.map((node) => [String(node.nodeId || '').toUpperCase(), node]),
  );
  const progressByNodeId = new Map(
    nodeProgressList.map((prog) => [String(prog.nodeId || '').toUpperCase(), prog]),
  );

  // Build highest proof tier per skillId combining active EvidenceItems + completed/verified RoadmapNodeProgress
  const highestTierBySkillId = new Map();
  const markSkillTier = (skillId, tier) => {
    const id = String(skillId || '').trim().toLowerCase();
    if (!id || !tier || tier === 'none') return;
    const prev = highestTierBySkillId.get(id) || 'none';
    highestTierBySkillId.set(id, getHigherTier(prev, tier));
  };

  const getNodeSkillIds = (node) => {
    if (!node) return [];
    const ids = [];
    if (Array.isArray(node.linkedSkillIds)) ids.push(...node.linkedSkillIds);
    if (node.skillId) ids.push(node.skillId);
    return [...new Set(ids.map((id) => String(id || '').trim().toLowerCase()).filter(Boolean))];
  };

  for (const item of activeEvidence) {
    const tier = item?.verification?.tier || 'self_reported';
    for (const skillId of item.linkedSkillIds || []) {
      markSkillTier(skillId, tier);
    }
    for (const nodeId of item.linkedNodeIds || []) {
      const node = nodeById.get(String(nodeId || '').toUpperCase());
      for (const skillId of getNodeSkillIds(node)) {
        markSkillTier(skillId, tier);
      }
    }
  }

  for (const prog of nodeProgressList) {
    if (prog.state !== 'completed' && prog.state !== 'verified') continue;
    const node = nodeById.get(String(prog.nodeId || '').toUpperCase());
    if (!node) continue;
    const fallbackTier = prog.highestEvidenceTier && prog.highestEvidenceTier !== 'none'
      ? prog.highestEvidenceTier
      : prog.state === 'verified'
        ? 'system_verified'
        : 'self_reported';
    for (const skillId of getNodeSkillIds(node)) {
      markSkillTier(skillId, fallbackTier);
    }
  }

  // Count evidence breakdown
  let selfReportedCount = 0;
  let artifactSubmittedCount = 0;
  let systemVerifiedCount = 0;
  let assessmentVerifiedCount = 0;
  let verifiedProjectCount = 0;
  let submittedProjectCount = 0;
  let liveDeploymentCount = 0;
  let documentedProjectCount = 0;

  for (const item of activeEvidence) {
    const tier = item?.verification?.tier || 'self_reported';
    if (tier === 'externally_validated') assessmentVerifiedCount += 1;
    else if (tier === 'system_verified') systemVerifiedCount += 1;
    else if (tier === 'artifact_submitted') artifactSubmittedCount += 1;
    else selfReportedCount += 1;

    const isProjectLike = item.evidenceType === 'project_proof' || item.evidenceType === 'github_repo';
    if (isProjectLike) {
      submittedProjectCount += 1;
      if (isSystemOrHigherTier(tier)) {
        verifiedProjectCount += 1;
      }
      if (item.artifacts?.github?.readmePresent || (item.description && item.description.length >= 80 && item.roleContribution)) {
        documentedProjectCount += 1;
      }
    }
    const hasHealthyLiveUrl = Boolean(
      item.artifacts?.liveUrl &&
      (!item.artifacts?.liveUrlStatusCode || (item.artifacts.liveUrlStatusCode >= 200 && item.artifacts.liveUrlStatusCode < 400)),
    );
    if (hasHealthyLiveUrl || (item.evidenceType === 'deployment_link' && item.verification?.status === 'passed')) {
      liveDeploymentCount += 1;
    }
  }

  // Also count completed/verified project nodes from roadmap if not already backed by project_proof items
  const projectNodes = roadmapNodes.filter((n) => n.nodeType === 'project');
  const completedProjectNodes = projectNodes.filter((n) => {
    const prog = progressByNodeId.get(String(n.nodeId || '').toUpperCase());
    return prog && (prog.state === 'completed' || prog.state === 'verified');
  });

  // Pillar 1: Core Skill Proof Coverage (35%)
  const coreReqs = roleRequirements.filter((r) => r.requirementType === 'core');
  const trackedReqs = coreReqs.length > 0 ? coreReqs : roleRequirements;
  let coreCreditSum = 0;
  let coreSkillsWithAnyProof = 0;
  let coreSkillsSystemVerified = 0;
  const unprovedCoreSkills = [];
  const unverifiedCoreSkills = [];

  for (const req of trackedReqs) {
    const id = String(req.skillId || '').trim().toLowerCase();
    const tier = highestTierBySkillId.get(id) || 'none';
    const credit = tierCreditForCoreSkill(tier);
    coreCreditSum += credit;
    if (TIER_RANK[tier] >= TIER_RANK.self_reported) {
      coreSkillsWithAnyProof += 1;
      if (isSystemOrHigherTier(tier)) {
        coreSkillsSystemVerified += 1;
      } else {
        unverifiedCoreSkills.push({ skillId: id, skillName: req.skillName || id, tier });
      }
    } else {
      unprovedCoreSkills.push({ skillId: id, skillName: req.skillName || id });
    }
  }

  const coreSkillScore = trackedReqs.length > 0 ? clampPercent((coreCreditSum / trackedReqs.length) * 100) : 0;

  // Pillar 2: Applied Project Depth (30%) — Target: 2 verified projects
  const targetProjects = Math.max(1, Math.min(2, projectNodes.length || 2));
  const nonVerifiedSubmittedProjects = Math.max(0, submittedProjectCount - verifiedProjectCount);
  const extraCompletedProjectNodes = Math.max(0, completedProjectNodes.length - submittedProjectCount);
  const projectCredit = Math.min(
    targetProjects,
    verifiedProjectCount * 1.0 + nonVerifiedSubmittedProjects * 0.6 + extraCompletedProjectNodes * 0.4,
  );
  const appliedProjectScore = clampPercent((projectCredit / targetProjects) * 100);

  // Pillar 3: Verification Strength (25%)
  // Measures how much of the user's demonstrated work has passed System Verification (Tier 3+)
  const totalTrackedOrEvidenced = Math.max(trackedReqs.length, coreSkillsWithAnyProof, 1);
  const verifiedSkillRatio = coreSkillsSystemVerified / totalTrackedOrEvidenced;
  const verifiedProjectBonus = verifiedProjectCount >= 1 ? 0.25 : 0;
  const verificationStrengthScore = coreSkillsWithAnyProof === 0 && activeEvidence.length === 0
    ? 0
    : clampPercent((verifiedSkillRatio * 0.75 + verifiedProjectBonus) * 100);

  // Pillar 4: Artifact Completeness (10%)
  // Live deployment (50%) + documented project / contribution context (50%)
  const livePart = liveDeploymentCount >= 1 ? 50 : 0;
  const docPart = documentedProjectCount >= 1 ? 50 : activeEvidence.some((e) => e.description && e.description.length >= 60) ? 25 : 0;
  const artifactCompletenessScore = clampPercent(livePart + docPart);

  const pillars = [
    {
      key: 'core_skill_proof',
      label: 'Core Skill Proof Coverage',
      weight: 35,
      score: coreSkillScore,
      weightedContribution: Math.round((coreSkillScore * 35) / 100),
      status: pillarStatus(coreSkillScore),
      detail: `${coreSkillsWithAnyProof} of ${trackedReqs.length} core skills have recorded proof (${coreSkillsSystemVerified} System Verified).`,
    },
    {
      key: 'applied_project_depth',
      label: 'Applied Project Depth',
      weight: 30,
      score: appliedProjectScore,
      weightedContribution: Math.round((appliedProjectScore * 30) / 100),
      status: pillarStatus(appliedProjectScore),
      detail: `${verifiedProjectCount} of ${targetProjects} target projects System Verified (${submittedProjectCount} submitted).`,
    },
    {
      key: 'verification_strength',
      label: 'Verification Strength',
      weight: 25,
      score: verificationStrengthScore,
      weightedContribution: Math.round((verificationStrengthScore * 25) / 100),
      status: pillarStatus(verificationStrengthScore),
      detail: `${systemVerifiedCount + assessmentVerifiedCount} System/Assessment Verified proof item(s) vs ${selfReportedCount} self-reported.`,
    },
    {
      key: 'artifact_completeness',
      label: 'Artifact Completeness',
      weight: 10,
      score: artifactCompletenessScore,
      weightedContribution: Math.round((artifactCompletenessScore * 10) / 100),
      status: pillarStatus(artifactCompletenessScore),
      detail: liveDeploymentCount >= 1
        ? `${liveDeploymentCount} reachable live deployment(s) and documented project context.`
        : 'Add a reachable HTTPS live demo and clear README/contribution notes.',
    },
  ];

  const overallScore = clampPercent(
    pillars.reduce((sum, p) => sum + (p.score * p.weight) / 100, 0),
  );
  const hasAnyProof = activeEvidence.length > 0 || coreSkillsWithAnyProof > 0 || completedProjectNodes.length > 0;
  const { band, label: bandLabel } = resolveBand(overallScore, hasAnyProof);

  // Build explicit, actionable Missing Requirements (Founder Requirement 2)
  const missingRequirements = [];

  if (verifiedProjectCount < targetProjects) {
    const remaining = targetProjects - verifiedProjectCount;
    const firstProjectNode = projectNodes.find((n) => {
      const p = progressByNodeId.get(String(n.nodeId || '').toUpperCase());
      return !p || p.state !== 'verified';
    });
    missingRequirements.push({
      code: 'missing_verified_project',
      pillarKey: 'applied_project_depth',
      severity: 'high',
      title: verifiedProjectCount === 0
        ? 'Verify your first GitHub project'
        : `Verify ${remaining} more applied project${remaining > 1 ? 's' : ''}`,
      detail: verifiedProjectCount === 0
        ? 'Submit a public GitHub repository with 3+ commits and a README to verify applied project depth and fast-track matching skills.'
        : `You have ${verifiedProjectCount} verified project. Reaching ${targetProjects} verified projects brings Applied Project Depth to 100%.`,
      impactPoints: Math.max(10, Math.round(((targetProjects - projectCredit) / targetProjects) * 30)),
      ctaLabel: 'Fast-Track a GitHub Project',
      ctaTo: '/evidence?fastTrack=1',
      ...(firstProjectNode ? {} : {}),
    });
  }

  if (unprovedCoreSkills.length > 0) {
    const sampleNames = unprovedCoreSkills.slice(0, 3).map((s) => s.skillName).join(', ');
    const moreCount = Math.max(0, unprovedCoreSkills.length - 3);
    const firstSkillId = unprovedCoreSkills[0].skillId;
    const linkedNode = roadmapNodes.find((n) => getNodeSkillIds(n).includes(firstSkillId));
    missingRequirements.push({
      code: 'missing_core_skill_proof',
      pillarKey: 'core_skill_proof',
      severity: 'high',
      title: `Prove ${unprovedCoreSkills.length} unproved core skill${unprovedCoreSkills.length > 1 ? 's' : ''}`,
      detail: `Missing proof for: ${sampleNames}${moreCount > 0 ? ` (+${moreCount} more)` : ''}. Complete roadmap activities or link a project covering these skills.`,
      impactPoints: Math.max(8, Math.round((unprovedCoreSkills.length / Math.max(trackedReqs.length, 1)) * 35)),
      ctaLabel: linkedNode ? `Open ${linkedNode.title}` : 'Open Role Tree',
      ctaTo: linkedNode ? `/roadmap?node=${encodeURIComponent(linkedNode.nodeId)}` : '/roadmap',
    });
  }

  if (unverifiedCoreSkills.length > 0) {
    const sampleNames = unverifiedCoreSkills.slice(0, 3).map((s) => s.skillName).join(', ');
    const firstSkillId = unverifiedCoreSkills[0].skillId;
    const linkedNode = roadmapNodes.find((n) => getNodeSkillIds(n).includes(firstSkillId));
    missingRequirements.push({
      code: 'upgrade_self_reported_skills',
      pillarKey: 'verification_strength',
      severity: 'medium',
      title: `Upgrade ${unverifiedCoreSkills.length} completed skill${unverifiedCoreSkills.length > 1 ? 's' : ''} to System Verified`,
      detail: `${sampleNames} ${unverifiedCoreSkills.length === 1 ? 'is' : 'are'} currently recorded without System Verification. Attach a public GitHub repo or verify a project to strengthen trust.`,
      impactPoints: Math.max(6, Math.round((unverifiedCoreSkills.length / Math.max(trackedReqs.length, 1)) * 20)),
      ctaLabel: 'Upgrade Proof',
      ctaTo: linkedNode ? `/roadmap?node=${encodeURIComponent(linkedNode.nodeId)}` : '/evidence?fastTrack=1',
    });
  }

  if (liveDeploymentCount === 0) {
    missingRequirements.push({
      code: 'missing_live_deployment',
      pillarKey: 'artifact_completeness',
      severity: 'low',
      title: 'Add a reachable live deployment URL',
      detail: 'Linking a live HTTPS demo (Vercel, Render, Netlify, etc.) to at least one project verifies deployment readiness and adds +5% Portfolio Readiness.',
      impactPoints: 5,
      ctaLabel: 'Add Live Demo Link',
      ctaTo: '/evidence?fastTrack=1',
    });
  }

  missingRequirements.sort((a, b) => b.impactPoints - a.impactPoints);

  const summaryExplanation = !hasAnyProof
    ? `No verified proof recorded for ${roleTitle || 'your target role'} yet. Verify a GitHub project or complete a roadmap activity to start building your evidence record.`
    : missingRequirements.length === 0
      ? `Strong portfolio evidence for ${roleTitle || 'your target role'}: core skills, applied projects, and live artifacts are verified.`
      : `Your portfolio readiness is ${overallScore}% (${bandLabel}). Top gap: ${missingRequirements[0].title}.`;

  return {
    engineVersion: PORTFOLIO_READINESS_ENGINE_VERSION,
    roleId,
    roleTitle,
    overallScore,
    band,
    bandLabel,
    summaryExplanation,
    metrics: {
      totalActiveEvidenceCount: activeEvidence.length,
      selfReportedCount,
      artifactSubmittedCount,
      systemVerifiedCount,
      assessmentVerifiedCount,
      verifiedProjectCount,
      liveDeploymentCount,
      coreSkillsTotal: trackedReqs.length,
      coreSkillsWithAnyProof,
      coreSkillsSystemVerified,
    },
    pillars,
    missingRequirements,
  };
}
