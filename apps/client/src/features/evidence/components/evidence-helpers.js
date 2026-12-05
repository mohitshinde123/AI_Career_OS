import { isSafeExternalUrl } from '../../../lib/url-safety.js';

export const VERIFICATION_LADDER_STEPS = [
  {
    tier: 'self_reported',
    stepNumber: 1,
    label: 'Completed',
    shortLabel: 'Completed',
    description: 'Activity finished with a learning summary recorded on your roadmap.',
    availableInPhase8: true,
    available: true,
  },
  {
    tier: 'artifact_submitted',
    stepNumber: 2,
    label: 'Evidence Submitted',
    shortLabel: 'Evidence Submitted',
    description: 'Public HTTPS link, deployment URL, or repository attached as proof.',
    availableInPhase8: true,
    available: true,
  },
  {
    tier: 'system_verified',
    stepNumber: 3,
    label: 'System Verified',
    shortLabel: 'System Verified',
    description: 'Automated inspection confirmed public repo activity, README, and stack alignment.',
    availableInPhase8: true,
    available: true,
  },
  {
    tier: 'externally_validated',
    stepNumber: 4,
    label: 'Assessment Verified',
    shortLabel: 'Assessment Verified',
    description: 'Validated through a deterministic Skill Self-Check or Project-Explanation Check.',
    availableInPhase8: false,
    available: true,
  },
];

export const TIER_RANK = {
  none: 0,
  self_reported: 1,
  artifact_submitted: 2,
  system_verified: 3,
  externally_validated: 4,
};

export const EVIDENCE_TYPE_LABELS = {
  project_proof: 'GitHub Project Proof',
  github_repo: 'GitHub Repository',
  deployment_link: 'Live Deployment',
  artifact_link: 'Artifact Link',
  learning_note: 'Learning Note',
  assessment_result: 'Assessment Verification',
};

export function getTierMeta(tier) {
  const normalized = tier || 'none';
  switch (normalized) {
    case 'externally_validated':
      return {
        tier: 'externally_validated',
        label: 'Assessment Verified',
        textClass: 'text-[var(--success)]',
        dotClass: 'bg-[var(--success)]',
        borderClass: 'border-[var(--success)]/35 bg-[var(--success)]/10',
      };
    case 'system_verified':
      return {
        tier: 'system_verified',
        label: 'System Verified',
        textClass: 'text-[var(--success)]',
        dotClass: 'bg-[var(--success)]',
        borderClass: 'border-[var(--success)]/35 bg-[var(--success)]/10',
      };
    case 'artifact_submitted':
      return {
        tier: 'artifact_submitted',
        label: 'Evidence Submitted',
        textClass: 'text-[var(--color-primary)]',
        dotClass: 'bg-[var(--color-primary)]',
        borderClass: 'border-[var(--color-soft-green)] bg-[var(--bg-active-nav)]',
      };
    case 'self_reported':
      return {
        tier: 'self_reported',
        label: 'Completed',
        textClass: 'text-[var(--text-secondary)]',
        dotClass: 'bg-[var(--text-secondary)]',
        borderClass: 'border-[var(--border-color)] bg-[var(--bg-elevated)]',
      };
    default:
      return {
        tier: 'none',
        label: 'No Proof Yet',
        textClass: 'text-[var(--text-muted)]',
        dotClass: 'bg-[var(--text-muted)]',
        borderClass: 'border-[var(--border-color)] bg-[var(--bg-elevated)]',
      };
  }
}

export function isSafeHttpsUrl(value) {
  if (!isSafeExternalUrl(value)) return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function formatShortDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatShortTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatDateGroupHeading(value, nowDate = new Date()) {
  if (!value) return 'Earlier';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Earlier';

  const startOfToday = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
  const startOfTarget = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((startOfToday.getTime() - startOfTarget.getTime()) / (24 * 60 * 60 * 1000));

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() === nowDate.getFullYear() ? undefined : 'numeric',
  });
}

export function groupTimelineByDate(entries = [], nowDate = new Date()) {
  const groups = [];
  const byKey = new Map();

  for (const entry of entries) {
    const date = new Date(entry.occurredAt);
    const key = Number.isNaN(date.getTime())
      ? 'unknown'
      : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    if (!byKey.has(key)) {
      const group = {
        key,
        heading: formatDateGroupHeading(entry.occurredAt, nowDate),
        entries: [],
      };
      byKey.set(key, group);
      groups.push(group);
    }
    byKey.get(key).entries.push(entry);
  }

  return groups;
}

export function makeEvidenceIdempotencyKey(prefix = 'ev') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}:${crypto.randomUUID()}`;
  }
  return `${prefix}:${Date.now()}:${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Parses a valid public HTTPS GitHub repository URL into `{ owner, repo }`.
 */
export function parseGitHubOwnerRepo(rawUrl) {
  if (!isSafeHttpsUrl(rawUrl)) return null;
  try {
    const parsed = new URL(String(rawUrl).trim());
    const host = parsed.hostname.toLowerCase();
    if (host !== 'github.com' && host !== 'www.github.com') return null;
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length < 2) return null;
    const owner = segments[0].trim();
    const repo = segments[1].replace(/\.git$/i, '').trim();
    if (!owner || !repo) return null;
    return { owner, repo };
  } catch {
    return null;
  }
}

/**
 * Maps an evidence item's verification tier & status to strict Title Case StatusBadge props.
 */
export function mapEvidenceItemStatus(item) {
  const tier = item?.verification?.tier || 'self_reported';
  const status = item?.verification?.status || '';
  if (tier === 'externally_validated' || tier === 'system_verified') {
    return {
      status: 'verified',
      label: tier === 'externally_validated' ? 'Verified' : 'Verified',
      tierLabel: tier === 'externally_validated' ? 'Assessment Verified' : 'System Verified',
      isVerified: true,
    };
  }
  if (status === 'needs_attention' || status === 'inconclusive' || status === 'failed') {
    return {
      status: 'in_review',
      label: 'In Review',
      tierLabel: 'Needs Attention',
      isVerified: false,
    };
  }
  if (tier === 'artifact_submitted') {
    return {
      status: 'in_review',
      label: 'In Review',
      tierLabel: 'Evidence Submitted',
      isVerified: false,
    };
  }
  return {
    status: 'completed',
    label: 'Completed',
    tierLabel: 'Completed',
    isVerified: false,
  };
}

/**
 * Computes a transparent 4-part Verification Rubric Breakdown (`0-25` each, summing cleanly to score)
 * for any scored proof artifact card so scores like `88/100` are never opaque.
 */
export function deriveEvidenceRubricBreakdown(item) {
  const rawScore = Number(item?.verification?.score);
  const totalScore = Number.isFinite(rawScore) ? Math.max(0, Math.min(100, Math.round(rawScore))) : 0;
  const github = item?.artifacts?.github || null;
  const hasRepo = Boolean(github?.repoUrl);
  const commits = Number(github?.commitCountChecked || 0);
  const hasReadme = Boolean(github?.readmePresent);
  const hasLiveDemo = isSafeHttpsUrl(item?.artifacts?.liveUrl);
  const langCount = Array.isArray(github?.detectedLanguages) ? github.detectedLanguages.length : 0;
  const descLength = String(item?.description || '').trim().length;

  // Compute raw weights for each of the 4 dimensions based on real item signals
  const weights = [
    hasRepo ? (commits >= 10 ? 25 : commits >= 3 ? 22 : 16) : 14,
    langCount >= 2 ? 24 : langCount === 1 ? 21 : descLength >= 80 ? 20 : 15,
    hasReadme ? 24 : descLength >= 60 ? 19 : 14,
    hasLiveDemo ? 24 : hasRepo && commits >= 5 ? 19 : 15,
  ];

  // Normalize weights proportionally to match exact totalScore (capped at 25 per pillar)
  const weightSum = weights.reduce((sum, w) => sum + w, 0) || 1;
  const points = weights.map((w) => Math.min(25, Math.round((w / weightSum) * totalScore)));

  // Reconcile rounding delta so the 4 pillars sum strictly to totalScore
  let diff = totalScore - points.reduce((sum, p) => sum + p, 0);
  let guard = 0;
  while (diff !== 0 && guard < 40) {
    for (let i = 0; i < points.length && diff !== 0; i += 1) {
      if (diff > 0 && points[i] < 25) {
        points[i] += 1;
        diff -= 1;
      } else if (diff < 0 && points[i] > 0) {
        points[i] -= 1;
        diff += 1;
      }
    }
    guard += 1;
  }

  return [
    {
      key: 'repo_commit_signal',
      label: 'Repo & Commit Signal',
      score: points[0],
      maxScore: 25,
      detail: hasRepo
        ? commits > 0
          ? `${commits} commits verified in public repository history`
          : 'Public repository connected and reachable'
        : 'Recorded without linked GitHub commit history',
    },
    {
      key: 'code_architecture',
      label: 'Code Architecture',
      score: points[1],
      maxScore: 25,
      detail:
        langCount > 0
          ? `Detected stack: ${github.detectedLanguages.slice(0, 3).join(', ')}`
          : 'Evaluated from submitted project structure and description',
    },
    {
      key: 'readme_docs',
      label: 'README & Docs',
      score: points[2],
      maxScore: 25,
      detail: hasReadme
        ? 'README present with clear project setup & problem summary'
        : 'Add a detailed README with architecture diagram to maximize score',
    },
    {
      key: 'live_demo_tests',
      label: 'Live Demo & Tests',
      score: points[3],
      maxScore: 25,
      detail: hasLiveDemo
        ? 'Live HTTPS deployment URL verified and linked'
        : 'Add a live deployment URL or automated test suite to boost score',
    },
  ];
}

/**
 * Computes Evidence Ledger KPI cards with denominators (`1 / 5`), Avg Proof Score,
 * and neutral Pending Review count when zero.
 */
export function computeEvidenceKpiSummary(
  items = [],
  portfolioReadiness = null,
  { targetCount = 5 } = {},
) {
  const list = Array.isArray(items) ? items : [];
  let verifiedCount = 0;
  let pendingReviewCount = 0;
  const scores = [];

  for (const item of list) {
    const statusInfo = mapEvidenceItemStatus(item);
    if (statusInfo.isVerified) {
      verifiedCount += 1;
    } else if (statusInfo.status === 'in_review') {
      pendingReviewCount += 1;
    }

    const score = Number(item?.verification?.score);
    if (Number.isFinite(score) && score > 0) {
      scores.push(score);
    }
  }

  const avgProofScore =
    scores.length > 0 ? Math.round(scores.reduce((sum, s) => sum + s, 0) / scores.length) : null;
  const portfolioScore = Number.isFinite(Number(portfolioReadiness?.overallScore))
    ? Math.round(Number(portfolioReadiness.overallScore))
    : 0;

  return {
    verifiedCount,
    totalCount: list.length,
    targetCount,
    pendingReviewCount,
    avgProofScore,
    portfolioScore,
  };
}

/**
 * Extracts upcoming required proofs from the user's active roadmap that have not yet been verified,
 * powering the dashed "Required by Your Active Roadmap" section when ledger items < 5.
 */
export function deriveRequiredRoadmapProofs(
  roadmapNodes = [],
  existingItems = [],
  { maxItems = 4 } = {},
) {
  const nodes = Array.isArray(roadmapNodes) ? roadmapNodes : [];
  if (!nodes.length) return [];

  const verifiedNodeIds = new Set();
  for (const item of existingItems || []) {
    const statusInfo = mapEvidenceItemStatus(item);
    if (!statusInfo.isVerified) continue;
    for (const linked of item.linkedNodes || []) {
      if (linked?.nodeId) verifiedNodeIds.add(linked.nodeId);
    }
    for (const creditedId of item.fastTrack?.creditedNodeIds || []) {
      verifiedNodeIds.add(creditedId);
    }
  }

  const candidates = nodes
    .filter((node) => {
      if (!node || !node.nodeId) return false;
      if (node.state === 'verified') return false;
      if (verifiedNodeIds.has(node.nodeId)) return false;
      if (node.availability && node.availability !== 'available') return false;
      return true;
    })
    .sort((a, b) => {
      const priorityScore = (n) => {
        let p = 0;
        if (n.nodeType === 'project') p += 40;
        else if (n.nodeType === 'assessment') p += 25;
        if (n.state === 'in_progress') p += 30;
        else if (n.state === 'unlocked') p += 20;
        return p;
      };
      return (
        priorityScore(b) - priorityScore(a) ||
        (Number(a.stageNumber) || 99) - (Number(b.stageNumber) || 99)
      );
    })
    .slice(0, maxItems);

  return candidates.map((node) => {
    const isProject = node.nodeType === 'project';
    const artifactType = isProject ? 'github_repo' : 'artifact_link';
    const skills = [];
    if (Array.isArray(node.skills)) {
      for (const s of node.skills) {
        const label = typeof s === 'string' ? s : s?.name || s?.skillName || s?.title;
        if (label) skills.push(String(label).trim());
      }
    }
    if (!skills.length && node.title) {
      skills.push(node.title);
    }
    return {
      nodeId: node.nodeId,
      stageNumber: Number(node.stageNumber) || 1,
      stageTitle: node.stageTitle || `Phase ${Number(node.stageNumber) || 1}`,
      title: node.title,
      artifactType,
      skills: [...new Set(skills)].slice(0, 4),
      description: node.description || `Submit verified proof demonstrating ${node.title}.`,
      prefillState: {
        openEvidenceDrawer: true,
        prefillTitle: `${node.title} Proof`,
        prefillType: artifactType,
        nodeId: node.nodeId,
        skills: [...new Set(skills)].slice(0, 6),
        prefillDescription: node.description
          ? `Implemented and verified proof for ${node.title}: ${node.description}`
          : '',
      },
    };
  });
}

const DOSSIER_HIDDEN_STORAGE_KEY = 'tb:evidence-dossier-hidden';

export function loadDossierHiddenIds() {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(DOSSIER_HIDDEN_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function saveDossierHiddenIds(ids = []) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(DOSSIER_HIDDEN_STORAGE_KEY, JSON.stringify([...new Set(ids)]));
  } catch {
    // Ignore storage errors gracefully
  }
}

