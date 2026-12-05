/**
 * Pure, DOM-free deterministic helpers for the 2026 Candidate Dashboard.
 *
 * Drives:
 * - 4 uniform KPI cards (Career Readiness, Roadmap Progress, Verified Proofs, Skill Coverage)
 * - Priority Next Action ROI metadata pills
 * - Evidence Ledger preview rows + dashed ghost prompt when proofs < 3
 * - Top Skill Gaps widget (3-4 highest-weight gaps + 1-click actions)
 * - Single compact 5-phase Active Roadmap summary
 * - Public Proof Dossier readiness gate (< 80% Draft vs >= 80% Recruiter-Ready)
 */

import { pluralize } from '../../utils/formatters.js';

export const RECRUITER_READY_THRESHOLD = 80;
export const DEFAULT_PROOF_TARGET = 5;
export const DEFAULT_SKILL_TARGET = 12;

function clampPercent(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.min(100, Math.max(0, Math.round(numeric)));
}

/**
 * Counts verified / audited proofs from live Evidence State.
 */
export function countVerifiedProofs(evidenceState) {
  const items = Array.isArray(evidenceState?.recentItems) ? evidenceState.recentItems : [];
  const verifiedFromItems = items.filter((item) => {
    const status = String(item?.verification?.status || '').toLowerCase();
    const score = Number(item?.verification?.score ?? 0);
    return status === 'verified' || status === 'passed' || score >= 75;
  }).length;

  const summaryCount = Number(
    evidenceState?.portfolioReadiness?.verifiedProofCount
      ?? evidenceState?.portfolioReadiness?.verifiedCount
      ?? 0,
  );

  return Math.max(verifiedFromItems, Number.isFinite(summaryCount) ? summaryCount : 0);
}

/**
 * Computes consistent 4-KPI metrics with explicit denominators, task-weighted roadmap progress,
 * and uniform progress bar percentages.
 */
export function deriveDashboardKpis({ viewModel, evidenceState }) {
  const whereYouAre = viewModel?.controlStrip?.whereYouAre || {};
  const currentGoal = viewModel?.controlStrip?.currentGoal || {};
  const stages = Array.isArray(viewModel?.stagesPipeline) ? viewModel.stagesPipeline : [];

  const readinessScore = clampPercent(whereYouAre.score ?? 0);

  // Task-weighted roadmap progress across stages when available
  const stageCompletedSum = stages.reduce((acc, s) => acc + Number(s?.completedCount ?? 0), 0);
  const stageTotalSum = stages.reduce((acc, s) => acc + Number(s?.totalCount ?? 0), 0);
  const completedSteps = stageTotalSum > 0 ? stageCompletedSum : Number(whereYouAre.completedActivities ?? 0);
  const totalSteps = stageTotalSum > 0 ? stageTotalSum : Number(whereYouAre.totalActivities ?? 0);
  const roadmapPercent =
    totalSteps > 0
      ? clampPercent((completedSteps / totalSteps) * 100)
      : clampPercent(whereYouAre.completionPercent ?? 0);

  const verifiedProofCount = countVerifiedProofs(evidenceState);
  const proofTarget = Math.max(DEFAULT_PROOF_TARGET, verifiedProofCount);
  const proofPercent = clampPercent((verifiedProofCount / proofTarget) * 100);

  const evidencedSkillCount = Number(whereYouAre.evidencedSkillCount ?? 0);
  const rawTotalSkills = Number(whereYouAre.totalSkillCount ?? 0);
  const skillTarget = rawTotalSkills > 0 ? rawTotalSkills : DEFAULT_SKILL_TARGET;
  const skillCoveragePercent = clampPercent((evidencedSkillCount / skillTarget) * 100);

  return {
    careerReadiness: {
      title: 'Career Readiness',
      value: `${readinessScore}%`,
      denominator: `Target: ${RECRUITER_READY_THRESHOLD}%`,
      percent: readinessScore,
      subtext:
        readinessScore >= RECRUITER_READY_THRESHOLD
          ? 'Recruiter-Ready threshold unlocked'
          : `Reach ${RECRUITER_READY_THRESHOLD}% to unlock Recruiter-Ready`,
      badgeStatus: readinessScore >= RECRUITER_READY_THRESHOLD ? 'recruiter_ready' : 'active',
      badgeLabel: readinessScore >= RECRUITER_READY_THRESHOLD ? 'Recruiter-Ready' : 'Active',
      isPrimary: true,
    },
    roadmapProgress: {
      title: 'Roadmap Progress',
      value: `${roadmapPercent}%`,
      denominator: totalSteps > 0 ? `${completedSteps} / ${totalSteps} tasks` : 'Task-weighted',
      percent: roadmapPercent,
      subtext: `Stage ${currentGoal.activeStageNumber || 1} of ${currentGoal.totalStages || 6} · ${currentGoal.activeStageTitle || 'Foundations'}`,
      badgeStatus: roadmapPercent >= 100 ? 'completed' : 'active',
      badgeLabel: roadmapPercent >= 100 ? 'Completed' : 'Active',
      isPrimary: false,
    },
    verifiedProofs: {
      title: 'Verified Proofs',
      value: `${verifiedProofCount}`,
      denominator: `/ ${proofTarget}`,
      percent: proofPercent,
      subtext:
        verifiedProofCount >= proofTarget
          ? `${pluralize(verifiedProofCount, 'Project Audited', 'Projects Audited')} · Full dossier`
          : `Target: ${proofTarget} artifacts for full dossier`,
      badgeStatus: verifiedProofCount >= DEFAULT_PROOF_TARGET ? 'verified' : 'in_review',
      badgeLabel: verifiedProofCount >= DEFAULT_PROOF_TARGET ? 'Verified' : 'In Progress',
      isPrimary: false,
    },
    skillCoverage: {
      title: 'Skill Coverage',
      value: `${evidencedSkillCount}`,
      denominator: `/ ${skillTarget}`,
      percent: skillCoveragePercent,
      subtext: 'Core role skills validated',
      badgeStatus: evidencedSkillCount >= skillTarget && skillTarget > 0 ? 'verified' : 'active',
      badgeLabel: evidencedSkillCount >= skillTarget && skillTarget > 0 ? 'Verified' : 'Active',
      isPrimary: false,
    },
  };
}

/**
 * Formats deterministic ROI metadata pills for the Priority Next Action card.
 */
export function deriveNextActionRoiPills(nextBestAction = {}) {
  const rawImpact = String(nextBestAction.impactLabel || '').trim();
  let impactPill = '+12% Readiness';
  if (rawImpact && rawImpact !== '+0%') {
    impactPill = /readiness/i.test(rawImpact) ? rawImpact : `${rawImpact} Readiness`;
  } else if (nextBestAction.hasRecommendation) {
    impactPill = 'High Impact';
  }

  const rawEffort = String(nextBestAction.effortLabel || '').trim();
  const effortPill = rawEffort && rawEffort.toLowerCase() !== 'self-paced'
    ? rawEffort
    : '~3 hrs';

  const ruleLabel = String(nextBestAction.priorityRuleLabel || '').trim();
  let demandPill = 'High Demand';
  if (/critical|blocking|prerequisite/i.test(ruleLabel)) {
    demandPill = 'High Demand';
  } else if (ruleLabel && ruleLabel.toLowerCase() !== 'priority') {
    demandPill = ruleLabel;
  }

  return [
    { id: 'impact', label: impactPill, tone: 'emerald' },
    { id: 'effort', label: effortPill, tone: 'neutral' },
    { id: 'demand', label: demandPill, tone: 'cobalt' },
  ];
}

const GAP_SEVERITY_WEIGHT = Object.freeze({
  critical: 100,
  high: 85,
  core: 80,
  medium: 60,
  important: 60,
  low: 35,
  optional: 25,
});

/**
 * Selects the 3-4 highest-weight missing/unverified skills with progress percentage
 * and 1-click action targets (`Build Proof`, `Take Check`, `Practice`).
 */
export function selectTopSkillGaps(skillGapState, maxItems = 4) {
  const rawGaps = Array.isArray(skillGapState?.gaps) ? skillGapState.gaps : [];

  const ranked = [...rawGaps].sort((a, b) => {
    const scoreA =
      Number(a?.priorityScore ?? a?.weight ?? 0)
      + (GAP_SEVERITY_WEIGHT[String(a?.priority || a?.requirementType || '').toLowerCase()] || 0);
    const scoreB =
      Number(b?.priorityScore ?? b?.weight ?? 0)
      + (GAP_SEVERITY_WEIGHT[String(b?.priority || b?.requirementType || '').toLowerCase()] || 0);
    return scoreB - scoreA;
  });

  return ranked.slice(0, maxItems).map((gap, index) => {
    const skillName = gap?.skillName || gap?.name || `Skill ${index + 1}`;
    const skillSlug = encodeURIComponent(skillName);
    const status = String(gap?.status || 'missing').toLowerCase();

    let progressPercent = 0;
    let badgeStatus = 'upcoming';
    let badgeLabel = 'Missing';
    if (status === 'claimed_unverified') {
      progressPercent = 40;
      badgeStatus = 'in_review';
      badgeLabel = 'Needs Proof';
    } else if (status === 'in_progress') {
      progressPercent = 55;
      badgeStatus = 'active';
      badgeLabel = 'Active';
    }

    const requirementLabel =
      String(gap?.requirementType || gap?.priority || 'core').toLowerCase() === 'core'
      || String(gap?.priority || '').toLowerCase() === 'critical'
        ? 'High Weight'
        : 'Core Skill';

    return {
      id: gap?.skillId || `${skillName}-${index}`,
      skillName,
      requirementLabel,
      progressPercent,
      badgeStatus,
      badgeLabel,
      actions: [
        { label: 'Build Proof', to: `/evidence?fastTrack=1&skill=${skillSlug}` },
        { label: 'Take Check', to: `/assessments?skill=${skillSlug}` },
        { label: 'Practice', to: `/interviews?topic=${skillSlug}` },
      ],
    };
  });
}

/**
 * Selects up to 3 recent evidence items plus whether to show the dashed ghost prompt slot.
 */
export function selectEvidencePreview(evidenceState, maxItems = 3) {
  const rawItems = Array.isArray(evidenceState?.recentItems) ? evidenceState.recentItems : [];
  const items = rawItems.slice(0, maxItems).map((item, idx) => {
    const scoreRaw = Number(item?.verification?.score);
    const hasScore = Number.isFinite(scoreRaw) && scoreRaw > 0;
    const rawStatus = item?.verification?.status || item?.status || 'in_review';
    return {
      id: item?.id || `evidence-${idx}`,
      title: item?.title || 'Untitled Project Proof',
      evidenceType: item?.evidenceType || 'github_repo',
      status: rawStatus,
      score: hasScore ? Math.min(100, Math.max(0, Math.round(scoreRaw))) : null,
      verifiedAt: item?.verification?.checkedAt || item?.submittedAt || null,
      repoUrl: item?.artifacts?.github?.repoUrl || item?.artifacts?.referenceUrl || '',
      liveUrl: item?.artifacts?.liveUrl || '',
    };
  });

  return {
    items,
    showGhostSlot: items.length < 3,
    remainingSlots: Math.max(0, 3 - items.length),
  };
}

/**
 * Projects the active roadmap into a single compact 5-phase summary for the right column.
 */
export function selectCompactRoadmapPhases(stagesPipeline = []) {
  const list = Array.isArray(stagesPipeline) ? stagesPipeline : [];
  return list.slice(0, 5).map((stage, index) => {
    let badgeStatus = 'upcoming';
    if (stage.status === 'completed') badgeStatus = 'completed';
    else if (stage.status === 'active' || stage.status === 'unlocked') badgeStatus = 'active';

    return {
      id: stage.id || `phase-${index + 1}`,
      phaseNumber: stage.stageNumber || index + 1,
      title: stage.title || `Phase ${index + 1}`,
      percent: clampPercent(stage.percent ?? 0),
      completedCount: Number(stage.completedCount ?? 0),
      totalCount: Number(stage.totalCount ?? 0),
      badgeStatus,
      to: stage.firstActiveNodeId
        ? `/roadmap?node=${encodeURIComponent(stage.firstActiveNodeId)}`
        : '/roadmap',
    };
  });
}

/**
 * Enforces honest Public Proof Dossier gating:
 * - readiness < 80% -> `Draft` status + coaching copy + `Preview Draft Dossier` (never "Ready to share")
 * - readiness >= 80% -> `Recruiter-Ready` + inline copyable share URL bar
 */
export function deriveDossierCardState({
  readinessScore = 0,
  verifiedProofCount = 0,
  dossierInbox = null,
  origin = 'https://talentbridge.app',
}) {
  const safeScore = clampPercent(readinessScore);
  const isRecruiterReady = safeScore >= RECRUITER_READY_THRESHOLD;
  const handle = String(dossierInbox?.handle || '').trim();
  const isPublished = Boolean(dossierInbox?.isPublished && handle);
  const sharePath = handle ? `/p/${handle}` : '/proof/create';
  const cleanOrigin = String(origin || 'https://talentbridge.app').replace(/\/+$/, '');
  const shareUrl = handle ? `${cleanOrigin}/p/${handle}` : `${cleanOrigin}/p/your-handle`;

  if (!isRecruiterReady) {
    const proofsNeeded = Math.max(1, Math.min(3, Math.ceil((RECRUITER_READY_THRESHOLD - safeScore) / 25)));
    return {
      isRecruiterReady: false,
      status: 'draft',
      statusLabel: 'Draft',
      readinessScore: safeScore,
      threshold: RECRUITER_READY_THRESHOLD,
      proofsNeeded,
      coachingCopy: `Add ${proofsNeeded} more verified ${proofsNeeded === 1 ? 'proof' : 'proofs'} to unlock Recruiter-Ready status.`,
      ctaLabel: 'Preview Draft Dossier',
      ctaTo: '/proof/create',
      isPublished,
      handle,
      hasCustomHandle: Boolean(handle),
      sharePath,
      shareUrl,
      verifiedProofCount,
    };
  }

  return {
    isRecruiterReady: true,
    status: 'recruiter_ready',
    statusLabel: 'Recruiter-Ready',
    readinessScore: safeScore,
    threshold: RECRUITER_READY_THRESHOLD,
    proofsNeeded: 0,
    coachingCopy: isPublished
      ? 'Your Proof Dossier meets the 80% threshold and is ready for direct recruiter review.'
      : 'You crossed 80% readiness. Claim your public handle to share your live Proof Dossier.',
    ctaLabel: isPublished ? 'Manage Dossier' : 'Claim Public Handle',
    ctaTo: '/proof/create',
    isPublished,
    handle,
    hasCustomHandle: Boolean(handle),
    sharePath,
    shareUrl,
    verifiedProofCount,
  };
}
