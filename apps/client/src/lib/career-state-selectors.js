import {
  CAREER_GOAL_OPTIONS,
  PROFILE_VALUE_LABELS,
} from '@talentbridge/contracts';

const GOAL_LABEL_MAP = Object.fromEntries(CAREER_GOAL_OPTIONS);

export function computeProfileCompleteness(profile = {}) {
  const checks = [
    { key: 'preferredName', label: 'Preferred name', filled: Boolean(profile.preferredName?.trim()) },
    { key: 'currentStatus', label: 'Current situation', filled: Boolean(profile.currentStatus) },
    { key: 'highestEducation', label: 'Education level', filled: Boolean(profile.highestEducation) },
    { key: 'experienceLevel', label: 'Experience level', filled: Boolean(profile.experienceLevel) },
    { key: 'mainGoal', label: 'Primary goal', filled: Boolean(profile.mainGoal) },
    { key: 'targetRole', label: 'Target role', filled: Boolean(profile.targetRole?.trim() || profile.selectedRoleId) },
    { key: 'targetTimeline', label: 'Target timeline', filled: Boolean(profile.targetTimeline?.trim()) },
    { key: 'weeklyAvailabilityHours', label: 'Weekly availability', filled: Number.isFinite(Number(profile.weeklyAvailabilityHours)) && profile.weeklyAvailabilityHours !== null && profile.weeklyAvailabilityHours !== '' },
    { key: 'strengths', label: 'Existing strengths', filled: Array.isArray(profile.strengths) && profile.strengths.length > 0 },
  ];

  const completedCount = checks.filter((item) => item.filled).length;
  const missingFields = checks.filter((item) => !item.filled).map((item) => item.label);
  const percentage = checks.length ? Math.round((completedCount / checks.length) * 100) : 0;

  return {
    percentage,
    completedCount,
    totalCount: checks.length,
    missingFields,
  };
}

export function deriveControlCenterState({
  account = null,
  roadmapState = null,
  resumes = [],
  skillGapState = null,
  nextBestActionState = null,
  evidenceState = null,
} = {}) {
  const profile = account?.profile || {};
  const progress = roadmapState?.roadmap?.progress || null;
  const analytics = progress?.analytics || null;
  const activeResumes = Array.isArray(resumes) ? resumes.filter((item) => item?.status !== 'archived') : [];
  const hasSkillGapEngine = skillGapState?.status === 'ready' && Boolean(skillGapState?.summary);
  const gapSummary = hasSkillGapEngine ? skillGapState.summary : null;

  const canonicalRoleTitle =
    nextBestActionState?.role?.title
    || skillGapState?.role?.title
    || roadmapState?.role?.title
    || '';

  const hasCanonicalGoal = Boolean(
    canonicalRoleTitle
    || nextBestActionState?.role?.roleId
    || skillGapState?.role?.roleId
    || roadmapState?.role?.roleId,
  );

  const preferredFocus = profile.targetRole?.trim() || profile.targetInterest?.trim() || '';

  const targetRoleTitle = canonicalRoleTitle || 'No role track active';

  const goalTypeLabel = GOAL_LABEL_MAP[profile.mainGoal] || 'Career progression';
  const currentStatusLabel = PROFILE_VALUE_LABELS[profile.currentStatus] || 'Member';
  const experienceLabel = PROFILE_VALUE_LABELS[profile.experienceLevel] || '';

  const completionPercent = progress?.completionPercentage ?? 0;
  const completedActivities = progress?.completedNodeCount ?? 0;
  const totalActivities = progress?.totalNodeCount ?? 0;
  const inProgressActivities = progress?.inProgressNodeCount ?? 0;
  const availableActivities = progress?.availableNodeCount ?? 0;

  const skillItems = analytics?.skills?.items || [];
  const remainingSkills = skillItems
    .filter((skill) => skill.status !== 'completed')
    .sort((a, b) => {
      const rank = { in_progress: 0, available: 1, locked: 2 };
      const diff = (rank[a.status] ?? 3) - (rank[b.status] ?? 3);
      if (diff !== 0) return diff;
      return b.progressPercentage - a.progressPercentage;
    });

  const profileCompleteness = computeProfileCompleteness(profile);

  // Build ordered real action queue from persisted user state (no fabricated scores).
  const actionQueue = [];

  if (roadmapState?.status === 'no_active_goal') {
    actionQueue.push({
      id: 'select-career-goal',
      priority: 'Primary',
      category: 'Career Direction',
      title: 'Select your target role',
      description: 'Choose a published career path to unlock your structured skill tree and progress tracking.',
      to: '/career-selection',
      cta: 'Choose career direction',
      status: 'ready',
    });
  } else if (roadmapState?.status === 'ready_to_create') {
    actionQueue.push({
      id: 'create-roadmap',
      priority: 'Primary',
      category: 'Role Tree',
      title: `Initialize your ${targetRoleTitle} roadmap`,
      description: 'Generate your version-pinned roadmap tree to begin tracking skills, projects and milestones.',
      to: '/roadmap',
      cta: 'Create roadmap',
      status: 'ready',
    });
  } else if (analytics?.nextRecommendedAction) {
    const next = analytics.nextRecommendedAction;
    actionQueue.push({
      id: `roadmap-${next.nodeId}`,
      priority: 'Primary',
      category: next.action === 'continue' ? 'In Progress' : 'Next Unlocked',
      title: next.title,
      description:
        next.reason === 'continue_in_progress_activity'
          ? 'You have already started this activity. Submit evidence or finish remaining steps to unlock downstream nodes.'
          : 'All prerequisites are satisfied. Starting this node advances your active career stage.',
      to: '/roadmap',
      cta: next.action === 'continue' ? 'Continue activity' : 'Start activity',
      status: next.state,
    });
  }

  if (activeResumes.length === 0) {
    actionQueue.push({
      id: 'create-first-resume',
      priority: actionQueue.length === 0 ? 'Primary' : 'Next',
      category: 'Resume Studio',
      title: 'Create a role-targeted resume',
      description: 'Pre-fill from your profile, import completed roadmap work, and benchmark against target job descriptions.',
      to: '/resumes/new',
      cta: 'Open Resume Studio',
      status: 'available',
    });
  } else {
    const latestResume = activeResumes[0];
    actionQueue.push({
      id: `resume-${latestResume.id}`,
      priority: 'Next',
      category: 'Resume Intelligence',
      title: `Review "${latestResume.title}" against a JD`,
      description: 'Run ATS keyword analysis and sync completed roadmap skills or projects into your active draft.',
      to: `/resumes/${latestResume.id}`,
      cta: 'Open draft',
      status: 'available',
    });
  }

  if (profileCompleteness.missingFields.length > 0) {
    actionQueue.push({
      id: 'complete-profile',
      priority: 'Maintenance',
      category: 'Career State',
      title: `Complete your profile (${profileCompleteness.percentage}%)`,
      description: `Missing: ${profileCompleteness.missingFields.slice(0, 3).join(', ')}${profileCompleteness.missingFields.length > 3 ? '…' : ''}.`,
      to: '/profile',
      cta: 'Update profile',
      status: 'available',
    });
  }

  const resolvedRemainingSkillCount = hasSkillGapEngine
    ? gapSummary.totalGapCount
    : remainingSkills.length;
  const resolvedTotalSkillCount = hasSkillGapEngine
    ? gapSummary.totalRequiredSkills
    : (analytics?.skills?.total ?? 0);
  const resolvedCompletedSkillCount = hasSkillGapEngine
    ? gapSummary.evidencedCount
    : (analytics?.skills?.completed ?? 0);

  return {
    whereYouAre: {
      roadmapStatus: roadmapState?.status || 'unknown',
      completionPercent,
      readinessScore: hasSkillGapEngine ? gapSummary.readinessScore : completionPercent,
      verifiedReadinessScore: hasSkillGapEngine ? (gapSummary.verifiedReadinessScore ?? 0) : 0,
      claimedCoverageScore: hasSkillGapEngine ? gapSummary.claimedCoverageScore : null,
      portfolioReadinessScore: evidenceState?.portfolioReadiness?.overallScore ?? null,
      portfolioBandLabel: evidenceState?.portfolioReadiness?.bandLabel || '',
      completedActivities,
      totalActivities,
      inProgressActivities,
      availableActivities,
      currentStatusLabel,
      experienceLabel,
      activeResumeCount: activeResumes.length,
      profileCompleteness,
    },
    currentGoal: {
      hasCanonicalGoal,
      roleTitle: targetRoleTitle,
      preferredFocus,
      roleId: nextBestActionState?.role?.roleId || skillGapState?.role?.roleId || roadmapState?.role?.roleId || '',
      goalTypeLabel,
      targetTimeline: skillGapState?.goal?.targetTimeline || roadmapState?.goal?.targetTimeline || profile.targetTimeline || 'Timeline not set',
      weeklyAvailabilityHours: profile.weeklyAvailabilityHours ?? null,
      workPreferences: Array.isArray(profile.workPreferences) ? profile.workPreferences : [],
    },
    whatIsMissing: {
      remainingSkillCount: resolvedRemainingSkillCount,
      totalSkillCount: resolvedTotalSkillCount,
      completedSkillCount: resolvedCompletedSkillCount,
      evidencedSkillCount: hasSkillGapEngine ? gapSummary.evidencedCount : (analytics?.skills?.completed ?? 0),
      claimedUnverifiedCount: hasSkillGapEngine ? gapSummary.claimedUnverifiedCount : 0,
      missingSkillCount: hasSkillGapEngine ? gapSummary.missingCount : remainingSkills.length,
      inProgressSkillCount: hasSkillGapEngine ? gapSummary.inProgressCount : 0,
      unblockedGapCount: hasSkillGapEngine ? gapSummary.unblockedGapCount : 0,
      topMissingSkills: remainingSkills.slice(0, 6),
      topGaps: hasSkillGapEngine ? (skillGapState.gaps || []).slice(0, 6) : [],
      remainingProjectCount: Math.max(0, (analytics?.projects?.total ?? 0) - (analytics?.projects?.completed ?? 0)),
      remainingMilestoneCount: Math.max(0, (analytics?.milestones?.total ?? 0) - (analytics?.milestones?.completed ?? 0)),
    },
    skillGaps: {
      status: skillGapState?.status || 'unavailable',
      summary: gapSummary,
      gaps: hasSkillGapEngine ? (skillGapState.gaps || []) : [],
      evidencedSkills: hasSkillGapEngine ? (skillGapState.evidencedSkills || []) : [],
      claimedSkills: hasSkillGapEngine
        ? (skillGapState.claimedSkills || { matched: [], unmatched: [] })
        : { matched: [], unmatched: [] },
      phase7Input: hasSkillGapEngine ? (skillGapState.phase7Input || null) : null,
    },
    nextBestAction: nextBestActionState && nextBestActionState.recommendation
      ? {
        status: nextBestActionState.status,
        recommendationStatus: nextBestActionState.recommendationStatus || 'active',
        readiness: nextBestActionState.readiness || null,
        recommendation: nextBestActionState.recommendation,
        stability: nextBestActionState.stability || null,
        computedAt: nextBestActionState.computedAt || null,
      }
      : null,
    evidence: {
      status: evidenceState?.status || 'unavailable',
      portfolioReadiness: evidenceState?.portfolioReadiness || null,
      recentItems: evidenceState?.recentItems || [],
      verificationLadder: evidenceState?.verificationLadder || [],
      profileGithubUsername: evidenceState?.profileGithubUsername || '',
    },
    nextActions: actionQueue,
  };
}

const DEFAULT_STAGE_TITLES = [
  'Foundations',
  'Core Systems',
  'Applied Engineering',
  'Architecture & Scale',
  'Production Proof',
  'Interview & Hiring Readiness',
];

function clampPercent(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.min(100, Math.max(0, Math.round(num)));
}

function isCompletedNodeState(state) {
  return state === 'completed' || state === 'verified';
}

function deriveSixStagePipeline(roadmapState) {
  const graphNodes = Array.isArray(roadmapState?.graph?.nodes) ? roadmapState.graph.nodes : [];
  const nodesById = new Map(graphNodes.map((node) => [node.nodeId, node]));
  const rawStages = Array.isArray(roadmapState?.roadmap?.stages) && roadmapState.roadmap.stages.length > 0
    ? roadmapState.roadmap.stages
    : null;

  let stageEntries = [];
  if (rawStages) {
    stageEntries = rawStages.slice(0, 6).map((stage, idx) => {
      const nodeIds = Array.isArray(stage.nodeIds) ? stage.nodeIds : [];
      const nodes = nodeIds.map((id) => nodesById.get(id)).filter(Boolean);
      return {
        stageNumber: idx + 1,
        id: stage.stageId || stage.id || `stage-${idx + 1}`,
        title: stage.title || DEFAULT_STAGE_TITLES[idx] || `Stage ${idx + 1}`,
        description: stage.description || '',
        nodes,
      };
    });
  } else if (graphNodes.length > 0) {
    const byNum = new Map();
    for (const node of graphNodes) {
      const stageNum = Math.min(6, Math.max(1, Number(node.stageNumber) || 1));
      if (!byNum.has(stageNum)) byNum.set(stageNum, []);
      byNum.get(stageNum).push(node);
    }
    stageEntries = [...byNum.entries()]
      .sort((a, b) => a[0] - b[0])
      .slice(0, 6)
      .map(([stageNum, nodes], idx) => ({
        stageNumber: stageNum,
        id: `stage-${stageNum}`,
        title: DEFAULT_STAGE_TITLES[idx] || `Stage ${stageNum}`,
        description: '',
        nodes,
      }));
  }

  if (stageEntries.length === 0) {
    return DEFAULT_STAGE_TITLES.map((title, idx) => ({
      stageNumber: idx + 1,
      id: `stage-${idx + 1}`,
      shortLabel: `S${idx + 1}`,
      title,
      completedCount: 0,
      inProgressCount: 0,
      unlockedCount: 0,
      totalCount: 0,
      percent: 0,
      status: idx === 0 ? 'unlocked' : 'locked',
      statusLabel: idx === 0 ? 'Ready to initialize' : 'Locked',
      firstActiveNodeId: null,
    }));
  }

  return stageEntries.map((entry, idx) => {
    const totalCount = entry.nodes.length;
    const completedCount = entry.nodes.filter((n) => isCompletedNodeState(n.state)).length;
    const inProgressCount = entry.nodes.filter((n) => n.state === 'in_progress').length;
    const unlockedCount = entry.nodes.filter((n) => n.state === 'unlocked' || n.state === 'available').length;
    const percent = totalCount > 0 ? clampPercent((completedCount / totalCount) * 100) : 0;

    let status = 'locked';
    let statusLabel = 'Locked';
    if (totalCount > 0 && completedCount === totalCount) {
      status = 'completed';
      statusLabel = 'Completed';
    } else if (inProgressCount > 0 || (completedCount > 0 && completedCount < totalCount)) {
      status = 'active';
      statusLabel = 'In progress';
    } else if (unlockedCount > 0) {
      status = 'unlocked';
      statusLabel = 'Unlocked';
    }

    const focusNode = entry.nodes.find((n) => n.state === 'in_progress')
      || entry.nodes.find((n) => n.state === 'unlocked' || n.state === 'available')
      || entry.nodes[0]
      || null;

    return {
      stageNumber: entry.stageNumber || idx + 1,
      id: entry.id,
      shortLabel: `S${entry.stageNumber || idx + 1}`,
      title: entry.title,
      completedCount,
      inProgressCount,
      unlockedCount,
      totalCount,
      percent,
      status,
      statusLabel,
      firstActiveNodeId: focusNode?.nodeId || null,
    };
  });
}

function deriveClaimedVsEvidencedComparison(skillGapState) {
  const ready = skillGapState?.status === 'ready' && Boolean(skillGapState?.summary);
  if (!ready) {
    return {
      ready: false,
      overallClaimedPercent: 0,
      overallEvidencedPercent: 0,
      groups: [],
      topSkills: [],
    };
  }

  const summary = skillGapState.summary;
  const gaps = Array.isArray(skillGapState.gaps) ? skillGapState.gaps : [];
  const evidenced = Array.isArray(skillGapState.evidencedSkills) ? skillGapState.evidencedSkills : [];

  const allSkills = [
    ...evidenced.map((skill) => ({
      skillId: skill.skillId || skill.skillName,
      skillName: skill.skillName || 'Skill',
      requirementType: skill.requirementType || 'core',
      isClaimed: Boolean(skill.isAlsoClaimed),
      isEvidenced: true,
      claimedPercent: skill.isAlsoClaimed ? 100 : 0,
      evidencedPercent: skill.verificationTier === 'externally_validated' || skill.evidenceStatus === 'verified' ? 100 : 85,
      statusLabel: skill.evidenceStatus === 'verified' ? 'Verified proof' : 'Evidenced',
    })),
    ...gaps.map((gap) => ({
      skillId: gap.skillId || gap.skillName,
      skillName: gap.skillName || 'Skill',
      requirementType: gap.requirementType || 'core',
      isClaimed: Boolean(gap.isClaimed || gap.status === 'claimed_unverified'),
      isEvidenced: false,
      claimedPercent: gap.isClaimed || gap.status === 'claimed_unverified' ? 100 : 0,
      evidencedPercent: gap.status === 'in_progress' ? 40 : 0,
      statusLabel: gap.status === 'claimed_unverified'
        ? 'Claimed only'
        : gap.status === 'in_progress'
          ? 'In progress'
          : 'Missing proof',
    })),
  ];

  const groupMeta = [
    { key: 'core', label: 'Core skills' },
    { key: 'important', label: 'Important skills' },
    { key: 'optional', label: 'Optional skills' },
  ];

  const groups = groupMeta
    .map(({ key, label }) => {
      const bucket = allSkills.filter((item) => item.requirementType === key);
      if (bucket.length === 0) return null;
      const claimedCount = bucket.filter((item) => item.isClaimed || item.isEvidenced).length;
      const evidencedCount = bucket.filter((item) => item.isEvidenced).length;
      return {
        key,
        label,
        total: bucket.length,
        claimedCount,
        evidencedCount,
        claimedPercent: clampPercent((claimedCount / bucket.length) * 100),
        evidencedPercent: clampPercent((evidencedCount / bucket.length) * 100),
      };
    })
    .filter(Boolean);

  return {
    ready: true,
    overallClaimedPercent: clampPercent(summary.claimedCoverageScore ?? 0),
    overallEvidencedPercent: clampPercent(summary.readinessScore ?? 0),
    evidencedCount: summary.evidencedCount ?? 0,
    claimedUnverifiedCount: summary.claimedUnverifiedCount ?? 0,
    missingCount: summary.missingCount ?? 0,
    totalRequiredSkills: summary.totalRequiredSkills ?? allSkills.length,
    groups,
    topSkills: allSkills.slice(0, 6),
  };
}

function deriveSixWeekVelocity(roadmapState) {
  const history = Array.isArray(roadmapState?.roadmap?.progress?.analytics?.activityHistory)
    ? roadmapState.roadmap.progress.analytics.activityHistory
    : [];

  if (history.length > 0) {
    const points = history.slice(-6).map((week, idx) => ({
      id: week.weekStart || `week-${idx + 1}`,
      label: week.label || `W${idx + 1}`,
      value: Number(week.totalEvents) || 0,
      started: Number(week.startedCount) || 0,
      evidence: Number(week.evidenceSubmittedCount) || 0,
      completed: Number(week.completedCount) || 0,
      verified: Number(week.verifiedCount) || 0,
    }));
    const totalEvents = points.reduce((sum, pt) => sum + pt.value, 0);
    return {
      hasActivity: totalEvents > 0,
      totalEvents,
      points,
    };
  }

  return {
    hasActivity: false,
    totalEvents: 0,
    points: ['W-5', 'W-4', 'W-3', 'W-2', 'Last wk', 'This wk'].map((label, idx) => ({
      id: `empty-week-${idx + 1}`,
      label,
      value: 0,
      started: 0,
      evidence: 0,
      completed: 0,
      verified: 0,
    })),
  };
}

/**
 * Pure deterministic view-model selector for the 2026 Career Control Center (`DashboardPage.jsx`).
 * Combines shared Career State with live Proof Dossier & Verified Jobs applications
 * without fabricating scores or telemetry.
 */
export function selectDashboardViewModel({
  account = null,
  roadmapState = null,
  resumes = [],
  skillGapState = null,
  nextBestActionState = null,
  evidenceState = null,
  controlCenter = null,
  proofDossier = null,
  verifiedApplications = [],
} = {}) {
  const resolvedControlCenter = controlCenter || deriveControlCenterState({
    account,
    roadmapState,
    resumes,
    skillGapState,
    nextBestActionState,
    evidenceState,
  });

  const { whereYouAre, currentGoal, whatIsMissing, nextBestAction } = resolvedControlCenter;
  const isRoadmapReady = roadmapState?.status === 'ready';
  const hasSkillGaps = resolvedControlCenter.skillGaps?.status === 'ready';

  const stagesPipeline = deriveSixStagePipeline(roadmapState);
  const activeStage = stagesPipeline.find((s) => s.status === 'active')
    || stagesPipeline.find((s) => s.status === 'unlocked')
    || stagesPipeline[stagesPipeline.length - 1]
    || null;
  const completedStagesCount = stagesPipeline.filter((s) => s.status === 'completed').length;

  const weeklyVelocity = deriveSixWeekVelocity(roadmapState);
  const stageVelocityPoints = stagesPipeline.map((stage) => ({
    id: stage.id,
    label: stage.shortLabel,
    fullLabel: `Stage ${stage.stageNumber}: ${stage.title}`,
    value: stage.percent,
    completed: stage.completedCount,
    total: stage.totalCount,
    statusLabel: stage.statusLabel,
  }));

  const skillComparison = deriveClaimedVsEvidencedComparison(skillGapState);

  const primaryScore = hasSkillGaps
    ? clampPercent(whereYouAre.readinessScore)
    : isRoadmapReady
      ? clampPercent(whereYouAre.completionPercent)
      : 0;

  const rec = nextBestAction?.recommendation || null;
  const recommendationStatus = nextBestAction?.recommendationStatus || 'active';
  const canDismissRecommendation = Boolean(
    rec?.actionId
    && ['roadmap_node', 'fast_track_proof', 'evidence_upgrade', 'assessment_check'].includes(rec.actionType)
    && recommendationStatus === 'active',
  );

  // Header single primary CTA follows user's highest-leverage state
  let primaryCta = { label: 'Open Role Tree', to: '/roadmap' };
  if (roadmapState?.status === 'no_active_goal') {
    primaryCta = { label: 'Choose Target Role', to: '/career-selection' };
  } else if (roadmapState?.status === 'ready_to_create') {
    primaryCta = { label: 'Initialize Role Tree', to: '/roadmap' };
  } else if (rec?.cta?.to) {
    primaryCta = { label: rec.cta.label || 'Open Role Tree', to: rec.cta.to };
  }

  // Proof dossier & founder inbox projection
  const isDossierPublished = Boolean(proofDossier?.status === 'published' && proofDossier?.handle);
  const rawInquiries = Array.isArray(proofDossier?.founderInquiries) ? proofDossier.founderInquiries : [];
  const normalizedInquiries = rawInquiries.map((item, idx) => {
    const rawType = String(item?.actionType || 'interview').toLowerCase();
    const actionType = rawType === 'fast_track' || rawType === 'clarify' ? rawType : 'interview';
    return {
      id: item?.id || `inq-${idx}`,
      actionType,
      badgeLabel: actionType === 'fast_track' ? 'Fast-Track' : actionType === 'clarify' ? 'Clarify' : 'Interview',
      founderName: item?.founderName || 'Founder',
      companyName: item?.companyName || '',
      roleTitle: item?.roleTitle || '',
      founderEmail: item?.founderEmail || '',
      message: item?.message || '',
      createdAt: item?.createdAt || null,
    };
  });

  const safeApplications = Array.isArray(verifiedApplications) ? verifiedApplications : [];
  const activeResumes = Array.isArray(resumes) ? resumes.filter((item) => item?.status !== 'archived') : [];

  const topGapSkill = (resolvedControlCenter.skillGaps?.gaps || [])[0]?.skillName || '';
  const roleLabel = currentGoal.hasCanonicalGoal ? currentGoal.roleTitle : 'my target role';
  const coachStarterPrompts = [
    topGapSkill
      ? `How can I prove ${topGapSkill} fastest on my ${roleLabel} track?`
      : `What is my highest-leverage step next for ${roleLabel}?`,
    isDossierPublished
      ? 'How can I strengthen my Verified Proof Dossier for founders?'
      : 'What projects should I verify before publishing my Proof Dossier?',
    `Am I ready to apply to Verified Jobs for ${roleLabel}?`,
  ];

  return {
    primaryCta,
    controlStrip: {
      whereYouAre: {
        score: primaryScore,
        ringMode: hasSkillGaps ? 'Evidenced' : isRoadmapReady ? 'Roadmap' : 'Setup',
        verifiedReadinessScore: clampPercent(whereYouAre.verifiedReadinessScore ?? 0),
        completionPercent: clampPercent(whereYouAre.completionPercent ?? 0),
        claimedCoverageScore: whereYouAre.claimedCoverageScore !== null && whereYouAre.claimedCoverageScore !== undefined
          ? clampPercent(whereYouAre.claimedCoverageScore)
          : null,
        completedActivities: whereYouAre.completedActivities,
        totalActivities: whereYouAre.totalActivities,
        evidencedSkillCount: whatIsMissing.evidencedSkillCount,
        totalSkillCount: whatIsMissing.totalSkillCount,
        isRoadmapReady,
        hasSkillGaps,
      },
      currentGoal: {
        hasCanonicalGoal: currentGoal.hasCanonicalGoal,
        roleTitle: currentGoal.roleTitle,
        preferredFocus: currentGoal.preferredFocus,
        goalTypeLabel: currentGoal.goalTypeLabel,
        targetTimeline: currentGoal.targetTimeline,
        weeklyAvailabilityHours: currentGoal.weeklyAvailabilityHours,
        activeStageNumber: activeStage?.stageNumber || 1,
        totalStages: stagesPipeline.length || 6,
        activeStageTitle: activeStage?.title || DEFAULT_STAGE_TITLES[0],
        completedStagesCount,
      },
      missingProof: {
        remainingSkillCount: whatIsMissing.remainingSkillCount,
        totalSkillCount: whatIsMissing.totalSkillCount,
        claimedUnverifiedCount: whatIsMissing.claimedUnverifiedCount,
        missingSkillCount: whatIsMissing.missingSkillCount,
        unblockedGapCount: whatIsMissing.unblockedGapCount,
        portfolioReadinessScore: whereYouAre.portfolioReadinessScore,
        topGapNames: (resolvedControlCenter.skillGaps?.gaps || [])
          .slice(0, 3)
          .map((g) => g.skillName)
          .filter(Boolean),
      },
      nextBestAction: {
        hasRecommendation: Boolean(rec),
        actionId: rec?.actionId || null,
        title: rec?.action || (currentGoal.hasCanonicalGoal ? 'Initialize your role tree' : 'Select your target role'),
        reason: rec?.reason || 'Activate a published role track to unlock deterministic prioritization.',
        whyThisMatters: rec?.whyThisMatters || '',
        priorityRuleLabel: rec?.priorityRuleLabel || 'Priority',
        impactLabel: rec?.readinessImpact?.label || '+0%',
        effortLabel: rec?.estimatedEffort?.label || 'Self-paced',
        dependencySummary: rec?.dependency?.summary || 'All prerequisites satisfied',
        recommendationStatus,
        canDismiss: canDismissRecommendation,
        ctaTo: rec?.cta?.to || (currentGoal.hasCanonicalGoal ? '/roadmap' : '/career-selection'),
        ctaLabel: rec?.cta?.label || (currentGoal.hasCanonicalGoal ? 'Open Role Tree' : 'Choose Target Role'),
      },
    },
    velocity: {
      weeks: weeklyVelocity,
      stages: stageVelocityPoints,
    },
    skillComparison,
    stagesPipeline,
    dossierInbox: {
      isPublished: isDossierPublished,
      handle: proofDossier?.handle || '',
      repoCount: Array.isArray(proofDossier?.repoReceipts) ? proofDossier.repoReceipts.length : 0,
      inquiriesCount: Number(proofDossier?.founderInquiriesCount ?? normalizedInquiries.length) || 0,
      fastTrackCount: normalizedInquiries.filter((i) => i.actionType === 'fast_track').length,
      clarifyCount: normalizedInquiries.filter((i) => i.actionType === 'clarify').length,
      inquiries: normalizedInquiries.slice(0, 4),
    },
    quickCards: {
      verifiedJobs: {
        applicationsCount: safeApplications.length,
        shortlistedCount: safeApplications.filter((a) => ['shortlisted', 'interviewing', 'offered'].includes(a?.status)).length,
        latestApplication: safeApplications[0] || null,
        to: '/jobs',
      },
      resumeStudio: {
        activeCount: activeResumes.length,
        latestResume: activeResumes[0] || null,
        to: activeResumes[0]?.id ? `/resumes/${activeResumes[0].id}` : '/resumes',
      },
      mockInterview: {
        readinessScore: primaryScore,
        portfolioScore: whereYouAre.portfolioReadinessScore,
        to: '/interviews',
      },
    },
    coachStarterPrompts,
  };
}

