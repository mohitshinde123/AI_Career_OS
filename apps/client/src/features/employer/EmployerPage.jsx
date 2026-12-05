import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@clerk/react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  Briefcase,
  Calendar,
  ExternalLink,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { InlineError } from '../../components/Feedback.jsx';
import ResponsiveDrawer from '../../components/ResponsiveDrawer.jsx';
import { PortalWorkspaceSkeleton } from '../../components/Skeletons.jsx';
import { apiRequest } from '../../lib/api.js';
import { m, STEP_TRANSITION } from '../../lib/motion.js';
import {
  EMPLOYER_VERIFICATION_META,
  EMPLOYMENT_TYPE_LABELS,
  formatShortDateTime,
  INTERVIEW_SCHEDULE_META,
  JOB_APPROVAL_META,
  SHORTLIST_STAGE_META,
  WORK_MODE_LABELS,
} from '../expansion/expansion-helpers.js';
import {
  APPLICATION_STATUS_LABELS,
  formatFitMeta,
  formatShortDate,
  isSafeExternalUrl,
} from '../proof-dossier/proof-dossier-helpers.js';

const INPUT_CLASS =
  'w-full rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]';

const TABS = [
  { id: 'candidates', label: 'Verified Talent', icon: Users },
  { id: 'applications', label: 'Proof Applicants', icon: ShieldCheck },
  { id: 'jobs', label: 'Job Postings', icon: Briefcase },
  { id: 'shortlists', label: 'Shortlists', icon: UserCheck },
  { id: 'schedules', label: 'Interviews', icon: Calendar },
];

export default function EmployerPage() {
  const { getToken } = useAuth();
  const [overview, setOverview] = useState(null);
  const [candidates, setCandidates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingCandidates, setLoadingCandidates] = useState(false);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState('candidates');

  // Candidate search filters
  const [roleFilter, setRoleFilter] = useState('');
  const [skillFilter, setSkillFilter] = useState('');
  const [minScoreFilter, setMinScoreFilter] = useState('0');

  const [applicationJobFilter, setApplicationJobFilter] = useState('all');

  // Post Job Drawer
  const [jobDrawerOpen, setJobDrawerOpen] = useState(false);
  const [jobSubmitting, setJobSubmitting] = useState(false);
  const [jobForm, setJobForm] = useState({
    title: '',
    roleId: '',
    location: '',
    workMode: 'hybrid',
    employmentType: 'full_time',
    description: '',
    requiredSkillsText: '',
    minReadinessScore: '65',
    compensationRange: '',
    minCtcLpa: '',
    maxCtcLpa: '',
    maxNoticePeriodDays: '',
    proofRequired: false,
    applicationUrl: '',
  });

  // Shortlist Drawer
  const [shortlistTarget, setShortlistTarget] = useState(null);
  const [shortlistJobId, setShortlistJobId] = useState('');
  const [shortlistNotes, setShortlistNotes] = useState('');
  const [shortlistSubmitting, setShortlistSubmitting] = useState(false);

  // Schedule Interview Drawer
  const [scheduleTarget, setScheduleTarget] = useState(null);
  const [scheduleSubmitting, setScheduleSubmitting] = useState(false);
  const [scheduleForm, setScheduleForm] = useState({
    title: 'Technical Proof Review Interview',
    scheduledFor: '',
    durationMinutes: '45',
    meetingLink: '',
    notes: '',
  });

  const loadCandidates = useCallback(async ({ role = roleFilter, skill = skillFilter, minScore = minScoreFilter, signal } = {}) => {
    setLoadingCandidates(true);
    try {
      const token = await getToken();
      const params = new URLSearchParams();
      if (role.trim()) params.set('role', role.trim());
      if (skill.trim()) params.set('skill', skill.trim());
      if (Number(minScore) > 0) params.set('minScore', String(Number(minScore)));
      const query = params.toString() ? `?${params.toString()}` : '';
      const result = await apiRequest(`/employer/candidates${query}`, { token, signal });
      setCandidates(Array.isArray(result?.items) ? result.items : []);
    } catch (requestError) {
      if (requestError.name !== 'AbortError') {
        toast.error(requestError.message || 'Could not refresh verified candidates.');
      }
    } finally {
      setLoadingCandidates(false);
    }
  }, [getToken, roleFilter, skillFilter, minScoreFilter]);

  const loadAll = useCallback(async (signal) => {
    setError(null);
    try {
      const token = await getToken();
      const [ov, cand] = await Promise.all([
        apiRequest('/employer/overview', { token, signal }),
        apiRequest('/employer/candidates', { token, signal }),
      ]);
      setOverview(ov);
      setCandidates(Array.isArray(cand?.items) ? cand.items : []);
    } catch (requestError) {
      if (requestError.name !== 'AbortError') {
        setError({
          status: requestError.status,
          code: requestError.code,
          message: requestError.message,
        });
      }
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    const controller = new AbortController();
    loadAll(controller.signal);
    return () => controller.abort();
  }, [loadAll]);

  async function handleCreateJob(event) {
    event.preventDefault();
    setJobSubmitting(true);
    try {
      const token = await getToken();
      const requiredSkills = jobForm.requiredSkillsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await apiRequest('/employer/jobs', {
        token,
        method: 'POST',
        body: {
          title: jobForm.title,
          roleId: jobForm.roleId,
          location: jobForm.location,
          workMode: jobForm.workMode,
          employmentType: jobForm.employmentType,
          description: jobForm.description,
          requiredSkills,
          minReadinessScore: Number(jobForm.minReadinessScore) || 60,
          compensationRange: jobForm.compensationRange,
          minCtcLpa: jobForm.minCtcLpa === '' ? null : Number(jobForm.minCtcLpa),
          maxCtcLpa: jobForm.maxCtcLpa === '' ? null : Number(jobForm.maxCtcLpa),
          maxNoticePeriodDays: jobForm.maxNoticePeriodDays === '' ? null : Number(jobForm.maxNoticePeriodDays),
          proofRequired: Boolean(jobForm.proofRequired),
          applicationUrl: jobForm.applicationUrl,
        },
      });
      toast.success('Job submitted for Platform Admin moderation.');
      setJobDrawerOpen(false);
      setJobForm({
        title: '',
        roleId: '',
        location: '',
        workMode: 'hybrid',
        employmentType: 'full_time',
        description: '',
        requiredSkillsText: '',
        minReadinessScore: '65',
        compensationRange: '',
        minCtcLpa: '',
        maxCtcLpa: '',
        maxNoticePeriodDays: '',
        proofRequired: false,
        applicationUrl: '',
      });
      await loadAll();
      setActiveTab('jobs');
    } catch (requestError) {
      toast.error(requestError.message || 'Could not submit job posting.');
    } finally {
      setJobSubmitting(false);
    }
  }

  async function handleShortlistCandidate(event) {
    event.preventDefault();
    if (!shortlistTarget) return;
    setShortlistSubmitting(true);
    try {
      const token = await getToken();
      await apiRequest('/employer/shortlists', {
        token,
        method: 'POST',
        body: {
          candidateHandle: shortlistTarget.handle,
          jobPostingId: shortlistJobId || null,
          notes: shortlistNotes,
        },
      });
      toast.success(`Shortlisted @${shortlistTarget.handle}`);
      setShortlistTarget(null);
      setShortlistJobId('');
      setShortlistNotes('');
      await loadAll();
    } catch (requestError) {
      toast.error(requestError.message || 'Could not shortlist candidate.');
    } finally {
      setShortlistSubmitting(false);
    }
  }

  async function handleUpdateShortlistStage(shortlistId, stage) {
    try {
      const token = await getToken();
      await apiRequest(`/employer/shortlists/${shortlistId}`, {
        token,
        method: 'PATCH',
        body: { stage },
      });
      toast.success('Shortlist stage updated');
      await loadAll();
    } catch (requestError) {
      toast.error(requestError.message || 'Could not update shortlist stage.');
    }
  }

  async function handleCreateSchedule(event) {
    event.preventDefault();
    if (!scheduleTarget) return;
    setScheduleSubmitting(true);
    try {
      const token = await getToken();
      await apiRequest('/employer/interviews', {
        token,
        method: 'POST',
        body: {
          shortlistId: scheduleTarget.shortlistId || undefined,
          candidateHandle: scheduleTarget.shortlistId ? undefined : scheduleTarget.handle,
          title: scheduleForm.title,
          scheduledFor: new Date(scheduleForm.scheduledFor).toISOString(),
          durationMinutes: Number(scheduleForm.durationMinutes) || 45,
          meetingLink: scheduleForm.meetingLink,
          notes: scheduleForm.notes,
        },
      });
      toast.success('Interview scheduled');
      setScheduleTarget(null);
      setScheduleForm({
        title: 'Technical Proof Review Interview',
        scheduledFor: '',
        durationMinutes: '45',
        meetingLink: '',
        notes: '',
      });
      await loadAll();
      setActiveTab('schedules');
    } catch (requestError) {
      toast.error(requestError.message || 'Could not schedule interview.');
    } finally {
      setScheduleSubmitting(false);
    }
  }

  async function handleUpdateScheduleStatus(scheduleId, status) {
    try {
      const token = await getToken();
      await apiRequest(`/employer/interviews/${scheduleId}`, {
        token,
        method: 'PATCH',
        body: { status },
      });
      toast.success('Interview status updated');
      await loadAll();
    } catch (requestError) {
      toast.error(requestError.message || 'Could not update interview status.');
    }
  }

  async function handleUpdateApplicationStatus(applicationId, status) {
    try {
      const token = await getToken();
      await apiRequest(`/employer/applications/${encodeURIComponent(applicationId)}`, {
        token,
        method: 'PATCH',
        body: { status },
      });
      toast.success('Applicant status updated');
      await loadAll();
    } catch (requestError) {
      toast.error(requestError.message || 'Could not update applicant status.');
    }
  }

  if (loading) {
    return <PortalWorkspaceSkeleton label="Loading employer portal" />;
  }

  if (error?.status === 403) {
    return (
      <div className="mx-auto max-w-3xl py-6">
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-6 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--warning)]/15 text-[var(--warning)]">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
            Employer portal access required
          </h1>
          <p className="mx-auto max-w-lg text-sm text-[var(--text-secondary)]">
            {error.message || 'This workspace is reserved for recruiters and hiring admins linked to a verified employer organization.'}
          </p>
          <div className="pt-2 flex justify-center gap-3">
            <Link
              to="/jobs"
              className="inline-flex items-center rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)]"
            >
              Browse Verified Jobs
            </Link>
            <Link
              to="/dashboard"
              className="inline-flex items-center rounded-lg border border-[var(--border-color)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
            >
              Return to Overview
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (error || !overview) {
    return (
      <div className="mx-auto w-full max-w-[1440px]">
        <InlineError
          message={error?.message || 'Could not load employer workspace.'}
          onRetry={() => {
            setLoading(true);
            loadAll();
          }}
        />
      </div>
    );
  }

  const { organization, canPublishAndHire, metrics, jobs = [], shortlists = [], schedules = [], applications = [] } = overview;
  const filteredApplications = applicationJobFilter === 'all'
    ? applications
    : applications.filter((app) => String(app.jobPostingId) === String(applicationJobFilter));
  const verificationMeta = EMPLOYER_VERIFICATION_META[organization.verificationStatus] || EMPLOYER_VERIFICATION_META.pending;

  return (
    <m.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0, transition: STEP_TRANSITION }}
      className="mx-auto w-full max-w-[1440px] space-y-5"
    >
      {/* Header */}
      <header className="flex flex-col gap-3 border-b border-[var(--border-color)] pb-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
              Employer Portal
            </span>
            <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${verificationMeta.tone}`}>
              {canPublishAndHire ? <ShieldCheck className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
              {verificationMeta.label}
            </span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            {organization.name}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Discover consented candidates with Tier 3 &amp; Tier 4 verified proof, submit moderated roles, and manage hiring stages.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              loadAll();
            }}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Refresh
          </button>
          <button
            type="button"
            disabled={!canPublishAndHire}
            title={canPublishAndHire ? 'Submit a new job posting for admin approval' : 'Employer verification required before posting jobs'}
            onClick={() => setJobDrawerOpen(true)}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 text-sm font-medium text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Post Job
          </button>
        </div>
      </header>

      {/* Verification Lock Banner */}
      {!canPublishAndHire ? (
        <div className="flex items-start gap-3 rounded-xl border border-[var(--warning)]/35 bg-[var(--warning)]/10 p-4">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]" aria-hidden="true" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-[var(--warning)]">
              Verification required before hiring actions
            </p>
            <p className="text-xs leading-relaxed text-[var(--text-primary)]">
              Your organization status is currently <strong className="font-semibold">{organization.verificationStatus}</strong>. You can preview consented talent summaries, but posting jobs, shortlisting candidates, and scheduling interviews remain locked until a TalentBridge Platform Admin verifies your organization.
            </p>
          </div>
        </div>
      ) : null}

      {/* KPI Strip */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 sm:p-4">
          <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
            Published Jobs
          </p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-[var(--text-primary)]">
            {metrics.publishedJobs}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {metrics.pendingJobs} pending admin review
          </p>
        </div>
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 sm:p-4">
          <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
            Shortlisted
          </p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-[var(--color-primary)]">
            {metrics.shortlistedCount}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Active candidate pipeline
          </p>
        </div>
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 sm:p-4">
          <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
            Interviews
          </p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-[var(--success)]">
            {metrics.scheduledInterviews}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Proposed or confirmed
          </p>
        </div>
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 sm:p-4">
          <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
            Discoverable Talent
          </p>
          <p className="mt-2 font-mono text-3xl font-semibold tabular-nums text-[var(--text-primary)]">
            {candidates.length}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            DPDP employerShare + public ON
          </p>
        </div>
      </section>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[var(--border-color)] pb-3" role="tablist">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
                active
                  ? 'bg-[var(--color-primary)] text-[var(--color-primary-fg)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {tab.label}
              {tab.id === 'applications' && applications.length > 0 ? (
                <span className="font-mono text-xs tabular-nums opacity-75">({applications.length})</span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Tab: Verified Job Proof Applicants Review */}
      {activeTab === 'applications' ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Verified Proof Applicants ({filteredApplications.length})
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Review live GitHub repository receipts, auto-computed CTC &amp; notice fit, and 3 engineering defense Q&amp;As.
              </p>
            </div>
            <select
              aria-label="Filter proof applicants by job"
              value={applicationJobFilter}
              onChange={(event) => setApplicationJobFilter(event.target.value)}
              className="rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
            >
              <option value="all">All Jobs ({applications.length})</option>
              {jobs.map((job) => (
                <option key={job.id} value={job.id}>{job.title}</option>
              ))}
            </select>
          </div>

          {filteredApplications.length > 0 ? (
            <div className="space-y-4">
              {filteredApplications.map((app) => {
                const ctcFitMeta = formatFitMeta(app.ctcFit);
                const noticeFitMeta = formatFitMeta(app.noticeFit);
                const snapshot = app.dossierSnapshot || {};
                const repoReceipts = Array.isArray(snapshot.repoReceipts) ? snapshot.repoReceipts : [];
                const defenseQAs = Array.isArray(snapshot.defenseQAs) ? snapshot.defenseQAs : [];

                return (
                  <article
                    key={app.id}
                    className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-4"
                  >
                    <div className="flex flex-col gap-3 border-b border-[var(--border-color)] pb-4 sm:flex-row sm:items-start sm:justify-between">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-baseline gap-2">
                          <h3 className="text-base font-semibold text-[var(--text-primary)]">
                            {app.candidateDisplayName || `@${app.candidateHandle}`}
                          </h3>
                          {app.candidateHandle ? (
                            <Link
                              to={`/p/${app.candidateHandle}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-primary)] hover:underline"
                            >
                              /p/{app.candidateHandle} <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </Link>
                          ) : null}
                        </div>
                        <p className="text-xs text-[var(--text-secondary)]">
                          Applied for <span className="font-medium text-[var(--text-primary)]">{app.jobTitle || 'Verified Role'}</span>
                          {app.createdAt ? ` · ${formatShortDate(app.createdAt)}` : ''}
                          {snapshot.headline ? ` · ${snapshot.headline}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          aria-label={`Application status for ${app.candidateDisplayName || app.candidateHandle}`}
                          value={app.status}
                          disabled={!canPublishAndHire}
                          onChange={(event) => handleUpdateApplicationStatus(app.id, event.target.value)}
                          className="rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                        >
                          {Object.entries(APPLICATION_STATUS_LABELS).map(([key, label]) => (
                            <option key={key} value={key}>{label}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Commercial Fit Strip */}
                    <div className="grid grid-cols-1 gap-3 border-b border-[var(--border-color)] pb-4 sm:grid-cols-2">
                      <div>
                        <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
                          CTC Commercial Fit
                        </p>
                        <p className={`mt-1 text-sm font-medium tabular-nums ${ctcFitMeta.textClass}`}>
                          {ctcFitMeta.shortTag} — {ctcFitMeta.label}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
                          Notice Period Fit
                        </p>
                        <p className={`mt-1 text-sm font-medium tabular-nums ${noticeFitMeta.textClass}`}>
                          {noticeFitMeta.shortTag} — {noticeFitMeta.label}
                        </p>
                      </div>
                    </div>

                    {/* Live Repository Receipts */}
                    <div className="space-y-2.5">
                      <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
                        Live Repository Receipts ({repoReceipts.length})
                      </p>
                      {repoReceipts.length > 0 ? (
                        <div className="divide-y divide-[var(--border-color)] rounded-lg border border-[var(--border-color)]">
                          {repoReceipts.map((receipt, idx) => {
                            const safeRepo = isSafeExternalUrl(receipt.repoUrl) ? receipt.repoUrl : '';
                            const safeDemo = isSafeExternalUrl(receipt.liveDemoUrl) ? receipt.liveDemoUrl : '';
                            const stats = [
                              receipt.primaryLanguage || null,
                              `${receipt.stars || 0} stars`,
                              receipt.recentCommitCount ? `${receipt.recentCommitCount} commits` : null,
                              receipt.hasReadme ? 'README' : null,
                              receipt.hasTests ? 'Tests' : null,
                            ].filter(Boolean);
                            return (
                              <div key={`${receipt.repoUrl}-${idx}`} className="p-3 space-y-1">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                                    {receipt.title || `${receipt.owner}/${receipt.repoName}`}
                                    <span className="ml-2 text-xs font-normal text-[var(--text-secondary)]">
                                      {receipt.owner}/{receipt.repoName}
                                    </span>
                                  </p>
                                  <div className="flex items-center gap-3 text-xs font-medium">
                                    {safeRepo ? (
                                      <a
                                        href={safeRepo}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-[var(--text-primary)] underline underline-offset-2"
                                      >
                                        GitHub ↗
                                      </a>
                                    ) : null}
                                    {safeDemo ? (
                                      <a
                                        href={safeDemo}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-[var(--success)] underline underline-offset-2"
                                      >
                                        Live Demo ↗
                                      </a>
                                    ) : null}
                                  </div>
                                </div>
                                {receipt.architectureHighlight ? (
                                  <p className="text-xs text-[var(--text-secondary)]">
                                    {receipt.architectureHighlight}
                                  </p>
                                ) : null}
                                {stats.length > 0 ? (
                                  <p className="text-xs text-[var(--text-muted)] tabular-nums">
                                    {stats.join(' · ')}
                                  </p>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-xs text-[var(--text-secondary)]">No repository receipts attached.</p>
                      )}
                    </div>

                    {/* 3 Engineering Defense Q&As */}
                    <div className="space-y-2.5">
                      <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
                        Engineering Defense Q&amp;As ({defenseQAs.length})
                      </p>
                      {defenseQAs.length > 0 ? (
                        <ol className="divide-y divide-[var(--border-color)] rounded-lg border border-[var(--border-color)]">
                          {defenseQAs.map((qa, idx) => (
                            <li key={qa.questionId || idx} className="p-3 space-y-1">
                              <p className="text-xs font-semibold text-[var(--text-primary)]">
                                0{idx + 1}. {qa.question}
                              </p>
                              <p className="whitespace-pre-line text-xs leading-relaxed text-[var(--text-secondary)]">
                                {qa.answer}
                              </p>
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <p className="text-xs text-[var(--text-secondary)]">No defense Q&amp;As provided.</p>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-8 text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                No Verified Proof applications received yet
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                When candidates apply to your published Verified Jobs with their proof dossier, their live repo receipts, CTC/notice fit, and 3 defense Q&amp;As appear here.
              </p>
            </div>
          )}
        </section>
      ) : null}

      {/* Tab 1: Verified Talent Discovery */}
      {activeTab === 'candidates' ? (
        <section className="space-y-4">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              loadCandidates();
            }}
            className="grid grid-cols-1 gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:grid-cols-4"
          >
            <input
              type="text"
              value={roleFilter}
              onChange={(event) => setRoleFilter(event.target.value)}
              placeholder="Filter target role…"
              className={INPUT_CLASS}
            />
            <input
              type="text"
              value={skillFilter}
              onChange={(event) => setSkillFilter(event.target.value)}
              placeholder="Filter verified skill…"
              className={INPUT_CLASS}
            />
            <select
              value={minScoreFilter}
              onChange={(event) => setMinScoreFilter(event.target.value)}
              className={INPUT_CLASS}
              aria-label="Minimum portfolio score"
            >
              <option value="0">Any Portfolio Score</option>
              <option value="50">Portfolio ≥ 50</option>
              <option value="70">Portfolio ≥ 70</option>
              <option value="85">Portfolio ≥ 85</option>
            </select>
            <button
              type="submit"
              disabled={loadingCandidates}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 text-sm font-medium text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)] disabled:opacity-60"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              {loadingCandidates ? 'Searching…' : 'Filter Talent'}
            </button>
          </form>

          {candidates.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {candidates.map((candidate) => (
                <article
                  key={candidate.handle}
                  className="flex flex-col justify-between gap-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-base font-semibold text-[var(--text-primary)]">
                          {candidate.displayName}
                        </h3>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {candidate.targetRole || 'Verified Candidate'} ·{' '}
                          <Link
                            to={`/u/${candidate.handle}`}
                            className="font-mono text-[var(--color-primary)] hover:underline inline-flex items-center gap-0.5"
                          >
                            @{candidate.handle}
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </Link>
                        </p>
                      </div>
                      <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-right shrink-0">
                        <p className="text-[10px] font-semibold text-[var(--text-secondary)]">
                          Portfolio
                        </p>
                        <p className="font-mono text-lg font-semibold tabular-nums text-[var(--text-primary)]">
                          {candidate.portfolioScore}
                        </p>
                      </div>
                    </div>

                    {candidate.headline ? (
                      <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                        {candidate.headline}
                      </p>
                    ) : null}

                    <div className="flex flex-wrap gap-2 text-[11px] font-mono">
                      <span className="rounded-md bg-[var(--success)]/15 px-2 py-0.5 font-medium text-[var(--success)]">
                        Tier 4: {candidate.tier4Count}
                      </span>
                      <span className="rounded-md bg-[var(--bg-active-nav)] px-2 py-0.5 font-medium text-[var(--color-primary)]">
                        Tier 3: {candidate.tier3Count}
                      </span>
                    </div>

                    {candidate.verifiedSkills?.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {candidate.verifiedSkills.slice(0, 6).map((skill) => (
                          <span
                            key={skill.skillId}
                            className="rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)]"
                          >
                            {skill.skillName}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-color)] pt-3">
                    <button
                      type="button"
                      disabled={!canPublishAndHire}
                      onClick={() => setShortlistTarget(candidate)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-3 text-xs font-medium text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      Shortlist
                    </button>
                    <button
                      type="button"
                      disabled={!canPublishAndHire}
                      onClick={() => setScheduleTarget({ handle: candidate.handle, displayName: candidate.displayName })}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-color)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                      Schedule Interview
                    </button>
                    <Link
                      to={`/u/${candidate.handle}`}
                      className="ml-auto text-xs font-medium text-[var(--color-primary)] hover:underline"
                    >
                      View Proof →
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-8 text-center space-y-2">
              <Users className="mx-auto h-7 w-7 text-[var(--text-muted)]" aria-hidden="true" />
              <p className="text-sm font-medium text-[var(--text-primary)]">
                No consented verified candidates match your filters
              </p>
              <p className="text-xs text-[var(--text-secondary)]">
                Only candidates with both Public Verified Profile AND DPDP Employer Visibility turned ON appear here.
              </p>
            </div>
          )}
        </section>
      ) : null}

      {/* Tab 2: Job Postings */}
      {activeTab === 'jobs' ? (
        <section className="space-y-3">
          {jobs.length > 0 ? (
            jobs.map((job) => {
              const statusMeta = JOB_APPROVAL_META[job.approvalStatus] || JOB_APPROVAL_META.pending_review;
              return (
                <article
                  key={job.id}
                  className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-base font-semibold text-[var(--text-primary)]">
                        {job.title}
                      </h3>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {job.location || 'Flexible'} · {WORK_MODE_LABELS[job.workMode] || job.workMode} · {EMPLOYMENT_TYPE_LABELS[job.employmentType] || job.employmentType} · Min Readiness {job.minReadinessScore}%
                      </p>
                    </div>
                    <span className={`inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-semibold ${statusMeta.tone}`}>
                      {statusMeta.label}
                    </span>
                  </div>
                  <p className="text-sm text-[var(--text-secondary)]">{job.description}</p>
                  {job.moderationNotes ? (
                    <p className="rounded-lg bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                      Admin moderation note: {job.moderationNotes}
                    </p>
                  ) : null}
                </article>
              );
            })
          ) : (
            <div className="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-8 text-center space-y-2">
              <Briefcase className="mx-auto h-7 w-7 text-[var(--text-muted)]" aria-hidden="true" />
              <p className="text-sm font-medium text-[var(--text-primary)]">No job postings yet</p>
              <p className="text-xs text-[var(--text-secondary)]">
                Submit a role once your organization is verified. All postings are reviewed by a Platform Admin before publishing to the Verified Talent Network.
              </p>
            </div>
          )}
        </section>
      ) : null}

      {/* Tab 3: Shortlists */}
      {activeTab === 'shortlists' ? (
        <section className="space-y-3">
          {shortlists.length > 0 ? (
            shortlists.map((entry) => {
              const stageMeta = SHORTLIST_STAGE_META[entry.stage] || SHORTLIST_STAGE_META.shortlisted;
              return (
                <div
                  key={entry.id}
                  className="flex flex-col gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/u/${entry.candidateHandle}`}
                        className="font-mono text-sm font-semibold text-[var(--color-primary)] hover:underline"
                      >
                        @{entry.candidateHandle}
                      </Link>
                      <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${stageMeta.tone}`}>
                        {stageMeta.label}
                      </span>
                    </div>
                    {entry.notes ? (
                      <p className="text-xs text-[var(--text-secondary)]">{entry.notes}</p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`Stage for ${entry.candidateHandle}`}
                      value={entry.stage}
                      disabled={!canPublishAndHire}
                      onChange={(event) => handleUpdateShortlistStage(entry.id, event.target.value)}
                      className="rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                    >
                      {Object.entries(SHORTLIST_STAGE_META).map(([key, meta]) => (
                        <option key={key} value={key}>{meta.label}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!canPublishAndHire}
                      onClick={() => setScheduleTarget({ shortlistId: entry.id, handle: entry.candidateHandle, displayName: `@${entry.candidateHandle}` })}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-color)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-50"
                    >
                      <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                      Schedule
                    </button>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-8 text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">No shortlisted candidates yet</p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Use the Verified Talent tab to shortlist consented candidates.
              </p>
            </div>
          )}
        </section>
      ) : null}

      {/* Tab 4: Interview Schedules */}
      {activeTab === 'schedules' ? (
        <section className="space-y-3">
          {schedules.length > 0 ? (
            schedules.map((sched) => {
              const statusMeta = INTERVIEW_SCHEDULE_META[sched.status] || INTERVIEW_SCHEDULE_META.proposed;
              return (
                <div
                  key={sched.id}
                  className="flex flex-col gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                        {sched.title}
                      </h3>
                      <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${statusMeta.tone}`}>
                        {statusMeta.label}
                      </span>
                    </div>
                    <p className="font-mono text-xs text-[var(--text-secondary)]">
                      {formatShortDateTime(sched.scheduledFor)} · {sched.durationMinutes} min
                    </p>
                    {isSafeExternalUrl(sched.meetingLink) ? (
                      <a
                        href={sched.meetingLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-primary)] hover:underline"
                      >
                        Join meeting link <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : null}
                  </div>
                  <select
                    aria-label={`Status for ${sched.title}`}
                    value={sched.status}
                    disabled={!canPublishAndHire}
                    onChange={(event) => handleUpdateScheduleStatus(sched.id, event.target.value)}
                    className="rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                  >
                    {Object.entries(INTERVIEW_SCHEDULE_META).map(([key, meta]) => (
                      <option key={key} value={key}>{meta.label}</option>
                    ))}
                  </select>
                </div>
              );
            })
          ) : (
            <div className="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-8 text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">No interviews scheduled yet</p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Schedule interviews directly from Verified Talent or Shortlists.
              </p>
            </div>
          )}
        </section>
      ) : null}

      {/* Post Job Drawer */}
      <ResponsiveDrawer
        open={jobDrawerOpen}
        onClose={() => setJobDrawerOpen(false)}
        kicker="Employer Portal"
        title="Submit Job Posting"
        description="New jobs enter Admin Moderation before going live in the Verified Jobs feed."
      >
        <form onSubmit={handleCreateJob} className="space-y-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Job Title</span>
            <input
              type="text"
              required
              minLength={3}
              value={jobForm.title}
              onChange={(e) => setJobForm((prev) => ({ ...prev, title: e.target.value }))}
              placeholder="e.g., Full-Stack Engineer (MERN)"
              className={INPUT_CLASS}
            />
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--text-secondary)]">Location</span>
              <input
                type="text"
                value={jobForm.location}
                onChange={(e) => setJobForm((prev) => ({ ...prev, location: e.target.value }))}
                placeholder="Bengaluru / Remote"
                className={INPUT_CLASS}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--text-secondary)]">Compensation Range</span>
              <input
                type="text"
                value={jobForm.compensationRange}
                onChange={(e) => setJobForm((prev) => ({ ...prev, compensationRange: e.target.value }))}
                placeholder="e.g., 12–18 LPA"
                className={INPUT_CLASS}
              />
            </label>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--text-secondary)]">Work Mode</span>
              <select
                value={jobForm.workMode}
                onChange={(e) => setJobForm((prev) => ({ ...prev, workMode: e.target.value }))}
                className={INPUT_CLASS}
              >
                <option value="remote">Remote</option>
                <option value="hybrid">Hybrid</option>
                <option value="onsite">On-site</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--text-secondary)]">Type</span>
              <select
                value={jobForm.employmentType}
                onChange={(e) => setJobForm((prev) => ({ ...prev, employmentType: e.target.value }))}
                className={INPUT_CLASS}
              >
                <option value="full_time">Full-time</option>
                <option value="internship">Internship</option>
                <option value="contract">Contract</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--text-secondary)]">Min Readiness (%)</span>
              <input
                type="number"
                min={0}
                max={100}
                value={jobForm.minReadinessScore}
                onChange={(e) => setJobForm((prev) => ({ ...prev, minReadinessScore: e.target.value }))}
                className={INPUT_CLASS}
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Required Skills (comma-separated)</span>
            <input
              type="text"
              value={jobForm.requiredSkillsText}
              onChange={(e) => setJobForm((prev) => ({ ...prev, requiredSkillsText: e.target.value }))}
              placeholder="React, Node.js, MongoDB, System Design"
              className={INPUT_CLASS}
            />
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--text-secondary)]">Min CTC (LPA, optional)</span>
              <input
                type="number"
                min={0}
                max={500}
                step="0.5"
                value={jobForm.minCtcLpa}
                onChange={(e) => setJobForm((prev) => ({ ...prev, minCtcLpa: e.target.value }))}
                placeholder="12"
                className={INPUT_CLASS}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--text-secondary)]">Max CTC (LPA, optional)</span>
              <input
                type="number"
                min={0}
                max={500}
                step="0.5"
                value={jobForm.maxCtcLpa}
                onChange={(e) => setJobForm((prev) => ({ ...prev, maxCtcLpa: e.target.value }))}
                placeholder="18"
                className={INPUT_CLASS}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--text-secondary)]">Max Notice (days, opt.)</span>
              <input
                type="number"
                min={0}
                max={365}
                value={jobForm.maxNoticePeriodDays}
                onChange={(e) => setJobForm((prev) => ({ ...prev, maxNoticePeriodDays: e.target.value }))}
                placeholder="30"
                className={INPUT_CLASS}
              />
            </label>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={jobForm.proofRequired}
              onChange={(e) => setJobForm((prev) => ({ ...prev, proofRequired: e.target.checked }))}
              className="rounded border-[var(--border-color)] bg-[var(--input-bg)] accent-[var(--color-primary)]"
            />
            Require Verified Proof Dossier on application
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Application URL (optional)</span>
            <input
              type="url"
              value={jobForm.applicationUrl}
              onChange={(e) => setJobForm((prev) => ({ ...prev, applicationUrl: e.target.value }))}
              placeholder="https://careers.example.com/apply/123"
              className={INPUT_CLASS}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Role Description</span>
            <textarea
              required
              minLength={10}
              rows={4}
              value={jobForm.description}
              onChange={(e) => setJobForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="Describe the engineering responsibilities, proof expectations, and interview loop…"
              className={INPUT_CLASS}
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setJobDrawerOpen(false)}
              className="rounded-lg border border-[var(--border-color)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={jobSubmitting}
              className="rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)] disabled:opacity-60"
            >
              {jobSubmitting ? 'Submitting…' : 'Submit for Review'}
            </button>
          </div>
        </form>
      </ResponsiveDrawer>

      {/* Shortlist Drawer */}
      <ResponsiveDrawer
        open={Boolean(shortlistTarget)}
        onClose={() => setShortlistTarget(null)}
        kicker="Shortlist Candidate"
        title={shortlistTarget ? `Shortlist ${shortlistTarget.displayName}` : 'Shortlist Candidate'}
        description={shortlistTarget ? `Handle: @${shortlistTarget.handle}` : ''}
      >
        <form onSubmit={handleShortlistCandidate} className="space-y-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Link to Job Posting (optional)</span>
            <select
              value={shortlistJobId}
              onChange={(e) => setShortlistJobId(e.target.value)}
              className={INPUT_CLASS}
            >
              <option value="">General Talent Pipeline</option>
              {jobs.map((job) => (
                <option key={job.id} value={job.id}>{job.title}</option>
              ))}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Recruiter Notes</span>
            <textarea
              rows={3}
              value={shortlistNotes}
              onChange={(e) => setShortlistNotes(e.target.value)}
              placeholder="Note strong Tier 4 projects or assessment highlights…"
              className={INPUT_CLASS}
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShortlistTarget(null)}
              className="rounded-lg border border-[var(--border-color)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={shortlistSubmitting}
              className="rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)] disabled:opacity-60"
            >
              {shortlistSubmitting ? 'Saving…' : 'Confirm Shortlist'}
            </button>
          </div>
        </form>
      </ResponsiveDrawer>

      {/* Schedule Interview Drawer */}
      <ResponsiveDrawer
        open={Boolean(scheduleTarget)}
        onClose={() => setScheduleTarget(null)}
        kicker="Interview Scheduling"
        title={scheduleTarget ? `Schedule with ${scheduleTarget.displayName}` : 'Schedule Interview'}
      >
        <form onSubmit={handleCreateSchedule} className="space-y-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Interview Title</span>
            <input
              type="text"
              required
              minLength={3}
              value={scheduleForm.title}
              onChange={(e) => setScheduleForm((prev) => ({ ...prev, title: e.target.value }))}
              className={INPUT_CLASS}
            />
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--text-secondary)]">Date &amp; Time</span>
              <input
                type="datetime-local"
                required
                value={scheduleForm.scheduledFor}
                onChange={(e) => setScheduleForm((prev) => ({ ...prev, scheduledFor: e.target.value }))}
                className={INPUT_CLASS}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[var(--text-secondary)]">Duration (minutes)</span>
              <input
                type="number"
                min={15}
                max={180}
                value={scheduleForm.durationMinutes}
                onChange={(e) => setScheduleForm((prev) => ({ ...prev, durationMinutes: e.target.value }))}
                className={INPUT_CLASS}
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Meeting Link (optional)</span>
            <input
              type="url"
              value={scheduleForm.meetingLink}
              onChange={(e) => setScheduleForm((prev) => ({ ...prev, meetingLink: e.target.value }))}
              placeholder="https://meet.google.com/..."
              className={INPUT_CLASS}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Notes</span>
            <textarea
              rows={3}
              value={scheduleForm.notes}
              onChange={(e) => setScheduleForm((prev) => ({ ...prev, notes: e.target.value }))}
              className={INPUT_CLASS}
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setScheduleTarget(null)}
              className="rounded-lg border border-[var(--border-color)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={scheduleSubmitting}
              className="rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-medium text-[var(--color-primary-fg)] hover:bg-[var(--color-primary-hover)] disabled:opacity-60"
            >
              {scheduleSubmitting ? 'Scheduling…' : 'Schedule Interview'}
            </button>
          </div>
        </form>
      </ResponsiveDrawer>
    </m.div>
  );
}
