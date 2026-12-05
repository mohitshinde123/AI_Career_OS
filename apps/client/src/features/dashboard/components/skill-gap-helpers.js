/**
 * Pure, deterministic helpers for Skill Gap row actions (Item 1)
 * and Resume Import banner visibility (Item 5).
 */

export function resolveSkillGapTargetNodeId(gap) {
  const fromSignal = Array.isArray(gap?.phase7Signal?.targetNodeIds)
    ? gap.phase7Signal.targetNodeIds.find((id) => typeof id === 'string' && id.trim())
    : '';
  if (fromSignal) return fromSignal.trim();

  const fromDep = Array.isArray(gap?.dependency?.linkedNodeIds)
    ? gap.dependency.linkedNodeIds.find((id) => typeof id === 'string' && id.trim())
    : '';
  return fromDep ? fromDep.trim() : '';
}

/**
 * Resolves the single one-click action for a Skill Gap row so every gap moves
 * cleanly from Gap -> Roadmap Node.
 *
 * Labels:
 * - "Open Roadmap" when roadmap is not yet initialized, or when unblocked & missing/in-progress
 * - "Prove Skill" when unblocked & claimed_unverified (user claimed skill and needs proof)
 * - "View Node" when dependency-blocked (lets user inspect prerequisites & target node directly)
 */
export function resolveSkillGapAction(gap, { roadmapInitialized = true } = {}) {
  const targetNodeId = resolveSkillGapTargetNodeId(gap);

  if (!roadmapInitialized || gap?.phase7Signal?.actionEligibility === 'needs_roadmap_init') {
    return {
      label: 'Open Roadmap',
      to: '/roadmap',
      nodeId: targetNodeId || null,
      tone: 'neutral',
    };
  }

  if (!targetNodeId) {
    return {
      label: 'Open Roadmap',
      to: '/roadmap',
      nodeId: null,
      tone: 'neutral',
    };
  }

  const nodeUrl = `/roadmap?node=${encodeURIComponent(targetNodeId)}`;
  const isBlocked =
    gap?.dependency?.status === 'blocked'
    || gap?.phase7Signal?.actionEligibility === 'blocked_by_dependency';

  if (isBlocked) {
    return {
      label: 'View Node',
      to: nodeUrl,
      nodeId: targetNodeId,
      tone: 'muted',
    };
  }

  if (gap?.status === 'claimed_unverified') {
    return {
      label: 'Prove Skill',
      to: nodeUrl,
      nodeId: targetNodeId,
      tone: 'primary',
    };
  }

  return {
    label: 'Open Roadmap',
    to: nodeUrl,
    nodeId: targetNodeId,
    tone: 'primary',
  };
}

/**
 * Item 5: Resume import remains discoverable whenever the user has zero active
 * resumes, even if they manually entered one or more claimed skills.
 */
export function shouldShowResumeImportBanner({
  activeResumeCount = 0,
  dismissed = false,
} = {}) {
  if (dismissed) return false;
  return Number(activeResumeCount || 0) === 0;
}
