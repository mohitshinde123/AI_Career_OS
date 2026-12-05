import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@clerk/react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ArrowRight,
  Bookmark,
  Briefcase,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Clock,
  ExternalLink,
  FileText,
  MapPin,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { InlineError } from '../../components/Feedback.jsx';
import { PortalWorkspaceSkeleton } from '../../components/Skeletons.jsx';
import { apiRequest } from '../../lib/api.js';
import { useCareerState } from '../../lib/career-state.jsx';
import { m, STEP_TRANSITION } from '../../lib/motion.js';
import { formatRelativeTime } from '../../utils/formatters.js';
import {
  inferTargetDepartmentFromRole,
  scoreAndSortJobs,
} from '../../utils/jobMatcher.js';
import {
  collectUserSkillSet,
  getMatchScoreTone,
} from '../career-directory/catalog-display.js';
import {
  EMPLOYMENT_TYPE_LABELS,
  WORK_MODE_LABELS,
} from '../expansion/expansion-helpers.js';
import {
  formatFitMeta,
  isSafeExternalUrl,
} from '../proof-dossier/proof-dossier-helpers.js';
import {
  buildCoachGapPrompt,
  clampPercent,
  getReadinessBadgeMeta,
  getScoreColorVar,
} from '../resumes/resume-analysis-helpers.js';
import { getExperienceFitBadgeMeta } from '../companies/company-helpers.js';
import AiJobMatcherPanel from './components/AiJobMatcherPanel.jsx';
import TopMatchingCompaniesRow from './components/TopMatchingCompaniesRow.jsx';

const SAVED_JOBS_STORAGE_KEY = 'talentbridge-saved-job-ids';

const DEPARTMENT_CHIPS = ['All', 'Engineering', 'Product', 'Design', 'Data'];
const WORK_MODE_CHIPS = [
  { value: 'all', label: 'All' },
  { value: 'remote', label: 'Remote' },
  { value: 'hybrid', label: 'Hybrid' },
  { value: 'onsite', label: 'On-site' },
];
const REGION_OPTIONS = [
  { value: 'all', label: 'All Regions' },
  { value: 'US', label: 'US' },
  { value: 'Europe', label: 'Europe' },
  { value: 'APAC', label: 'India / APAC' },
  { value: 'Global', label: 'Global / Remote' },
];
const JOB_SORT_OPTIONS = [
  { value: 'best_match', label: 'Sort: Highest Match' },
  { value: 'most_recent', label: 'Sort: Most Recent' },
  { value: 'lowest_min_readiness', label: 'Sort: Lowest Min Readiness' },
];

const INPUT_CLASS =
  'h-10 w-full rounded-[8px] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]/40';

function readSavedJobIds() {
  try {
    const raw = window.localStorage.getItem(SAVED_JOBS_STORAGE_KEY);
    const parsed = JSON.parse(raw || '[]');
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    return new Set();
  }
}

function JobDetailDrawer({
  job,
  isSaved,
  application,
  userReadiness,
  selectedResumeId,
  isSubmitting,
  onToggleSave,
  onApplyExternal,
  onApplyWithProof,
  onClose,
}) {
  useEffect(() => {
    if (!job) return undefined;
    function onKeyDown(event) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [job, onClose]);

  if (!job) return null;

  const analysis = job.matchAnalysis || null;
  const displayScore = analysis?.overallMatchScore ?? job.matchPercent ?? 0;
  const tone = getMatchScoreTone(displayScore);
  const readinessMeta = analysis ? getReadinessBadgeMeta(analysis.readinessLevel) : null;
  const experienceFitMeta = analysis ? getExperienceFitBadgeMeta(analysis.experienceFit) : null;
  const matchedList = analysis?.matchedSkills?.length ? analysis.matchedSkills : (job.matchedSkills || []);
  const mustHaveMissing = analysis?.missingSkills?.mustHave ?? job.missingSkills ?? [];
  const niceToHaveMissing = analysis?.missingSkills?.niceToHave ?? [];
  const safeExternalUrl = isSafeExternalUrl(job.applicationUrl) ? job.applicationUrl : '';
  const meetsReadiness = userReadiness !== null && userReadiness >= (job.minReadinessScore ?? 0);
  const resumeEditUrl =
    selectedResumeId && selectedResumeId !== 'profile' && selectedResumeId !== 'active'
      ? `/resumes/${encodeURIComponent(selectedResumeId)}?tab=analysis`
      : '/resumes';
  const coachPromptUrl = `/coach?prompt=${encodeURIComponent(
    buildCoachGapPrompt({
      jobTitle: job.title,
      companyName: job.employerName,
      missingMustHave: mustHaveMissing,
      overallMatchScore: displayScore,
    }),
  )}`;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#151C17]/55 backdrop-blur-[2px]"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="job-detail-drawer-title"
        className="flex h-full w-full max-w-lg flex-col border-l border-[var(--border-color)] bg-[var(--bg-surface)] shadow-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-color)] px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] border border-[var(--color-soft-green)]/70 bg-[var(--bg-active-nav)] font-mono text-xs font-bold text-[var(--color-primary)]"
              aria-hidden="true"
            >
              {job.monogram}
            </span>
            <div className="min-w-0">
              <p className="mb-0 truncate text-xs font-semibold text-[var(--color-primary)]">
                {job.employerName} · Verified via {job.sourceLabel}
              </p>
              <h2
                id="job-detail-drawer-title"
                className="mt-0.5 mb-0 truncate text-lg font-bold tracking-tight text-[var(--text-primary)]"
              >
                {job.title}
              </h2>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => onToggleSave(job.id)}
              aria-label={isSaved ? 'Remove job from saved' : 'Save job'}
              className={`flex h-9 w-9 items-center justify-center rounded-[8px] border transition-colors ${
                isSaved
                  ? 'border-[var(--color-accent)] bg-[var(--color-secondary-soft)] text-[var(--color-accent)]'
                  : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]'
              }`}
            >
              <Star className={`h-4 w-4 ${isSaved ? 'fill-current' : ''}`} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close job details drawer"
              className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* Metadata Summary */}
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
            {job.location ? (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                {job.location}
              </span>
            ) : null}
            <span>·</span>
            <span>{WORK_MODE_LABELS[job.workMode] || job.workMode}</span>
            <span>·</span>
            <span>{EMPLOYMENT_TYPE_LABELS[job.employmentType] || job.employmentType}</span>
            <span>·</span>
            <span>{job.department}</span>
            {job.compensationRange ? (
              <>
                <span>·</span>
                <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                  {job.compensationRange}
                </span>
              </>
            ) : null}
          </div>

          {/* Match & Readiness Breakdown */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-[10px] border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="mb-0 text-[11px] font-medium text-[var(--text-secondary)]">Overall Fit</p>
                {readinessMeta ? (
                  <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${readinessMeta.badgeClass}`}>
                    {readinessMeta.label}
                  </span>
                ) : null}
              </div>
              <p className={`mt-1 mb-0 font-mono text-2xl font-bold tabular-nums ${tone.textClass}`}>
                {displayScore}%
              </p>
              <p className="mt-0.5 mb-0 text-[11px] text-[var(--text-muted)]">
                {matchedList.length} matched skill{matchedList.length === 1 ? '' : 's'}
                {experienceFitMeta ? ` · ${experienceFitMeta.label}` : ''}
              </p>
            </div>
            <div className="rounded-[10px] border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5">
              <p className="mb-0 text-[11px] font-medium text-[var(--text-secondary)]">Target Readiness</p>
              <p className="mt-1 mb-0 font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                {job.minReadinessScore ?? 0}%
              </p>
              <p className={`mt-0.5 mb-0 text-[11px] ${meetsReadiness ? 'text-[var(--success)]' : 'text-[var(--text-muted)]'}`}>
                {userReadiness !== null
                  ? meetsReadiness
                    ? `Your readiness (${userReadiness}%) meets target`
                    : `Your readiness is ${userReadiness}%`
                  : 'Complete roadmap proofs to calibrate'}
              </p>
            </div>
          </div>

          {/* Multi-Factor Fit Breakdown */}
          {analysis?.breakdown ? (
            <div className="space-y-2 rounded-[10px] border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5">
              <p className="mb-0 text-xs font-semibold text-[var(--text-primary)]">
                Multi-Factor Match Breakdown
              </p>
              {[
                ['Skills Match', analysis.breakdown.skillsMatch],
                ['Experience Match', analysis.breakdown.experienceMatch],
                ['Project & Domain Match', analysis.breakdown.projectDomainMatch],
              ].map(([label, val]) => {
                const pct = clampPercent(val);
                return (
                  <div key={label} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[var(--text-secondary)]">{label}</span>
                      <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                        {pct}%
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-surface)]">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${pct}%`, backgroundColor: getScoreColorVar(pct) }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}

          {/* Why You Fit */}
          {analysis?.whyYouFit?.length ? (
            <div className="space-y-1.5">
              <p className="mb-0 text-xs font-semibold text-[var(--color-primary)]">
                Why You Fit
              </p>
              <ul className="m-0 list-none space-y-1.5 pl-0">
                {analysis.whyYouFit.map((reason, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2 rounded-[8px] border border-[var(--color-soft-green)]/50 bg-[var(--bg-active-nav)] px-3 py-2 text-xs text-[var(--text-primary)]"
                  >
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]" aria-hidden="true" />
                    <span>{reason}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {/* Matched Skills */}
          <div className="space-y-2">
            <p className="mb-0 text-xs font-semibold text-[var(--text-primary)]">
              Matched Skills ({matchedList.length})
            </p>
            {matchedList.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {matchedList.map((skill) => (
                  <span
                    key={skill}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-2.5 py-1 text-xs font-medium text-[var(--success)]"
                  >
                    <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>{skill}</span>
                  </span>
                ))}
              </div>
            ) : (
              <p className="mb-0 text-xs text-[var(--text-muted)]">
                No verified skills matched yet for this listing.
              </p>
            )}
          </div>

          {/* Missing Skill Gaps (Must-Have vs Nice-to-Have) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="mb-0 text-xs font-semibold text-[var(--text-primary)]">
                Missing Skill Gaps ({mustHaveMissing.length + niceToHaveMissing.length})
              </p>
              <Link
                to="/evidence?fastTrack=1"
                className="text-xs font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)]"
              >
                Log Proof →
              </Link>
            </div>

            {mustHaveMissing.length > 0 ? (
              <div className="space-y-1">
                <p className="mb-0 text-[11px] font-semibold text-[var(--danger)]">
                  Must-Have Gaps
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {mustHaveMissing.map((skill) => (
                    <span
                      key={skill}
                      className="rounded-md border border-[var(--danger)]/40 bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--danger)]"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <p className="mb-0 text-xs text-[var(--success)]">
                Zero must-have skill gaps detected for this listing.
              </p>
            )}

            {niceToHaveMissing.length > 0 ? (
              <div className="space-y-1">
                <p className="mb-0 text-[11px] font-semibold text-[var(--text-secondary)]">
                  Nice-to-Have Gaps
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {niceToHaveMissing.map((skill) => (
                    <span
                      key={skill}
                      className="rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)]"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          {/* Tailor Resume Checklist */}
          {analysis?.tailoringTips?.length ? (
            <div className="space-y-2 rounded-[10px] border border-[var(--border-color)] bg-[var(--bg-elevated)] p-3.5">
              <p className="mb-0 text-xs font-semibold text-[var(--text-primary)]">
                Tailor Resume Before Applying
              </p>
              <ul className="m-0 list-none space-y-1.5 pl-0">
                {analysis.tailoringTips.map((tip, idx) => (
                  <li key={idx} className="flex items-start gap-1.5 text-xs text-[var(--text-secondary)]">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2 pt-1">
                <Link
                  to={resumeEditUrl}
                  className="inline-flex items-center gap-1 rounded-[7px] border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--color-primary)]"
                >
                  <FileText className="h-3 w-3" aria-hidden="true" />
                  <span>Tailor in Resume Studio</span>
                </Link>
                <Link
                  to={coachPromptUrl}
                  className="inline-flex items-center gap-1 rounded-[7px] border border-[var(--color-primary)] bg-[var(--bg-active-nav)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--color-primary)]"
                >
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  <span>Ask Career Coach</span>
                </Link>
              </div>
            </div>
          ) : null}

          {/* Role Description */}
          <div className="space-y-1.5">
            <p className="mb-0 text-xs font-semibold text-[var(--text-primary)]">
              Role Description
            </p>
            <p className="mb-0 whitespace-pre-line text-sm leading-relaxed text-[var(--text-secondary)]">
              {job.description || 'Direct verified employer role posting.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)] bg-[var(--bg-elevated)] px-5 py-3.5">
          {safeExternalUrl ? (
            <a
              href={safeExternalUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onApplyExternal(job)}
              className="inline-flex h-10 items-center gap-1.5 rounded-[8px] border border-[var(--color-secondary)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-secondary-soft)]"
            >
              <span>Apply ↗</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          ) : (
            <button
              type="button"
              onClick={() => onApplyExternal(job)}
              className="inline-flex h-10 items-center gap-1.5 rounded-[8px] border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-main)]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Log Application</span>
            </button>
          )}

          {application ? (
            <Link
              to={`/p/${application.candidateHandle}`}
              className="inline-flex h-10 items-center gap-1.5 rounded-[8px] border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-4 text-xs font-semibold text-[var(--success)]"
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>View Sent Dossier</span>
            </Link>
          ) : (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => onApplyWithProof(job)}
              className="inline-flex h-10 items-center gap-1.5 rounded-[8px] bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)] disabled:opacity-60"
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isSubmitting ? 'Applying…' : 'Apply with Verified Proof'}</span>
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}

export default function VerifiedJobsPage() {
  const { getToken } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { account, controlCenter, skillGapState } = useCareerState();

  const [items, setItems] = useState([]);
  const [myDossier, setMyDossier] = useState(null);
  const [applicationsByJobId, setApplicationsByJobId] = useState({});
  const [applyingJobId, setApplyingJobId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters & sorting
  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('All');
  const [workMode, setWorkMode] = useState('all');
  const [region, setRegion] = useState('all');
  const [sortBy, setSortBy] = useState('best_match');
  const [savedOnly, setSavedOnly] = useState(false);
  const [savedJobIds, setSavedJobIds] = useState(readSavedJobIds);

  // Slide-over drawer + Apply -> Log to Outcomes prompt bar
  const [selectedJob, setSelectedJob] = useState(null);
  const [pendingOutcomeJob, setPendingOutcomeJob] = useState(null);
  const [loggingOutcome, setLoggingOutcome] = useState(false);

  // AI Job Matcher context & mode
  const [activeMode, setActiveMode] = useState('opportunities');
  const [selectedResumeId, setSelectedResumeId] = useState('active');
  const [resumes, setResumes] = useState([]);
  const [matcherSignals, setMatcherSignals] = useState(null);
  const [matchHistory, setMatchHistory] = useState([]);
  const [matchByJobId, setMatchByJobId] = useState({});
  const [companyRecs, setCompanyRecs] = useState([]);
  const [companyRecsResumeUsed, setCompanyRecsResumeUsed] = useState(null);
  const [directoryCompanies, setDirectoryCompanies] = useState([]);

  const autoAppliedRef = useRef('');

  const userReadiness = controlCenter?.whereYouAre?.readinessScore ?? null;
  const targetRoleTitle = controlCenter?.currentGoal?.roleTitle || account?.profile?.targetRole || '';
  const targetDepartment = useMemo(
    () => inferTargetDepartmentFromRole(targetRoleTitle, ''),
    [targetRoleTitle],
  );

  const userVerifiedSkills = useMemo(() => {
    const skillSet = collectUserSkillSet({ controlCenter, skillGapState, account });
    return [...skillSet];
  }, [controlCenter, skillGapState, account]);

  const loadJobs = useCallback(async ({ q = search, mode = workMode, resumeRef = selectedResumeId, signal } = {}) => {
    setError('');
    try {
      const token = await getToken();
      const params = new URLSearchParams();
      if (q.trim()) params.set('search', q.trim());
      if (mode !== 'all') params.set('workMode', mode);
      const query = params.toString() ? `?${params.toString()}` : '';

      const oppParams = new URLSearchParams(params);
      if (resumeRef && resumeRef !== 'active') oppParams.set('resumeId', resumeRef);
      const oppQuery = oppParams.toString() ? `?${oppParams.toString()}` : '';

      const [jobsResult, dossierResult, appsResult, oppResult, contextResult, companyRecsResult, directoryResult] = await Promise.all([
        apiRequest(`/jobs/verified${query}`, { token, signal }),
        apiRequest('/proof-dossiers/me', { token, signal }).catch(() => ({ dossier: null })),
        apiRequest('/verified-jobs/my-applications', { token, signal }).catch(() => ({ items: [] })),
        apiRequest(`/job-matcher/opportunities${oppQuery}`, { token, signal }).catch(() => null),
        apiRequest(`/job-matcher/context?resumeId=${encodeURIComponent(resumeRef || 'active')}`, { token, signal }).catch(() => null),
        apiRequest(`/companies/recommendations?resumeId=${encodeURIComponent(resumeRef || 'active')}&limit=3`, { token, signal }).catch(() => null),
        apiRequest('/companies', { token, signal }).catch(() => null),
      ]);

      setItems(Array.isArray(jobsResult?.items) ? jobsResult.items : []);
      setMyDossier(dossierResult?.dossier || null);

      const appMap = {};
      for (const app of (Array.isArray(appsResult?.items) ? appsResult.items : [])) {
        if (app?.jobPostingId) {
          appMap[String(app.jobPostingId)] = app;
        }
      }
      setApplicationsByJobId(appMap);

      if (oppResult) {
        const oppMap = {};
        for (const opp of (Array.isArray(oppResult.items) ? oppResult.items : [])) {
          if (opp?.id && opp.matchAnalysis) {
            oppMap[String(opp.id)] = opp.matchAnalysis;
          }
        }
        setMatchByJobId(oppMap);
        if (Array.isArray(oppResult.resumes)) setResumes(oppResult.resumes);
        if (oppResult.signals) setMatcherSignals(oppResult.signals);
        if (oppResult.selectedResumeId && resumeRef === 'active') {
          setSelectedResumeId(oppResult.selectedResumeId);
        }
      }

      if (contextResult) {
        if (Array.isArray(contextResult.resumes)) setResumes(contextResult.resumes);
        if (contextResult.signals) setMatcherSignals(contextResult.signals);
        if (Array.isArray(contextResult.history)) setMatchHistory(contextResult.history);
        if (contextResult.selectedResumeId && resumeRef === 'active') {
          setSelectedResumeId(contextResult.selectedResumeId);
        }
      }

      if (companyRecsResult) {
        setCompanyRecs(
          Array.isArray(companyRecsResult.recommendations) ? companyRecsResult.recommendations : [],
        );
        setCompanyRecsResumeUsed(companyRecsResult.resumeUsed || null);
      }

      if (directoryResult?.companies) {
        setDirectoryCompanies(directoryResult.companies);
      }
    } catch (requestError) {
      if (requestError.name !== 'AbortError') {
        setError(requestError.message || 'Could not load verified opportunities.');
      }
    } finally {
      setLoading(false);
    }
  }, [getToken, search, workMode, selectedResumeId]);

  useEffect(() => {
    const controller = new AbortController();
    loadJobs({ signal: controller.signal });
    return () => controller.abort();
  }, [loadJobs]);

  const toggleSaveJob = useCallback((jobId) => {
    const key = String(jobId);
    setSavedJobIds((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
        toast.message('Removed from saved jobs');
      } else {
        next.add(key);
        toast.success('Saved job for later');
      }
      try {
        window.localStorage.setItem(SAVED_JOBS_STORAGE_KEY, JSON.stringify([...next]));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const submitProofApplication = useCallback(async (jobId) => {
    if (!jobId) return;
    setApplyingJobId(jobId);
    try {
      const token = await getToken();
      const result = await apiRequest(`/verified-jobs/${encodeURIComponent(jobId)}/apply-with-proof`, {
        token,
        method: 'POST',
        body: {},
      });
      if (result?.application) {
        setApplicationsByJobId((prev) => ({
          ...prev,
          [String(jobId)]: result.application,
        }));
      }
      if (result?.alreadyApplied) {
        toast.message('You have already applied to this verified role with your proof dossier.');
      } else {
        const ctcLabel = result?.application?.ctcFit?.label || 'Recorded';
        toast.success(`Applied with Verified Proof · ${ctcLabel}`);
        const matchedJob = items.find((j) => String(j.id) === String(jobId));
        if (matchedJob) setPendingOutcomeJob(matchedJob);
      }
    } catch (requestError) {
      if (requestError?.code === 'PROOF_DOSSIER_REQUIRED' || requestError?.status === 409) {
        const target = requestError?.details?.redirectTo || `/proof/create?returnJobId=${encodeURIComponent(jobId)}`;
        toast.message('Publish your Verified Proof Dossier to complete your application.');
        navigate(target);
        return;
      }
      toast.error(requestError?.message || 'Could not submit your verified proof application.');
    } finally {
      setApplyingJobId('');
    }
  }, [getToken, navigate, items]);

  const completeApplyJobId = (searchParams.get('completeApplyJobId') || '').trim();
  useEffect(() => {
    if (loading || !completeApplyJobId || autoAppliedRef.current === completeApplyJobId) return;
    autoAppliedRef.current = completeApplyJobId;

    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('completeApplyJobId');
    setSearchParams(nextParams, { replace: true });
    submitProofApplication(completeApplyJobId);
  }, [loading, completeApplyJobId, searchParams, setSearchParams, submitProofApplication]);

  function handleApplyWithProofClick(job) {
    const hasPublishedDossier = myDossier && myDossier.status === 'published';
    if (!hasPublishedDossier) {
      navigate(`/proof/create?returnJobId=${encodeURIComponent(job.id)}`);
      return;
    }
    submitProofApplication(job.id);
  }

  function handleExternalApplyClick(job) {
    setPendingOutcomeJob(job);
  }

  async function handleOneClickLogOutcome(job) {
    if (!job || loggingOutcome) return;
    setLoggingOutcome(true);
    try {
      const token = await getToken();
      await apiRequest('/outcomes', {
        token,
        method: 'POST',
        body: {
          companyName: job.employerName || 'Verified Employer',
          roleTitle: job.title,
          jobUrl: isSafeExternalUrl(job.applicationUrl) ? job.applicationUrl : '',
          location: job.location || '',
          source: 'Job Market',
          salaryRange: job.compensationRange || '',
          status: 'applied',
          notes: `Logged from Verified Jobs (${job.matchPercent ?? 0}% skill match · ${job.sourceLabel || 'ATS'}).`,
          appliedAt: new Date().toISOString(),
          ...(userReadiness !== null ? { readinessAtApply: Math.round(Number(userReadiness)) } : {}),
        },
      });
      setPendingOutcomeJob(null);
      toast.success(`Logged ${job.employerName} — ${job.title} to Career Outcomes`, {
        action: {
          label: 'View Outcomes',
          onClick: () => navigate('/outcomes'),
        },
      });
    } catch (requestError) {
      // Fallback: open Outcomes form prefilled so user never hits a dead end
      const params = new URLSearchParams({
        prefill: '1',
        company: job.employerName || '',
        role: job.title || '',
        url: isSafeExternalUrl(job.applicationUrl) ? job.applicationUrl : '',
        location: job.location || '',
        salary: job.compensationRange || '',
        source: 'Job Market',
      });
      setPendingOutcomeJob(null);
      toast.message(requestError?.message || 'Opening Career Outcomes prefilled for you.');
      navigate(`/outcomes?${params.toString()}`);
    } finally {
      setLoggingOutcome(false);
    }
  }

  // Score, extract technical skills, merge backend multi-factor matchAnalysis, and rank jobs
  const scoredJobs = useMemo(() => {
    const baseScored = scoreAndSortJobs(items, userVerifiedSkills, targetDepartment, sortBy);
    const enriched = baseScored.map((job) => {
      const matchAnalysis = matchByJobId[String(job.id)] || null;
      return {
        ...job,
        matchAnalysis,
        effectiveMatchPercent: matchAnalysis?.overallMatchScore ?? job.matchPercent ?? 0,
      };
    });
    if (sortBy === 'best_match') {
      enriched.sort((a, b) => (b.effectiveMatchPercent ?? 0) - (a.effectiveMatchPercent ?? 0));
    }
    return enriched;
  }, [items, userVerifiedSkills, targetDepartment, sortBy, matchByJobId]);

  // Client-side instant filtering across Department, Work Mode, Region, Search, Saved
  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scoredJobs.filter((job) => {
      if (department !== 'All' && job.department !== department) return false;
      if (workMode !== 'all' && job.workMode !== workMode) return false;
      if (region !== 'all' && job.region !== region) return false;
      if (savedOnly && !savedJobIds.has(String(job.id))) return false;
      if (q) {
        const haystack = `${job.title} ${job.employerName} ${job.location || ''} ${job.extractedSkills.join(' ')} ${job.department}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [scoredJobs, department, workMode, region, savedOnly, savedJobIds, search]);

  if (loading) {
    return <PortalWorkspaceSkeleton label="Loading verified opportunities & AI Job Matcher" />;
  }

  const hasPublishedDossier = Boolean(myDossier && myDossier.status === 'published');
  const activeResumeUrl =
    selectedResumeId && selectedResumeId !== 'profile' && selectedResumeId !== 'active'
      ? `/resumes/${encodeURIComponent(selectedResumeId)}?tab=analysis`
      : '/resumes';

  return (
    <m.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0, transition: STEP_TRANSITION }}
      className={`mx-auto w-full max-w-[1440px] space-y-5 ${pendingOutcomeJob ? 'pb-16' : ''}`}
    >
      {/* Header */}
      <header className="flex flex-col gap-3 border-b border-[var(--border-color)] pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <p className="mb-0 inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-[var(--color-primary)]">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Verified Talent Network · AI Job Matcher
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Verified Jobs &amp; AI Job Matcher
          </h1>
          <p className="mb-0 max-w-2xl text-sm text-[var(--text-secondary)]">
            Direct ATS roles and custom job descriptions scored against your active resume, skills, experience, and project domains.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/proof/create"
            className="inline-flex h-10 items-center justify-center rounded-[8px] bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] whitespace-nowrap"
          >
            {hasPublishedDossier ? `Edit Proof Dossier (@${myDossier.handle})` : 'Create Proof Dossier'}
          </Link>
          <Link
            to="/outcomes"
            className="inline-flex h-10 items-center justify-center rounded-[8px] border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] whitespace-nowrap"
          >
            Career Outcomes
          </Link>
        </div>
      </header>

      {/* Resume Context Selector + Mode Tabs */}
      <section className="flex flex-col gap-3 rounded-[12px] border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          {resumes.length > 0 ? (
            <label className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                Matching against resume:
              </span>
              <select
                value={selectedResumeId}
                onChange={(e) => setSelectedResumeId(e.target.value)}
                aria-label="Select resume for job matching"
                className="h-9 rounded-[8px] border border-[var(--border-color)] bg-[var(--input-bg)] px-3 text-xs font-semibold text-[var(--text-primary)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]/40"
              >
                {resumes.map((res) => (
                  <option key={res.id} value={res.id}>
                    {res.title}{res.targetRoleTitle ? ` (${res.targetRoleTitle})` : ''}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)]">
                <Sparkles className="h-3.5 w-3.5 text-[var(--color-primary)]" aria-hidden="true" />
                Matching from Career Profile
              </span>
              <Link
                to="/resumes"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--color-primary)] hover:underline"
              >
                <span>Create or Upload Resume</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>
          )}

          {matcherSignals ? (
            <span className="text-xs text-[var(--text-muted)]">
              {matcherSignals.skills?.length || 0} skills · {matcherSignals.yearsOfExperience ?? 0} yrs exp · {matcherSignals.counts?.projects ?? 0} projects
            </span>
          ) : null}

          <Link
            to={activeResumeUrl}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--color-primary)] hover:underline"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Analyze Resume</span>
          </Link>
        </div>

        <div
          className="inline-flex rounded-[9px] border border-[var(--border-color)] bg-[var(--bg-elevated)] p-1"
          role="tablist"
          aria-label="Job Matcher mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeMode === 'opportunities'}
            onClick={() => setActiveMode('opportunities')}
            className={`inline-flex items-center gap-1.5 rounded-[7px] px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeMode === 'opportunities'
                ? 'bg-[var(--bg-surface)] text-[var(--color-primary)] shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Briefcase className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Matched Opportunities ({filteredJobs.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeMode === 'paste_jd'}
            onClick={() => setActiveMode('paste_jd')}
            className={`inline-flex items-center gap-1.5 rounded-[7px] px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeMode === 'paste_jd'
                ? 'bg-[var(--bg-surface)] text-[var(--color-primary)] shadow-xs'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Paste Job Description (JD)</span>
            {matchHistory.length > 0 ? (
              <span className="rounded-full bg-[var(--bg-active-nav)] px-1.5 py-0.2 font-mono text-[10px] text-[var(--color-primary)]">
                {matchHistory.length}
              </span>
            ) : null}
          </button>
        </div>
      </section>

      <TopMatchingCompaniesRow
        recommendations={companyRecs}
        loading={loading}
        resumeUsed={companyRecsResumeUsed}
      />

      {error ? (
        <InlineError
          message={error}
          onRetry={() => {
            setLoading(true);
            loadJobs();
          }}
        />
      ) : null}

      {activeMode === 'paste_jd' ? (
        <AiJobMatcherPanel
          selectedResumeId={selectedResumeId}
          signals={matcherSignals}
          history={matchHistory}
          companies={directoryCompanies}
          onHistoryAdded={(newItem) =>
            setMatchHistory((prev) => [newItem, ...prev.filter((item) => item.id !== newItem.id)])
          }
          getToken={getToken}
        />
      ) : (
        <>
      {/* Filter & Sort Panel */}
      <section className="space-y-3 rounded-[12px] border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            loadJobs();
          }}
          className="grid grid-cols-1 gap-3 md:grid-cols-12"
        >
          <div className="relative md:col-span-5">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, company, or technical skill (React, Node.js, AWS)…"
              aria-label="Search verified jobs"
              className={`${INPUT_CLASS} pl-9`}
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              aria-label="Filter by region"
              className={INPUT_CLASS}
            >
              {REGION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="Sort jobs"
              className={INPUT_CLASS}
            >
              {JOB_SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <button
              type="button"
              onClick={() => setSavedOnly((prev) => !prev)}
              className={`inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-[8px] border px-3 text-xs font-semibold transition-colors ${
                savedOnly
                  ? 'border-[var(--color-accent)] bg-[var(--color-secondary-soft)] text-[var(--color-secondary)]'
                  : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Saved ({savedJobIds.size})</span>
            </button>
          </div>
        </form>

        {/* Department + Work Mode Chips */}
        <div className="flex flex-col gap-2.5 border-t border-[var(--border-color)] pt-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by department">
            <span className="mr-1 text-xs font-medium text-[var(--text-secondary)]">Department:</span>
            {DEPARTMENT_CHIPS.map((dept) => {
              const active = department === dept;
              return (
                <button
                  key={dept}
                  type="button"
                  onClick={() => setDepartment(dept)}
                  className={`rounded-[8px] border px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'border-[var(--color-primary)] bg-[var(--bg-active-nav)] text-[var(--color-primary)]'
                      : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {dept}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by work mode">
            <span className="mr-1 text-xs font-medium text-[var(--text-secondary)]">Work Mode:</span>
            {WORK_MODE_CHIPS.map((mode) => {
              const active = workMode === mode.value;
              return (
                <button
                  key={mode.value}
                  type="button"
                  onClick={() => setWorkMode(mode.value)}
                  className={`rounded-[8px] border px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'border-[var(--color-primary)] bg-[var(--bg-active-nav)] text-[var(--color-primary)]'
                      : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {mode.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Job Feed */}
      {filteredJobs.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredJobs.map((job) => {
            const analysis = job.matchAnalysis || null;
            const displayMatch = job.effectiveMatchPercent ?? job.matchPercent ?? 0;
            const tone = getMatchScoreTone(displayMatch);
            const readinessMeta = analysis ? getReadinessBadgeMeta(analysis.readinessLevel) : null;
            const cardMatched = analysis?.matchedSkills?.length ? analysis.matchedSkills : job.matchedSkills;
            const cardMissing = analysis?.missingSkills?.mustHave?.length
              ? analysis.missingSkills.mustHave
              : job.missingSkills;
            const application = applicationsByJobId[String(job.id)] || null;
            const ctcFitMeta = application ? formatFitMeta(application.ctcFit) : null;
            const noticeFitMeta = application ? formatFitMeta(application.noticeFit) : null;
            const safeExternalUrl = isSafeExternalUrl(job.applicationUrl) ? job.applicationUrl : '';
            const isSubmitting = applyingJobId === job.id;
            const isSaved = savedJobIds.has(String(job.id));
            const freshnessText = job.postedAt
              ? `Posted ${formatRelativeTime(job.postedAt)} · Verified via ${job.sourceLabel}`
              : `Verified via ${job.sourceLabel}`;

            return (
              <article
                key={job.id}
                className="flex flex-col justify-between gap-4 rounded-[12px] border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 transition-colors hover:border-[var(--color-soft-green)]"
              >
                <div className="space-y-3">
                  {/* Top Row: 36x36 Monogram + Title + Match Badge + Save */}
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedJob(job)}
                      className="flex min-w-0 flex-1 items-start gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] rounded-md"
                    >
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-[var(--color-soft-green)]/70 bg-[var(--bg-active-nav)] font-mono text-xs font-bold text-[var(--color-primary)]"
                        aria-hidden="true"
                      >
                        {job.monogram}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--color-primary)]">
                          <span className="truncate">{job.employerName}</span>
                          <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        </div>
                        <h2 className="mt-0.5 mb-0 truncate text-base font-bold text-[var(--text-primary)]">
                          {job.title}
                        </h2>
                        <p className="mt-0.5 mb-0 inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                          <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span className="truncate">{freshnessText}</span>
                        </p>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <span
                        className={`rounded-[8px] border px-2 py-1 font-mono text-xs font-semibold tabular-nums ${tone.badgeClass}`}
                        title="Overall resume & skill match score"
                      >
                        {displayMatch}% Match
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleSaveJob(job.id)}
                        aria-label={isSaved ? `Unsave ${job.title}` : `Save ${job.title}`}
                        className={`flex h-8 w-8 items-center justify-center rounded-[8px] border transition-colors ${
                          isSaved
                            ? 'border-[var(--color-accent)] bg-[var(--color-secondary-soft)] text-[var(--color-accent)]'
                            : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <Star className={`h-3.5 w-3.5 ${isSaved ? 'fill-current' : ''}`} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* Readiness + Experience Fit + Mini Breakdown */}
                  {analysis ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[11px]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {readinessMeta ? (
                          <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-semibold ${readinessMeta.badgeClass}`}>
                            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: readinessMeta.dotColor }} aria-hidden="true" />
                            {readinessMeta.label}
                          </span>
                        ) : null}
                        {(() => {
                          const fitMeta = getExperienceFitBadgeMeta(analysis.experienceFit);
                          return fitMeta ? (
                            <span className={`rounded border px-1.5 py-0.5 font-semibold ${fitMeta.badgeClass}`}>
                              {fitMeta.label}
                            </span>
                          ) : null;
                        })()}
                      </div>
                      <span className="font-mono text-[var(--text-secondary)]">
                        Skills {analysis.breakdown?.skillsMatch ?? 0}% · Exp {analysis.breakdown?.experienceMatch ?? 0}% · Domain {analysis.breakdown?.projectDomainMatch ?? 0}%
                      </span>
                    </div>
                  ) : null}

                  {/* Location / Work Mode / Compensation */}
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                    {job.location ? (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                        {job.location}
                      </span>
                    ) : null}
                    <span>·</span>
                    <span>{WORK_MODE_LABELS[job.workMode] || job.workMode}</span>
                    <span>·</span>
                    <span>{job.department}</span>
                    {job.compensationRange ? (
                      <>
                        <span>·</span>
                        <span className="font-mono font-semibold tabular-nums text-[var(--text-primary)]">
                          {job.compensationRange}
                        </span>
                      </>
                    ) : null}
                  </div>

                  {/* Matched (✓) + Missing Skill Pills */}
                  {(cardMatched.length > 0 || cardMissing.length > 0) ? (
                    <div className="flex flex-wrap gap-1.5">
                      {cardMatched.slice(0, 4).map((skill) => (
                        <span
                          key={`m-${skill}`}
                          className="inline-flex items-center gap-1 rounded-md border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-2 py-0.5 text-[11px] font-medium text-[var(--success)]"
                        >
                          <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>{skill}</span>
                        </span>
                      ))}
                      {cardMissing.slice(0, Math.max(2, 6 - cardMatched.length)).map((skill) => (
                        <span
                          key={`g-${skill}`}
                          className="rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]"
                        >
                          {skill}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="mb-0 line-clamp-2 text-xs text-[var(--text-secondary)]">
                      {job.description}
                    </p>
                  )}

                  {analysis?.whyYouFit?.[0] ? (
                    <p className="mb-0 line-clamp-1 text-[11px] text-[var(--text-secondary)]">
                      <strong className="text-[var(--color-primary)]">Fit:</strong> {analysis.whyYouFit[0]}
                    </p>
                  ) : null}

                  {application ? (
                    <div className="space-y-1 rounded-[10px] border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-3 py-2 text-xs">
                      <p className="mb-0 inline-flex items-center gap-1.5 font-semibold text-[var(--success)]">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Applied with Verified Proof (@{application.candidateHandle})
                      </p>
                      <p className="mb-0 tabular-nums text-[var(--text-secondary)]">
                        <span className={ctcFitMeta?.textClass}>{ctcFitMeta?.label}</span>
                        <span> · </span>
                        <span className={noticeFitMeta?.textClass}>{noticeFitMeta?.label}</span>
                      </p>
                    </div>
                  ) : null}
                </div>

                {/* Card Footer Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)] pt-3">
                  <button
                    type="button"
                    onClick={() => setSelectedJob(job)}
                    className="text-xs font-semibold text-[var(--color-primary)] hover:text-[var(--color-primary-hover)]"
                  >
                    Inspect Skill Gaps →
                  </button>

                  <div className="flex items-center gap-2">
                    {safeExternalUrl ? (
                      <a
                        href={safeExternalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => handleExternalApplyClick(job)}
                        className="inline-flex h-9 items-center gap-1 rounded-[8px] border border-[var(--color-secondary)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-secondary-soft)] whitespace-nowrap"
                      >
                        <span>Apply ↗</span>
                      </a>
                    ) : null}

                    {application ? (
                      <Link
                        to={`/p/${application.candidateHandle}`}
                        className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[var(--color-soft-green)] bg-[var(--bg-active-nav)] px-3 text-xs font-semibold text-[var(--success)] whitespace-nowrap"
                      >
                        View Sent Dossier
                      </Link>
                    ) : (
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => handleApplyWithProofClick(job)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-[8px] bg-[var(--color-primary)] px-3.5 text-xs font-semibold text-[var(--color-primary-fg)] transition-colors hover:bg-[var(--color-primary-hover)] disabled:opacity-60 whitespace-nowrap"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{isSubmitting ? 'Applying…' : 'Apply with Proof'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="space-y-3 rounded-[12px] border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-8 text-center">
          <Briefcase className="mx-auto h-7 w-7 text-[var(--text-muted)]" aria-hidden="true" />
          <p className="mb-0 text-sm font-semibold text-[var(--text-primary)]">
            No verified jobs match your current filters
          </p>
          <p className="mx-auto max-w-md text-xs text-[var(--text-secondary)]">
            Direct ATS opportunities appear here once an employer is verified and passes review. Try broadening your department, work mode, or region filter.
          </p>
          {(department !== 'All' || workMode !== 'all' || region !== 'all' || savedOnly || search.trim()) ? (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setDepartment('All');
                setWorkMode('all');
                setRegion('all');
                setSavedOnly(false);
              }}
              className="inline-flex h-9 items-center justify-center rounded-[8px] bg-[var(--color-primary)] px-4 text-xs font-semibold text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)]"
            >
              Clear filters
            </button>
          ) : null}
        </div>
      )}

        </>
      )}

      {/* Slide-Over Job Detail & Skill Gap Drawer */}
      <JobDetailDrawer
        job={selectedJob}
        isSaved={selectedJob ? savedJobIds.has(String(selectedJob.id)) : false}
        application={selectedJob ? (applicationsByJobId[String(selectedJob.id)] || null) : null}
        userReadiness={userReadiness}
        selectedResumeId={selectedResumeId}
        isSubmitting={Boolean(selectedJob && applyingJobId === selectedJob.id)}
        onToggleSave={toggleSaveJob}
        onApplyExternal={handleExternalApplyClick}
        onApplyWithProof={handleApplyWithProofClick}
        onClose={() => setSelectedJob(null)}
      />

      {/* Closed-Loop Post-Apply Prompt Bar -> 1-Click Log to Career Outcomes */}
      {pendingOutcomeJob ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-x-4 bottom-20 z-40 mx-auto flex max-w-2xl flex-col gap-3 rounded-[12px] border border-[var(--color-primary)] bg-[var(--bg-surface)] px-4 py-3.5 shadow-xl sm:bottom-6 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0">
            <p className="mb-0 text-xs font-semibold text-[var(--text-primary)]">
              Applied to {pendingOutcomeJob.employerName} — {pendingOutcomeJob.title}?
            </p>
            <p className="mt-0.5 mb-0 text-[11px] text-[var(--text-secondary)]">
              Log it to Career Outcomes with your current readiness snapshot{userReadiness !== null ? ` (${userReadiness}%)` : ''}.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={loggingOutcome}
              onClick={() => handleOneClickLogOutcome(pendingOutcomeJob)}
              className="inline-flex h-9 items-center gap-1 rounded-[8px] bg-[var(--color-primary)] px-3 text-xs font-semibold text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)] disabled:opacity-60 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{loggingOutcome ? 'Logging…' : 'Log to Career Outcomes'}</span>
            </button>
            <button
              type="button"
              onClick={() => setPendingOutcomeJob(null)}
              className="inline-flex h-9 items-center rounded-[8px] border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] whitespace-nowrap"
            >
              Not yet
            </button>
          </div>
        </div>
      ) : null}
    </m.div>
  );
}
