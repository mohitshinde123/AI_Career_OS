/**
 * Shared pure-JavaScript display formatters for TalentBridge.
 *
 * Ensures raw database snake_case / lowercase enum slugs (e.g., `github_repo`,
 * `open`, `hybrid`, `senior`, `full-stack`, `behavioral`) never leak directly
 * into user-facing badges, cards, or tables.
 */

const ACRONYM_TOKENS = new Map([
  ['ai', 'AI'],
  ['api', 'API'],
  ['ats', 'ATS'],
  ['aws', 'AWS'],
  ['ci', 'CI'],
  ['cd', 'CD'],
  ['css', 'CSS'],
  ['cv', 'CV'],
  ['db', 'DB'],
  ['dsa', 'DSA'],
  ['gcp', 'GCP'],
  ['github', 'GitHub'],
  ['graphql', 'GraphQL'],
  ['html', 'HTML'],
  ['id', 'ID'],
  ['inr', 'INR'],
  ['jd', 'JD'],
  ['js', 'JS'],
  ['lpa', 'LPA'],
  ['ml', 'ML'],
  ['os', 'OS'],
  ['pdf', 'PDF'],
  ['pr', 'PR'],
  ['qa', 'QA'],
  ['rest', 'REST'],
  ['sde', 'SDE'],
  ['sql', 'SQL'],
  ['star', 'STAR'],
  ['tpo', 'TPO'],
  ['ui', 'UI'],
  ['url', 'URL'],
  ['usd', 'USD'],
  ['ux', 'UX'],
]);

function formatWordToken(token) {
  const cleaned = String(token || '').trim();
  if (!cleaned) return '';
  const lower = cleaned.toLowerCase();
  if (ACRONYM_TOKENS.has(lower)) {
    return ACRONYM_TOKENS.get(lower);
  }
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

/**
 * Converts any raw snake_case, kebab-case, camelCase, or lowercase database slug
 * into clean Title Case while preserving known technical acronyms.
 */
export function formatEnumLabel(rawValue, fallback = '—') {
  if (rawValue === null || rawValue === undefined) return fallback;
  const trimmed = String(rawValue).trim();
  if (!trimmed) return fallback;

  const lower = trimmed.toLowerCase();
  if (lower === 'full-stack' || lower === 'full_stack') {
    return 'Full-Stack';
  }
  if (lower === 'on-site' || lower === 'onsite' || lower === 'on_site') {
    return 'On-site';
  }
  if (lower === 'full-time' || lower === 'full_time') {
    return 'Full-Time';
  }
  if (lower === 'part-time' || lower === 'part_time') {
    return 'Part-Time';
  }
  if (lower === 'recruiter-ready' || lower === 'recruiter_ready') {
    return 'Recruiter-Ready';
  }

  const spaced = trimmed
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!spaced) return fallback;
  return spaced.split(' ').map(formatWordToken).join(' ');
}

export const ARTIFACT_TYPE_META = Object.freeze({
  github_repo: Object.freeze({ label: 'GitHub Repository', iconName: 'Github' }),
  github_repository: Object.freeze({ label: 'GitHub Repository', iconName: 'Github' }),
  project_proof: Object.freeze({ label: 'GitHub Repository', iconName: 'Github' }),
  repository: Object.freeze({ label: 'GitHub Repository', iconName: 'Github' }),
  repo: Object.freeze({ label: 'GitHub Repository', iconName: 'Github' }),
  live_demo: Object.freeze({ label: 'Live Deployment', iconName: 'Globe' }),
  live_deployment: Object.freeze({ label: 'Live Deployment', iconName: 'Globe' }),
  deployment: Object.freeze({ label: 'Live Deployment', iconName: 'Globe' }),
  deployment_link: Object.freeze({ label: 'Live Deployment', iconName: 'Globe' }),
  deployment_url: Object.freeze({ label: 'Live Deployment', iconName: 'Globe' }),
  architecture_doc: Object.freeze({ label: 'Architecture Doc', iconName: 'FileText' }),
  design_doc: Object.freeze({ label: 'Design Doc', iconName: 'FileText' }),
  case_study: Object.freeze({ label: 'Technical Case Study', iconName: 'BookOpen' }),
  technical_case_study: Object.freeze({ label: 'Technical Case Study', iconName: 'BookOpen' }),
  artifact_link: Object.freeze({ label: 'Artifact Link', iconName: 'Link2' }),
  artifact_reference: Object.freeze({ label: 'Artifact Link', iconName: 'Link2' }),
  learning_note: Object.freeze({ label: 'Learning Note', iconName: 'FileText' }),
  self_report: Object.freeze({ label: 'Learning Note', iconName: 'FileText' }),
  code_sample: Object.freeze({ label: 'Code Sample', iconName: 'Code2' }),
  pull_request: Object.freeze({ label: 'Pull Request', iconName: 'GitPullRequest' }),
  assessment_pass: Object.freeze({ label: 'Assessment Pass', iconName: 'ClipboardCheck' }),
  assessment_result: Object.freeze({ label: 'Assessment Pass', iconName: 'ClipboardCheck' }),
  interview_defense: Object.freeze({ label: 'Interview Defense', iconName: 'MessageSquareCheck' }),
  portfolio_site: Object.freeze({ label: 'Portfolio Site', iconName: 'Globe' }),
  video_walkthrough: Object.freeze({ label: 'Video Walkthrough', iconName: 'Video' }),
  certification: Object.freeze({ label: 'Certification', iconName: 'Award' }),
  project: Object.freeze({ label: 'Project Artifact', iconName: 'FolderGit2' }),
});

/**
 * Formats an evidence/roadmap artifact type into a display label and Lucide icon name.
 * Falls back safely to clean Title Case for any unknown snake_case/kebab-case key.
 */
export function formatArtifactType(rawType) {
  const normalized = String(rawType || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

  if (normalized && Object.prototype.hasOwnProperty.call(ARTIFACT_TYPE_META, normalized)) {
    return { ...ARTIFACT_TYPE_META[normalized] };
  }

  return {
    label: formatEnumLabel(rawType, 'Artifact'),
    iconName: 'FileCode2',
  };
}

export const PROFILE_ENUM_LABELS = Object.freeze({
  experienceLevel: Object.freeze({
    entry: 'Entry (0–2 yrs)',
    mid: 'Mid-Level (2–4 yrs)',
    senior: 'Senior (4–6 yrs)',
    staff: 'Staff+ (7+ yrs)',
  }),
  workMode: Object.freeze({
    remote: 'Remote',
    hybrid: 'Hybrid',
    onsite: 'On-site',
  }),
  availability: Object.freeze({
    open: 'Open to Work',
    passive: 'Passively Looking',
    not_looking: 'Not Looking',
  }),
  interviewType: Object.freeze({
    behavioral: 'Behavioral (STAR)',
    technical: 'Technical & System Design',
    project: 'Project Deep-Dive',
  }),
});

/**
 * Formats a profile or interview enum value (`experienceLevel`, `workMode`, `availability`,
 * `interviewType`) using `PROFILE_ENUM_LABELS`, falling back cleanly to Title Case.
 */
export function formatProfileEnum(category, rawValue, fallback = '—') {
  if (rawValue === null || rawValue === undefined || String(rawValue).trim() === '') {
    return fallback;
  }
  const normalized = String(rawValue)
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

  const table = PROFILE_ENUM_LABELS[category];
  if (table && Object.prototype.hasOwnProperty.call(table, normalized)) {
    return table[normalized];
  }
  if (category === 'workMode' && normalized === 'on_site') {
    return PROFILE_ENUM_LABELS.workMode.onsite;
  }
  if (category === 'interviewType') {
    if (normalized === 'system_design' || normalized === 'technical_system_design') {
      return PROFILE_ENUM_LABELS.interviewType.technical;
    }
    if (normalized === 'project_deep_dive' || normalized === 'project_defense') {
      return PROFILE_ENUM_LABELS.interviewType.project;
    }
  }
  return formatEnumLabel(rawValue, fallback);
}

/**
 * Grammar-safe count + noun pluralization (e.g., `1 Project Audited` vs `3 Projects Audited`).
 */
export function pluralize(count, singular, plural) {
  const numeric = Number(count);
  const safeCount = Number.isFinite(numeric) ? numeric : 0;
  const resolvedPlural = plural || `${singular}s`;
  return `${safeCount} ${Math.abs(safeCount) === 1 ? singular : resolvedPlural}`;
}

/**
 * Formats years of experience without grammar typos (`1 yr`, `0 yrs`, `4 yrs`).
 */
export function formatYears(n) {
  if (n === null || n === undefined || n === '') return '0 yrs';
  const numeric = Number(n);
  if (!Number.isFinite(numeric) || numeric < 0) return '0 yrs';
  const rounded = Number.isInteger(numeric) ? numeric : Number(numeric.toFixed(1));
  return `${rounded} ${rounded === 1 ? 'yr' : 'yrs'}`;
}

/**
 * Formats a timestamp or Date into a compact relative duration (`just now`, `5m ago`, `3h ago`, `2d ago`).
 * Accepts either a reference `now` timestamp/Date or an options object `{ now, prefix }`.
 * Example: `formatRelativeTime(postedAt, { prefix: 'Posted' })` -> `'Posted 2d ago'`.
 */
export function formatRelativeTime(dateInput, nowOrOptions = Date.now()) {
  const isOptionsObject =
    nowOrOptions !== null
    && typeof nowOrOptions === 'object'
    && !(nowOrOptions instanceof Date);

  const nowInput = isOptionsObject ? (nowOrOptions.now ?? Date.now()) : nowOrOptions;
  const prefix = isOptionsObject && nowOrOptions.prefix ? `${String(nowOrOptions.prefix).trim()} ` : '';

  if (!dateInput) return `${prefix}just now`;
  const timestamp = dateInput instanceof Date ? dateInput.getTime() : Date.parse(String(dateInput));
  if (!Number.isFinite(timestamp)) return `${prefix}just now`;

  const nowMs = nowInput instanceof Date ? nowInput.getTime() : Number(nowInput);
  const diffSeconds = Math.max(0, Math.floor((nowMs - timestamp) / 1000));

  if (diffSeconds < 45) return `${prefix}just now`;

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${prefix}${diffMinutes}m ago`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${prefix}${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${prefix}${diffDays}d ago`;

  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths < 12) return `${prefix}${diffMonths}mo ago`;

  const diffYears = Math.floor(diffDays / 365);
  return `${prefix}${diffYears}y ago`;
}

const SCORE_TONE_PRESETS = Object.freeze({
  emerald: Object.freeze({
    tone: 'emerald',
    label: 'Strong',
    textClass: 'text-[var(--success)]',
    bgClass: 'bg-[var(--success)]/10',
    borderClass: 'border-[var(--success)]/35',
    badgeClass: 'border-[var(--success)]/35 bg-[var(--success)]/10 text-[var(--success)]',
    barClass: 'bg-[var(--success)]',
  }),
  amber: Object.freeze({
    tone: 'amber',
    label: 'Developing',
    textClass: 'text-[var(--warning)]',
    bgClass: 'bg-[var(--warning)]/10',
    borderClass: 'border-[var(--warning)]/35',
    badgeClass: 'border-[var(--warning)]/35 bg-[var(--warning)]/10 text-[var(--warning)]',
    barClass: 'bg-[var(--warning)]',
  }),
  rose: Object.freeze({
    tone: 'rose',
    label: 'Needs Proof',
    textClass: 'text-[var(--danger)]',
    bgClass: 'bg-[var(--danger)]/10',
    borderClass: 'border-[var(--danger)]/35',
    badgeClass: 'border-[var(--danger)]/35 bg-[var(--danger)]/10 text-[var(--danger)]',
    barClass: 'bg-[var(--danger)]',
  }),
  neutral: Object.freeze({
    tone: 'neutral',
    label: 'Not Started',
    textClass: 'text-[var(--text-muted)]',
    bgClass: 'bg-[var(--bg-elevated)]',
    borderClass: 'border-[var(--border-color)]',
    badgeClass: 'border-[var(--border-color)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]',
    barClass: 'bg-[var(--border-color)]',
  }),
});

/**
 * Returns semantic score styling tokens (`<50` rose, `50–74` amber, `75+` emerald).
 * Pass `{ zeroAsNeutral: true }` for unrelated 0% role tracks so they display neutral slate
 * rather than alarming red.
 */
export function getSemanticScoreTone(score, { zeroAsNeutral = false } = {}) {
  const numeric = Number(score);
  if (score === null || score === undefined || score === '' || !Number.isFinite(numeric)) {
    return { ...SCORE_TONE_PRESETS.neutral };
  }
  const clamped = Math.max(0, Math.min(100, numeric));
  if (zeroAsNeutral && clamped === 0) {
    return { ...SCORE_TONE_PRESETS.neutral };
  }
  if (clamped >= 75) {
    return { ...SCORE_TONE_PRESETS.emerald };
  }
  if (clamped >= 50) {
    return { ...SCORE_TONE_PRESETS.amber };
  }
  return { ...SCORE_TONE_PRESETS.rose };
}
