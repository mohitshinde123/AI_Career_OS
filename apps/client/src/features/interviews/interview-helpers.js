/**
 * Pure, DOM-free helpers for Phase 10 AI Interview Studio.
 * Directly runnable under `node --test` alongside server tests.
 */

export const SESSION_TYPE_OPTIONS = Object.freeze([
  {
    value: 'behavioral_system',
    label: 'Behavioral (STAR)',
    shortLabel: 'Behavioral (STAR)',
    description: 'Ownership stories, conflict framing, incident triage, and STAR impact depth.',
  },
  {
    value: 'technical',
    label: 'Technical & System Design',
    shortLabel: 'Technical & System Design',
    description: 'Role-grounded architecture, API contracts, concurrency, and scaling trade-offs.',
  },
  {
    value: 'project_defense',
    label: 'Project Deep-Dive',
    shortLabel: 'Project Deep-Dive',
    description: 'Architecture interrogation referencing your verified GitHub repositories and code.',
  },
]);

export const DIFFICULTY_OPTIONS = Object.freeze([
  { value: 'foundational', label: 'L3 Entry', subtitle: '0–2 yrs · Core execution' },
  { value: 'intermediate', label: 'L4 Mid', subtitle: '2–5 yrs · Autonomous ownership' },
  { value: 'senior', label: 'L5 Senior', subtitle: '5+ yrs · System trade-offs' },
]);

export const INTERVIEW_STYLE_OPTIONS = Object.freeze([
  {
    value: 'coaching',
    label: 'Coaching',
    description: 'Constructive STAR nudges and clear follow-up signals after every answer.',
  },
  {
    value: 'strict_bar_raiser',
    label: 'Strict Bar Raiser',
    description: 'High-bar scrutiny focused on concrete metrics, edge cases, and failure modes.',
  },
]);

export const TURN_COUNT_OPTIONS = Object.freeze([3, 4, 5, 6]);

export function getSessionTypeLabel(type) {
  const normalized = String(type || '').trim().toLowerCase();
  if (normalized === 'behavioral' || normalized === 'behavioral_system') {
    return 'Behavioral (STAR)';
  }
  if (normalized === 'project' || normalized === 'project_defense' || normalized === 'project_deep_dive') {
    return 'Project Deep-Dive';
  }
  if (normalized === 'technical' || normalized === 'system_design') {
    return 'Technical & System Design';
  }
  const match = SESSION_TYPE_OPTIONS.find((opt) => opt.value === normalized);
  return match ? match.label : 'Technical & System Design';
}

export function getDifficultyLabel(level) {
  const match = DIFFICULTY_OPTIONS.find((opt) => opt.value === level);
  return match ? match.label : 'L4 Mid';
}

export function getInterviewStyleLabel(style) {
  const match = INTERVIEW_STYLE_OPTIONS.find((opt) => opt.value === style);
  return match ? match.label : 'Coaching';
}

export function getTurnPhaseLabel(turnKind) {
  switch (String(turnKind || '').trim().toLowerCase()) {
    case 'core_question':
      return 'Core Prompt';
    case 'tradeoff_followup':
      return 'Follow-up Probe';
    case 'project_probe':
      return 'Project Deep-Dive Probe';
    case 'debugging_scenario':
      return 'Incident & Debugging Probe';
    default:
      return 'Follow-up Probe';
  }
}

export function getReadinessBandMeta(band) {
  switch (band) {
    case 'strong_signal':
      return {
        label: 'Strong Hire Signal',
        badgeStatus: 'verified',
        badgeClass: 'border border-[var(--success)]/35 bg-[var(--success)]/10 text-[var(--success)]',
      };
    case 'interview_ready':
      return {
        label: 'Lean Hire',
        badgeStatus: 'active',
        badgeClass: 'border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] text-[var(--color-primary)]',
      };
    case 'developing':
      return {
        label: 'Needs Practice',
        badgeStatus: 'developing',
        badgeClass: 'border border-[var(--warning)]/35 bg-[var(--warning)]/10 text-[var(--warning)]',
      };
    default:
      return {
        label: 'Insufficient Evidence',
        badgeStatus: 'needs_proof',
        badgeClass: 'border border-[var(--danger)]/35 bg-[var(--danger)]/10 text-[var(--danger)]',
      };
  }
}

export function getSessionStatusMeta(status, passed = null, overallScore = null) {
  if (status === 'in_progress') {
    return {
      label: 'In Progress',
      badgeStatus: 'active',
      badgeClass: 'border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] text-[var(--color-primary)]',
    };
  }
  if (status === 'abandoned') {
    return {
      label: 'Ended Early',
      badgeStatus: 'upcoming',
      badgeClass: 'border border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]',
    };
  }
  if (overallScore !== null && overallScore !== undefined && Number(overallScore) <= 15) {
    return {
      label: 'Insufficient Evidence',
      badgeStatus: 'needs_proof',
      badgeClass: 'border border-[var(--danger)]/35 bg-[var(--danger)]/10 text-[var(--danger)]',
    };
  }
  if (passed === true) {
    return {
      label: 'Passed Rubric',
      badgeStatus: 'verified',
      badgeClass: 'border border-[var(--success)]/35 bg-[var(--success)]/10 text-[var(--success)]',
    };
  }
  return {
    label: 'Needs Practice',
    badgeStatus: 'developing',
    badgeClass: 'border border-[var(--warning)]/35 bg-[var(--warning)]/10 text-[var(--warning)]',
  };
}

/**
 * Generates 3 clickable Recommended Interview Drills tailored to the user's role,
 * verified projects, and detected missing skills.
 */
export function buildRecommendedInterviewDrills({
  roleTitle = 'Full-Stack Developer',
  verifiedProjects = [],
  missingSkills = [],
} = {}) {
  const topProject = Array.isArray(verifiedProjects) && verifiedProjects.length > 0
    ? verifiedProjects[0]
    : null;
  const topGap = Array.isArray(missingSkills) && missingSkills.length > 0
    ? missingSkills[0]
    : 'API reliability & database indexing';

  return [
    {
      id: 'drill-behavioral-star',
      sessionType: 'behavioral_system',
      difficulty: 'intermediate',
      interviewStyle: 'coaching',
      totalTurns: 4,
      focusTopic: 'Production incident ownership and cross-team trade-offs',
      badgeLabel: 'Behavioral (STAR)',
      title: 'STAR Ownership & Incident Triage',
      description: `Practice crisp 80–150 word STAR responses on ambiguous bugs, rollback calls, and stakeholder alignment for ${roleTitle}.`,
      meta: '4 Questions · L4 Mid · Coaching',
    },
    {
      id: 'drill-technical-design',
      sessionType: 'technical',
      difficulty: 'senior',
      interviewStyle: 'strict_bar_raiser',
      totalTurns: 4,
      focusTopic: topGap,
      badgeLabel: 'Technical & System Design',
      title: `Bar-Raiser Drill: ${topGap}`,
      description: 'Defend data invariants, caching vs. consistency trade-offs, and failure isolation under burst traffic.',
      meta: '4 Questions · L5 Senior · Bar Raiser',
    },
    {
      id: 'drill-project-deep-dive',
      sessionType: 'project_defense',
      difficulty: 'intermediate',
      interviewStyle: 'strict_bar_raiser',
      totalTurns: 4,
      targetEvidenceItemId: topProject?.id || undefined,
      focusTopic: topProject ? `${topProject.title} architecture & failure modes` : `${roleTitle} capstone architecture`,
      badgeLabel: 'Project Deep-Dive',
      title: topProject ? `Defend ${topProject.title}` : 'Architecture & Project Deep-Dive',
      description: topProject
        ? `Interrogate your verified repository (${(topProject.detectedLanguages || []).slice(0, 3).join(', ') || 'GitHub proof'}) on endpoints, schemas, and edge cases.`
        : 'Walk through a real system you built, covering schema decisions, auth boundaries, and regression tests.',
      meta: '4 Questions · L4 Mid · Project Proof',
    },
  ];
}

export function formatDurationClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function countAnswerWords(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function computeSessionProgressRatio(answeredCount, totalTurns) {
  const total = Math.max(1, Number(totalTurns) || 1);
  const answered = Math.max(0, Math.min(total, Number(answeredCount) || 0));
  return answered / total;
}

export function formatShortDate(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
